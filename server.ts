import express from 'express';
import http from 'http';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { analyzeAndMaskLGPD, maskPIIReversible } from './src/lib/piiMasking.ts';
import { sanitizeTextLgpd } from './src/utils/lgpdSanitizer.ts';
import { askNvidiaAI, DEFAULT_NVIDIA_MODEL, isNvidiaConfigured } from './src/ai/nvidiaNimClient.ts';
import {
  benchmarkOllamaModelsSequential,
  benchmarkSingleModel,
  ensureProvidersDiscoveredIfNeeded,
  fetchOllamaVramStatus,
  getAiRouterSnapshot,
  isGeminiConfigured,
  isOllamaConfigured,
  isOpenRouterConfigured,
  isSupportAiEnabled,
  recordSupportCacheHit,
  refreshOllamaLocalModels,
  registerCustomModelInCatalog,
  routeTextCompletion,
  runFullModelsRanking,
  setOllamaModelsSelection,
  triggerStartupRankingOnce,
  unloadOllamaModelFromVram,
  updateAiRouterConfig,
  updateModelEntrySettings,
} from './src/ai/aiModelRouter.ts';
import { integracaoRouter } from './src/server/integracaoRouter.ts';
import { triagemAutosRouter } from './src/server/triagemAutosRouter.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = http.createServer(app);
const port = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// Rate limiter leve em memória por IP para proteger endpoints de IA e extração documental contra abuso
function createIpRateLimiter(maxRequests: number, windowMs: number, label: string) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(windowMs, 60_000));
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    // Rotas de leitura/configuração da Central Técnica não consomem inferência LLM e não devem sofrer HTTP 429
    // durante o polling do ranking ou ao trocar o modelo principal.
    const bypassPaths = new Set([
      '/modelo-ativo',
      '/roteador/status',
      '/roteador/vram',
      '/roteador/ollama/modelos',
      '/roteador/config',
      '/roteador/modelo',
      '/roteador/ollama/selecionar',
      '/roteador/ollama/descarregar',
      '/roteador/adicionar-modelo',
    ]);
    if (bypassPaths.has(req.path)) {
      return next();
    }
    const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = buckets.get(rawIp);
    if (!existing || existing.resetAt <= now) {
      buckets.set(rawIp, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        success: false,
        error: `Muitas requisições simultâneas (${label}). Aguarde ${retrySec}s e tente novamente.`,
      });
    }
    existing.count += 1;
    return next();
  };
}

app.use('/api/ai', createIpRateLimiter(30, 60_000, 'IA Docs PMRC'));
app.use('/api/ai', triagemAutosRouter);
app.use('/api/documents', createIpRateLimiter(20, 60_000, 'Extração Documental'));
app.use('/api/sei', createIpRateLimiter(30, 60_000, 'Integração SEI-RJ'));
app.use('/api/integracao', createIpRateLimiter(30, 60_000, 'Integração SGEP/SGRH'), integracaoRouter);

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Fallback generator for administrative texts if Gemini API key is missing or quota exceeded
function gerarRedacaoFallback(data: any): string {
  const {
    tipoDocumento = 'MEMORANDO',
    assunto = '',
    destinatario = '',
    secretaria = '',
    signatario = '',
    cargo = '',
    instrucoes = '',
    textoAtual = '',
    acao = 'NOVO_TEXTO'
  } = data;
  const assuntoLimpo = assunto.trim() || 'assuntos de interesse desta municipalidade';
  const destLimpo = destinatario.trim() || 'este setor';
  const secLimpa = secretaria.trim() || 'esta Secretaria Municipal';

  if (acao === 'APRIMORAR' && textoAtual && textoAtual.trim()) {
    // Format existing text to official Brazilian standard
    const linhas = textoAtual.trim().split('\n').filter(Boolean);
    return `Cumprimentando-o cordialmente, sirvo-me do presente para formalizar os apontamentos relativos a ${assuntoLimpo}.\n\n${linhas.join('\n\n')}\n\nReiteramos que a presente comunicação visa a assegurar a máxima celeridade, eficiência e transparência no âmbito da Prefeitura Municipal de Rio Claro – RJ.`;
  }

  if (acao === 'RESUMIR' && textoAtual && textoAtual.trim()) {
    const primeiraFrase = textoAtual.split('.')[0] || textoAtual;
    return `Em síntese, sirvo-me do presente para comunicar que, referente a ${assuntoLimpo}, ${primeiraFrase.trim()}, solicitando-se a adoção das providências administrativas cabíveis no âmbito de sua competência.`;
  }

  if (tipoDocumento === 'DECRETO') {
    return `O PREFEITO MUNICIPAL DE RIO CLARO, Estado do Rio de Janeiro, no uso das atribuições legais que lhe confere a Lei Orgânica do Município de Rio Claro, e\n\nCONSIDERANDO a conveniência administrativa e o interesse público na disciplina da matéria referente a ${assuntoLimpo};\n${instrucoes ? `CONSIDERANDO que ${instrucoes.trim()};\n` : ''}\nDECRETA:\n\nArt. 1º Fica disciplinado, no âmbito da Administração Pública Municipal, o procedimento concernente a ${assuntoLimpo}.\n\nArt. 2º Caberá aos órgãos e secretarias municipais competentes a adoção de todas as providências operacionais necessárias à plena execução deste Decreto.\n\nArt. 3º Este Decreto entra em vigor na data de sua publicação, revogadas as disposições em contrário.`;
  }

  if (tipoDocumento === 'PORTARIA') {
    return `O SECRETÁRIO MUNICIPAL DE ${secLimpa.toUpperCase().replace('SECRETARIA MUNICIPAL DE ', '')} DE RIO CLARO, Estado do Rio de Janeiro, no uso de suas atribuições legais e em conformidade com a legislação municipal em vigor,\n\nRESOLVE:\n\nArt. 1º ${instrucoes ? instrucoes.trim() : `Disciplinar as medidas administrativas e operacionais no âmbito desta pasta relativas a ${assuntoLimpo}.`}\n\nArt. 2º Caberá aos setores competentes o cumprimento das diretrizes estabelecidas no presente ato normativo.\n\nArt. 3º Esta Portaria entra em vigor na data de sua publicação, revogadas as disposições em contrário.`;
  }

  if (tipoDocumento === 'OFICIO') {
    return `Com nossos cordiais cumprimentos, sirvo-me do presente instrumento oficial para encaminhar a Vossa Senhoria as informações e deliberações pertinentes a ${assuntoLimpo}, instruído no âmbito da ${secLimpa}.${instrucoes ? `\n\nEspecificamente quanto ao solicitado: ${instrucoes.trim()}.` : ''}\n\nDiante do exposto, solicitamos a análise e a adoção das medidas cabíveis por parte de ${destLimpo}, visando à continuidade e à regularidade dos serviços prestados por esta municipalidade.`;
  }

  if (tipoDocumento === 'DESPACHO') {
    return `Diante dos elementos constantes dos presentes autos e das manifestações técnicas e administrativas colhidas, encaminho o processo a ${destLimpo} para análise e providências pertinentes quanto a ${assuntoLimpo}.${instrucoes ? `\n\nDetermina-se: ${instrucoes.trim()}.` : ''}\n\nApós a instrução, retornem os autos para as deliberações subsequentes.`;
  }

  if (tipoDocumento === 'CIRCULAR') {
    return `Levamos ao conhecimento de todos os servidores e unidades vinculadas a ${secLimpa} as diretrizes e orientações vigentes acerca de ${assuntoLimpo}.${instrucoes ? `\n\nOrienta-se expressamente que: ${instrucoes.trim()}.` : ''}\n\nSolicita-se a ampla divulgação desta matéria e o rigoroso cumprimento dos prazos e procedimentos estabelecidos pela administração municipal.`;
  }

  if (tipoDocumento === 'PROJETO_LEI') {
    return `A CÂMARA MUNICIPAL DE RIO CLARO, Estado do Rio de Janeiro, aprovou e eu, PREFEITO MUNICIPAL, sanciono a seguinte Lei:\n\nArt. 1º Fica instituído no Município de Rio Claro – RJ o regramento relativo a ${assuntoLimpo}.\n\nArt. 2º ${instrucoes ? instrucoes.trim() : 'As despesas decorrentes da execução desta Lei correrão à conta das dotações orçamentárias próprias, suplementadas se necessário.'}\n\nArt. 3º Esta Lei entra em vigor na data de sua publicação, revogadas as disposições em contrário.\n\nJUSTIFICATIVA / MENSAGEM:\nExcelentíssimo Senhor Presidente e Nobres Vereadores, submetemos o presente Projeto de Lei à elevada apreciação dessa Casa Legislativa visando ao interesse público municipal.`;
  }

  if (tipoDocumento === 'RESOLUCAO') {
    return `O(A) TITULAR DA ${secLimpa.toUpperCase()} DE RIO CLARO – RJ, no uso de suas atribuições legais e regulamentares,\n\nRESOLVE:\n\nArt. 1º Estabelecer as normas e procedimentos técnicos aplicáveis a ${assuntoLimpo}.\n\nArt. 2º ${instrucoes ? instrucoes.trim() : 'As unidades administrativas deverão observar integralmente as diretrizes desta Resolução/Instrução Normativa.'}\n\nArt. 3º Esta norma entra em vigor na data de sua publicação.`;
  }

  if (tipoDocumento === 'PARECER') {
    return `EMENTA: DIREITO ADMINISTRATIVO. ${assuntoLimpo.toUpperCase()}. ANÁLISE DE LEGALIDADE. PROCURADORIA-GERAL DO MUNICÍPIO.\n\nI – RELATÓRIO\n\nTrata-se de consulta encaminhada a esta Procuradoria-Geral do Município referente a ${assuntoLimpo}, oriunda de ${destLimpo}.\n\nII – FUNDAMENTAÇÃO JURÍDICA\n\nCumpre destacar que a presente análise restringe-se aos aspectos estritamente jurídicos e de legalidade formal.${instrucoes ? `\n\nNo mérito jurídico: ${instrucoes.trim()}.` : ''}\n\nÀ luz da Constituição Federal, da Lei Orgânica Municipal e da Lei Federal nº 14.133/2021 (no que couber), verifica-se a necessidade de estrita observância aos requisitos documentais, orçamentários e de publicidade oficial.\n\nIII – CONCLUSÃO\n\nDiante do exposto, esta Procuradoria-Geral do Município opina pela viabilidade jurídica condicionada ao cumprimento das recomendações elencadas na fundamentação.`;
  }

  if (tipoDocumento === 'NOTA_TECNICA') {
    return `I – OBJETO DA NOTA TÉCNICA / COTA:\nCuida-se de manifestação técnica/jurídica preliminar acerca de ${assuntoLimpo}.\n\nII – ANÁLISE E SANEAMENTO:\n${instrucoes ? instrucoes.trim() : 'Antes da deliberação conclusiva, recomenda-se a complementação documental dos autos com a comprovação de regularidade fiscal, dotação orçamentária e assinatura da autoridade competente.'}\n\nIII – ENCAMINHAMENTO:\nRestituam-se os autos à origem para atendimento das diligências apontadas.`;
  }

  if (tipoDocumento === 'PETICAO') {
    return `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA VARA ÚNICA DA COMARCA DE RIO CLARO – RJ\n\nProcesso nº: [NÚMERO DO PROCESSO]\n\nO MUNICÍPIO DE RIO CLARO – RJ, pessoa jurídica de direito público interno, representado por sua Procuradoria-Geral (art. 75, III, CPC), vem, respeitosamente, à presença de Vossa Excelência, manifestar-se acerca de ${assuntoLimpo}, pelos fatos e fundamentos a seguir:\n\nI – SÍNTESE DOS FATOS\nTrata-se de demanda judicial envolvendo ${assuntoLimpo}.${instrucoes ? `\n\n${instrucoes.trim()}` : ''}\n\nII – DO DIREITO\nO ato municipal encontra pleno respaldo na legislação vigente e nos princípios constitucionais da Administração Pública, inexistindo ilegalidade ou lesão a direito.\n\nIII – DOS PEDIDOS\nAnte o exposto, requer o Município o integral acolhimento da presente manifestação e a intimação pessoal da Fazenda Pública nos termos do art. 183 do CPC.`;
  }

  if (tipoDocumento === 'NOTIFICACAO') {
    return `O MUNICÍPIO DE RIO CLARO – RJ, por intermédio da ${secLimpa}, vem NOTIFICAR formalmente ${destLimpo} acerca de ${assuntoLimpo}.\n\n1. DOS FATOS:\n${instrucoes ? instrucoes.trim() : 'Constatou-se pendência ou descumprimento de obrigação contratual/administrativa apurada nos autos respectivos.'}\n\n2. DO PRAZO PARA REGULARIZAÇÃO E DEFESA PRÉVIA:\nFica Vossa Senhoria notificada para, no prazo legal assinalado, sanar integralmente a irregularidade e/ou apresentar defesa prévia escrita, sob pena de aplicação das sanções cabíveis na forma da Lei nº 14.133/2021 e demais normas vigentes.`;
  }

  if (tipoDocumento === 'RECOMENDACAO') {
    return `A ${secLimpa.toUpperCase()} DE RIO CLARO – RJ, no exercício de suas atribuições de controle preventivo de legalidade;\n\nCONSIDERANDO o art. 37 da Constituição Federal e as orientações do TCE-RJ;\n\nRECOMENDA:\n\nArt. 1º Que ${destLimpo} adote as providências preventivas concernentes a ${assuntoLimpo}.${instrucoes ? `\n\nArt. 2º ${instrucoes.trim()}` : ''}\n\nArt. 3º Solicita-se ciência e comprovação do atendimento no prazo estabelecido.`;
  }

  if (tipoDocumento === 'CONTRATO') {
    return `CONTRATANTE: MUNICÍPIO DE RIO CLARO – RJ.\nCONTRATADA: ${destLimpo}.\n\nCLÁUSULA PRIMEIRA – DO OBJETO:\nO presente instrumento tem por objeto ${assuntoLimpo}, nos termos da Lei Federal nº 14.133/2021.${instrucoes ? `\n\nCLÁUSULA SEGUNDA – CONDIÇÕES ESPECÍFICAS:\n${instrucoes.trim()}` : ''}\n\nCLÁUSULA TERCEIRA – DA FISCALIZAÇÃO E FORO:\nA execução será fiscalizada nos termos do art. 117 da Lei nº 14.133/2021, elegendo-se o Foro da Comarca de Rio Claro – RJ.`;
  }

  if (tipoDocumento === 'DECISAO') {
    return `I – RELATÓRIO:\nTrata-se de expediente administrativo relativo a ${assuntoLimpo}.\n\nII – FUNDAMENTAÇÃO:\nCom base nos documentos instrutórios, manifestações técnicas e no art. 20 da LINDB, verifica-se que ${instrucoes ? instrucoes.trim() : 'encontram-se presentes os elementos necessários à deliberação motivada'}.\n\nIII – DISPOSITIVO:\nDiante do exposto, DECIDO fundamentadamente nos autos, determinando a ciência ao(à) interessado(a) e o cumprimento imediato.`;
  }

  if (tipoDocumento === 'CERTIDAO') {
    return `CERTIFICO, para os devidos fins de direito, que, compulsando os registros oficiais desta ${secLimpa} da Prefeitura Municipal de Rio Claro – RJ, consta em relação a ${assuntoLimpo} que:\n\n${instrucoes ? instrucoes.trim() : '[DESCREVER O FATO CERTIFICADO COM DATAS, PORTARIAS OU REGISTROS OFICIAIS]'}.\n\nPor ser expressão da verdade, lavra-se a presente Certidão.`;
  }

  if (tipoDocumento === 'DECLARACAO') {
    return `DECLARO, para os devidos fins legais e administrativos, no âmbito da ${secLimpa} de Rio Claro – RJ, no tocante a ${assuntoLimpo}, que:\n\n${instrucoes ? instrucoes.trim() : '[DESCREVER O FATO OU CONDIÇÃO DECLARADA]'}.`;
  }

  if (tipoDocumento === 'EMAIL') {
    return `Prezado(a) ${destLimpo},\n\nEscrevo em nome da ${secLimpa} da Prefeitura Municipal de Rio Claro – RJ, referente ao assunto "${assuntoLimpo}".\n\n${instrucoes ? `Informamos especificamente que: ${instrucoes.trim()}.\n\n` : ''}Solicitamos a gentileza de acusar o recebimento desta mensagem e adotar as providências administrativas pertinentes no âmbito de sua competência.\n\nPermanecemos à disposição para prestar quaisquer esclarecimentos complementares que se façam necessários.\n\nAtenciosamente,\n\n${signatario || 'Servidor Municipal'}${cargo ? `\n${cargo}` : ''}\n${secLimpa}\nPrefeitura Municipal de Rio Claro – RJ`;
  }

  // Padrão: MEMORANDO / demais expedientes
  return `Cumprimentando-o cordialmente, sirvo-me do presente para solicitar a Vossa Senhoria as informações e levantamentos administrativos pertinentes a ${assuntoLimpo}, em atendimento às diretrizes institucionais vigentes.${instrucoes ? `\n\nInformo especificamente que: ${instrucoes.trim()}.` : ''}\n\nAs providências visam a assegurar a máxima celeridade, conformidade legal e transparência aos atos da gestão de pessoal e atendimento desta municipalidade.`;
}

function extractTextFromInteraction(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const list = Array.isArray(interaction?.outputs)
    ? interaction.outputs
    : Array.isArray(interaction?.steps)
    ? interaction.steps
    : [];
  const parts: string[] = [];
  for (const out of list) {
    if (out && out.type === 'text' && typeof out.text === 'string' && out.text.trim()) {
      parts.push(out.text.trim());
    }
  }
  return parts.join('\n\n').trim();
}

function isTransientGeminiError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) return true;
  const msg = String(err?.message || err || '');
  return /\b(429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|try again|TIMEOUT/i.test(msg);
}

async function withPromiseTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`TIMEOUT_${label}_${ms}MS`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateTextWithGeminiInteractions(
  ai: GoogleGenAI,
  params: { input: string; systemInstruction: string; temperature?: number }
): Promise<{ texto: string; model: string }> {
  const candidates: Array<{ model: string; thinkingLevel?: 'low' | 'minimal'; timeoutMs: number; maxAttempts: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: 'low', timeoutMs: 11000, maxAttempts: 1 },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 14000, maxAttempts: 2 },
  ];

  let lastError: any = null;

  for (const candidate of candidates) {
    for (let attempt = 1; attempt <= candidate.maxAttempts; attempt++) {
      try {
        const generationConfig: Record<string, any> = {};
        if (typeof params.temperature === 'number') {
          generationConfig.temperature = params.temperature;
        }
        if (candidate.thinkingLevel) {
          generationConfig.thinking_level = candidate.thinkingLevel;
        }

        const interaction = await withPromiseTimeout(
          (ai as any).interactions.create({
            model: candidate.model,
            input: params.input,
            system_instruction: params.systemInstruction,
            generation_config: generationConfig,
            store: false,
          }),
          candidate.timeoutMs,
          candidate.model
        );

        const texto = extractTextFromInteraction(interaction);
        if (texto) {
          return { texto, model: candidate.model };
        }
        lastError = new Error(`Resposta vazia retornada pelo modelo ${candidate.model}.`);
      } catch (err: any) {
        lastError = err;
        const transient = isTransientGeminiError(err);
        console.warn(
          `[IA Redação] Falha em ${candidate.model} (tentativa ${attempt}/${candidate.maxAttempts}, transitório=${transient}):`,
          err?.message || err
        );
        if (!transient) break;
        if (attempt < candidate.maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 650 * attempt));
        }
      }
    }
  }

  throw lastError || new Error('Serviço de IA temporariamente indisponível.');
}

// Endpoint de geração e aprimoramento de redação oficial com IA
app.post('/api/ai/gerar-redacao', async (req, res) => {
  try {
    const {
      tipoDocumento = 'MEMORANDO',
      assunto = '',
      destinatario = '',
      secretaria = '',
      signatario = '',
      cargo = '',
      instrucoes = '',
      textoAtual = '',
      acao = 'NOVO_TEXTO'
    } = req.body;

    const temAlgumProvedor =
      isOllamaConfigured() || isNvidiaConfigured() || isOpenRouterConfigured() || isGeminiConfigured();

    if (!temAlgumProvedor) {
      return res.status(503).json({
        success: false,
        error: 'Serviço de IA não configurado no servidor. Seu texto atual foi preservado.'
      });
    }

    const acaoUpper = String(acao || 'NOVO_TEXTO').trim().toUpperCase();
    const tipoDocUpper = String(tipoDocumento).toUpperCase();
    const isEmailDoc = tipoDocUpper === 'EMAIL';
    const isNormativo = ['DECRETO', 'PORTARIA', 'PROJETO_LEI', 'RESOLUCAO', 'EDITAL'].includes(tipoDocUpper);
    const isJuridicoPGM = ['PARECER', 'NOTA_TECNICA', 'RECOMENDACAO', 'DECISAO', 'CONTRATO', 'NOTIFICACAO', 'CDA', 'PROCURACAO', 'CHECKLIST'].includes(tipoDocUpper);
    const isJudicial = tipoDocUpper === 'PETICAO';

    let systemInstruction = '';
    if (isEmailDoc) {
      systemInstruction = `Você é o Redator Oficial e Consultor em Comunicação Eletrônica da Prefeitura Municipal de Rio Claro – Estado do Rio de Janeiro.
Sua missão é redigir ou aprimorar E-MAILS INSTITUCIONAIS administrativos que serão enviados para servidores, secretarias, órgãos externos ou fornecedores.
REGRAS OBRIGATÓRIAS PARA E-MAIL:
1. Comece com vocativo formal adequado (ex: 'Prezado(a) [Destinatário]', 'Senhor(a) Secretário(a)', etc.).
2. Escreva texto claro, direto, cortês e objetivo, obedecendo FIELMENTE à finalidade informada pelo servidor (ex.: encaminhamento, ciência, solicitação, resposta ou aviso — nunca invente pedidos que não foram feitos).
3. Conclua com 'Atenciosamente' e a assinatura institucional com o nome, cargo, secretaria e 'Prefeitura Municipal de Rio Claro – RJ'.
4. Retorne o texto completo do e-mail pronto para cópia ou envio.
5. Caso o texto contenha marcadores de privacidade como [CPF_MASCARADO_1] ou [EMAIL_MASCARADO_1], preserve-os exatamente como estão.`;
    } else if (isJudicial) {
      systemInstruction = `Você é Procurador Municipal da Procuradoria-Geral do Município (PGM) de Rio Claro – Estado do Rio de Janeiro.
Sua missão é redigir PEÇAS JUDICIAIS da Fazenda Pública Municipal (Contestação, Informações em Mandado de Segurança, Manifestação, Contrarrazões, Cumprimento de Sentença ou Petição Intercorrente) com rigor processual civil (CPC/2015, Lei 12.016/2009, Decreto 20.910/1932, Lei 6.830/1980).
DIRETRIZES OBRIGATÓRIAS:
1. Estruture formalmente com: Endereçamento ao MM. Juízo, espaço para Processo nº e partes, qualificação do Município de Rio Claro – RJ representado pela PGM (art. 75, III, CPC), I – SÍNTESE DOS FATOS, II – PRELIMINARES (quando cabíveis), III – DO MÉRITO E FUNDAMENTAÇÃO JURÍDICA, IV – DOS PEDIDOS (incluindo intimação pessoal da Fazenda Pública — art. 183 do CPC).
2. Linguagem forense técnica, clara, objetiva e sem invencionices jurisprudenciais inexistentes.
3. Preserve marcadores de privacidade como [CPF_MASCARADO_1] ou [EMAIL_MASCARADO_1] exatamente como estão.`;
    } else if (isJuridicoPGM) {
      systemInstruction = `Você é Procurador Municipal e Consultor Jurídico da Procuradoria-Geral do Município (PGM) de Rio Claro – Estado do Rio de Janeiro.
Sua missão é redigir ${tipoDocUpper} com rigor técnico-jurídico conforme a Constituição Federal, Lei Orgânica Municipal, Lei nº 14.133/2021, LINDB (Decreto-Lei nº 4.657/1942), LRF (LC 101/2000), CTN e Lei nº 6.830/1980.
DIRETRIZES ESPECÍFICAS:
- PARECER: Estruture obrigatoriamente com EMENTA (em caixa alta), I – RELATÓRIO, II – FUNDAMENTAÇÃO JURÍDICA (ressalvando análise estritamente jurídica) e III – CONCLUSÃO (com condicionantes objetivas).
- NOTA_TECNICA: Estruture em I – OBJETO, II – ANÁLISE/PENDÊNCIAS DE SANEAMENTO e III – ENCAMINHAMENTO objetivo.
- CONTRATO: Estruture em Qualificação das Partes e CLÁUSULAS numeradas (Objeto, Valor/Dotação, Vigência, Obrigações, Fiscalização art. 117, Sanções arts. 155-156, Foro de Rio Claro – RJ).
- NOTIFICACAO: Estruture em 1. DOS FATOS, 2. DA FUNDAMENTAÇÃO LEGAL e 3. DA PROVIDÊNCIA E PRAZO PARA DEFESA PRÉVIA.
- RECOMENDACAO: Estruture com CONSIDERANDOS e artigos/itens recomendados com prazo de atendimento.
- DECISAO: Estruture em I – RELATÓRIO, II – FUNDAMENTAÇÃO (art. 20 LINDB) e III – DISPOSITIVO.
- CDA / PROCURACAO / CHECKLIST: Observe estritamente os requisitos legais formais de cada instrumento.
- NÃO adicione cabeçalho de brasão ou linha de assinatura (já constam no timbrado oficial). Preserve marcadores de privacidade como [CPF_MASCARADO_1].`;
    } else if (isNormativo) {
      systemInstruction = `Você é o Consultor Jurídico e Redator Legislativo Oficial da Prefeitura Municipal de Rio Claro – Estado do Rio de Janeiro.
Sua missão é redigir atos normativos municipais (${tipoDocUpper}) com estrito rigor formal, em conformidade com a Lei Complementar Federal nº 95/1998, a Lei Orgânica Municipal de Rio Claro e o Manual de Redação da Presidência da República.

DIRETRIZES FUNDAMENTAIS PARA ${tipoDocUpper}:
1. ESTRUTURA ARTICULADA LEGISLATIVA:
   - DECRETO / PROJETO_LEI: Preâmbulo solene, Considerandos (no Decreto) ou Justificativa/Mensagem à Câmara (no Projeto de Lei), fórmula imperativa ("DECRETA:" ou "sanciono a seguinte Lei:"), Artigos ("Art. 1º" a "Art. 9º"; "Art. 10." em diante), Parágrafos, Incisos romanos, Alíneas e cláusula de vigência.
   - PORTARIA / RESOLUCAO: Preâmbulo de competência, "RESOLVE:", artigos ordenadores e cláusula de vigência.
   - EDITAL: Preâmbulo de publicidade ("TORNA PÚBLICO"), itens numerados com objeto, requisitos, prazos e disposições finais.
2. ESTILO:
   - Impessoalidade, concisão, precisão vocabular e solenidade técnica.
   - Retorne o texto articulado pronto para ser inserido no documento oficial timbrado.
   - Caso o texto contenha marcadores de privacidade como [CPF_MASCARADO_1] ou [EMAIL_MASCARADO_1], preserve-os exatamente como estão.`;
    } else {
      systemInstruction = `Você é o Redator Oficial da Prefeitura Municipal de Rio Claro – Estado do Rio de Janeiro.
Sua missão é redigir ou aprimorar o corpo de textos oficiais (${tipoDocUpper}) segundo o Manual de Redação da Presidência da República (3ª edição).
REGRAS OBRIGATÓRIAS:
1. Fidelidade estrita ao pedido do servidor: respeite exatamente a ação solicitada (ex.: se o servidor pediu para ENCAMINHAR documento para ciência e envio a outro setor, redija um encaminhamento direto — NUNCA transforme em "solicitação de informações e levantamentos administrativos" nem acrescente clichês genéricos ou fatos inventados).
2. Impessoalidade, concisão, clareza e padrão culto formal da língua portuguesa. Evite prolixidade e expressões vazias ("sirvo-me do presente", "máxima celeridade e transparência", "informo especificamente que").
3. Mantenha integralmente números de portarias, leis, processos, meses, nomes de comissões, setores e prazos informados pelo servidor.
4. NÃO adicione brasão, logotipo, cabeçalho de secretaria ou município (já existem no papel timbrado).
5. NÃO adicione local e data (ex: 'Rio Claro-RJ, ...').
6. NÃO adicione saudações/vocativos como 'Prezado(a)', 'Senhor Secretário' ou 'À Secretaria...' (já existem em campo próprio).
7. NÃO adicione fecho como 'Atenciosamente', 'Respeitosamente' ou assinaturas finais (já existem em campo próprio).
8. Retorne EXCLUSIVAMENTE os parágrafos do corpo do texto oficial (em geral 1 a 3 parágrafos bem articulados conforme a complexidade do pedido), prontos para inserção direta no editor, sem comentários meta nem aspas em volta.
9. Se for Certidão, Declaração, Ata ou Relatório Técnico, use a estrutura própria do gênero (ex: "CERTIFICO...", "DECLARO...", pauta/deliberações ou I-Objeto/II-Análise/III-Conclusão).
10. Caso o texto contenha marcadores de privacidade como [CPF_MASCARADO_1] ou [EMAIL_MASCARADO_1], preserve-os exatamente como estão.`;
    }

    const assuntoSafe = String(assunto || '').trim().slice(0, 500);
    const destSafe = String(destinatario || '').trim().slice(0, 300);
    const secSafe = String(secretaria || '').trim().slice(0, 200);
    const signSafe = String(signatario || '').trim().slice(0, 200);
    const cargoSafe = String(cargo || '').trim().slice(0, 200);
    const instrucoesSafe = String(instrucoes || '').trim().slice(0, 4000);
    // Só envia textoAtual quando a ação é de transformação sobre o texto existente (evita contaminar NOVO_TEXTO com texto-modelo antigo do editor)
    const usarTextoAtual = acaoUpper === 'APRIMORAR' || acaoUpper === 'RESUMIR' || acaoUpper === 'FORMALIZAR';
    const textoAtualSafe = usarTextoAtual ? String(textoAtual || '').trim().slice(0, 25000) : '';

    if (acaoUpper === 'NOVO_TEXTO' && !instrucoesSafe && !assuntoSafe) {
      return res.status(400).json({
        success: false,
        error: 'Informe o assunto ou descreva o que deseja redigir antes de acionar a IA.'
      });
    }

    if (usarTextoAtual && !textoAtualSafe) {
      return res.status(400).json({
        success: false,
        error: 'Não há texto no editor para aprimorar, formalizar ou resumir.'
      });
    }

    let promptUser = `TIPO DE DOCUMENTO: ${tipoDocumento}
SECRETARIA / ÓRGÃO EXPEDIDOR: ${secSafe || 'Secretaria Municipal de Administração (SMA)'}
DESTINATÁRIO: ${destSafe || 'Não informado'}
ASSUNTO / EMENTA: ${assuntoSafe || 'Conforme instruções abaixo'}
SIGNATÁRIO: ${signSafe || 'Servidor Municipal'}${cargoSafe ? ` - ${cargoSafe}` : ''}
AÇÃO SOLICITADA: ${acaoUpper}
`;

    if (instrucoesSafe) {
      promptUser += `\nINSTRUÇÕES OU PONTOS PRINCIPAIS DO SERVIDOR:\n"""\n${instrucoesSafe}\n"""\n`;
    }

    if (textoAtualSafe) {
      promptUser += `\nTEXTO ATUAL PARA APRIMORAR / MODIFICAR:\n"""\n${textoAtualSafe}\n"""\n`;
    }

    if (acaoUpper === 'APRIMORAR') {
      promptUser += `\nObjetivo: Reescreva o texto atual tornando-o mais formal, claro, direto e coeso segundo o Manual de Redação Oficial, preservando integralmente o sentido original e todos os dados citados.`;
    } else if (acaoUpper === 'RESUMIR') {
      promptUser += `\nObjetivo: Sintetize o texto atual em 1 ou 2 parágrafos objetivos mantendo todos os elementos essenciais, números e encaminhamentos.`;
    } else if (acaoUpper === 'FORMALIZAR') {
      promptUser += `\nObjetivo: Ajuste termos informais ou coloquiais do texto atual para o padrão culto administrativo municipal, preservando exatamente o propósito do texto.`;
    } else {
      promptUser += `\nObjetivo: Redija do zero o corpo oficial do ${tipoDocumento} atendendo com fidelidade estrita às instruções do servidor acima, de forma clara, polida, natural e objetiva.`;
    }

    // Higienização proativa LGPD (PII Masking) antes de enviar a qualquer provedor externo
    const piiGuard = maskPIIReversible(promptUser);

    // Roteador Multi-Provedor Custo Zero (Ollama Local -> NVIDIA NIM -> OpenRouter Free -> Gemini Fallback)
    const routed = await routeTextCompletion({
      task: `redacao:${tipoDocUpper}:${acaoUpper}`,
      prompt: piiGuard.masked,
      systemInstruction,
      temperature: 0.35,
      maxTokens: 2048,
    });

    if (routed.success && routed.text) {
      const textoFinal = piiGuard.restore(routed.text.trim());
      return res.json({
        success: true,
        texto: textoFinal,
        fonte: routed.modelId || 'ia-roteada',
        provedor: routed.provider,
        modeloNome: routed.displayName,
        custoZero: routed.custoZero,
        latenciaMs: routed.latencyMs,
        failoverUsed: routed.failoverUsed,
        piiProtegido: piiGuard.maskedCount > 0,
      });
    }

    return res.status(routed.statusCode || 503).json({
      success: false,
      error:
        routed.error ||
        'Serviço de IA temporariamente indisponível. Seu texto atual foi preservado — tente novamente em alguns segundos.',
    });
  } catch (error: any) {
    console.error('Erro na chamada do Motor de IA:', error);
    const transient = isTransientGeminiError(error);
    return res.status(transient ? 503 : 502).json({
      success: false,
      error: transient
        ? 'O serviço de IA está momentaneamente sobrecarregado. Seu texto atual foi preservado — aguarde alguns segundos e tente novamente.'
        : 'Não foi possível gerar o texto pela IA no momento. Seu texto atual foi preservado — tente novamente em instantes.',
    });
  }
});

// Endpoint de Corretor Ortográfico/Gramatical e Sugestão Contextual em Tempo Real (Gemini 4 Hydrogen + LGPD)
app.post('/api/ai/corretor-contexto', async (req, res) => {
  const modo = req.body?.modo === 'completar' ? 'completar' : 'revisar';
  const texto = String(req.body?.texto || '').slice(0, 24000);
  const trechoAntesCursor = String(req.body?.trechoAntesCursor || '').slice(-1800);
  const tipoDocumento = String(req.body?.tipoDocumento || 'Ofício').trim().slice(0, 80);
  const assunto = String(req.body?.assunto || '').trim().slice(0, 200);

  if (modo === 'revisar' && !texto.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Digite algum texto no documento antes de solicitar a revisão por IA.',
    });
  }

  const ai = createGeminiClient();
  if (!ai) {
    return res.status(503).json({
      success: false,
      error: 'Chave da API Gemini não configurada no servidor. O corretor e as sugestões locais continuam ativos.',
    });
  }

  try {
    if (modo === 'revisar') {
      const piiGuard = maskPIIReversible(texto);
      const systemInstruction =
        'Você é um revisor especializado em Redação Oficial da Administração Pública Brasileira (Manual de Redação da Presidência da República e norma culta do português do Brasil). ' +
        'Analise o texto e identifique erros reais e objetivos de ortografia, acentuação, crase, concordância verbal/nominal, regência, pontuação e inadequações graves de redação oficial (ex.: coloquialismos ou vícios de linguagem). ' +
        'Regras obrigatórias: ' +
        '1) Preserve intactos marcadores técnicos como {{p:...}}, [CAMPOS_ENTRE_COLCHETES], **negrito**, __sublinhado__, e tokens [CPF_MASCARADO_X]. ' +
        '2) Em "original", copie o trecho EXATO e curto (de 1 a 6 palavras) tal como aparece no texto, suficiente para substituição inequívoca. ' +
        '3) Em "sugestao", forneça a forma corrigida exata. Não inclua itens onde "original" e "sugestao" sejam iguais. ' +
        '4) Não faça reescritas estilísticas desnecessárias; foque em correções concretas (máximo 12 itens). Se o texto estiver correto, retorne lista vazia.';

      const userPrompt = `Tipo de documento: ${tipoDocumento}${assunto ? `\nAssunto: ${assunto}` : ''}\n\nTexto para revisão:\n"""\n${piiGuard.masked}\n"""`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              correcoes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    original: { type: Type.STRING },
                    sugestao: { type: Type.STRING },
                    tipo: { type: Type.STRING },
                    explicacao: { type: Type.STRING },
                  },
                  required: ['original', 'sugestao', 'tipo', 'explicacao'],
                },
              },
            },
            required: ['correcoes'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{"correcoes":[]}');
      const rawItems = Array.isArray(parsed?.correcoes) ? parsed.correcoes : [];
      const seen = new Set<string>();
      const correcoes = rawItems
        .map((item: any) => {
          const original = piiGuard.restore(String(item?.original || '').trim());
          const sugestao = piiGuard.restore(String(item?.sugestao || '').trim());
          const explicacao = piiGuard.restore(String(item?.explicacao || '').trim()).slice(0, 180);
          const rawTipo = String(item?.tipo || '').toLowerCase();
          const tipo =
            rawTipo.includes('ortograf') || rawTipo.includes('acentu')
              ? 'ortografia'
              : rawTipo.includes('pontua')
                ? 'pontuacao'
                : rawTipo.includes('oficial') || rawTipo.includes('estilo')
                  ? 'oficial'
                  : 'gramatica';
          return { original, sugestao, tipo, explicacao };
        })
        .filter((c: { original: string; sugestao: string }) => {
          if (!c.original || !c.sugestao || c.original === c.sugestao) return false;
          if (!texto.includes(c.original)) return false;
          const key = `${c.original}=>${c.sugestao}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, 12);

      return res.json({
        success: true,
        modo: 'revisar',
        correcoes,
        fonte: 'gemini-4-hydrogen',
        piiProtegido: piiGuard.maskedCount > 0,
      });
    }

    // modo === 'completar'
    const contextoBase = (trechoAntesCursor || texto.slice(-1200)).trim();
    const piiGuard = maskPIIReversible(contextoBase);
    const systemInstruction =
      'Você é um assistente de autocompletar contextual especializado em Redação Oficial da Administração Pública Municipal Brasileira. ' +
      'Com base no tipo de documento, assunto e trecho imediatamente anterior ao cursor, sugira EXATAMENTE 3 continuações curtas, naturais e imediatamente inseríveis após o texto atual (entre 3 e 14 palavras cada). ' +
      'Regras obrigatórias: ' +
      '1) NÃO repita as palavras que já terminam o trecho anterior; forneça apenas a continuação direta que complementa a frase. ' +
      '2) Se o trecho terminar no meio de uma palavra, complete a partir do restante da frase de forma natural sem repetir o prefixo já digitado. ' +
      '3) Use linguagem formal, impessoal, clara e objetiva (Manual de Redação Oficial). ' +
      '4) Cada item deve ter "texto" (a continuação pronta para inserção) e "detalhe" (etiqueta curta de 2 a 4 palavras explicando o propósito, ex.: "Encaminhamento formal", "Fundamentação legal", "Solicitação de prazo").';

    const userPrompt =
      `Tipo de documento: ${tipoDocumento}` +
      `${assunto ? `\nAssunto: ${assunto}` : ''}` +
      `\n\nTrecho imediatamente anterior ao cursor:\n"""\n${piiGuard.masked || '(início do documento)'}\n"""`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userPrompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sugestoes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  texto: { type: Type.STRING },
                  detalhe: { type: Type.STRING },
                },
                required: ['texto', 'detalhe'],
              },
            },
          },
          required: ['sugestoes'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{"sugestoes":[]}');
    const rawSugestoes = Array.isArray(parsed?.sugestoes) ? parsed.sugestoes : [];
    const seen = new Set<string>();
    const sugestoes = rawSugestoes
      .map((item: any) => ({
        texto: piiGuard.restore(String(item?.texto || '').trim()).slice(0, 200),
        detalhe: String(item?.detalhe || 'Sugestão IA').trim().slice(0, 48),
      }))
      .filter((s: { texto: string }) => {
        if (!s.texto) return false;
        const k = s.texto.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 4);

    return res.json({
      success: true,
      modo: 'completar',
      sugestoes,
      fonte: 'gemini-4-hydrogen',
      piiProtegido: piiGuard.maskedCount > 0,
    });
  } catch (error: any) {
    console.error('Erro em /api/ai/corretor-contexto:', error);
    const status = Number(error?.status) || 500;
    const msg =
      status === 429
        ? 'Limite temporário de requisições da IA atingido. Aguarde alguns segundos e tente novamente.'
        : status === 403
          ? 'Acesso à API Gemini negado ou chave inválida. Verifique a configuração do servidor.'
          : 'Não foi possível concluir a análise pela IA no momento. O corretor local permanece disponível.';
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      success: false,
      error: msg,
    });
  }
});

// Cache LRU curto por assinatura do documento + profundidade + modelo principal (evita rechamar IA sem alterações)
const AUDIT_CACHE_MAX = 60;
const AUDIT_CACHE_TTL_MS = 20 * 60 * 1000;
const auditDocCache = new Map<string, { expiresAt: number; payload: any }>();

function getAuditCacheEntry(key: string): any | null {
  const hit = auditDocCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    auditDocCache.delete(key);
    return null;
  }
  // Move para o fim (LRU)
  auditDocCache.delete(key);
  auditDocCache.set(key, hit);
  return hit.payload;
}

function setAuditCacheEntry(key: string, payload: any): void {
  if (auditDocCache.has(key)) auditDocCache.delete(key);
  auditDocCache.set(key, { expiresAt: Date.now() + AUDIT_CACHE_TTL_MS, payload });
  if (auditDocCache.size > AUDIT_CACHE_MAX) {
    const oldestKey = auditDocCache.keys().next().value;
    if (oldestKey) auditDocCache.delete(oldestKey);
  }
}

// Etapa 05 — Conferência da IA: Auditoria Completa do Documento Oficial (Ortografia, Redação, Coerência, Cabeçalho, Fecho, Assinatura & LGPD)
app.post('/api/ai/auditar-documento', async (req, res) => {
  const tStart = Date.now();
  const doc = req.body || {};
  const tipoDocumento = String(doc.tipoDocumento || 'OFICIO').trim().slice(0, 60);
  const tipoUpper = tipoDocumento.toUpperCase();
  const tipoLabel = String(doc.tipoLabel || tipoDocumento).trim().slice(0, 80);
  const numero = String(doc.numero || '').trim().slice(0, 80);
  const data = String(doc.data || '').trim().slice(0, 120);
  const secretaria = String(doc.secretaria || '').trim().slice(0, 180);
  const departamento = String(doc.departamento || '').trim().slice(0, 180);
  const destinatario = String(doc.destinatario || '').trim().slice(0, 600);
  const totalDestinatarios = Math.max(0, Number(doc.totalDestinatarios || 0));
  const assunto = String(doc.assunto || '').trim().slice(0, 300);
  const referenciaDoc = String(doc.referenciaDoc || '').trim().slice(0, 200);
  const vocativo = String(doc.vocativo || '').trim().slice(0, 160);
  const textoOriginalFull = String(doc.texto || '');
  const MAX_AUDIT_CHARS = 26000;
  let textoTruncadoInfo = '';
  let textoBruto = textoOriginalFull;
  if (textoOriginalFull.length > MAX_AUDIT_CHARS) {
    const sliceRaw = textoOriginalFull.slice(0, MAX_AUDIT_CHARS);
    const lastBreak = Math.max(sliceRaw.lastIndexOf('\n\n'), sliceRaw.lastIndexOf('\n'));
    textoBruto = lastBreak > MAX_AUDIT_CHARS * 0.75 ? sliceRaw.slice(0, lastBreak) : sliceRaw;
    textoTruncadoInfo = `\n[NOTA: documento extenso (${textoOriginalFull.length} caracteres); trecho final omitido apenas por limite técnico — NÃO apontar o encerramento do trecho como texto incompleto]`;
  }
  const fecho = String(doc.fecho || '').trim().slice(0, 160);
  const modoAssinatura = String(doc.modoAssinatura || 'INDIVIDUAL').trim().slice(0, 60);
  const signatario = String(doc.signatario || '').trim().slice(0, 160);
  const cargo = String(doc.cargo || '').trim().slice(0, 180);
  const matricula = String(doc.matricula || '').trim().slice(0, 40);
  const signatario2 = String(doc.signatario2 || '').trim().slice(0, 160);
  const cargo2 = String(doc.cargo2 || '').trim().slice(0, 180);
  const membrosComissaoCount = Math.max(0, Number(doc.membrosComissaoCount || 0));
  const membrosComissaoPreenchidos = Math.max(0, Number(doc.membrosComissaoPreenchidos || 0));
  const membrosComissaoResumo = String(doc.membrosComissaoResumo || '').trim().slice(0, 600);
  const modoSeiAtivo = Boolean(doc.modoSeiAtivo);
  const processoSei = String(doc.processoSei || '').trim().slice(0, 80);
  const profundidade: 'rapida' | 'aprofundada' =
    doc.profundidade === 'aprofundada' ? 'aprofundada' : 'rapida';
  const forcarNova = Boolean(doc.forcarNova);
  const achadosLocaisResumo: string[] = Array.isArray(doc.achadosLocaisResumo)
    ? doc.achadosLocaisResumo
        .map((s: any) => String(s || '').trim().slice(0, 90))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  // Remove sintaxe interna do editor ({{p:...}}, **, __, ~~, ==, ^^, ,, e divisórias de tabela) para que a IA leia o texto limpo impresso na folha A4
  const stripEditorMarkup = (raw: string): string =>
    String(raw || '')
      .replace(/\{\{p:[^}]*\}\}/g, '')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/__([^_\n]+)__/g, '$1')
      .replace(/~~([^~\n]+)~~/g, '$1')
      .replace(/==([^=\n]+)==/g, '$1')
      .replace(/\^\^([^\^\n]+)\^\^/g, '$1')
      .replace(/,,([^,\n]+),,/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/gm, '')
      .replace(/\r\n/g, '\n')
      .trim();

  const textoLimpo = stripEditorMarkup(textoBruto);

  if (!textoLimpo && !assunto && !destinatario) {
    return res.status(400).json({
      success: false,
      error: 'Preencha ao menos parte do documento antes de executar a Conferência da IA.',
    });
  }

  const paragrafosCorpo = textoLimpo
    ? textoLimpo
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  const corpoNumerado =
    paragrafosCorpo.length > 0
      ? paragrafosCorpo.map((p, i) => `[P${i + 1}] ${p}`).join('\n')
      : '(vazio)';

  const ehAtoNormativoOuSolene = [
    'DECRETO',
    'PORTARIA',
    'PROJETO_LEI',
    'RESOLUCAO',
    'INSTRUCAO_NORMATIVA',
    'EDITAL',
    'ATA',
    'CERTIDAO',
    'DECLARACAO',
    'TERMO',
    'CONTRATO',
  ].includes(tipoUpper);

  const regrasEspecie = ehAtoNormativoOuSolene
    ? `NOTA SOBRE A ESPÉCIE (${tipoLabel}): Este é um ato solene/normativo/certificatório — NÃO exige destinatário nem vocativo de correspondência, e seu fecho costuma ser solene (ex.: "Registre-se, publique-se e cumpra-se.").`
    : tipoUpper === 'MEMORANDO'
      ? `NOTA SOBRE A ESPÉCIE (MEMORANDO): Comunicação INTERNA entre setores da Prefeitura de Rio Claro – RJ. O fecho padrão entre setores/secretarias é "Atenciosamente," (use "Respeitosamente," apenas quando dirigido diretamente ao Prefeito).`
      : tipoUpper === 'DESPACHO'
        ? `NOTA SOBRE A ESPÉCIE (DESPACHO): Decisão ou encaminhamento em processo administrativo. Pode ser conciso e direto.`
        : `NOTA SOBRE A ESPÉCIE (${tipoLabel}): Correspondência oficial. Use "Respeitosamente," apenas para autoridades superiores (Prefeito, Juízes, Promotores, Presidente da Câmara, Governador, Ministros); para Secretários, Diretores, Chefes, Empresas ou pares, "Atenciosamente," é o correto pelo MRPR.`;

  const ehAssinaturaComissao =
    (modoAssinatura !== 'INDIVIDUAL' && modoAssinatura !== 'DUPLA_REFERENDO') ||
    Boolean(membrosComissaoResumo);

  const assinaturaLinha = ehAssinaturaComissao
    ? `ASSINATURA COLETIVA (${modoAssinatura} — ${membrosComissaoPreenchidos}/${membrosComissaoCount || membrosComissaoPreenchidos} membros): ${
        membrosComissaoResumo ||
        (signatario ? `${signatario}${cargo ? ` — ${cargo}` : ''}` : '(em branco)')
      }`
    : `ASSINATURA (${modoAssinatura}): ${signatario || '(em branco)'}${cargo ? ` — ${cargo}` : ''}${matricula ? ` (Mat. ${matricula})` : ''}${signatario2 ? ` | 2º Signatário: ${signatario2}${cargo2 ? ` — ${cargo2}` : ''}` : ''}`;

  const destinatarioRotulo =
    totalDestinatarios > 1 ? `DESTINATÁRIO(S) (${totalDestinatarios})` : 'DESTINATÁRIO(S)';

  const documentoEstruturado = [
    `ESPÉCIE DOCUMENTAL: ${tipoLabel} (${tipoUpper})`,
    regrasEspecie,
    `NÚMERO: ${numero || 'A ser gerado automaticamente no momento da emissão (NÃO apontar como erro)'}`,
    `LOCAL E DATA: ${data || '(em branco)'}`,
    `ÓRGÃO EMISSOR: Prefeitura Municipal de Rio Claro – RJ — ${secretaria || '(não informada)'}${departamento ? ` / ${departamento}` : ''}`,
    `${destinatarioRotulo}: ${destinatario || (ehAtoNormativoOuSolene ? '(não aplicável a esta espécie)' : '(em branco)')}`,
    `ASSUNTO / EMENTA: ${assunto || '(em branco)'}`,
    referenciaDoc ? `REFERÊNCIA / PROCESSO: ${referenciaDoc}` : '',
    modoSeiAtivo || processoSei
      ? `MODO SEI-RJ: ${modoSeiAtivo ? 'ATIVO' : 'INATIVO'} | PROCESSO SEI: ${processoSei || '(ainda não vinculado)'}`
      : '',
    `VOCATIVO: ${vocativo || (ehAtoNormativoOuSolene ? '(não aplicável a esta espécie)' : '(em branco)')}`,
    `--- CORPO DO TEXTO (parágrafos numerados apenas para sua referência; NÃO inclua [P1], [P2] no trechoOriginal) ---\n${corpoNumerado}${textoTruncadoInfo}\n--- FIM DO CORPO ---`,
    `FECHO OFICIAL: ${fecho || '(em branco)'}`,
    assinaturaLinha,
  ]
    .filter(Boolean)
    .join('\n');

  const piiGuard = maskPIIReversible(documentoEstruturado);
  const maxApontamentos = profundidade === 'aprofundada' ? 10 : 6;

  // Verifica cache por assinatura exata do conteúdo + profundidade + modelo principal
  const routerSnapshotMini = getAiRouterSnapshot();
  const cacheKey = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        doc: documentoEstruturado,
        profundidade,
        locais: achadosLocaisResumo,
        preferred: routerSnapshotMini.config.preferredModelKey || 'AUTO',
        policy: routerSnapshotMini.config.policy,
      })
    )
    .digest('hex');

  if (!forcarNova) {
    const cached = getAuditCacheEntry(cacheKey);
    if (cached) {
      return res.json({
        ...cached,
        cacheHit: true,
        latencyMs: Math.max(1, Date.now() - tStart),
      });
    }
  }

  const notaJaDetectados =
    achadosLocaisResumo.length > 0
      ? `\nJÁ DETECTADO PELO MOTOR LOCAL (NÃO REPETIR): ${achadosLocaisResumo.join(' | ')}. Foque em ortografia/gramática real, coerência jurídica-administrativa, clareza do pedido e tom oficial.`
      : '';

  const instrucaoProfundidade =
    profundidade === 'aprofundada'
      ? `MODO APROFUNDADO: faça análise rigorosa de ortografia, crase, concordância, coesão, coerência administrativa/jurídica, clareza do pedido/prazos e adequação ao MRPR. Retorne de 0 a ${maxApontamentos} apontamentos de alta precisão.`
      : `MODO RÁPIDO E CIRÚRGICO: aponte APENAS erros reais (ortografia/gramática/concordância/crase) e falhas relevantes de clareza ou coerência do pedido. Se o documento estiver bom, aprove-o com 0 a 2 sugestões realmente valiosas. Máximo de ${maxApontamentos} apontamentos.`;

  const systemInstruction = `Você é o Auditor-Chefe de Redação Oficial da Prefeitura Municipal de Rio Claro – RJ (MRPR, Português culto, Direito Administrativo e LGPD).
${instrucaoProfundidade}${notaJaDetectados}

REGRAS ESTRITAS:
1. Compreenda emissor, destinatário, assunto e pedido antes de apontar qualquer item.
2. Categorias: "ortografia" | "redacao" | "coerencia" | "cabecalho" | "assinatura" | "conformidade".
3. Seções: "cabecalho" | "destinatario" | "assunto" | "vocativo" | "corpo" | "fecho" | "assinatura" (use "corpo" SOMENTE para trechos literais do CORPO DO TEXTO).
4. PROIBIDO: reclamar de número "A ser gerado automaticamente", tokens *_MASCARADO_* ou [P1]/[P2]; inventar fatos/datas/leis; usar 1 palavra isolada comum ("a","de","em","o","que") em "trechoOriginal"; colocar instruções ("Substitua por...","Corrija para...") em "sugestaoCorrecao".
5. "trechoOriginal": cópia LITERAL de 3 a 10 palavras da seção exata (sem [P1]). "sugestaoCorrecao": APENAS o texto pronto substituto (ou "" se exigir edição manual).

RESPONDA APENAS COM JSON PURO (sem markdown):
{"veredito":"APROVADO"|"AJUSTES_RECOMENDADOS"|"REVISAO_NECESSARIA","resumoExecutivo":"1 a 2 frases objetivas demonstrando compreensão do documento.","pontosFortes":["até 3 pontos fortes reais"],"apontamentos":[{"secao":"corpo","categoria":"ortografia","severidade":"erro"|"atencao"|"sugestao","titulo":"até 55 chars","trechoOriginal":"3 a 10 palavras literais","sugestaoCorrecao":"texto pronto substituto ou vazio","explicacao":"1 frase clara e contextualizada"}]}`;

  const extractJsonObject = (raw: string): any | null => {
    const cleaned = String(raw || '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parseCandidate = (s: string): any | null => {
      try {
        const obj = JSON.parse(s);
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
      } catch {
        return null;
      }
    };
    const direct = parseCandidate(cleaned);
    if (direct) return direct;

    const start = cleaned.indexOf('{');
    if (start === -1) return null;
    const end = cleaned.lastIndexOf('}');
    if (end > start) {
      const sliced = parseCandidate(cleaned.slice(start, end + 1));
      if (sliced) return sliced;
    }

    // Recuperação de JSON truncado no meio do array "apontamentos" (ex.: resposta longa que bateu no limite de tokens)
    const partial = cleaned.slice(start);
    const apIdx = partial.indexOf('"apontamentos"');
    if (apIdx !== -1) {
      const arrStart = partial.indexOf('[', apIdx);
      if (arrStart !== -1) {
        let lastValidObjEnd = -1;
        let depth = 0;
        let inStr = false;
        let escaped = false;
        for (let i = arrStart + 1; i < partial.length; i++) {
          const ch = partial[i];
          if (inStr) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') inStr = false;
            continue;
          }
          if (ch === '"') inStr = true;
          else if (ch === '{') depth += 1;
          else if (ch === '}') {
            depth -= 1;
            if (depth === 0) lastValidObjEnd = i;
          }
        }
        if (lastValidObjEnd > arrStart) {
          const repaired = `${partial.slice(0, lastValidObjEnd + 1)}]}`;
          const salvaged = parseCandidate(repaired);
          if (salvaged) return salvaged;
        } else {
          const emptyArrRepaired = `${partial.slice(0, arrStart + 1)}]}`;
          const salvaged = parseCandidate(emptyArrRepaired);
          if (salvaged) return salvaged;
        }
      }
    }
    return null;
  };

  // Normalização para validação de ancoragem real (garante que o trecho citado pela IA REALMENTE existe no documento)
  const normalizeForMatch = (s: string): string =>
    String(s || '')
      .toLowerCase()
      .replace(/[“”"]/g, '"')
      .replace(/[‘’']/g, "'")
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();

  const escapeRegexLocal = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const findLiteralSnippetInText = (haystack: string, needle: string): string | null => {
    const cleanNeedle = String(needle || '')
      .replace(/^\[P\d+\]\s*/i, '')
      .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/__([^_\n]+)__/g, '$1')
      .trim();
    if (!cleanNeedle || cleanNeedle.length < 2 || !haystack) return null;

    const exactIdx = haystack.indexOf(cleanNeedle);
    if (exactIdx !== -1) {
      return haystack.slice(exactIdx, exactIdx + cleanNeedle.length);
    }

    // Match flexível de espaços, aspas e travessões preservando o trecho EXATO do haystack
    const tokens = cleanNeedle.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return null;

    const pattern = tokens
      .map((tok) =>
        escapeRegexLocal(tok)
          .replace(/[-–—]/g, '[-–—]')
          .replace(/["“”]/g, '["“”]')
          .replace(/['‘’]/g, "['‘’]")
      )
      .join('\\s+');

    const firstCharAlnum = /[A-Za-zÀ-ÿ0-9]/.test(cleanNeedle[0]);
    const lastCharAlnum = /[A-Za-zÀ-ÿ0-9]/.test(cleanNeedle[cleanNeedle.length - 1]);
    const boundedPattern =
      (firstCharAlnum ? '(?<![A-Za-zÀ-ÿ0-9])' : '') +
      pattern +
      (lastCharAlnum ? '(?![A-Za-zÀ-ÿ0-9])' : '');

    try {
      const rx = new RegExp(boundedPattern, 'i');
      const m = rx.exec(haystack);
      if (m && m[0]) return m[0];
    } catch {
      // Fallback sem lookbehind se necessário
      const rxSimple = new RegExp(pattern, 'i');
      const m = rxSimple.exec(haystack);
      if (m && m[0]) return m[0];
    }

    return null;
  };

  const AMBIGUOUS_SINGLE_WORDS = new Set([
    'a', 'à', 'o', 'e', 'é', 'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
    'um', 'uma', 'uns', 'umas', 'por', 'com', 'sem', 'sob', 'para', 'que', 'se', 'ao', 'aos',
    'às', 'os', 'as', 'ou', 'mas', 'nem', 'seu', 'sua', 'este', 'esta', 'esse', 'essa', 'isto',
  ]);

  const META_INSTRUCTION_SUGGESTION_RX =
    /^(?:substituir|substitua|corrigir|corrija|alterar|altere|inserir|insira|informar|informe|preencher|preencha|adicionar|adicione|verificar|verifique|remover|remova|revisar|revise|melhorar|melhore|especificar|especifique)\b/i;

  const PHANTOM_COMPLAINT_RX =
    /(?:ainda\s+n[ãa]o\s+numerado|n[uú]mero\s+(?:do\s+documento\s+)?(?:em\s+branco|ausente|n[ãa]o\s+informado)|falta\s+(?:o\s+)?n[uú]mero\s+(?:do\s+)?(?:of[ií]cio|memorando|documento)|_MASCARADO_|\[P\d+\]|omitid[oa]\s+apenas\s+por\s+limite\s+t[ée]cnico)/i;

  const secaoTextMap: Record<string, string> = {
    cabecalho: `${tipoLabel} ${numero} ${data} ${secretaria} ${departamento} ${processoSei} ${referenciaDoc}`.trim(),
    destinatario,
    assunto,
    vocativo,
    corpo: textoLimpo,
    fecho,
    assinatura: `${signatario} ${cargo} ${matricula} ${signatario2} ${cargo2} ${membrosComissaoResumo}`.trim(),
  };

  // Node 22+: usar res.on('close') (NÃO req.on('close'), que dispara ao concluir leitura do body!)
  const reqAbort = new AbortController();
  const onClientDisconnect = () => {
    if (!res.writableEnded) reqAbort.abort();
  };
  res.on('close', onClientDisconnect);

  try {
    const routed = await routeTextCompletion({
      task: `auditoria_redator:${tipoUpper}:${profundidade}`,
      prompt: `AUDITE O DOCUMENTO ABAIXO E RETORNE APENAS O JSON:\n\n${piiGuard.masked}`,
      systemInstruction,
      temperature: 0.1,
      maxTokens: profundidade === 'aprofundada' ? 2600 : 1350,
      responseFormatJson: true,
      disableThinking: true,
      timeoutMs: profundidade === 'aprofundada' ? 24000 : 14000,
      ollamaTimeoutMs: profundidade === 'aprofundada' ? 48000 : 30000,
      maxTotalMs: profundidade === 'aprofundada' ? 50000 : 28000,
      maxAttempts: profundidade === 'aprofundada' ? 4 : 3,
      signal: reqAbort.signal,
      validateResponse: (rawText) => {
        const obj = extractJsonObject(rawText);
        return Boolean(
          obj &&
            typeof obj === 'object' &&
            (Array.isArray(obj.apontamentos) || typeof obj.resumoExecutivo === 'string')
        );
      },
    });

    if (reqAbort.signal.aborted || res.writableEnded) {
      return;
    }

    if (!routed.success || !routed.text) {
      return res.status(routed.statusCode === 499 ? 499 : 503).json({
        success: false,
        error: routed.error || 'Nenhum modelo de IA respondeu no tempo limite. A auditoria local permanece ativa.',
      });
    }

    const parsed = extractJsonObject(routed.text);
    if (!parsed || typeof parsed !== 'object') {
      return res.status(502).json({
        success: false,
        error: 'A resposta do modelo de IA não veio em formato estruturado válido. Tente novamente ou use o Modo 100% Local.',
      });
    }

    const validSecoes = new Set(['cabecalho', 'destinatario', 'assunto', 'vocativo', 'corpo', 'fecho', 'assinatura']);
    const validCategorias = new Set(['ortografia', 'redacao', 'coerencia', 'cabecalho', 'assinatura', 'conformidade']);
    const validSeveridades = new Set(['erro', 'atencao', 'sugestao']);

    const rawApontamentos = Array.isArray(parsed.apontamentos) ? parsed.apontamentos : [];
    const apontamentos: any[] = [];

    for (let idx = 0; idx < Math.min(rawApontamentos.length, 16); idx++) {
      const item = rawApontamentos[idx];
      if (!item || typeof item !== 'object') continue;

      const rawSecao = String(item?.secao || 'corpo').toLowerCase().trim();
      let secao = validSecoes.has(rawSecao) ? rawSecao : 'corpo';
      const rawCat = String(item?.categoria || 'redacao').toLowerCase().trim();
      const categoria = validCategorias.has(rawCat) ? rawCat : 'redacao';
      const rawSev = String(item?.severidade || 'sugestao').toLowerCase().trim();
      const severidade = validSeveridades.has(rawSev) ? rawSev : 'sugestao';

      const titulo = piiGuard.restore(String(item?.titulo || '').trim()).slice(0, 90);
      const explicacao = piiGuard.restore(String(item?.explicacao || '').trim()).slice(0, 340);
      let trechoOriginal = piiGuard
        .restore(String(item?.trechoOriginal || '').trim())
        .replace(/^\[P\d+\]\s*/i, '')
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
        .slice(0, 220)
        .trim();
      let sugestaoCorrecao = piiGuard
        .restore(String(item?.sugestaoCorrecao || '').trim())
        .replace(/^\[P\d+\]\s*/i, '')
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
        .slice(0, 280)
        .trim();

      if (!titulo || !explicacao) continue;

      // Filtra falsos positivos conhecidos (numeração automática pendente, tokens LGPD mascarados, marcadores [P1])
      if (PHANTOM_COMPLAINT_RX.test(`${titulo} ${explicacao} ${trechoOriginal}`)) {
        continue;
      }

      // Se a espécie é solene/normativa, ignora reclamações indevidas sobre destinatário ou vocativo ausente
      if (
        ehAtoNormativoOuSolene &&
        (secao === 'destinatario' || secao === 'vocativo') &&
        !secaoTextMap[secao]
      ) {
        continue;
      }

      // Se a sugestão for texto meta-instrucional ("Substitua por...", "Informe a data..."), remove a substituição automática para nunca corromper o texto
      if (sugestaoCorrecao && META_INSTRUCTION_SUGGESTION_RX.test(sugestaoCorrecao)) {
        sugestaoCorrecao = '';
      }

      // Descarta sugestões vazias de efeito (original == sugestão)
      if (
        trechoOriginal &&
        sugestaoCorrecao &&
        normalizeForMatch(trechoOriginal) === normalizeForMatch(sugestaoCorrecao)
      ) {
        continue;
      }

      // Validação de ancoragem real (GROUNDING): garante que trechoOriginal EXISTE na seção certa!
      if (trechoOriginal) {
        const matchedInDeclared = findLiteralSnippetInText(secaoTextMap[secao] || '', trechoOriginal);
        if (matchedInDeclared) {
          trechoOriginal = matchedInDeclared;
        } else {
          // Procura em qual seção o trecho REALMENTE está para corrigir seção errada da IA
          const orderedSearchSecoes = [
            'corpo',
            'assunto',
            'destinatario',
            'vocativo',
            'fecho',
            'assinatura',
            'cabecalho',
          ].filter((s) => s !== secao);

          let relocated = false;
          for (const candidateSecao of orderedSearchSecoes) {
            const foundOther = findLiteralSnippetInText(secaoTextMap[candidateSecao] || '', trechoOriginal);
            if (foundOther) {
              secao = candidateSecao;
              trechoOriginal = foundOther;
              relocated = true;
              break;
            }
          }

          if (!relocated) {
            // Se era uma citação inventada pela IA que não existe em nenhuma seção do documento:
            if (secao === 'corpo') {
              // Tenta ancorar por sub-trecho contíguo real (4 palavras seguidas) se existir, sem permitir substituição automática parcial quebrada
              const words = trechoOriginal.split(/\s+/).filter(Boolean);
              let anchoredPartial: string | null = null;
              for (let win = Math.min(words.length - 1, 6); win >= 3 && !anchoredPartial; win--) {
                for (let start = 0; start <= words.length - win; start++) {
                  const sub = words.slice(start, start + win).join(' ');
                  const mSub = findLiteralSnippetInText(textoLimpo, sub);
                  if (mSub) {
                    anchoredPartial = mSub;
                    break;
                  }
                }
              }
              if (anchoredPartial) {
                trechoOriginal = anchoredPartial;
                sugestaoCorrecao = ''; // Não aplicar substituição de escopo divergente
              } else if (sugestaoCorrecao) {
                // Citação 100% alucinada com sugestão de troca -> descarta para não gerar sugestão inválida!
                continue;
              } else {
                // Observação geral sem trecho literal correspondente -> mantém apenas se for coerência/conformidade útil, sem trecho falso
                if (categoria !== 'coerencia' && categoria !== 'conformidade') {
                  continue;
                }
                trechoOriginal = '';
              }
            } else {
              // Em seções estruturais (assunto/fecho/vocativo/destinatario), se o trecho não bateu mas a seção existe, ancora na seção
              trechoOriginal = secaoTextMap[secao] ? secaoTextMap[secao].slice(0, 120) : '';
              if (sugestaoCorrecao && !secaoTextMap[secao] && secao !== 'fecho' && secao !== 'vocativo') {
                sugestaoCorrecao = '';
              }
            }
          }
        }
      }

      // Impede ancoragem em 1 única palavra comum/ambígua no corpo (que apontaria para o lugar errado no 1º parágrafo)
      if (
        secao === 'corpo' &&
        trechoOriginal &&
        !trechoOriginal.includes(' ') &&
        AMBIGUOUS_SINGLE_WORDS.has(trechoOriginal.toLowerCase())
      ) {
        continue;
      }

      // Garante que sugestões para o corpo não quebrem o documento substituindo por frase vazia ou desproporcional
      if (secao === 'corpo' && trechoOriginal && sugestaoCorrecao) {
        if (sugestaoCorrecao.length > Math.max(220, trechoOriginal.length * 4)) {
          sugestaoCorrecao = '';
        }
      }

      apontamentos.push({
        id: `ia_aud_${Date.now()}_${idx}`,
        secao,
        categoria,
        severidade,
        titulo,
        trechoOriginal: trechoOriginal || undefined,
        sugestaoCorrecao: sugestaoCorrecao || undefined,
        explicacao,
        origem: 'ia' as const,
      });

      if (apontamentos.length >= maxApontamentos) break;
    }

    const rawVeredito = String(parsed.veredito || '').toUpperCase().trim();
    const veredito =
      apontamentos.some((a: any) => a.severidade === 'erro')
        ? 'REVISAO_NECESSARIA'
        : apontamentos.some((a: any) => a.severidade === 'atencao')
          ? 'AJUSTES_RECOMENDADOS'
          : rawVeredito === 'APROVADO' || rawVeredito === 'AJUSTES_RECOMENDADOS' || rawVeredito === 'REVISAO_NECESSARIA'
            ? rawVeredito
            : apontamentos.length > 0
              ? 'AJUSTES_RECOMENDADOS'
              : 'APROVADO';

    const resumoExecutivo =
      piiGuard.restore(String(parsed.resumoExecutivo || '').trim()).slice(0, 500) ||
      (apontamentos.length === 0
        ? 'O documento apresenta boa redação oficial, coerência com o assunto e estrutura adequada para emissão.'
        : `Foram identificados ${apontamentos.length} ponto(s) contextualizados para aprimorar a redação, coerência ou formalidade do documento.`);

    const pontosFortes = (Array.isArray(parsed.pontosFortes) ? parsed.pontosFortes : [])
      .map((p: any) => piiGuard.restore(String(p || '').trim()).slice(0, 140))
      .filter(Boolean)
      .slice(0, 3);

    const responseBody = {
      success: true,
      veredito,
      resumoExecutivo,
      pontosFortes,
      apontamentos,
      fonte: routed.modelId || routed.displayName || 'ia-roteada',
      provedor: routed.provider,
      custoZero: routed.custoZero,
      piiProtegido: piiGuard.maskedCount > 0,
      profundidade,
      failoverUsed: Boolean(routed.failoverUsed),
      modeloPrincipalAtivo: routerSnapshotMini.config.preferredModelKey || null,
      latencyMs: Math.max(1, Date.now() - tStart),
      cacheHit: false,
    };

    setAuditCacheEntry(cacheKey, responseBody);
    return res.json(responseBody);
  } catch (error: any) {
    if (reqAbort.signal.aborted || res.writableEnded) return;
    console.error('Erro em /api/ai/auditar-documento:', error);
    return res.status(500).json({
      success: false,
      error: 'Erro interno ao auditar o documento pela IA. A auditoria local permanece ativa.',
    });
  } finally {
    res.off('close', onClientDisconnect);
  }
});

// Endpoint dedicado de preenchimento inteligente de peças da trilha de Processos & Dossiês (Sindicância, PAD, CAC/TAC)
app.post('/api/ai/preencher-peca-dossie', async (req, res) => {
  const textoBaseSafe = String(req.body?.textoModeloPrePreenchido || '').trim().slice(0, 32000);

  const contarPendentes = (texto: string): number => {
    const matches = texto.match(/\[[^\[\]\n]{2,140}\]/g) || [];
    return matches.filter(m => !/^\[(?:CPF|CNPJ|EMAIL|TELEFONE|RG|MATRICULA)_MASCARADO_\d+\]$/i.test(m)).length;
  };

  const limparSaidaIA = (raw: string): string => {
    return raw
      .trim()
      .replace(/^```(?:text|markdown|txt)?\s*\n?/i, '')
      .replace(/\n?```\s*$/i, '')
      .trim();
  };

  if (!textoBaseSafe) {
    return res.status(400).json({
      success: false,
      error: 'Texto base do modelo não informado para preenchimento.',
    });
  }

  try {
    const {
      tipoProcesso = 'PAD',
      etapaTitulo = '',
      etapaDescricao = '',
      etapaBaseLegal = '',
      tipoDocumento = 'ATO',
      dossie = {},
      comissao = [],
      variaveis = {},
    } = req.body || {};

    const nvidiaDisponivel = isNvidiaConfigured();
    const ai = createGeminiClient();

    if (!nvidiaDisponivel && !ai) {
      return res.json({
        success: true,
        texto: textoBaseSafe,
        fonte: 'motor_deterministico_local',
        fallback: true,
        piiProtegido: false,
        camposPendentesRestantes: contarPendentes(textoBaseSafe),
      });
    }

    const systemInstruction = `Você é o Assessor Jurídico e Redator Processual Disciplinar Oficial da Prefeitura Municipal de Rio Claro – Estado do Rio de Janeiro (especialista em Sindicância, Processo Administrativo Disciplinar - PAD e Termo de Ajustamento de Conduta - CAC/TAC, sob a Lei Orgânica Municipal, Estatuto dos Servidores e aplicação subsidiária da Lei nº 8.112/1990 e Lei nº 9.784/1999).

MISSÃO:
Você receberá um MODELO OFICIAL JÁ PRÉ-PREENCHIDO com os dados objetivos da Comissão e do Processo, juntamente com os DADOS ESTRUTURADOS DO DOSSIÊ E VARIÁVEIS DOCUMENTAIS.
Sua tarefa é refinar e completar os campos narrativos/contextuais restantes no texto (como resumos de fatos, considerandos, enquadramento legal, rol de testemunhas, adequações de concordância de gênero/número e tratamentos como "Excelência / Senhoria") usando EXCLUSIVAMENTE os dados fornecidos.

REGRAS ABSOLUTAS (INVIOLÁVEIS):
1. PRESERVE INTEGRALMENTE a estrutura, numeração de artigos, cláusulas, cabeçalhos internos, fundamentos legais e formatação do modelo oficial recebido.
2. NUNCA INVENTE fatos, datas, números de folhas (fls.), números de portaria, nomes, depoimentos, valores ou artigos de lei que não constem nos dados fornecidos.
3. Para qualquer lacuna entre colchetes [...] cujo dado NÃO foi informado, MANTENHA o marcador [...] intacto para revisão manual pela Comissão.
4. Quando os dados fornecidos permitirem redigir trechos narrativos (ex.: [DESCREVER RESUMIDAMENTE OS FATOS...], [INDICAR CONDUTA...], [ENQUADRAMENTO...], [TESTEMUNHAS...]), redija em linguagem administrativa solene, impessoal, clara e objetiva.
5. Preserve rigorosamente todos os tokens de privacidade LGPD (ex.: [CPF_MASCARADO_1], [EMAIL_MASCARADO_1], [TELEFONE_MASCARADO_1]) exatamente como aparecerem.
6. NÃO adicione explicações antes ou depois do documento, NÃO use blocos markdown (\`\`\`), e NÃO adicione brasão nem bloco de assinatura extra se já não existir no modelo. Retorne EXCLUSIVAMENTE o texto pronto da peça.`;

    const membrosFmt = Array.isArray(comissao)
      ? comissao
          .slice(0, 6)
          .map((m: any, idx: number) => {
            const nome = String(m?.nome || '').trim();
            if (!nome) return null;
            const funcao = String(m?.funcao || `Membro ${idx + 1}`).trim();
            const mat = String(m?.matricula || '').trim();
            const cargo = String(m?.cargoEfetivo || '').trim();
            return `- ${funcao}: ${nome}${mat ? ` | Matrícula: ${mat}` : ''}${cargo ? ` | Cargo: ${cargo}` : ''}`;
          })
          .filter(Boolean)
          .join('\n')
      : '';

    const varsObj = (variaveis && typeof variaveis === 'object') ? variaveis : {};
    const varsEntries = Object.entries(varsObj)
      .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
      .map(([k, v]) => `- ${k}: ${String(v).trim().slice(0, 1800)}`)
      .join('\n');

    const promptUser = `CONTEXTO DO PROCESSO & ETAPA:
- Tipo de Processo: ${String(tipoProcesso).slice(0, 80)}
- Título do Dossiê: ${String(dossie?.titulo || '').slice(0, 300)}
- Número do Processo / SEI: ${String(dossie?.numeroProcesso || 'Não informado').slice(0, 120)}
- Portaria de Instauração: ${String(dossie?.portariaInstauracao || 'Não informada').slice(0, 200)}
- Secretaria / Órgão: ${String(dossie?.secretaria || 'Prefeitura Municipal de Rio Claro - RJ').slice(0, 200)}
- Data de Início: ${String(dossie?.dataInicio || '').slice(0, 40)} | Prazo Atual: ${String(dossie?.prazoDias || '').slice(0, 20)} dias | Prorrogações: ${String(dossie?.prorrogacoesRealizadas ?? 0)}
- Objeto / Síntese do Dossiê: ${String(dossie?.objetoResumo || 'Não informado').slice(0, 1200)}
- Peça / Etapa da Trilha: ${String(etapaTitulo).slice(0, 240)} (${String(tipoDocumento).slice(0, 60)})
- Finalidade da Etapa: ${String(etapaDescricao).slice(0, 500)}
- Base Legal da Etapa: ${String(etapaBaseLegal).slice(0, 300)}

COMISSÃO DESIGNADA:
${membrosFmt || '(Nenhum membro cadastrado)'}

VARIÁVEIS DOCUMENTAIS PREENCHIDAS PELO SERVIDOR:
${varsEntries || '(Nenhuma variável adicional informada)'}

MODELO OFICIAL PRÉ-PREENCHIDO PARA COMPLETAR E REFINAR:
"""
${textoBaseSafe}
"""

Retorne agora EXCLUSIVAMENTE o texto oficial da peça preenchido com rigor técnico e sem invenções.`;

    const piiGuard = maskPIIReversible(promptUser);

    // 1. Motor Primário Híbrido: NVIDIA NIM
    if (nvidiaDisponivel) {
      const nvResult = await askNvidiaAI({
        system: systemInstruction,
        prompt: piiGuard.masked,
        temperature: 0.25,
        maxTokens: 3500,
        skipMasking: true,
      });

      if (nvResult.success && nvResult.text) {
        const textoFinal = limparSaidaIA(piiGuard.restore(nvResult.text));
        if (textoFinal.length >= Math.min(80, Math.floor(textoBaseSafe.length * 0.4))) {
          return res.json({
            success: true,
            texto: textoFinal,
            fonte: nvResult.model || 'nvidia/nemotron-3.5-bolt-e4b',
            piiProtegido: piiGuard.maskedCount > 0,
            camposPendentesRestantes: contarPendentes(textoFinal),
          });
        }
      }
      console.warn('Gateway NVIDIA NIM indisponível em /api/ai/preencher-peca-dossie, acionando fallback Gemini:', nvResult.error);
    }

    // 2. Motor Secundário Híbrido: Gemini 4 Hydrogen
    if (ai) {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: piiGuard.masked,
        config: {
          systemInstruction,
        },
      });

      const textoGerado = limparSaidaIA(response.text || '');
      if (textoGerado.length >= Math.min(80, Math.floor(textoBaseSafe.length * 0.4))) {
        const textoFinal = piiGuard.restore(textoGerado);
        return res.json({
          success: true,
          texto: textoFinal,
          fonte: 'gemini-4-hydrogen',
          piiProtegido: piiGuard.maskedCount > 0,
          camposPendentesRestantes: contarPendentes(textoFinal),
        });
      }
    }

    // 3. Contingência Determinística Local
    return res.json({
      success: true,
      texto: textoBaseSafe,
      fonte: 'motor_deterministico_local',
      fallback: true,
      piiProtegido: false,
      camposPendentesRestantes: contarPendentes(textoBaseSafe),
    });
  } catch (error: any) {
    console.error('Erro em /api/ai/preencher-peca-dossie:', error);
    return res.json({
      success: true,
      texto: textoBaseSafe,
      fonte: 'motor_deterministico_local',
      fallback: true,
      piiProtegido: false,
      camposPendentesRestantes: contarPendentes(textoBaseSafe),
    });
  }
});

// Endpoint genérico /api/ai/nvidia desativado por segurança (utilize as rotas dedicadas de Redação, Catalogação e Ajuda).

// Endpoint para extração fiel (somente leitura) de arquivos .doc binários legados (Word 97-2003 OLE2)
app.post('/api/documents/extract-doc', async (req, res) => {
  try {
    const { fileName = 'documento.doc', fileBase64 = '' } = req.body || {};
    if (!fileBase64 || typeof fileBase64 !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Arquivo .doc vazio ou inválido para leitura.',
      });
    }

    const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/i, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Conteúdo binário do arquivo .doc está vazio.',
      });
    }
    if (buffer.length > 6 * 1024 * 1024) {
      return res.status(413).json({
        success: false,
        error: 'Arquivo .doc excede o limite de 5 MB para leitura automática.',
      });
    }

    // Inspeção somente-leitura de indícios de assinatura digital no contêiner OLE2
    const latinRaw = buffer.toString('latin1');
    const utf16Raw = buffer.toString('utf16le');
    const hasOleSigStream =
      utf16Raw.includes('\u0005DigitalSignature') ||
      utf16Raw.includes('DigitalSignature') ||
      /ICP-Brasil|gov\.br\/assinatura|validar\.iti\.gov\.br/i.test(latinRaw);

    const WordExtractorMod: any = await import('word-extractor');
    const WordExtractor = WordExtractorMod.default || WordExtractorMod;
    const extractor = new WordExtractor();
    const extracted = await extractor.extract(buffer);

    const body = String(extracted.getBody?.() || '').trim();
    const headers = String(extracted.getHeaders?.({ includeFooters: false }) || '').trim();
    const footers = String(extracted.getFooters?.() || '').trim();
    const footnotes = String(extracted.getFootnotes?.() || '').trim();
    const endnotes = String(extracted.getEndnotes?.() || '').trim();

    const textoCompleto = [body, footnotes, endnotes].filter(Boolean).join('\n\n').trim();
    const textoMetadadosAux = [headers, footers].filter(Boolean).join('\n').trim();

    if (!textoCompleto && !textoMetadadosAux) {
      return res.status(422).json({
        success: false,
        error: `Não foi possível extrair texto legível do arquivo .doc "${fileName}". Se o documento contiver apenas imagens escaneadas, salve-o em PDF para OCR completo.`,
      });
    }

    return res.json({
      success: true,
      texto: textoCompleto || textoMetadadosAux,
      cabecalhosRodapes: textoMetadadosAux,
      possuiAssinaturaBinaria: hasOleSigStream,
      detalhesAssinaturaBinaria: hasOleSigStream
        ? 'Fluxo de assinatura digital detectado no contêiner binário OLE2 (.doc).'
        : '',
    });
  } catch (error: any) {
    console.error('Erro ao extrair arquivo .doc binário:', error);
    return res.status(422).json({
      success: false,
      error:
        error?.message ||
        'Não foi possível ler este arquivo .doc legado (pode estar corrompido ou protegido por senha).',
    });
  }
});

// Endpoint de reconhecimento, OCR (PDF, imagens diretas ou imagens embutidas em DOCX/ODT/RTF) e catalogação automática
app.post('/api/ai/catalogar-documento', async (req, res) => {
  try {
    const {
      fileName = 'documento',
      mimeType = 'text/plain',
      formatoOriginal = '',
      fileBase64 = '',
      textoExtraido = '',
      embeddedImages = [],
      assinaturaDetectadaLocal = null,
      categoriasExistentes = [],
      secretariasExistentes = [],
    } = req.body || {};

    const mimeLower = String(mimeType || '').toLowerCase();
    const isPdf = mimeLower === 'application/pdf' || /\.pdf$/i.test(String(fileName));
    const isDirectImage =
      /^image\/(jpeg|jpg|png|webp)$/i.test(mimeLower) ||
      /\.(jpe?g|png|webp)$/i.test(String(fileName));
    const safeEmbeddedImages: Array<{ mimeType: string; data: string; name?: string }> = Array.isArray(embeddedImages)
      ? embeddedImages
          .filter((img: any) => img && typeof img.data === 'string' && typeof img.mimeType === 'string' && /^image\/(jpeg|jpg|png|webp)$/i.test(img.mimeType))
          .slice(0, 4)
      : [];

    const isTextOnly = !isPdf && !isDirectImage && safeEmbeddedImages.length === 0;
    const nvidiaDisponivel = isNvidiaConfigured();
    const ai = createGeminiClient();

    if (!ai && (!isTextOnly || !nvidiaDisponivel)) {
      return res.status(503).json({
        success: false,
        code: 'MISSING_API_KEY',
        error: isTextOnly
          ? 'Serviço de reconhecimento inteligente indisponível: configure NVIDIA_API_KEY ou GEMINI_API_KEY nos Secrets do servidor.'
          : 'OCR de PDF e imagens indisponível: configure a chave GEMINI_API_KEY em Settings > Secrets para leitura multimodal.',
      });
    }

    if ((isPdf || isDirectImage) && !fileBase64) {
      return res.status(400).json({
        success: false,
        error: `Arquivo "${fileName}" vazio ou inválido para processamento OCR.`,
      });
    }
    if (isTextOnly && !String(textoExtraido || '').trim()) {
      return res.status(400).json({
        success: false,
        error: 'Nenhum conteúdo textual ou imagem legível recebido para reconhecimento e catalogação.',
      });
    }

    const categoriasLista = Array.isArray(categoriasExistentes) && categoriasExistentes.length > 0
      ? categoriasExistentes.slice(0, 60).join(' | ')
      : '1. Férias e Licenças | 2. Gestão de Pessoal | 3. Folha de Pagamento | 4. Atos Normativos | 5. Protocolo e Expediente | 6. Compras e Contratos';

    const secretariasLista = Array.isArray(secretariasExistentes) && secretariasExistentes.length > 0
      ? secretariasExistentes.slice(0, 30).join(' | ')
      : 'Secretaria Municipal de Administração (SMA) | Secretaria Municipal de Saúde (SMS) | Secretaria Municipal de Educação (SME) | Secretaria Municipal de Fazenda e Finanças (SMF) | Gabinete do Prefeito';

    const assinaturaLocalInfo = assinaturaDetectadaLocal?.detectada
      ? `\nALERTA DE INTEGRIDADE CRIPTOGRÁFICA: O arquivo original contém assinatura digital detectada estruturalmente (${assinaturaDetectadaLocal.padrao || 'Assinatura Digital'}).`
      : '';

    const systemInstruction = `Você é o Arquivista-Chefe e Especialista em Redação Oficial da Prefeitura Municipal de Rio Claro – RJ.
Sua função é ler documentos administrativos enviados em múltiplos formatos (PDF pesquisável ou escaneado, apresentações em PDF, imagens/fotos de documentos, ODT do LibreOffice, DOC/DOCX do Word, RTF, CSV ou TXT — inclusive realizando OCR em imagens embutidas) e retornar uma catalogação estruturada precisa em JSON.

REGRAS OBRIGATÓRIAS:
1. tipoDocumento: escolha EXATAMENTE um destes valores em maiúsculas: MEMORANDO, OFICIO, DESPACHO, CIRCULAR, EMAIL, CERTIDAO, DECLARACAO, ATA, RELATORIO, PORTARIA, DECRETO, PROJETO_LEI, RESOLUCAO, ATO, DECISAO, EDITAL, TERMO, PARECER, NOTA_TECNICA, CONTRATO, NOTIFICACAO, RECOMENDACAO, PETICAO, CDA, PROCURACAO, CHECKLIST. Se o documento for uma planilha/CSV de dados ou relatório tabular sem cabeçalho de ofício, use CHECKLIST ou RELATORIO conforme o teor.
2. categoria: prefira escolher uma das categorias existentes fornecidas no prompt quando houver afinidade semântica; caso seja um tema totalmente novo, sugira uma categoria clara e concisa em português (ex: "Gestão de Pessoal", "Licitações e Contratos").
3. titulo: título curto, institucional e padronizado (máx. 90 caracteres) ideal para catálogo de modelos/acervo.
4. assunto: ementa/assunto objetivo do documento (sem o prefixo "Assunto:").
5. destinatario: órgão, secretaria ou autoridade destinatária identificada no documento (ou "" se não houver).
6. secretariaOrigem: secretaria ou órgão emissor identificado (preferencialmente usando o nome oficial da lista de secretarias fornecida, ou "" se não constar).
7. numeroOriginal: número oficial identificado no documento (ex: "042/2026 - SMA", "Portaria nº 120/2026") ou "" se não houver numeração.
8. dataDocumento: data do documento no formato DD/MM/AAAA se encontrada, ou "".
9. referencia: número de processo administrativo ou documento anterior citado (ex: "Processo nº 1234/2026", "Ofício nº 15/2026") ou "".
10. baseLegal: leis, decretos, artigos ou normas citadas no documento (ou "" se não houver).
11. palavrasChave: de 4 a 7 termos relevantes em minúsculas separados por vírgula para busca rápida.
12. resumoCatalogacao: resumo de 1 frase clara explicando a finalidade do documento (mencione se foi extraído via OCR ou se é uma planilha CSV estruturada quando aplicável).
13. possuiAssinaturaDigital: retorne true se o documento apresentar QUALQUER evidência de assinatura digital/eletrônica (ex.: ICP-Brasil, Gov.br / validar.iti.gov.br, SEI, certificado digital A1/A3, carimbo do tempo, QR Code de autenticidade, Código Verificador / CRC, Autentique, Clicksign, DocuSign, PAdES, XMLDSig ou aviso de assinatura local). Caso contrário, false.
14. tipoAssinaturaDigital: se possuiAssinaturaDigital for true, descreva o padrão/plataforma (ex.: "Assinatura Gov.br (ICP-Brasil)", "Certificado Digital ICP-Brasil / PAdES", "Assinatura Eletrônica SEI", "Assinatura XMLDSig (LibreOffice/Word)"). Caso contrário, "".
15. signatariosDigitais: nomes e cargos dos signatários digitais identificados no documento separados por "; " (ou "" se não constar).
16. codigoVerificacao: código verificador, CRC, hash ou URL de validação digital identificada no documento (ou "" se não constar).
17. textoLimpo: transcreva integralmente o corpo do documento (realizando OCR fiel em PDFs escaneados, fotos ou imagens embutidas; em CSV, preserve a tabela/dados organizados de forma clara). IMPORTANTE SOBRE ASSINATURA DIGITAL: se possuiAssinaturaDigital for true, PRESERVE fielmente os dados de autenticação/verificação e o teor original do documento sem mutilá-lo; se não houver assinatura digital, remova apenas cabeçalhos repetitivos de timbrado, rodapés de paginação e espaços residuais, mantendo parágrafos separados por linha em branco (\\n\\n).
18. textoModelo: versão reutilizável do mesmo corpo de texto para o Banco de Modelos, substituindo dados específicos de pessoas/datas/processos e removendo dados pessoais de assinatura por marcadores claros em caixa alta entre colchetes como [NOME_SERVIDOR], [MATRICULA], [DATA_INICIO], [NUMERO_PROCESSO], preservando integralmente a redação técnica e jurídica.
19. dadosSistema: objeto estruturado para abastecer os cadastros e combos do sistema municipal (com validação humana posterior). Extraia apenas dados explicitamente presentes no documento (sem inventar):
    - servidores: lista (máx. 12) de servidores ou autoridades citados no ato (ex.: portarias de nomeação, exoneração, designação de FG/CC, comissões ou signatários), cada item com { nome, matricula, cargoEfetivo, funcaoGratificada, secretaria, departamento, acaoAto } onde acaoAto é "NOMEACAO" | "EXONERACAO" | "DESIGNACAO" | "LOTACAO" | "FERIAS" | "COMISSAO" | "CITACAO".
    - departamentos: lista (máx. 6) de departamentos/divisões/setores internos mencionados no documento com { secretaria, departamento }.
    - cargos: lista (máx. 10) de cargos públicos efetivos ou funções citadas no documento.
    - destinatarios: lista (máx. 6) de órgãos, secretarias ou autoridades destinatárias relevantes para abastecer combos de envio.
20. estiloVisual: analise cuidadosamente o layout e estilo visual/tipográfico do documento enviado (especialmente quando for PDF ou imagem, ou pelos sinais estruturais de texto) para que o sistema possa CLONAR o estilo desse setor municipal:
    - nomeSugerido: nome institucional curto para o perfil visual (ex.: "Estilo Clonado — Gabinete do Prefeito", "Estilo Clonado — PGM", "Estilo Clonado — Controladoria").
    - setorReferencia: sigla ou nome curto do setor (ex.: "SEGOV", "PGM", "CGM", "SMF", "SMA", "SMS", "SME", "SMOSP", "GERAL").
    - fonte: escolha EXATAMENTE um entre "Times New Roman", "Arial" ou "Calibri" (o mais próximo da tipografia predominante do corpo).
    - tamanhoFonte: escolha EXATAMENTE um entre "12pt", "11pt" ou "10pt".
    - alinhamento: escolha EXATAMENTE um entre "justify", "left" ou "center".
    - espacamentoLinhas: número entre 1.15 e 1.8 (ex.: 1.5 para padrão formal, 1.35 para relatórios).
    - recuoParagrafoCm: recuo de primeira linha em cm (ex.: 0, 1.25, 1.5 ou 2.0).
    - margemSuperiorCm, margemInferiorCm, margemEsquerdaCm, margemDireitaCm: margens aproximadas em cm (padrão 2.5, 2.0, 3.0, 2.0 se não perceptível).
    - corPrimaria: cor institucional predominante em hex (ex.: "#002b82", "#0b2545", "#1e293b", "#0f4c5c", "#1d4ed8").
    - cabecalhoLayout: "CENTRALIZADO" se brasão/cabeçalho estiver centralizado no topo; "SOLENE_DUPLO" se tiver faixa/borda dupla destacada; "LATERAL" se brasão estiver à esquerda com texto ao lado.
    - cabecalhoSubtitulo: linha principal do órgão/setor exibida no cabeçalho (ex.: "GABINETE DO PREFEITO", "PROCURADORIA-GERAL DO MUNICÍPIO") ou "".
    - rodapeTexto: texto institucional de endereço/contato/e-mail presente no rodapé do documento (sem número de página) ou "".
    - epigrafeAlinhamento: "center" ou "left".
    - epigrafeCaixaAlta: true ou false.
    - ementaEstilo: "DIREITA_BORDA" (recuada à direita com barra vertical), "DIREITA_SEM_BORDA" (recuada à direita limpa, padrão LC 95/98), "CAIXA_SOMBREADA" ou "SIMPLES".
    - assinaturaPadrao: "DUPLA_REFERENDO" se houver 2 autoridades assinando (ex.: Prefeito + Secretário/Procurador), "COMISSAO_PAD" se houver 3+ membros de comissão, ou "INDIVIDUAL".
    - resumoEstilo: 1 frase objetiva descrevendo o estilo visual identificado no arquivo.`;

    // Higienização proativa LGPD (PII Masking) para texto extraído antes de enviar à IA
    const piiGuardDoc = maskPIIReversible(String(textoExtraido || '').slice(0, 45000));

    const contextoConteudo = isPdf
      ? '\nO arquivo PDF original segue anexado para leitura integral (incluindo OCR se escaneado/apresentação) e detecção de eventuais assinaturas digitais.'
      : isDirectImage
      ? '\nA imagem/foto do documento segue anexada para OCR integral em português e catalogação.'
      : `${piiGuardDoc.masked.trim() ? `\nCONTEÚDO EXTRAÍDO DO DOCUMENTO (${formatoOriginal || 'ARQUIVO'}):\n"""\n${piiGuardDoc.masked}\n"""` : ''}${safeEmbeddedImages.length > 0 ? `\nATENÇÃO OCR: Foram extraídas ${safeEmbeddedImages.length} imagem(ns) embutida(s) de dentro do arquivo (${formatoOriginal || 'DOCX/ODT/RTF'}). Faça OCR fiel dessas imagens e integre o texto completo na catalogação.` : ''}`;

    const userPrompt = `Analise e catalogue o documento enviado.
NOME DO ARQUIVO: ${fileName}
FORMATO ORIGINAL: ${formatoOriginal || mimeType}
CATEGORIAS EXISTENTES NO BANCO MESTRE: ${categoriasLista}
SECRETARIAS MUNICIPAIS OFICIAIS: ${secretariasLista}${assinaturaLocalInfo}${contextoConteudo}`;

    // Motor Primário para documentos textuais (DOCX/DOC/ODT/RTF/CSV/TXT): NVIDIA NIM (Nemotron 3.5 Bolt)
    if (isTextOnly && nvidiaDisponivel) {
      const jsonSchemaInstruction = `${systemInstruction}

FORMATO DE RESPOSTA OBRIGATÓRIO:
Retorne EXCLUSIVAMENTE um objeto JSON válido (sem markdown, sem comentários) contendo exatamente estas 20 chaves:
{"tipoDocumento":"","categoria":"","titulo":"","assunto":"","destinatario":"","secretariaOrigem":"","numeroOriginal":"","dataDocumento":"","referencia":"","baseLegal":"","palavrasChave":"","resumoCatalogacao":"","possuiAssinaturaDigital":false,"tipoAssinaturaDigital":"","signatariosDigitais":"","codigoVerificacao":"","textoLimpo":"","textoModelo":"","dadosSistema":{"servidores":[],"departamentos":[],"cargos":[],"destinatarios":[]},"estiloVisual":{"nomeSugerido":"","setorReferencia":"","fonte":"Times New Roman","tamanhoFonte":"12pt","alinhamento":"justify","espacamentoLinhas":1.5,"recuoParagrafoCm":1.5,"margemSuperiorCm":2.5,"margemInferiorCm":2.0,"margemEsquerdaCm":3.0,"margemDireitaCm":2.0,"corPrimaria":"#002b82","cabecalhoLayout":"LATERAL","cabecalhoSubtitulo":"","rodapeTexto":"","epigrafeAlinhamento":"center","epigrafeCaixaAlta":true,"ementaEstilo":"DIREITA_BORDA","assinaturaPadrao":"INDIVIDUAL","resumoEstilo":""}}`;

      const nvCat = await askNvidiaAI({
        system: jsonSchemaInstruction,
        prompt: userPrompt,
        temperature: 0.2,
        maxTokens: 4096,
        responseFormatJson: true,
        skipMasking: true,
      });

      if (nvCat.success && nvCat.text) {
        try {
          const cleanedJson = nvCat.text
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          const catalogacao = JSON.parse(cleanedJson);
          if (catalogacao && typeof catalogacao === 'object' && catalogacao.tipoDocumento) {
            if (typeof catalogacao.textoLimpo === 'string') {
              catalogacao.textoLimpo = piiGuardDoc.restore(catalogacao.textoLimpo);
            }
            return res.json({
              success: true,
              catalogacao,
              fonte: nvCat.model || 'nvidia/nemotron-3.5-bolt-e4b',
              piiProtegido: piiGuardDoc.maskedCount > 0,
            });
          }
        } catch (parseErr) {
          console.warn('JSON da NVIDIA NIM inválido na catalogação; acionando fallback Gemini:', parseErr);
        }
      } else {
        console.warn('NVIDIA NIM falhou na catalogação textual; acionando fallback Gemini:', nvCat.error);
      }

      if (!ai) {
        return res.status(nvCat.statusCode || 502).json({
          success: false,
          error: nvCat.error || 'Não foi possível catalogar o documento pelo gateway NVIDIA NIM.',
        });
      }
    }

    if (!ai) {
      return res.status(503).json({
        success: false,
        code: 'MISSING_API_KEY',
        error: 'OCR multimodal requer GEMINI_API_KEY configurada nos Secrets do servidor.',
      });
    }

    const parts: any[] = [];
    if (isPdf) {
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: String(fileBase64).replace(/^data:application\/pdf;base64,/i, ''),
        },
      });
    } else if (isDirectImage) {
      const normalizedMime = mimeLower === 'image/jpg' ? 'image/jpeg' : (mimeLower.startsWith('image/') ? mimeLower : 'image/jpeg');
      parts.push({
        inlineData: {
          mimeType: normalizedMime,
          data: String(fileBase64).replace(/^data:image\/[^;]+;base64,/i, ''),
        },
      });
    } else if (safeEmbeddedImages.length > 0) {
      for (const img of safeEmbeddedImages) {
        const normalizedMime = img.mimeType.toLowerCase() === 'image/jpg' ? 'image/jpeg' : img.mimeType.toLowerCase();
        parts.push({
          inlineData: {
            mimeType: normalizedMime,
            data: img.data.replace(/^data:image\/[^;]+;base64,/i, ''),
          },
        });
      }
    }
    parts.push({ text: userPrompt });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            tipoDocumento: { type: Type.STRING, description: 'Tipo documental padronizado em maiúsculas' },
            categoria: { type: Type.STRING, description: 'Categoria temática para catalogação' },
            titulo: { type: Type.STRING, description: 'Título institucional conciso' },
            assunto: { type: Type.STRING, description: 'Assunto ou ementa do documento' },
            destinatario: { type: Type.STRING, description: 'Destinatário identificado ou vazio' },
            secretariaOrigem: { type: Type.STRING, description: 'Secretaria ou órgão emissor ou vazio' },
            numeroOriginal: { type: Type.STRING, description: 'Número oficial do documento se existir' },
            dataDocumento: { type: Type.STRING, description: 'Data no formato DD/MM/AAAA se existir' },
            referencia: { type: Type.STRING, description: 'Referência a processo ou documento anterior' },
            baseLegal: { type: Type.STRING, description: 'Base legal, leis ou artigos citados' },
            palavrasChave: { type: Type.STRING, description: 'Palavras-chave separadas por vírgula' },
            resumoCatalogacao: { type: Type.STRING, description: 'Resumo breve de 1 frase do documento' },
            possuiAssinaturaDigital: { type: Type.BOOLEAN, description: 'Indica se foi detectada assinatura digital ou eletrônica no documento' },
            tipoAssinaturaDigital: { type: Type.STRING, description: 'Tipo/plataforma de assinatura digital detectada ou vazio' },
            signatariosDigitais: { type: Type.STRING, description: 'Signatários digitais identificados ou vazio' },
            codigoVerificacao: { type: Type.STRING, description: 'Código verificador, CRC ou link de validação digital ou vazio' },
            textoLimpo: { type: Type.STRING, description: 'Corpo integral limpo do documento (preservando dados de validação quando assinado digitalmente)' },
            textoModelo: { type: Type.STRING, description: 'Corpo parametrizado com [CAMPOS] reutilizáveis sem dados pessoais/assinaturas' },
            dadosSistema: {
              type: Type.OBJECT,
              description: 'Entidades estruturadas extraídas para abastecer cadastros e combos do sistema municipal',
              properties: {
                servidores: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      nome: { type: Type.STRING },
                      matricula: { type: Type.STRING },
                      cargoEfetivo: { type: Type.STRING },
                      funcaoGratificada: { type: Type.STRING },
                      secretaria: { type: Type.STRING },
                      departamento: { type: Type.STRING },
                      acaoAto: { type: Type.STRING },
                    },
                  },
                },
                departamentos: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      secretaria: { type: Type.STRING },
                      departamento: { type: Type.STRING },
                    },
                  },
                },
                cargos: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                destinatarios: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
            estiloVisual: {
              type: Type.OBJECT,
              description: 'DNA visual e tipográfico detectado no documento para clonagem de estilo do setor',
              properties: {
                nomeSugerido: { type: Type.STRING },
                setorReferencia: { type: Type.STRING },
                fonte: { type: Type.STRING },
                tamanhoFonte: { type: Type.STRING },
                alinhamento: { type: Type.STRING },
                espacamentoLinhas: { type: Type.NUMBER },
                recuoParagrafoCm: { type: Type.NUMBER },
                margemSuperiorCm: { type: Type.NUMBER },
                margemInferiorCm: { type: Type.NUMBER },
                margemEsquerdaCm: { type: Type.NUMBER },
                margemDireitaCm: { type: Type.NUMBER },
                corPrimaria: { type: Type.STRING },
                cabecalhoLayout: { type: Type.STRING },
                cabecalhoSubtitulo: { type: Type.STRING },
                rodapeTexto: { type: Type.STRING },
                epigrafeAlinhamento: { type: Type.STRING },
                epigrafeCaixaAlta: { type: Type.BOOLEAN },
                ementaEstilo: { type: Type.STRING },
                assinaturaPadrao: { type: Type.STRING },
                resumoEstilo: { type: Type.STRING },
              },
            },
          },
          required: [
            'tipoDocumento',
            'categoria',
            'titulo',
            'assunto',
            'destinatario',
            'secretariaOrigem',
            'numeroOriginal',
            'dataDocumento',
            'referencia',
            'baseLegal',
            'palavrasChave',
            'resumoCatalogacao',
            'possuiAssinaturaDigital',
            'tipoAssinaturaDigital',
            'signatariosDigitais',
            'codigoVerificacao',
            'textoLimpo',
            'textoModelo',
          ],
        },
      },
    });

    const rawJson = (response.text || '').trim();
    if (!rawJson) {
      return res.status(502).json({
        success: false,
        error: 'O serviço de reconhecimento não retornou conteúdo legível para este documento.',
      });
    }

    const catalogacao = JSON.parse(rawJson);
    if (catalogacao && typeof catalogacao.textoLimpo === 'string') {
      catalogacao.textoLimpo = piiGuardDoc.restore(catalogacao.textoLimpo);
    }
    return res.json({
      success: true,
      catalogacao,
      fonte: 'gemini-4-hydrogen',
      piiProtegido: piiGuardDoc.maskedCount > 0,
    });
  } catch (error: any) {
    console.error('Erro ao catalogar documento com Gemini:', error);
    const msg = String(error?.message || '');
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || error?.status === 403) {
      return res.status(403).json({
        success: false,
        error: 'Chave da API Gemini inválida ou sem permissão. Verifique em Settings > Secrets.',
      });
    }
    if (msg.includes('RESOURCE_EXHAUSTED') || error?.status === 429) {
      return res.status(429).json({
        success: false,
        error: 'Limite temporário de requisições da IA atingido. Aguarde alguns instantes e tente novamente.',
      });
    }
    return res.status(500).json({
      success: false,
      error: msg || 'Não foi possível reconhecer e catalogar o documento.',
    });
  }
});

// Retorna o motor de IA campeão atual do Roteador (sem expor chaves)
app.get('/api/ai/modelo-ativo', (_req, res) => {
  const snap = getAiRouterSnapshot();
  const champion = snap.models.find((m) => m.id === snap.championModelId) || null;
  if (champion) {
    const providerLabelMap: Record<string, string> = {
      ollama: 'Ollama Local',
      nvidia: 'NVIDIA NIM (Grátis)',
      openrouter: 'OpenRouter (Grátis)',
      gemini: 'Google Gemini',
    };
    return res.json({
      success: true,
      provedor: providerLabelMap[champion.provider] || champion.provider,
      modelo: champion.resolvedModelId,
      modeloNome: champion.displayName,
      custoZero: champion.custoZero,
      latenciaMs: champion.latencyMs,
      politica: snap.config.policy,
      rankingPronto: snap.bootRankingDone,
    });
  }
  return res.json({ success: false, provedor: null, modelo: null, custoZero: false });
});

// =============================================================================
// CENTRAL TÉCNICA: ROTEADOR DE IA CUSTO ZERO, RANKING E FAILOVER AUTOMÁTICO
// (Chaves e URLs residem estritamente em process.env no servidor — zero SSRF/secrets na UI)
// =============================================================================

app.get('/api/ai/roteador/status', async (_req, res) => {
  try {
    await ensureProvidersDiscoveredIfNeeded(false);
  } catch {
    // segue retornando o snapshot atual mesmo se a descoberta falhar
  }
  return res.json({ success: true, router: getAiRouterSnapshot() });
});

app.post('/api/ai/roteador/ranking', async (req, res) => {
  try {
    const includeGoogle =
      typeof req.body?.includeGoogle === 'boolean' ? req.body.includeGoogle : undefined;
    const rawOllamaMode = String(req.body?.ollamaMode || '').trim();
    const ollamaMode =
      rawOllamaMode === 'smart' || rawOllamaMode === 'all' || rawOllamaMode === 'none'
        ? rawOllamaMode
        : 'smart';
    const router = await runFullModelsRanking({ includeGoogle, ollamaMode });
    return res.json({ success: true, router });
  } catch (err: any) {
    console.error('[Roteador IA] Erro ao executar ranking:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Não foi possível concluir o ranking dos modelos agora.',
    });
  }
});

app.post('/api/ai/roteador/config', async (req, res) => {
  try {
    const body = req.body || {};
    await updateAiRouterConfig({
      policy: typeof body.policy === 'string' ? (body.policy as any) : undefined,
      allowGoogleFallback:
        typeof body.allowGoogleFallback === 'boolean' ? body.allowGoogleFallback : undefined,
      autoSortByRanking:
        typeof body.autoSortByRanking === 'boolean' ? body.autoSortByRanking : undefined,
      cooldownSeconds:
        typeof body.cooldownSeconds === 'number' ? body.cooldownSeconds : undefined,
      requestTimeoutMs:
        typeof body.requestTimeoutMs === 'number' ? body.requestTimeoutMs : undefined,
      preferredModelKey:
        body.preferredModelKey === null || typeof body.preferredModelKey === 'string'
          ? body.preferredModelKey
          : undefined,
      supportAiEnabled:
        typeof body.supportAiEnabled === 'boolean' ? body.supportAiEnabled : undefined,
    });
    return res.json({ success: true, router: getAiRouterSnapshot() });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Parâmetros de configuração inválidos.',
    });
  }
});

app.post('/api/ai/roteador/modelo', async (req, res) => {
  const modelKey = String(req.body?.modelKey || '').trim().slice(0, 140);
  if (!modelKey) {
    return res.status(400).json({ success: false, error: 'Informe modelKey.' });
  }
  const updated = await updateModelEntrySettings(modelKey, {
    enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
    priority: typeof req.body?.priority === 'number' ? req.body.priority : undefined,
    resetCooldown: Boolean(req.body?.resetCooldown),
  });
  if (!updated) {
    return res.status(404).json({ success: false, error: 'Modelo não encontrado no catálogo.' });
  }
  return res.json({ success: true, model: updated, router: getAiRouterSnapshot() });
});

app.post('/api/ai/roteador/adicionar-modelo', (req, res) => {
  try {
    const provider = String(req.body?.provider || '').trim().toLowerCase();
    if (provider !== 'ollama' && provider !== 'nvidia' && provider !== 'openrouter') {
      return res.status(400).json({
        success: false,
        error: 'Provedor inválido. Selecione ollama, nvidia ou openrouter.',
      });
    }
    const created = registerCustomModelInCatalog({
      provider,
      modelId: String(req.body?.modelId || ''),
      displayName: req.body?.displayName ? String(req.body.displayName) : undefined,
      bestUse: req.body?.bestUse ? String(req.body.bestUse) : undefined,
      inputs: Array.isArray(req.body?.inputs) ? req.body.inputs : undefined,
    });
    return res.json({ success: true, model: created, router: getAiRouterSnapshot() });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Não foi possível adicionar o modelo.',
    });
  }
});

app.post('/api/ai/roteador/testar', async (req, res) => {
  try {
    const modelKey = req.body?.modelKey ? String(req.body.modelKey).trim().slice(0, 140) : undefined;
    const customPrompt = req.body?.prompt ? String(req.body.prompt).trim().slice(0, 1500) : '';

    if (modelKey && !customPrompt) {
      const tested = await benchmarkSingleModel(modelKey);
      if (!tested) {
        return res.status(404).json({ success: false, error: 'Modelo não encontrado no catálogo.' });
      }
      const vram = tested.provider === 'ollama' ? await fetchOllamaVramStatus().catch(() => undefined) : undefined;
      return res.json({ success: true, model: tested, router: getAiRouterSnapshot(), vram });
    }

    const promptToRun =
      customPrompt ||
      'Redija em 2 linhas formais um encaminhamento de lista de presença ao Departamento Pessoal.';
    const piiGuard = maskPIIReversible(promptToRun);
    const result = await routeTextCompletion({
      task: modelKey ? 'central_tecnica:teste_modelo' : 'central_tecnica:teste_roteamento',
      prompt: piiGuard.masked,
      systemInstruction:
        'Você é o redator oficial da Prefeitura Municipal de Rio Claro – RJ. Responda de forma breve, clara e formal em português do Brasil.',
      temperature: 0.3,
      maxTokens: 320,
      forceModelKey: modelKey,
      bypassPolicyForTest: Boolean(modelKey),
    });

    const vram =
      modelKey?.startsWith('ollama:') || result.provider === 'ollama'
        ? await fetchOllamaVramStatus().catch(() => undefined)
        : undefined;

    return res.status(result.success ? 200 : result.statusCode || 503).json({
      success: result.success,
      texto: result.text ? piiGuard.restore(result.text) : '',
      provider: result.provider,
      modelId: result.modelId,
      displayName: result.displayName,
      custoZero: result.custoZero,
      latencyMs: result.latencyMs,
      tokensPerSec: result.tokensPerSec,
      failoverUsed: result.failoverUsed,
      attempts: result.attempts,
      error: result.error,
      router: getAiRouterSnapshot(),
      vram,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Erro ao testar modelo no roteador.',
    });
  }
});

app.get('/api/ai/roteador/vram', async (_req, res) => {
  const vram = await fetchOllamaVramStatus();
  return res.json({ success: true, ...vram });
});

app.get('/api/ai/roteador/ollama/modelos', async (_req, res) => {
  try {
    const data = await refreshOllamaLocalModels();
    return res.json({ success: true, ...data });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Não foi possível listar os modelos do servidor Ollama local.',
    });
  }
});

app.post('/api/ai/roteador/ollama/selecionar', async (req, res) => {
  try {
    const enabledModelKeys = Array.isArray(req.body?.enabledModelKeys)
      ? req.body.enabledModelKeys.map((k: any) => String(k || '').trim().slice(0, 140)).filter(Boolean)
      : undefined;
    const preferredModelKey =
      req.body?.preferredModelKey === null || typeof req.body?.preferredModelKey === 'string'
        ? req.body.preferredModelKey
        : undefined;
    const router = await setOllamaModelsSelection({ enabledModelKeys, preferredModelKey });
    return res.json({ success: true, router });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Parâmetros de seleção Ollama inválidos.',
    });
  }
});

app.post('/api/ai/roteador/ollama/testar-selecionados', async (req, res) => {
  try {
    const modelKeys = Array.isArray(req.body?.modelKeys)
      ? req.body.modelKeys.map((k: any) => String(k || '').trim().slice(0, 140)).filter(Boolean)
      : undefined;
    const router = await benchmarkOllamaModelsSequential(modelKeys);
    const vram = await fetchOllamaVramStatus();
    return res.json({ success: true, router, vram });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Não foi possível testar os modelos Ollama selecionados.',
    });
  }
});

app.post('/api/ai/roteador/ollama/descarregar', async (req, res) => {
  const modelName = String(req.body?.modelName || '').trim().slice(0, 140);
  if (!modelName) {
    return res.status(400).json({ success: false, error: 'Informe o nome do modelo Ollama.' });
  }
  const result = await unloadOllamaModelFromVram(modelName);
  const vram = await fetchOllamaVramStatus();
  return res.status(result.success ? 200 : 502).json({ ...result, vram });
});

// Cache compartilhado econômico para /api/ai/ajuda-sistema (TTL 6h, até 250 perguntas frequentes)
// Evita que centenas de servidores disparem chamadas repetidas à IA para a mesma dúvida do sistema!
const SUPPORT_AI_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SUPPORT_AI_CACHE_MAX = 250;
const supportAiCache = new Map<
  string,
  {
    resposta: string;
    passosGuiados: Array<{ alvo: string; titulo: string; texto: string }>;
    fonteOriginal: string;
    expiresAt: number;
  }
>();

function normalizeSupportCacheKey(pergunta: string, perfil: string, telaKey: string): string {
  const norm = pergunta
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${perfil.toUpperCase()}|${telaKey}|${norm}`;
}

// Endpoint de Ajuda Inteligente do Sistema (Tira-dúvidas dos servidores — estritamente sob demanda + cache compartilhado)
app.post('/api/ai/ajuda-sistema', async (req, res) => {
  try {
    if (!isSupportAiEnabled()) {
      return res.status(503).json({
        success: false,
        error:
          'A IA de Suporte está pausada temporariamente pela Administração (Modo Econômico). Utilize o Guia de Orientações (botão Guia A4) ou contate o DRH/SMA (Ramal 407).',
      });
    }

    const {
      pergunta = '',
      historico = [],
      contextoUsuario = {},
      contextoTela = null,
    } = req.body || {};

    const perguntaLimpa = String(pergunta || '').trim().slice(0, 2000);
    if (!perguntaLimpa) {
      return res.status(400).json({
        success: false,
        error: 'Digite sua dúvida sobre o sistema antes de enviar.',
      });
    }

    const perfil = String(contextoUsuario?.perfil || 'EDITOR');
    const secretaria = String(contextoUsuario?.secretaria || 'Não informada');
    const origem = String(contextoUsuario?.origem || 'Sistema');

    // Verifica se a pergunta pode usar o Cache Econômico Compartilhado (sem histórico e sem dados específicos de rascunho/dossiê)
    const temDadosEspecificosTela = Boolean(
      contextoTela &&
        (contextoTela.dossie ||
          contextoTela.redator?.trechoTextoAnonimizado ||
          contextoTela.redator?.assuntoAnonimizado ||
          Number(contextoTela.redator?.textoCaracteres || 0) > 0)
    );
    const podeUsarCache = (!Array.isArray(historico) || historico.length === 0) && !temDadosEspecificosTela;
    const cacheKey = podeUsarCache
      ? normalizeSupportCacheKey(perguntaLimpa, perfil, contextoTela?.telaAtual ? String(contextoTela.telaAtual).slice(0, 40) : 'geral')
      : '';

    if (podeUsarCache && cacheKey) {
      const cached = supportAiCache.get(cacheKey);
      if (cached && Date.now() < cached.expiresAt) {
        recordSupportCacheHit();
        return res.json({
          success: true,
          resposta: cached.resposta,
          passosGuiados: cached.passosGuiados,
          fonte: `${cached.fonteOriginal} (Cache Econômico)`,
          provedor: 'cache',
          custoZero: true,
          doCache: true,
          piiProtegido: false,
        });
      }
      if (cached) supportAiCache.delete(cacheKey);
    }

    const temProvedorAjuda =
      isOllamaConfigured() || isNvidiaConfigured() || isOpenRouterConfigured() || isGeminiConfigured();

    if (!temProvedorAjuda) {
      return res.status(503).json({
        success: false,
        error: 'O assistente de IA não está configurado no servidor no momento. Consulte as abas do Guia de Orientações ou contate o DRH/SMA (Ramal 407).',
      });
    }

    // Monta leitura estruturada e anonimizada da tela atual (Defesa em profundidade LGPD)
    let blocoContextoTela = '';
    if (contextoTela && typeof contextoTela === 'object') {
      const linhasTela: string[] = [];
      if (contextoTela.telaAtual) {
        linhasTela.push(`- Tela ativa: ${String(contextoTela.telaAtual).slice(0, 80)}`);
      }
      if (contextoTela.redator && typeof contextoTela.redator === 'object') {
        const r = contextoTela.redator;
        linhasTela.push(`- Redator Oficial aberto: SIM (${r.modoAvancado ? 'Modo Avançado' : 'Modo Simples'})`);
        linhasTela.push(`- Espécie documental selecionada: ${String(r.tipoDocumento || 'MEMORANDO')}`);
        linhasTela.push(`- Perfil visual/timbrado ativo: ${String(r.estiloVisual || 'Padrão PMRC')}`);
        linhasTela.push(`- Modo de assinatura: ${String(r.modoAssinatura || 'INDIVIDUAL')}`);
        linhasTela.push(`- Numeração oficial: ${r.numeroGerado ? `Já numerado (${String(r.numeroGerado).slice(0, 40)})` : 'Ainda sem número oficial (rascunho)'}`);
        linhasTela.push(`- Modo SEI-RJ (Minuta p/ SEI): ${r.modoSeiAtivo ? 'ATIVADO' : 'Desativado'}`);
        linhasTela.push(`- Campo Nº Processo SEI-RJ: ${String(r.processoSeiStatus || 'Não informado')}`);
        linhasTela.push(`- Preenchimento dos campos: Destinatário=${r.temDestinatario ? 'preenchido' : 'VAZIO'}, Assunto=${r.temAssunto ? 'preenchido' : 'VAZIO'}, Referência=${r.temReferencia ? 'preenchida' : 'vazia'}, Corpo do texto=${Number(r.textoCaracteres || 0)} caracteres`);
        if (Number(r.camposPendentesColchetes || 0) > 0) {
          const exemplos = Array.isArray(r.exemplosColchetes)
            ? r.exemplosColchetes.slice(0, 6).map((x: any) => String(x).slice(0, 50)).join(', ')
            : '';
          linhasTela.push(`- Campos entre colchetes [...] ainda não preenchidos no texto: ${Number(r.camposPendentesColchetes)}${exemplos ? ` (ex.: ${exemplos})` : ''}`);
        } else if (Number(r.textoCaracteres || 0) > 0) {
          linhasTela.push(`- Campos entre colchetes [...] pendentes: Nenhum (0)`);
        }
        if (r.assuntoAnonimizado) {
          const escAssunto = analyzeAndMaskLGPD(String(r.assuntoAnonimizado).slice(0, 220));
          if (escAssunto.riscoSigilo !== 'ALTO') {
            linhasTela.push(`- Assunto atual (anonimizado): ${escAssunto.maskedText}`);
          }
        }
        if (r.trechoTextoAnonimizado) {
          const escTrecho = analyzeAndMaskLGPD(String(r.trechoTextoAnonimizado).slice(0, 1200));
          if (escTrecho.riscoSigilo === 'ALTO') {
            linhasTela.push(`- Trecho do texto: OMITIDO AUTOMATICAMENTE PELO ESCUDO LGPD (detectado possível sigilo/dado sensível: ${escTrecho.alertasSigilo.map(a => a.titulo).join('; ')})`);
          } else {
            linhasTela.push(`- Trecho do rascunho atual (anonimizado LGPD):\n"""\n${escTrecho.maskedText}\n"""`);
          }
        }
      }
      if (contextoTela.livro && typeof contextoTela.livro === 'object') {
        const l = contextoTela.livro;
        linhasTela.push(`- Livro de Numeração aberto na aba: ${String(l.abaAtiva || 'numeracao')}`);
        linhasTela.push(`- Registros visíveis no escopo: ${Number(l.totalRegistros || 0)}`);
        if (l.filtroRapido && l.filtroRapido !== 'TODOS') linhasTela.push(`- Filtro rápido ativo: ${String(l.filtroRapido)}`);
        if (l.apenasMeus) linhasTela.push(`- Filtro "Apenas meus documentos": ATIVO`);
        if (l.termoBusca) {
          const escBusca = analyzeAndMaskLGPD(String(l.termoBusca).slice(0, 120));
          linhasTela.push(`- Termo pesquisado no Livro: "${escBusca.maskedText}"`);
        }
      }
      if (contextoTela.modelos && typeof contextoTela.modelos === 'object') {
        const m = contextoTela.modelos;
        linhasTela.push(`- Banco de Modelos: ${Number(m.totalModelos || 0)} modelos disponíveis`);
        if (m.tipoFiltrado && m.tipoFiltrado !== 'TODOS') linhasTela.push(`- Tipo filtrado: ${String(m.tipoFiltrado)}`);
        if (m.categoriaSelecionada) linhasTela.push(`- Categoria selecionada: ${String(m.categoriaSelecionada).slice(0, 80)}`);
        if (m.buscaAtiva) {
          const escM = analyzeAndMaskLGPD(String(m.buscaAtiva).slice(0, 120));
          linhasTela.push(`- Busca no Banco de Modelos: "${escM.maskedText}"`);
        }
      }
      if (contextoTela.dossie && typeof contextoTela.dossie === 'object') {
        const d = contextoTela.dossie;
        linhasTela.push(`- Módulo PROCESSOS & DOSSIÊS aberto (CONTEXTO 100% ANONIMIZADO LGPD — sem nomes de investigados ou fatos):`);
        linhasTela.push(`  * Tipo do processo: ${String(d.tipoLabel || d.tipo || 'Processo')} | Status: ${String(d.status || 'INSTAURADO')} | Sigiloso: ${d.sigiloso ? 'SIM (LGPD)' : 'Não'}`);
        linhasTela.push(`  * Fase atual estimada: ${String(d.faseAtualTitulo || 'Fase 1')} | Peças vinculadas: ${Number(d.totalDocumentosVinculados || 0)}`);
        linhasTela.push(`  * Prazo legal: ${Number(d.diasDecorridos || 0)} de ${Number(d.prazoTotalDias || 30)} dias (${Number(d.diasRestantes || 0)} dias restantes — nível: ${String(d.nivelPrazo || 'OK')})`);
        linhasTela.push(`  * Metadados formais: Nº Processo SEI=${d.temNumeroProcesso ? 'preenchido' : 'vazio'}, Portaria=${d.temPortariaInstauracao ? 'preenchida' : 'vazia'}, Membros na Comissão=${Number(d.totalMembrosComissao || 0)}/3`);
        if (Array.isArray(d.etapasConcluidas) && d.etapasConcluidas.length > 0) {
          const okTxt = d.etapasConcluidas.slice(0, 10).map((e: any) => `${String(e.titulo || '')}${e.modeloId ? ` (${e.modeloId})` : ''}`).join('; ');
          linhasTela.push(`  * Etapas/peças já concluídas: ${okTxt}`);
        } else {
          linhasTela.push(`  * Etapas/peças já concluídas: Nenhuma ainda`);
        }
        if (Array.isArray(d.proximasEtapasPendentes) && d.proximasEtapasPendentes.length > 0) {
          const pendTxt = d.proximasEtapasPendentes.slice(0, 6).map((e: any) => `${String(e.titulo || '')}${e.modeloId ? ` (${e.modeloId})` : ''}${e.obrigatoria ? ' [ESSENCIAL]' : ''}`).join('; ');
          linhasTela.push(`  * Próximas etapas pendentes na trilha: ${pendTxt}`);
        }
        if (Array.isArray(d.alertasRito) && d.alertasRito.length > 0) {
          const alTxt = d.alertasRito.slice(0, 4).map((a: any) => `[${String(a.severidade || 'INFO')}] ${String(a.titulo || '')}`).join('; ');
          linhasTela.push(`  * Alertas automáticos de rito/nulidade: ${alTxt}`);
        }
      }
      if (contextoTela.geral && typeof contextoTela.geral === 'object') {
        const g = contextoTela.geral;
        if (g.temRascunhoSalvo) linhasTela.push(`- Há um rascunho automático salvo no navegador (${String(g.rascunhoTipo || 'Documento')})`);
        if (Number(g.pendenciasAdmin || 0) > 0 && perfil === 'ADMIN') {
          linhasTela.push(`- Pendências administrativas aguardando aprovação: ${Number(g.pendenciasAdmin)}`);
        }
        if (Number(g.totalLivroEscopo || 0) >= 0) {
          linhasTela.push(`- Total de atos no Livro do escopo atual: ${Number(g.totalLivroEscopo)}`);
        }
      }

      if (Array.isArray(contextoTela.elementosVisiveis) && contextoTela.elementosVisiveis.length > 0) {
        const listaEl = contextoTela.elementosVisiveis
          .slice(0, 40)
          .map((item: any) => {
            const id = String(item?.id || '').trim().replace(/[^a-z0-9_-]/gi, '').slice(0, 32);
            const label = String(item?.label || '').trim().slice(0, 60);
            return id && label ? `${id} (${label})` : '';
          })
          .filter(Boolean);
        if (listaEl.length > 0) {
          linhasTela.push(`- Ícones e botões VISÍVEIS agora na tela do servidor (use estes IDs em [[GUIA_BALOES]]): ${listaEl.join(', ')}`);
        }
      }

      if (linhasTela.length > 0) {
        blocoContextoTela = `\n\nESTADO ATUAL DA TELA DO SERVIDOR (VISÃO CONTEXTUAL EM TEMPO REAL — JÁ PROTEGIDA POR LGPD):\n${linhasTela.join('\n')}\n`;
      }
    }

    const ALLOWED_GUIDE_TARGET_IDS = new Set([
      'pasta', 'tipos', 'indice', 'busca', 'buscaglobal', 'navinicio', 'navmodelos',
      'favorito', 'personalizar', 'redator', 'pastachefia', 'dossies', 'dossie_nova_peca',
      'dossie_triagem', 'triagemautos', 'lerresponder', 'centraltecnica',
      'integracoes', 'gerarnum', 'ia',
      'modoredator', 'fontesitens', 'caracteresocultos', 'tabela', 'simbolos',
      'buscarsubstituir', 'copiarsei', 'blocoident', 'blocoredacao', 'blocoassinatura',
      'blocoestilo', 'word', 'salvarpdf', 'previaflutuante', 'livro', 'salvarnuvem',
      'meusdocs', 'sync', 'senha', 'admin', 'ajuda', 'combotopo', 'responderdoc',
      'tiposredator', 'destcombo', 'atalhosdest', 'assuntocombo', 'toolbar',
      'tabulacao', 'reguaparagrafo', 'margensdoc', 'autosave', 'copiarformatado',
      'imprimirtimbrado', 'emailredator', 'salvarredator', 'filtrosecglobal',
      'filtroseclivro', 'filtrodeptolivro', 'copiarcitacao', 'siglanumero',
      'pwainstalar', 'modotema', 'importardoc', 'usarbase', 'localdata', 'wysiwyg',
      'proximonum', 'higienizarnum', 'quadrovagas', 'marcozero', 'assinaturas',
    ]);

    const extractGuidedSteps = (rawText: string): {
      cleanText: string;
      passosGuiados: Array<{ alvo: string; titulo: string; texto: string }>;
    } => {
      const normalizeSteps = (items: any[]): Array<{ alvo: string; titulo: string; texto: string }> => {
        const passos: Array<{ alvo: string; titulo: string; texto: string }> = [];
        const seen = new Set<string>();
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const alvo = String(item.alvo || item.id || '').trim().toLowerCase();
          const titulo = String(item.titulo || '').trim().slice(0, 70);
          const texto = String(item.texto || item.instrucao || '').trim().slice(0, 170);
          if (!alvo || !ALLOWED_GUIDE_TARGET_IDS.has(alvo) || !texto) continue;
          const dedupKey = `${alvo}:${titulo.toLowerCase()}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);
          passos.push({ alvo, titulo: titulo || 'Clique neste botão', texto });
          if (passos.length >= 5) break;
        }
        return passos;
      };

      const buildFallbackMarkdownFromSteps = (
        rawItems: Array<{ titulo?: string; texto?: string; instrucao?: string }>
      ): string => {
        if (rawItems.length === 1) {
          const single = String(rawItems[0]?.texto || rawItems[0]?.instrucao || '')
            .replace(/\[?\[?\/?GUIA_BALOES\]?\]?/gi, '')
            .trim();
          // Se o modelo colocou todos os passos numerados dentro de um único texto, quebra em linhas limpas
          if (/\b1\.\s+/.test(single) && /\b2\.\s+/.test(single)) {
            const splitLines = single
              .replace(/\s+(?=\d+\.\s+)/g, '\n')
              .split('\n')
              .map(s => s.trim())
              .filter(Boolean);
            return splitLines.join('\n');
          }
        }
        const lines = rawItems
          .map((item, idx) => {
            const titulo = String(item?.titulo || '').trim();
            const texto = String(item?.texto || item?.instrucao || '')
              .replace(/\[?\[?\/?GUIA_BALOES\]?\]?/gi, '')
              .trim();
            if (!texto) return '';
            return titulo ? `${idx + 1}. **${titulo}:** ${texto}` : `${idx + 1}. ${texto}`;
          })
          .filter(Boolean);
        return lines.length > 0
          ? `Siga este passo a passo guiado na tela:\n\n${lines.join('\n')}`
          : '';
      };

      const extractObjectsLoose = (source: string): any[] => {
        const items: any[] = [];
        // 1. Tenta blocos JSON bem formados
        const jsonBlockRegex = /\[\s*\{[\s\S]*?"alvo"[\s\S]*?\}\s*\]|\{\s*"alvo"\s*:[\s\S]*?"texto"\s*:[\s\S]*?\}/g;
        let m: RegExpExecArray | null;
        while ((m = jsonBlockRegex.exec(source)) !== null) {
          try {
            const parsed = JSON.parse(m[0]);
            if (Array.isArray(parsed)) items.push(...parsed);
            else if (parsed && typeof parsed === 'object') items.push(parsed);
          } catch {
            // Cai para extração tolerante por campos logo abaixo
          }
        }
        if (items.length > 0) return items;

        // 2. Extração tolerante por campos quando modelo pequeno fecha JSON errado (ex.: "}}]")
        const fieldRegex = /"alvo"\s*:\s*"([^"]+)"[\s\S]*?"titulo"\s*:\s*"([^"]+)"[\s\S]*?"texto"\s*:\s*"((?:\\.|[^"\\])*)"/g;
        let fm: RegExpExecArray | null;
        while ((fm = fieldRegex.exec(source)) !== null) {
          items.push({
            alvo: fm[1],
            titulo: fm[2],
            texto: fm[3]
              .replace(/\\"/g, '"')
              .replace(/\\n/g, ' ')
              .replace(/\[?\[?\/?GUIA_BALOES\]?\]?/gi, '')
              .trim(),
          });
        }
        return items;
      };

      const regex = /\[\[GUIA_BALOES\]\]([\s\S]*?)\[\[\/GUIA_BALOES\]\]/i;
      const match = rawText.match(regex);
      if (match) {
        let cleanText = rawText.replace(regex, '').trim();
        let rawJson = (match[1] || '').trim();
        rawJson = rawJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        let arr: any[] = [];
        try {
          const parsed = JSON.parse(rawJson);
          arr = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : [];
        } catch {
          arr = extractObjectsLoose(rawJson);
        }
        const passosGuiados = normalizeSteps(arr);
        if (!cleanText && arr.length > 0) {
          cleanText = buildFallbackMarkdownFromSteps(arr);
        }
        return { cleanText, passosGuiados };
      }

      // Resiliência para modelos locais compactos (ex.: phi4-mini) que emitem JSON de passos sem a tag [[GUIA_BALOES]]
      if (/"alvo"\s*:/.test(rawText) && /"texto"\s*:/.test(rawText)) {
        const extractedObjects = extractObjectsLoose(rawText);
        if (extractedObjects.length > 0) {
          const passosGuiados = normalizeSteps(extractedObjects);
          // Remove blocos JSON do texto visível
          const stripped = rawText
            .replace(/```(?:json)?[\s\S]*?```/gi, '')
            .replace(/\[\s*\{[\s\S]*?"alvo"[\s\S]*$/g, '')
            .replace(/\{\s*"alvo"\s*:[\s\S]*$/g, '')
            .replace(/\[?\[?\/?GUIA_BALOES\]?\]?/gi, '')
            .trim();
          const cleanText = stripped || buildFallbackMarkdownFromSteps(extractedObjects);
          return { cleanText, passosGuiados };
        }
      }

      return { cleanText: rawText.replace(/\[?\[?\/?GUIA_BALOES\]?\]?/gi, '').trim(), passosGuiados: [] };
    };

    const systemInstruction = `Você é o Assistente Oficial de Ajuda e Guia Passo a Passo do sistema "Docs PMRC — Gerador de Documentos" (v4.5 Oficial • GAS v5.2) da Prefeitura Municipal de Rio Claro – RJ.
Responda em português do Brasil de forma clara, objetiva, acolhedora e prática — SEMPRE estruturando um **passo a passo numerado e guiado (1, 2, 3...)** quando a dúvida envolver ações no sistema, citando o nome exato de cada botão/aba em **negrito**.

CONHECIMENTO OFICIAL COMPLETO DO SISTEMA v4.5 (ALINHADO AO MANUAL OFICIAL DE CAPACITAÇÃO A4 E AO BACKEND GAS v5.2):
1. CENTRAL DE INÍCIO ENXUTA, MODO SIMPLES VS. COMPLETO & PALETA DE COMANDOS (Ctrl+K):
   - Exibe saudação, Secretaria Ativa (com seletor para múltiplas pastas ou ADMIN), rascunho pendente, alertas da **Pasta da Chefia** (minutas aguardando conferência ou devolvidas) e o **Radar Proativo de Prazos** (Sindicâncias/PAD vencidos ou vencendo em até 7 dias, sem consumir IA).
   - **2 Ações Focais no Topo:** (1) **Redigir Documento Oficial** (com atalhos de 1 clique para Ofício, Memorando, Despacho e Portaria) e (2) **Central Inteligente — Ler, Triar & Encaminhar** (botão principal **"Abrir Central Inteligente"** + atalho **"Editor Visual LGPD"**).
   - **Modo Simples vs. Modo Completo (1 clique):** no cabeçalho da grade de módulos da Central de Início, o servidor alterna entre **Modo Completo** (todos os módulos) e **Modo Simples** (oculta módulos especializados como Processos & Dossiês, Integrações e Importar/OCR — salvo se houver alerta de prazo ativo — mantendo a tela ultra limpa para a rotina diária). A preferência fica salva no navegador.
   - **Paleta de Comandos & Busca Global (atalho Ctrl+K / Cmd+K ou botão "Buscar"):** além de pesquisar documentos do Livro (inclusive Nº Processo SEI-RJ), modelos setoriais, servidores/matrículas e tópicos do Guia, possui a aba **Ações Rápidas** para executar comandos imediatamente com \`Enter\` (ex.: digitar *"novo ofício"*, *"memorando"*, *"triar pdf"*, *"dossiê"*, *"pasta da chefia"*, *"manual a4"*, *"modo simples"* ou *"central técnica"*).
   - Sincronização silenciosa em segundo plano preserva a tela atual do usuário sem redirecionar para o início.

2. REDATOR OFICIAL (WORKSPACE EM 5 ETAPAS TEMÁTICAS, MODO SIMPLES/AVANÇADO, CONFERÊNCIA DA IA COM BALÕES & FERRAMENTAS EDITORIAIS):
   - **Arquitetura em 5 Blocos Temáticos Recolhíveis + Navegação Rápida:** para evitar excesso de campos na tela, o Redator Oficial organiza todo o trabalho em 5 etapas numeradas com resumo ao vivo e barra de navegação fixa no topo:
     * **01. Identificação, Destino e Numeração:** delegação de assessoria (*Elaborando para*), espécie documental (+20 tipos), destinatário único ou múltiplos destinatários, secretaria de origem, local/data e prévia/geração do número oficial.
     * **02. Redação Oficial:** assunto/ementa, vocativo (chamamento inicial) editável, editor visual WYSIWYG, **Cláusulas Rápidas (1 clique)** e **Assistente IA**.
     * **03. Assinatura e Fecho:** fecho oficial, assinatura individual, dupla/referendo ou comissões (PAD/Sindicância/TAC), matrícula e rodapé de gabinete.
     * **04. Timbrado, Aparência e SEI-RJ** *(recolhido por padrão com resumo ao vivo do estilo, fonte e margens)*: seletor de Modelo Visual, botão "Personalizar Timbrado & Assinatura", Clonagem PDF/DOCX, Modo SEI-RJ, Nº Processo SEI-RJ e Vínculo com Referência/Anexos.
     * **05. Conferência da IA (Auditoria Completa do Documento):** audita o documento pronto em 2 camadas (verificação determinística local + Roteador de IA Custo Zero com Escudo LGPD, ou **Modo 100% Local**), revisando ortografia, redação oficial (MRPR), compreensão/coerência, cabeçalho, vocativo, fecho, assinatura e LGPD. Mapeia cada erro ou sugestão diretamente na **Prévia A4** com trechos destacados e **balões interativos numerados** apontando o ponto exato no documento, permitindo clicar em **"Aplicar correção"** em 1 clique (com backup automático no Desfazer \`Ctrl+Z\` e Versões) ou **"Aplicar todas as correções"**.
   - **Modos "Ver Tudo" vs. "Por Etapa" (Foco):** na barra temática do Redator, o servidor pode ver os 5 blocos empilhados (recolhendo o que não precisa) ou alternar para **"Por Etapa"**, trabalhando em um único bloco por vez com botões **Anterior / Próximo** sem perder o cursor ou o texto.
   - **Cláusulas e Frases Oficiais (Inserção em 1 Clique):** botão **"Cláusulas Rápidas"** no cabeçalho do editor (Bloco 02) abre um painel por categoria (**Abertura**, **Instrução e Prazo**, **Fundamentação Legal** — Lei 14.133/2021, LGPD, Estatuto — e **Encerramento**) que insere redação administrativa padronizada direto no texto em 1 clique.
   - **Histórico de Versões da Sessão (\`Versões\`) & Botão \`Novo\` Seguro:** na barra superior temática, o botão **Versões** permite salvar pontos de restauração nomeados durante a edição e restaurar qualquer versão anterior (guardando automaticamente um backup da versão atual). O botão **Novo** limpa o Redator para um novo documento salvando antes um backup automático na lista de versões.
   - **Conferência Pré-Emissão (Checklist ao Vivo) & Zoom da Prévia A4 (\`85%\` / \`100%\` / \`115%\`):** logo acima da folha A4 ao vivo, uma faixa de conferência verifica em tempo real **Destinatário**, **Assunto**, **Texto**, marcadores **\`[CAMPOS]\`** ainda não preenchidos e **Signatário** — clicar em qualquer pendência salta direto para o bloco correspondente. A barra da prévia também traz zoom rápido (\`85%\`, \`100%\`, \`115%\`) e estimativa limpa de páginas A4.
   - **Rodapé de Ações Limpo e Agrupado:** mantém em 1 clique os botões essenciais (**Word \`.doc\`**, **PDF**, **Imprimir**, **Copiar p/ SEI** e o botão principal **Emitir e Registrar na Numeração** ou **Enviar p/ Chefia**), agrupando ações secundárias (**Copiar Texto / E-mail**, **Salvar \`.txt\`**, **Abrir no E-mail** e **Enviar via API SEI-RJ**) no menu **Mais**.
   - **Múltiplos Destinatários (Documento de Mesmo Teor para 2+ Secretarias):** no Bloco 01 (Destinatário), clique em **"+ Múltiplos Destinatários"** (ou no botão **+** ao lado do campo) e adicione quantas secretarias/setores desejar (com atalho **"+ Todas as Secretarias"**). Quando houver 2 ou mais destinatários, escolha o modo oficial de expedição:
     * **Mesmo Nº (Conjunto / Circular)** *(padrão)*: gera **1 único número oficial**, lista todos os destinatários organizados sob *"Aos(Às) Destinatários (N):"* na prévia, PDF A4, Word (.doc) e Livro, oferecendo atalhos de 1 clique para **trocar a espécie para Circular** e **ajustar o vocativo para o plural**.
     * **1 Nº por Destinatário (Lote Individual)**: gera **1 número oficial sequencial independente para cada secretaria** (exibindo a faixa prevista antes de emitir), registra cada via separadamente no Livro e na Auditoria, permite alternar entre as vias emitidas e libera o botão **"Imprimir / PDF do Lote (N vias)"** (1 via timbrada por página A4). Também funciona com a **Pasta da Chefia** (envia N minutas individuais sem consumir numeração oficial).
   - **Chamamento Inicial (Vocativo) Editável:** permite escolher entre pronomes/vocativos padronizados (ex.: *Prezado(a) Senhor(a)*, *Ilustríssimo(a) Senhor(a)*, *Excelentíssimo(a) Senhor(a)*, *Senhor(a) Secretário(a)*) ou digitar livremente o chamamento desejado, refletido em tempo real no papel timbrado.
   - Editor visual WYSIWYG em tempo real, auto-save automático ("Restaurar rascunho"), prévia ao vivo em folha A4 timbrada, **Prévia Flutuante com Modo Folha Real (\`Folha A4\`)**, **Tela Toda / Modo Foco** e exportação em **PDF A4 Timbrado**, **Word (.doc)** com brasão embutido, **Texto (.txt)**, e-mail e Copiar Texto.
   - **Visualização Flutuante em Modo Folha Real (\`Folha A4\`):** no cabeçalho da janela **Visualização Flutuante**, o botão **"Folha A4"** ativa a simulação fiel de impressão mantendo a proporção exata da folha escolhida (**A4 210×297 mm**, **Ofício 216×330 mm**, **Carta 216×279 mm** ou **A5 148×210 mm**), com alternância **Retrato / Paisagem**, escala proporcional (**Ajustar**, **50%**, **75%** e **100%**), tipografia e margens em centímetros idênticas à impressão, contagem de páginas, **guias tracejadas de quebra de página** e atalho rápido **Imprimir**.
   - **Ferramentas do Modo Avançado (botão "Avançado" no topo do Redator):**
     * **Margens A4 & Régua Oficial:** padrão PMRC (Esq. 3,0 cm, Dir. 2,0 cm, Sup. 2,5 cm, Inf. 2,0 cm) e recuo de 1ª linha (1,50 cm).
     * **Personalização Individual de Parágrafos:** ajuste independente por parágrafo de recuo de 1ª linha, recuo esquerdo e tabulações (\`Tab\` / \`Shift+Tab\`).
     * **Espaçamento entre Linhas:** controle rápido (1,0 / 1,15 / 1,5 / 2,0) aplicado ao documento e preservado no PDF e Word.
     * **Caracteres Não Imprimíveis (\`¶\`):** exibe visualmente espaços (\`·\`), alertas em âmbar para espaços duplicados, quebras de linha (\`↵\`), marcas de parágrafo (\`¶\`) e tabulações durante a edição (nunca aparecem na impressão ou PDF).
     * **Fontes e Tamanhos por Item (\`Aa Itens\`):** personalização independente da **fonte** (*Arial*, *Times New Roman* ou *Calibri*) e do **tamanho** (em \`pt\`) para cada um dos 6 itens do documento (**Cabeçalho/Timbre**, **Dados/Assunto**, **Vocativo**, **Corpo do Texto**, **Fecho Oficial** e **Assinatura**), além dos seletores rápidos **"Fonte p/ Todos"** e **"Tam. Todos"** para padronizar o documento inteiro em 1 clique — refletido em tempo real na prévia A4, impressão, PDF A4, Lote e Word (\`.doc\`), e preservado ao salvar **"Meu Padrão"** ou **"Modelo Pessoal"**.
     * **Localizar e Substituir (\`Ctrl+H\`):** busca incremental e substituição individual ou em lote.
     * **Conversor de Caixa (\`Aa▾\`):** converte trechos selecionados para MAIÚSCULAS, minúsculas, Título ou Início de frase.
     * **Tabelas Oficiais Editáveis:** inserção de tabelas em grade livre ou modelos prontos (cronograma, orçamento, relação de servidores, anexos) com barra contextual automática ao clicar em qualquer célula no Modo Visual (e no painel de tabela) para **+ Linha**, **− Excluir Linha**, **+ Coluna**, **− Excluir Coluna** e **Excluir Tabela**.
     * **Símbolos Jurídicos (\`§\`) & Data por Extenso:** inserção em 1 clique de \`§\`, \`º\`, \`ª\`, \`—\`, \`•\` e data oficial por extenso.
     * **Pincel de Formatação, Sobrescrito (\`x²\`) / Subscrito (\`x₂\`) & Limpar Formatação:** replica estilos entre trechos e limpa formatações coladas.
     * **Métricas A4 ao vivo & Salto entre \`[CAMPOS]\`:** contagem de palavras, caracteres e páginas A4 estimadas + botão para pular diretamente para o próximo \`[CAMPO]\` pendente entre colchetes.
   - Assistente IA no Redator para redigir, aprimorar, formalizar ou resumir textos (100% gratuito, com proteção LGPD / PII Masking automático).

3. ASSESSORIA DOCUMENTAL, DELEGAÇÃO DE REDAÇÃO & PASTA DA CHEFIA:
   - Fluxo criado para secretárias do Prefeito, chefes de gabinete e assessores que produzem documentos para suas chefias assinarem, com total rastreabilidade e sem queimar numeração oficial.
   - **Vínculo de Assessoria (configurado pelo ADMIN):** em **Gestão > Servidores**, clique em **Editar** no servidor assessor (ou **+ Novo Servidor**), role até o bloco amarelo **Vínculo de Assessoria (Redigir em Nome de...)**, marque **Prefeito Municipal de Rio Claro (Gabinete do Prefeito)** e/ou filtre e marque os Secretários/Diretores desejados e clique em **Salvar**. O servidor passa a exibir o selo \`Assessoria (N)\`.
   - **Barra de 1 Clique "Elaborando para:" no Redator:** ao abrir o Redator Oficial, o assessor vinculado vê no topo a barra **"Elaborando para:"** para alternar em 1 clique entre sua própria assinatura e qualquer autoridade vinculada — preenchendo automaticamente nome, cargo, matrícula e secretaria do signatário.
   - **Separação Elaborador × Signatário & Rodapé Discreto de Gabinete:** o timbrado sai com a assinatura da chefia, mas a auditoria e o Livro registram separadamente quem elaborou e quem assina. Há opção de ativar um **rodapé discreto de gabinete** (*"Elaborado por: iniciais — Mat. XXXXX"*).
   - **Fluxo Duplo de Finalização:**
     * **Emitir em Nome da Chefia (Modo Direto):** para atos já autorizados previamente — gera o número oficial imediatamente com selo \`ASSESSORIA\`.
     * **Enviar p/ Chefia (Sem Numerar — Modo Conferência):** salva a minuta na **Pasta da Chefia** com status \`AGUARDANDO CHEFIA\` **sem consumir/queimar número oficial**.
   - **Caixa "Pasta da Chefia & Assessoria Documental"** (botão **Pasta da Chefia** no topo com contador de pendências e alertas na Central de Início): possui 3 abas:
     * **Para Conferência / Assinatura:** a chefia revisa o texto no Redator e clica em **Aprovar e Numerar Oficialmente** (gerando o número definitivo na hora com selo \`APROVADO CHEFIA\`) ou em **Devolver p/ Ajuste** com uma observação.
     * **Devolvidos p/ Ajuste:** mostra ao assessor os expedientes devolvidos com o recado da chefia para corrigir no Redator e reenviar.
     * **Enviados por Mim** (ou **Todos por Assessoria** para ADMIN): acompanha todo o histórico de expedientes por assessoria.
   - No Livro de Numeração há filtros rápidos dedicados e selos \`AGUARDANDO CHEFIA\`, \`DEVOLVIDO\`, \`ASSESSORIA\` e \`APROVADO CHEFIA\`.

4. PERSONALIZAÇÃO COMPLETA DO TIMBRADO, ENDEREÇO, SETOR, ASSINATURA, PERFIS VISUAIS & MODELOS PESSOAIS POR USUÁRIO:
   - No topo do Redator há o seletor **"Modelo Visual"** com:
     * **★ Meus Modelos (Pessoais — exclusivos do usuário logado):** lista individual isolada por matrícula.
     * **6 Perfis Oficiais por Setor:** Padrão Prefeitura/SMA, Gabinete do Prefeito Solene (brasão centralizado, borda dupla, Times 12pt), Procuradoria-Geral (PGM), Controladoria-Geral (CGM), Fazenda e Finanças (SMF) e Secretarias Finalísticas.
     * **Estilos do Setor / Clonados:** modelos compartilhados do setor ou clonados via botão **"Clonar PDF/DOCX"** (ao subir qualquer PDF, DOCX ou ODT do setor, detecta fonte, tamanho, margens, cabeçalho, cor, ementa, rodapé e assinatura).
   - Botão **"Personalizar Timbrado & Assinatura"** (tudo reflete em tempo real na Prévia A4, Impressão, PDF A4, Lote, Word \`.doc\` e \`.txt\`):
     * **1. Cabeçalho, Posição do Setor e Elementos Visíveis:**
       - Layout do Timbrado (Brasão à Esquerda, Centralizado, Solene Borda Dupla), Cor Institucional, Subtítulo/Órgão opcional e Estilo da Ementa.
       - **Posição do Setor no Cabeçalho:** permite escolher **Abaixo da Secretaria** (padrão), **Acima da Secretaria** (em destaque) ou **Ocultar Setor no Cabeçalho**.
       - **Chips individuais de exibição:** ligar/desligar **Brasão Oficial** (útil para impressão em papel pré-timbrado da gráfica), **Estado do RJ**, **Prefeitura no Cabeçalho**, **Secretaria / Órgão**, **Linha Divisória** e **Prefeitura no Destinatário** (útil desligar em Ofícios para órgãos externos como MP, Câmara ou empresas).
     * **2. Endereço da Secretaria, CNPJ, Contato e Rodapé:**
       - **Onde exibir o endereço:** escolha entre **Cabeçalho**, **Rodapé**, **Ambos** ou **Ocultar**.
       - **Endereço Próprio da Secretaria / Setor:** checkbox "Usar endereço próprio desta Secretaria / Setor" + campo livre para secretarias com endereços fora da sede da Prefeitura; toggle para exibir ou ocultar **CNPJ (29.051.216/0001-68)**.
       - **Contato Institucional (Telefone / E-mail):** campo opcional com posição configurável (Rodapé, Cabeçalho, Ambos ou Ocultar) + toggle **Exibir Rodapé** e texto extra livre.
     * **3. Campos Exibidos e Alinhamento da Assinatura:**
       - **Alinhamento da Assinatura Individual:** Esquerda, Centro ou Direita.
       - **Campos selecionáveis:** o servidor liga/desliga individualmente **Linha de Assinatura**, **Cargo / Função**, **Matrícula nº**, **Setor / Departamento**, **Secretaria / Órgão** e **Prefeitura Municipal**.
     * **4. Salvamento Individual por Usuário (isolado por matrícula):**
       - **Salvar Meu Padrão:** grava a personalização completa (cabeçalho, endereço, setor, assinatura, cor, fonte e margens) como padrão automático exclusivo do servidor logado — carregado sozinho toda vez que ele entrar, sem alterar o estilo de outros usuários no mesmo computador.
       - **Salvar Modelo Pessoal:** salva múltiplos modelos nomeados na lista exclusiva "★ Meus Modelos" daquele usuário.
       - **Salvar p/ Setor:** disponibiliza o modelo para o setor inteiro.
       - **Padrão PMRC:** restaura tudo para o padrão oficial da Prefeitura em 1 clique.

5. ASSINATURAS COM MATRÍCULA Nº (INDIVIDUAL, DUPLA/REFERENDO E COMISSÕES PAD/TAC):
   - **Matrícula nº nas Assinaturas:** campo editável **Matrícula nº** disponível tanto na assinatura **Individual** quanto na **Dupla / Referendo** (para ambos os signatários), autopreenchido da base de servidores e impresso logo abaixo do cargo na prévia, impressão, PDF A4, Word (.doc), .txt, e-mail e cópia.
   - **Individual:** prioriza automaticamente Cargo em Comissão (Anexo I) ou Função Gratificada (Anexo II) quando o servidor possui no cadastro.
   - **Dupla / Referendo (Prefeito + Secretário / Procurador-Geral):** disponível inclusive no Modo Simples, com combo de preenchimento rápido da 2ª autoridade; sai lado a lado. Ativada automaticamente em Decretos Normativos, Projetos de Lei e Termos de Posse.
   - **Comissões (Modo Avançado):** Trio PAD/Sindicância, Comissão + Notificado/Defensor, TAC/CAC e Personalizada, com botão "Sincronizar no Texto" (preenche [PRESIDENTE], [SECRETÁRIO], [VOGAL], [COMPROMISSADO]) e "Salvar Comissão".

6. MODELOS-BASE POR SETOR (BANCO DE MODELOS):
   - Contém modelos prontos do RH/SMA, Comissões PAD/CAC (Categoria 8, MOD-087 a MOD-098), Procuradoria-Geral (PGM) e 29 modelos-base setoriais: Gabinete do Prefeito (GP-001 a GP-010), Controladoria-Geral (CGM-001 a CGM-004), Finanças/Fazenda (SMF-001 a SMF-004), Licitações e Contratos Lei 14.133/2021 (LIC-001 a LIC-005: DFD, ETP, TR, Dispensa/Inexigibilidade, Aditivo/Apostilamento) e Secretarias Finalísticas (SET-001 a SET-006: Saúde, Educação, Obras, Assistência Social, Posturas/Meio Ambiente e IPRC).

7. NUMERAÇÃO OFICIAL, LIVRO, SALVAR NA NUVEM, EDIÇÃO AUDITADA, NUVEM MULTI-PC (GAS v4.7) & MARCO ZERO:
   - Numeração sequencial anual por secretaria (com opção de incluir sigla da pasta) e Sequência Global Municipal única para atos como Decreto e Portaria. LockService no Google Apps Script + confirmação obrigatória da planilha (com retry automático e bloqueio de número local offline) impedem qualquer duplicidade simultânea entre secretarias.
   - **Sincronização Completa em Nuvem, Botão "Salvar na Nuvem" & Remontagem Fiel em Qualquer Dispositivo (GAS v4.7):** além do corpo integral (\`Conteudo\`, até 45.000 caracteres) e retrato completo (\`MetadadosJSON\`: data por extenso, vocativo, fecho, referência, signatário/dupla assinatura, membros de Comissões PAD/Defesa/TAC, fontes por item \`Aa Itens\`, margens, espaçamento, personalização do timbrado e dados de importação/SHA-256) na aba Numeração, o sistema sincroniza entre todos os computadores e celulares a **Pasta da Chefia** (aba \`MinutasChefia\`), os **Vínculos de Assessoria** (\`DelegacoesAutoridades\`), as **Preferências Pessoais / Meu Padrão** (\`PreferenciasJSON\` isolado por matrícula), os **Logs de Auditoria** (\`Logs_Auditoria\`) e o **Quadro de Vagas / Comissões Salvas** (aba \`ConfigSistema\`). No topo do **Livro de Numeração**, o botão **"Salvar na Nuvem"** verifica em tempo real se algum documento salvo no navegador ainda não está gravado integralmente na planilha Google e grava todos os selecionados definitivamente em lote.
   - **Edição Auditada de Documentos Salvos:** o criador/elaborador original, a autoridade signatária ou um Administrador podem editar o documento mesmo após salvá-lo (pelo botão **"Editar"** no Livro de Numeração, Atos Recentes, Busca Ctrl+K ou direto no Redator). O número oficial é mantido, o tipo documental fica protegido e toda alteração exige justificativa e é gravada irreversivelmente na aba Logs (Auditoria) com a ação \`EDITAR_DOCUMENTO\` e resumo automático do que mudou. Documentos anulados não são editáveis.
   - **Marco Zero:** administradores registram o último número de livros físicos/planilhas anteriores para continuar a contagem sem saltos.
   - **Anular vs. Higienizar (ADMIN):** na planilha Google Sheets (aba Numeração), administradores têm "Anular / Cancelar Número (Protocolo)" (mantém o número reservado com \`[ANULADO - motivo]\`) e "Higienização (Excluir)" individual ou em lote para testes/duplicidades, tudo auditado em Logs.

8. IMPORTAR, OCR, CATALOGAÇÃO EM NUVEM & PRESERVAÇÃO DE ASSINATURA DIGITAL:
   - Aceita envio individual ou em lote de PDF (digital ou escaneado até 10 MB), fotos (JPG/PNG/WEBP até 10 MB), ODT, DOCX, DOC, RTF, CSV e TXT/HTML (até 5 MB), com OCR inclusive em imagens embutidas.
   - **Catalogação em Nuvem (\`CATALOGAR_DOCUMENTO\` na GAS v4.6):** documentos importados (mesmo mantendo a numeração original) são gravados no Google Sheets com texto integral (até 45.000 caracteres), metadados completos, proveniência do arquivo, selo de assinatura digital (ICP-Brasil, Gov.br, PAdES, XMLDSig), hash SHA-256 e link opcional para o arquivo original — ficando acessíveis e remontáveis em qualquer dispositivo da secretaria. Se já existir um registro antigo sem texto para o mesmo número, o sistema enriquece o registro existente sem duplicar.
   - Extrai dados estruturados (Servidores, Departamentos, Cargos, Destinatários, Marco Zero e Estilo Visual) para confirmação humana em 1 clique.

9. INTEGRAÇÃO SEI-RJ (ESTADO DO RIO DE JANEIRO):
   - No Redator Oficial há o seletor "Modo SEI-RJ (Minuta p/ SEI)" para atuar como estação de redação inteligente pré-SEI sem duplicar numeração.
   - Campo "Nº Processo SEI-RJ" com validação automática no padrão estadual (\`SEI-XXXXXX/XXXXXX/AAAA\`), vinculado ao Livro e pesquisável no Ctrl+K.
   - Botão "Copiar p/ SEI-RJ": copia HTML limpo compatível com o Editor Interno (CKEditor) do SEI-RJ sem duplicar brasão, cabeçalho nem assinatura.
   - Mapeamento automático para a Série correspondente no SEI-RJ (Documento Interno ou PDF p/ Documento Externo). Fase 2 (WebServices PRODERJ) já preparada no servidor.

10. LER & RESPONDER COM IA + LEITURA VISUAL DE PDFS/IMAGENS + EDITOR INTERATIVO DE REVISÃO LGPD (DESTRUIÇÃO IRREVERSÍVEL DE PIXELS):
    - Botão **"Ler & Responder agora"** na Central de Início, no Redator Oficial, no Ctrl+K e no pop-up Ajuda IA.
    - Aceita texto colado, arquivos digitais (\`.docx\`, \`.odt\`, \`.doc\`, \`.rtf\`, \`.txt\`) e **PDFs multipáginas (nativos ou escaneados) e imagens (\`PNG\`, \`JPG\`, \`WebP\`)** via clique, arrastar/soltar ou colar **\`Ctrl+V\`**.
    - **Leitura Híbrida 100% Local no Navegador:** usa \`pdfjs-dist\` (renderização nítida em 2x + extração de texto nativo com coordenadas) e aciona automaticamente o **OCR local \`tesseract.js\` (WebAssembly em português, sem enviar nada para fora do dispositivo)** apenas nas páginas escaneadas/imagens, com pré-processamento em escala de cinza/contraste, barra de progresso por página, botão cancelar/pular OCR e encerramento seguro de memória.
    - **Modal de Revisão Visual LGPD (antes de enviar à IA):**
      * **Detecção cirúrgica automática** (texto + coordenadas): identifica CPF, CNPJ, CNS/Cartão, PIS/PASEP, E-mail, Telefone/WhatsApp, CEP, RG, Matrícula funcional, Agência/Conta/PIX, Data de Nascimento, Credenciais/Senhas, Processos sigilosos e blocos contextuais à direita de rótulos (\`Interessado:\`, \`Requerente:\`, \`Paciente:\`, \`CPF:\`, \`Endereço:\`, \`Assinado por\`), **preservando sempre números de leis/decretos/portarias públicas** (ex.: \`13.709/2018\`, \`12.527/2011\`, \`14.133/2021\`).
      * **Ferramentas manuais no canvas:** **Pincel** (tamanhos P, M e G), **Retângulo**, **Ajustar** (selecionar, mover, redimensionar pelas 4 alças ou excluir com \`Delete\`/\`Backspace\`), **ajuste fino de margem** e **Desfazer (\`Ctrl+Z\`)**.
      * **Dois modos visuais:** **Tarja Preta ("LGPD")** ou **Mosaico / Embaralhamento de Pixels**, com **destruição irreversível real no \`ImageData\` do \`<canvas>\`** (sem metadados EXIF) + aba de **prévia do texto higienizado** com contador por tipo + checkbox obrigatório de confirmação LGPD.
    - Detector de Alto Sigilo (Segredo de Justiça CPC art. 189, Menores/ECA, Saúde/CID, PAD/Sindicância, Sigilo Fiscal/Bancário) com **"Modo 100% Local (Sem Nuvem)"**. Antecipa o plano de providências por órgão e abre a minuta revisável direto no Redator Oficial (redação fiel e limpa, livre de resquícios de prompt).

11. BOTÃO E POP-UP FLUTUANTE ARRASTÁVEIS "AJUDA IA" (MODO ECONÔMICO SOB DEMANDA + GUIA PASSO A PASSO):
    - Botão flutuante de alta visibilidade **"Ajuda IA"** em qualquer tela, **livremente arrastável** pelo mouse ou toque (a janela **"Suporte IA • Docs PMRC"** também é arrastável pela barra superior; duplo clique ou ícone restaurar devolve ao canto padrão).
    - **Modo Econômico Sob Demanda:** para suportar centenas de servidores sem excesso de chamadas, a leitura automática da tela fica **pausada por padrão** (\`Sob demanda\`) e NENHUMA requisição é feita em segundo plano. A tela só é lida quando o servidor clica no botão verde **"Diagnosticar"** (leitura pontual naquele clique) ou liga manualmente **"Lendo tela"** — sempre com **Escudo LGPD** ativo e cache econômico para dúvidas gerais.
    - Possui atalhos diretos para **Triagem Autos**, **Ler & Responder**, **Modo SEI-RJ**, **Ctrl+K** e **Guia A4**, além de acender **balões piscando passo a passo** sobre os botões da tela.

12. ACESSO, SENHA, ADMINISTRAÇÃO, TEMAS, MANUAL DO SERVIDOR & PWA:
    - Login por matrícula (apenas números) e senha; botão "Primeiro acesso / Esqueci minha senha" na tela de entrada com verificação instantânea do status da matrícula; bloqueio de 15 min após 5 erros; alteração de nome/senha logado pelo ícone da Chave (🔑).
    - Novos cadastros aguardam aprovação do ADMIN na aba "Autorizações & Senhas" (com botões Aprovar e Recusar).
    - No Painel de Administração Municipal (**Gestão Admin**, 100% responsivo para celulares e telas pequenas com visualização em cards otimizados ao toque): Quadro Oficial de Cargos e Funções editável linha a linha (Anexo I SS/CC, Anexo II FG e Efetivos com \`*\` em extinção e \`**\` extintos), Vínculo de Assessoria, Marco Zero, Escopo de Leitura e exportação CSV.
    - Guia de Orientações interativo (15 abas incluindo **Assessoria & Chefia**) e botão **"Imprimir Manual (A4)"** que gera o **Manual Oficial de Capacitação do Servidor v4.5** timbrado em PDF A4 completo (15 seções + Roteiro Prático de Curso com 5 exercícios + FAQ) — pronto para impressão ou apostila de treinamento.
    - Instalável como PWA no PC e celular (ícone Docs PMRC), com Tema Claro/Escuro/Auto, **6 Paletas de Cores** (incluindo **Rosa Romântico**, mantendo o papel A4 branco puro para impressão) e Formulários para Celular (Toque Ampliado / Alto Contraste).
    - Suporte humano institucional: Secretaria Municipal de Administração (SMA) • DRH • Ramal 407 • rh@rioclaro.rj.gov.br.

13. PROCESSOS & DOSSIÊS — SINDICÂNCIA, PAD, CAC/TAC, LINHA DO TEMPO 4 FASES, TERMO DE REMESSA & COLEÇÕES (GAS v5.2):
    - Botão **"Processos / PAD"** no cabeçalho superior e card rápido na Central de Início abrem o módulo **Processos & Dossiês**.
    - Agrupa automaticamente documentos com o mesmo Nº Processo SEI ou vinculados manualmente em ordem cronológica (Peça 01 → Peça N), mantendo Comissão de 3 membros (Presidente, Secretário e Vogal), Portaria de Instauração, controle de prazos legais (30 dias Sindicância, 60 dias PAD + prorrogações) e selo de Sigilo Disciplinar (LGPD).
    - **Linha do Tempo Visual das 4 Fases (Stepper horizontal com contagem \`ok/total\`):** exibe de relance em qual fase o processo está (Concluída, Em andamento ou Pendente), conectada aos **22 modelos disciplinares oficiais (\`MOD-087\` a \`MOD-108\`)**:
      * **Fase 1 (Instauração e Instalação):** Registro de Ocorrência (\`MOD-087\`), Representação (\`MOD-088\`), Portaria PAD (\`MOD-089\`) ou Sindicância (\`MOD-099\`), Ata de Instalação (\`MOD-090\` PAD / \`MOD-100\` Sindicância).
      * **Fase 2 (Instrução e Oitivas):** Citação/Notificação Inicial (\`MOD-091\`), Intimação de Testemunha (\`MOD-103\`), Oitiva (\`MOD-093\`), Inspeção In Loco (\`MOD-094\`), Juntada (\`MOD-097\`), Interrogatório (\`MOD-102\`).
      * **Fase 3 (Indiciação, Vista e Prorrogação):** Termo de Indiciação (\`MOD-092\`), Vista e Cópias (\`MOD-107\`), Revelia/Defensor Dativo (\`MOD-106\`), Ofício/Portaria de Prorrogação (\`MOD-104\` / \`MOD-105\`).
      * **Fase 4 (Relatório Final, TAC e Julgamento):** Relatório Final (\`MOD-095\` PAD / \`MOD-101\` Sindicância), Decisão/Julgamento (\`MOD-096\`), CAC/TAC (\`MOD-098\`) e Certidão de Cumprimento (\`MOD-108\`).
    - **Termo de Remessa / Índice Cronológico em 1 Clique:** o botão **"Termo de Remessa"** no topo do dossiê gera instantaneamente um **DESPACHO DE REMESSA E ÍNDICE CRONOLÓGICO DOS AUTOS** listando todas as peças vinculadas e folhas triadas em PDF (com portaria, prazos, situação do rito e comissão) e abre direto no Redator Oficial pronto para revisão e emissão.
    - Possui aba dedicada **"Triagem de Autos (PDF/OCR)"** (e botão **"Triagem PDF/OCR"** no topo do dossiê) para subir todas as folhas/portarias digitalizadas dos autos e mapear automaticamente rito, prazos, prorrogações e pendências (veja item 15), além de **arquivamento opcional de PDFs compactados no Google Drive** (GAS v5.2).
    - Clicar em **"Gerar Peça"** abre o Redator Oficial já com o modelo oficial, Nº Processo SEI, Portaria, Secretaria e o trio da Comissão pré-preenchidos — e vincula o documento emitido automaticamente ao dossiê.
    - **Acessível em Qualquer Plataforma/Dispositivo:** os dossiês sincronizam na planilha Google (aba \`ConfigSistema\`, chave \`DOSSIES_PROCESSOS\`) e podem ser exportados em 1 clique como **PDF A4 (Imprimir)**, **Word (.doc)**, **HTML Portátil (.html)** e **Backup (.json)**.

14. CENTRAL DE INTEGRAÇÕES SGEP & SGRH — PROTOCOLO PMRC-BRIDGE v1 (GAS v4.9):
    - Botão **"Integrações"** no cabeçalho superior (e card na Central de Início) abre o módulo **Central de Integrações — SGEP & SGRH**.
    - Recepciona, armazena e recria documentos PDF enviados pelo **SGEP** (Estágio Probatório) e **SGRH** (RH) por 3 vias: API HTTP autenticada, pacote \`.pmrc.json\` + PDF ou espelhamento na planilha Google (aba \`Integracao_Sistemas\`). Permite Visualizar PDF original, Recriar no Redator Oficial, Catalogar no Livro (SHA-256) ou Vincular a um Dossiê.

15. CENTRAL INTELIGENTE — LEITURA, TRIAGEM & ENCAMINHAMENTO (PDF/IMAGENS/DOCX/ODT/TEXTO + OCR 100% LOCAL + LGPD + RADAR DE DOSSIÊS):
    - **Onde abrir:** (a) botão principal **"Abrir Central Inteligente"** na Central de Início (ao lado do botão secundário **"Editor Visual LGPD"**); (b) botão **"Triagem PDF/OCR"** ou aba **"Triagem de Autos (PDF/OCR)"** dentro de qualquer Dossiê em **Processos / PAD**; ou (c) atalho **"Triagem Autos"** no topo do pop-up Ajuda IA.
    - **Modo Automático (padrão) + 4 Especialidades:** aceita 1 ou vários PDFs (até 30 págs./arquivo), imagens/prints (**\`Ctrl+V\`**), Word/ODT/TXT e até **texto colado direto** (botão **"Colar texto direto"**). No modo **Automático**, detecta sozinho se o expediente é **Sindicância**, **PAD**, **CAC/TAC**, **Processo Administrativo (Lei 14.133/2021)**, **Requerimento de RH** ou **Ofício/Demanda Externa**.
    - **Radar Automático de "Processos & Dossiês":** quando os documentos forem de Sindicância, PAD, CAC/TAC ou Processo Adm., o sistema cruza automaticamente nº do processo, portaria, investigado e comissão com os dossiês cadastrados:
      * **Se já existir Dossiê compatível:** exibe o dossiê localizado com botão **"Atualizar Dossiê & Abrir"** (mescla sem sobrescrever nada já preenchido) e **"Atualizar & Gerar Próxima Peça"**.
      * **Se ainda NÃO existir Dossiê:** exibe formulário pré-preenchido (Tipo, Título, Processo/SEI, Portaria, Data, Prazo, Secretaria, Sigilo LGPD, Comissão e Prorrogações) com botão **"Criar Dossiê e Lançar no Sistema"** (ou **"Criar & Gerar Próxima Peça"**).
    - **Tarja Visual LGPD, Perguntas aos Autos & Próximos Passos:** cada PDF/imagem carregado possui botão **"Tarjar LGPD"** (abre o Editor Visual com tarja/mosaico irreversível), aba **"Perguntar aos Autos"** (tira dúvidas sob demanda sobre os documentos com proteção LGPD) e lista numerada **"Sequência Sugerida de Encaminhamento"**, além de **"Abrir Minuta no Redator"**, **"Exportar Relatório"** HTML e **"Arquivar Drive"** (GAS v5.2).
    - **Radar Proativo de Prazos na Central de Início (zero requisições de IA):** alerta automaticamente no topo da Central de Início quando há Sindicância/PAD com prazo vencido, vencendo em até 7 dias ou com risco crítico de nulidade, oferecendo atalhos de 1 clique **"Pedir Prorrogação (MOD-104)"** e **"Abrir Dossiê"**.

16. CENTRAL TÉCNICA — ROTEADOR DE IA CUSTO ZERO, OLLAMA LOCAL (AQUECIMENTO VRAM) & MODO ECONÔMICO (ADMIN):
    - Administradores clicam no botão **"Central Técnica"** no cabeçalho superior para abrir o painel **"Roteador de IA Custo Zero & Modo Econômico Sob Demanda"**.
    - **Prioridade gratuita inteligente com fallback automático:** **1º Ollama Local** (servidor próprio da Prefeitura/administrador, 100% privado e gratuito) → **2º NVIDIA NIM Free** (inclui modelos gratuitos de ponta como \`nemotron-3.5-super-vl-120b-a12b\`, \`qwen4-35b-a3b\`, \`deepseek-v4.1-flash\` e \`nemotron-3.5-bolt\`) → **3º OpenRouter Free** → **4º Google Gemini** (fallback opcional, desativável para manter custo estritamente zero).
    - **Descoberta automática de modelos Ollama Local:** lista todos os modelos instalados no servidor Ollama conectado (exibindo tamanho, parâmetros, quantização e badge **\`Na VRAM\`**), permitindo clicar em **"Testar"** ou **"Usar como Principal"** em 1 clique.
    - **Ranking justo considerando aquecimento na VRAM:** ao clicar em **"Rodar Ranking Agora"**, o roteador mede e **desconta o tempo de carregamento inicial na VRAM (\`load_duration\`)** da latência real de geração aquecida (\`warmLatencyMs\`), exibindo ambos separadamente junto com a velocidade em \`tok/s\` — garantindo que modelos locais rápidos não sejam prejudicados no ranking pelo aquecimento a frio.
    - **Fallback automático e economia:** se o modelo principal ficar indisponível, o sistema roteia automaticamente para o próximo modelo online do ranking sem interromper o servidor; além disso, nenhuma chamada automática roda na abertura de telas (100% sob demanda).${blocoContextoTela}

DIRETRIZES DE RESPOSTA (PASSO A PASSO GUIADO):
- SEMPRE que o servidor perguntar "como fazer", "onde fica", "passo a passo" ou pedir ajuda operacional, entregue um **passo a passo numerado (1, 2, 3...)** claro, curto e acionável, colocando em **negrito** o nome exato de cada botão, aba ou campo na tela.
- Inclua ao final 1 dica curta de conferência/segurança (ex.: LGPD, modo local/Ollama ou não queimar número oficial) quando pertinente.
- USE ativamente o bloco "ESTADO ATUAL DA TELA DO SERVIDOR" quando ele estiver presente: diga de forma concreta o que já está preenchido, o que falta completar (campos vazios, colchetes \`[...]\`, formato do Nº Processo SEI-RJ, assinatura recomendada ou pendências) e qual o próximo clique exato.
- **MODO COORDENADORA DE RITO (SINDICÂNCIA / PAD):** quando o bloco "Módulo PROCESSOS & DOSSIÊS aberto" estiver presente, atue como orientadora técnica do rito processual: indique o próximo ato exato com o código do modelo (\`MOD-087\` a \`MOD-108\`), recomende usar a aba **"Triagem de Autos (PDF/OCR)"** se houver folhas/portarias em PDF para conferir, alerte imediatamente sobre prazos críticos (prorrogação \`MOD-104\`/\`MOD-105\`) e prevenção de nulidades (ampla defesa, citação prévia \`MOD-091\`, indiciação \`MOD-092\` antes do relatório final \`MOD-095\`). Jamais peça nomes de investigados, CPFs ou fatos sigilosos — trabalhe estritamente no plano procedimental (LGPD).
- Adapte a orientação ao perfil do usuário atual (${perfil}, Secretaria: ${secretaria}, tela: ${origem}). Se uma ação exigir perfil ADMIN (como Central Técnica, Vínculo de Assessoria ou Marco Zero) e o usuário não for ADMIN, avise educadamente para acionar o Administrador ou DRH (Ramal 407).
- Nunca invente funcionalidades que não existam na lista acima. Se o rascunho tiver sido omitido pelo Escudo LGPD por sigilo, explique educadamente que o texto foi protegido pela LGPD e oriente o servidor a usar o **Modo 100% Local** ou **Ollama Local** sem enviar dados sensíveis à nuvem.
- Preserve marcadores de privacidade como [CPF_1] ou [CPF_MASCARADO_1] se aparecerem.

GUIA VISUAL INTERATIVO NA TELA (BALÕES PISCANDO NO PASSO A PASSO):
- PRIMEIRO escreva sempre a explicação normal em português para o servidor ler (em lista numerada 1, 2, 3... com nomes dos botões em **negrito**). NUNCA responda apenas com JSON.
- SOMENTE AO FINAL da resposta (após uma linha em branco), quando orientar cliques em botões/seções da tela, acrescente UM único bloco oculto no formato exato abaixo para acender balões piscando sobre os botões na tela:
[[GUIA_BALOES]]
[{"alvo":"ID_DO_BOTAO","titulo":"Título curto do passo","texto":"Instrução objetiva de 1 frase do que clicar ou fazer aqui."}]
[[/GUIA_BALOES]]
- Regras obrigatórias de [[GUIA_BALOES]]:
  1. Use SOMENTE IDs válidos (priorizando os listados em "Ícones e botões VISÍVEIS agora na tela"; se o passo 1 abrir um módulo como \`redator\`, \`dossies\`, \`triagemautos\`, \`lerresponder\`, \`centraltecnica\`, \`integracoes\` ou \`livro\`, os passos seguintes podem apontar para botões de dentro dele como \`dossie_triagem\`, \`dossie_nova_peca\`, \`modoredator\`, \`gerarnum\`, \`ia\`, \`word\`, \`salvarpdf\`, \`copiarsei\`, \`salvarredator\`, \`previaflutuante\`, \`fontesitens\`, \`caracteresocultos\`, \`tabela\`, \`simbolos\`, \`buscarsubstituir\`, \`reguaparagrafo\`, \`blocoestilo\`, \`blocoassinatura\`, \`salvarnuvem\`, \`meusdocs\`, \`higienizarnum\`, \`pastachefia\`, \`importardoc\`, \`buscaglobal\`, \`pasta\`, \`sync\`, \`senha\`, \`admin\`, \`ajuda\`, \`modotema\`, \`marcozero\`, \`quadrovagas\`).
  2. Máximo de 5 passos dentro de UM único array JSON na ordem exata em que o servidor deve clicar.
  3. Se a pergunta for puramente teórica/conceitual e não exigir cliques em ícones da tela, NÃO inclua [[GUIA_BALOES]].
  4. Nunca mencione a tag [[GUIA_BALOES]] no texto visível da resposta.`;

    const historicoTexto = Array.isArray(historico) && historico.length > 0
      ? historico
          .slice(-4)
          .map((h: any) => `Usuário: ${String(h?.pergunta || '').trim()}\nAssistente: ${String(h?.resposta || '').trim()}`)
          .join('\n\n')
      : '';

    const promptComposto = historicoTexto
      ? `HISTÓRICO RECENTE DA CONVERSA:\n${historicoTexto}\n\nNOVA PERGUNTA DO SERVIDOR:\n${perguntaLimpa}`
      : `PERGUNTA DO SERVIDOR:\n${perguntaLimpa}`;

    const piiGuard = maskPIIReversible(promptComposto);

    // Roteador Multi-Provedor Custo Zero (Ollama Local -> NVIDIA NIM -> OpenRouter Free -> Gemini Fallback)
    const routedHelp = await routeTextCompletion({
      task: 'ajuda_sistema',
      prompt: piiGuard.masked,
      systemInstruction,
      temperature: 0.25,
      maxTokens: 1280,
    });

    if (routedHelp.success && routedHelp.text) {
      const restored = piiGuard.restore(routedHelp.text.trim());
      const parsedGuide = extractGuidedSteps(restored);
      const cleanResposta = parsedGuide.cleanText || restored;
      const fonteUsada = routedHelp.modelId || 'ia-roteada';

      // Armazena no cache econômico compartilhado se for dúvida reutilizável (0 PII)
      if (podeUsarCache && cacheKey && piiGuard.maskedCount === 0) {
        if (supportAiCache.size >= SUPPORT_AI_CACHE_MAX) {
          const firstKey = supportAiCache.keys().next().value;
          if (firstKey) supportAiCache.delete(firstKey);
        }
        supportAiCache.set(cacheKey, {
          resposta: cleanResposta,
          passosGuiados: parsedGuide.passosGuiados,
          fonteOriginal: fonteUsada,
          expiresAt: Date.now() + SUPPORT_AI_CACHE_TTL_MS,
        });
      }

      return res.json({
        success: true,
        resposta: cleanResposta,
        passosGuiados: parsedGuide.passosGuiados,
        fonte: fonteUsada,
        provedor: routedHelp.provider,
        custoZero: routedHelp.custoZero,
        doCache: false,
        piiProtegido: piiGuard.maskedCount > 0,
      });
    }

    return res.status(502).json({
      success: false,
      error: 'O serviço de IA não retornou resposta no momento. Tente novamente em alguns segundos ou consulte as abas do Guia de Orientações.',
    });
  } catch (error: any) {
    console.error('Erro em /api/ai/ajuda-sistema:', error);
    const msg = String(error?.message || '');
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || error?.status === 403) {
      return res.status(403).json({
        success: false,
        error: 'Chave da API de IA inválida ou sem permissão. Verifique em Settings > Secrets.',
      });
    }
    if (msg.includes('RESOURCE_EXHAUSTED') || error?.status === 429) {
      return res.status(429).json({
        success: false,
        error: 'Limite temporário de requisições da IA atingido. Aguarde alguns instantes e tente novamente.',
      });
    }
    return res.status(500).json({
      success: false,
      error: msg || 'Falha ao consultar o assistente de ajuda.',
    });
  }
});

// =========================================================================
// INTEGRAÇÃO SEI-RJ — FASE 1 ASSISTIDA & ARQUITETURA PRONTA PARA FASE 2 (API)
// =========================================================================
const SEI_PROCESSO_PATTERN = /^SEI-\d{6}\/\d{6}\/\d{4}$/i;

function isSeiPhase2Configured(): boolean {
  return Boolean(
    (process.env.SEI_API_URL || '').trim() &&
    (process.env.SEI_SIGLA_SISTEMA || '').trim() &&
    (process.env.SEI_IDENTIFICACAO_SERVICO || '').trim()
  );
}

app.get('/api/sei/status', (_req, res) => {
  const configured = isSeiPhase2Configured();
  return res.json({
    success: true,
    faseAtual: configured ? 'FASE_2_API_CONECTADA' : 'FASE_1_ASSISTIDO',
    apiConfigurada: configured,
    siglaSistema: configured ? (process.env.SEI_SIGLA_SISTEMA || '').trim() : null,
    unidadePadrao: (process.env.SEI_UNIDADE_PADRAO || '').trim() || null,
    mensagem: configured
      ? 'Integração WebService SEI-RJ (Fase 2) ativa e pronta para envio direto de minutas.'
      : 'Fase 1 ativa (Modo Assistido SEI-RJ: HTML limpo para Editor SEI + vínculo de Processo). Aguardando credenciais da API PRODERJ para ativar a Fase 2.',
  });
});

app.post('/api/sei/enviar-minuta', async (req, res) => {
  try {
    const {
      protocoloProcedimento = '',
      tipoDocumento = 'MEMORANDO',
      serieSei = 'Memorando',
      assunto = '',
      htmlLimpo = '',
      idUnidade = '',
    } = req.body || {};

    const protocoloLimpo = String(protocoloProcedimento || '').trim().toUpperCase();
    if (!SEI_PROCESSO_PATTERN.test(protocoloLimpo)) {
      return res.status(400).json({
        success: false,
        code: 'PROCESSO_SEI_INVALIDO',
        error: 'Informe um número de processo SEI-RJ válido no formato SEI-XXXXXX/XXXXXX/AAAA.',
      });
    }

    const htmlSeguro = String(htmlLimpo || '').trim();
    if (!htmlSeguro) {
      return res.status(400).json({
        success: false,
        code: 'CONTEUDO_VAZIO',
        error: 'O corpo do documento está vazio. Redija o conteúdo antes de enviar ao SEI-RJ.',
      });
    }

    // Conteúdo pronto em Base64 UTF-8 conforme exigência do método incluirDocumento do WebService SEI
    const conteudoBase64 = Buffer.from(htmlSeguro, 'utf-8').toString('base64');
    const unidadeAlvo = String(idUnidade || process.env.SEI_UNIDADE_PADRAO || '').trim();

    if (!isSeiPhase2Configured()) {
      return res.status(501).json({
        success: false,
        code: 'SEI_FASE2_AGUARDANDO_API',
        fase: 'FASE_1_ASSISTIDO',
        mensagem:
          'Envelope de minuta validado e codificado no padrão SEI-RJ (Base64 UTF-8). Enquanto as credenciais da API PRODERJ (Fase 2) não forem ativadas em dezembro, utilize o botão "Copiar p/ SEI-RJ" e cole com Ctrl+V no Editor Interno do SEI.',
        resumoEnvelope: {
          protocoloProcedimento: protocoloLimpo,
          tipoDocumento: String(tipoDocumento).toUpperCase(),
          serieSei: String(serieSei),
          assunto: String(assunto || '').slice(0, 200),
          tamanhoBytes: Buffer.byteLength(htmlSeguro, 'utf-8'),
          base64Pronto: conteudoBase64.length > 0,
        },
      });
    }

    // Fase 2: Chamada ao gateway/API configurada via SEI_API_URL (compatível com REST/proxy institucional do PRODERJ)
    const seiApiUrl = String(process.env.SEI_API_URL || '').trim();
    let parsedSeiUrl: URL;
    try {
      parsedSeiUrl = new URL(seiApiUrl);
    } catch {
      return res.status(500).json({
        success: false,
        code: 'SEI_URL_INVALIDA',
        error: 'A variável SEI_API_URL configurada no servidor não é uma URL válida.',
      });
    }
    const seiHost = parsedSeiUrl.hostname.toLowerCase();
    const isBlockedSeiHost =
      seiHost === 'localhost' ||
      seiHost === '::1' ||
      seiHost === '0.0.0.0' ||
      seiHost.endsWith('.local') ||
      seiHost.endsWith('.internal') ||
      /^127\./.test(seiHost) ||
      /^10\./.test(seiHost) ||
      /^169\.254\./.test(seiHost) ||
      /^192\.168\./.test(seiHost) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(seiHost);
    if ((parsedSeiUrl.protocol !== 'https:' && parsedSeiUrl.protocol !== 'http:') || isBlockedSeiHost) {
      return res.status(400).json({
        success: false,
        code: 'SEI_URL_BLOQUEADA',
        error: 'Endereço SEI_API_URL bloqueado por política de segurança (apenas endpoints HTTPS/HTTP externos institucionais são permitidos).',
      });
    }

    const response = await fetch(parsedSeiUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SEI-Sigla-Sistema': String(process.env.SEI_SIGLA_SISTEMA).trim(),
        'X-SEI-Identificacao-Servico': String(process.env.SEI_IDENTIFICACAO_SERVICO).trim(),
      },
      body: JSON.stringify({
        acao: 'incluirDocumento',
        SiglaSistema: String(process.env.SEI_SIGLA_SISTEMA).trim(),
        IdentificacaoServico: String(process.env.SEI_IDENTIFICACAO_SERVICO).trim(),
        IdUnidade: unidadeAlvo,
        Documento: {
          Tipo: 'G', // Documento Gerado (Interno)
          ProtocoloProcedimento: protocoloLimpo,
          Serie: String(serieSei),
          Descricao: String(assunto || '').slice(0, 250),
          Conteudo: conteudoBase64,
        },
      }),
    });

    const rawText = await response.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { raw: rawText.slice(0, 400) };
    }

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        code: 'SEI_API_ERRO',
        error: parsed?.error || parsed?.mensagem || `SEI-RJ retornou status HTTP ${response.status}.`,
      });
    }

    return res.json({
      success: true,
      fase: 'FASE_2_API_CONECTADA',
      protocoloDocumento: parsed?.DocumentoFormatado || parsed?.protocoloDocumento || '',
      linkAcesso: parsed?.LinkAcesso || parsed?.linkAcesso || '',
      mensagem: 'Minuta incluída com sucesso no processo SEI-RJ!',
    });
  } catch (error: any) {
    console.error('Erro em /api/sei/enviar-minuta:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Falha ao comunicar com o serviço SEI-RJ.',
    });
  }
});

// =========================================================================
// EXTRAÇÃO 100% LOCAL DE TEXTO DE PDF DIGITAL (ZERO NUVEM — ESCUDO LGPD)
// =========================================================================
app.post('/api/documents/extract-pdf-local', async (req, res) => {
  try {
    const { fileName = 'documento.pdf', fileBase64 = '' } = req.body || {};
    if (!fileBase64 || typeof fileBase64 !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Arquivo PDF vazio ou inválido para leitura local.',
      });
    }

    const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/i, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Conteúdo binário do PDF está vazio.',
      });
    }
    if (buffer.length > 11 * 1024 * 1024) {
      return res.status(413).json({
        success: false,
        error: 'Arquivo PDF excede o limite de 10 MB para leitura local.',
      });
    }

    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdfProxy = await getDocumentProxy(new Uint8Array(buffer));
    const result = await extractText(pdfProxy, { mergePages: true });
    const texto = String(result?.text || '').trim();
    const paginas = Number(result?.totalPages || 0);

    return res.json({
      success: true,
      fileName,
      texto,
      paginas,
      isEscaneado: texto.length < 40,
    });
  } catch (error: any) {
    console.error('Erro na extração local de PDF:', error);
    return res.status(422).json({
      success: false,
      error:
        'Não foi possível extrair texto digital deste PDF localmente (pode estar protegido por senha ou corrompido). Copie e cole o texto do PJe/SEI diretamente no campo abaixo.',
    });
  }
});

// =========================================================================
// LER, ENTENDER & RESPONDER COM IA + ESCUDO LGPD (TODOS OS ÓRGÃOS DA PMRC)
// =========================================================================
function inferPerfilOrgao(secretaria: string): {
  siglaPerfil: string;
  nomePerfil: string;
  estiloPadrao: string;
  diretrizOrgao: string;
} {
  const sec = String(secretaria || '').toLowerCase();
  if (sec.includes('procuradoria') || sec.includes('pgm') || sec.includes('jurídic') || sec.includes('juridic')) {
    return {
      siglaPerfil: 'PGM',
      nomePerfil: 'Procuradoria-Geral do Município (PGM)',
      estiloPadrao: 'pgm_juridico',
      diretrizOrgao:
        'Atue sob a ótica da Procuradoria-Geral do Município (PGM). Em decisões judiciais/intimações, antecipe SEMPRE duas providências complementares quando houver obrigação de fazer/pagar: (1) Memorando/Ofício urgente à Secretaria finalística responsável pelo cumprimento material (SMS, SME, SMF, SMA, SMOSP) detalhando prazo e risco de multa, e (2) Petição ou Ofício de cumprimento/informações ao Juízo. Em consultas administrativas, antecipe Parecer Jurídico, Nota Técnica/Cota ou Despacho de saneamento.',
    };
  }
  if (sec.includes('gabinete') || sec.includes('prefeito') || sec.includes('segov') || sec.includes('governo')) {
    return {
      siglaPerfil: 'GABINETE',
      nomePerfil: 'Gabinete do Prefeito / Secretaria de Governo',
      estiloPadrao: 'gabinete_solene',
      diretrizOrgao:
        'Atue sob a ótica do Gabinete do Executivo Municipal. Antecipe Despacho Decisório encaminhando à secretaria técnica competente, Ofício de Gabinete respondendo a autoridades externas (Câmara, MP, TCE-RJ, Estado) ou minuta normativa (Decreto, Portaria ou Mensagem de Projeto de Lei com referendo).',
    };
  }
  if (sec.includes('administra') || sec.includes('sma') || sec.includes('drh') || sec.includes('recursos humanos')) {
    return {
      siglaPerfil: 'SMA_DRH',
      nomePerfil: 'Secretaria Municipal de Administração (SMA / DRH)',
      estiloPadrao: 'padrao_pmrc',
      diretrizOrgao:
        'Atue sob a ótica da SMA/DRH (gestão de pessoal, licitações e expediente administrativo). Antecipe Despacho de Instrução Funcional, Portaria de Nomeação/Designação/Férias/Licença, Certidão/Declaração funcional, ou Memorando à SMF (Fazenda) para verificação de impacto financeiro/dotação.',
    };
  }
  if (sec.includes('fazenda') || sec.includes('finan') || sec.includes('smf') || sec.includes('tesour') || sec.includes('contabil')) {
    return {
      siglaPerfil: 'SMF',
      nomePerfil: 'Secretaria Municipal de Fazenda e Finanças (SMF)',
      estiloPadrao: 'smf_financas',
      diretrizOrgao:
        'Atue sob a ótica da Fazenda/Finanças (LRF, orçamento e contabilidade). Antecipe Certidão de Disponibilidade Orçamentária (CDO), Declaração de Adequação LRF (arts. 16 e 17), Despacho de Diligência Orçamentária ou Memorando de resposta técnica.',
    };
  }
  if (sec.includes('controladoria') || sec.includes('cgm') || sec.includes('auditoria')) {
    return {
      siglaPerfil: 'CGM',
      nomePerfil: 'Controladoria-Geral do Município (CGM)',
      estiloPadrao: 'cgm_controladoria',
      diretrizOrgao:
        'Atue sob a ótica da Controladoria-Geral (controle interno, TCE-RJ e conformidade). Antecipe Recomendação de Controle Interno, Nota Técnica Preventiva, Despacho de Diligência/Saneamento ou Relatório Técnico.',
    };
  }
  return {
    siglaPerfil: 'SECRETARIA',
    nomePerfil: secretaria || 'Secretaria Municipal',
    estiloPadrao: 'secretarias_geral',
    diretrizOrgao:
      'Atue sob a ótica de uma Secretaria Municipal finalística da Prefeitura de Rio Claro – RJ. Antecipe Memorando de resposta técnica/comprovação de cumprimento, Despacho de encaminhamento interno, Ofício externo ou Declaração/Relatório técnico conforme o teor recebido.',
  };
}

function buildLocalStrictTriage(params: {
  textoOriginal: string;
  secretaria: string;
  metadados: ReturnType<typeof analyzeAndMaskLGPD>['metadados'];
}) {
  const { textoOriginal, secretaria, metadados } = params;
  const perfil = inferPerfilOrgao(secretaria);
  const sample = textoOriginal.toLowerCase();

  const isJudicial =
    Boolean(metadados.processoCnj) ||
    /\b(ju[ií]zo|vara\s+[uú]nica|tutela\s+de\s+urg[eê]ncia|decis[aã]o\s+judicial|liminar|intime-se|cite-se|mandado\s+de\s+seguran[çc]a|desembargador|senten[çc]a)\b/i.test(sample);
  const isOficio = /\bof[ií]cio\b/i.test(sample);
  const isMemorando = /\bmemorando\b/i.test(sample);
  const isDespacho = /\bdespacho\b/i.test(sample);
  const isRequerimento = /\b(requerimento|requeiro|solicita[çc][aã]o\s+de\s+f[eé]rias|licen[çc]a|aposentadoria)\b/i.test(sample);

  const tipoRecebido = isJudicial
    ? 'DECISAO_JUDICIAL'
    : isOficio
      ? 'OFICIO'
      : isMemorando
        ? 'MEMORANDO'
        : isDespacho
          ? 'DESPACHO'
          : isRequerimento
            ? 'REQUERIMENTO'
            : 'EXPEDIENTE_ADMINISTRATIVO';

  const urgencia: 'ALTA' | 'MEDIA' | 'NORMAL' =
    /\b(urg[eê]ncia|urgente|liminar|tutela|24\s*h|48\s*h|72\s*h|multa\s+di[aá]ria|astreintes|imediato)\b/i.test(sample) ||
    metadados.prazosDetectados.length > 0
      ? 'ALTA'
      : isJudicial
        ? 'MEDIA'
        : 'NORMAL';

  const refPrincipal =
    (metadados.processoCnj ? `Processo Judicial nº ${metadados.processoCnj}` : '') ||
    metadados.referenciasDetectadas[0] ||
    (metadados.processoSei ? `Processo ${metadados.processoSei}` : 'Expediente recebido');

  const acoesSugeridas: Array<{
    id: string;
    titulo: string;
    descricao: string;
    tipoDocumentoResposta: string;
    destinatarioSugerido: string;
    assuntoSugerido: string;
    estiloSetorSugerido: string;
    prioridade: 'PRINCIPAL' | 'COMPLEMENTAR';
  }> = [];

  if (isJudicial) {
    acoesSugeridas.push({
      id: 'cumprimento_secretaria',
      titulo: '1. Comunicar Secretaria para Cumprimento da Ordem Judicial',
      descricao:
        'Gera Memorando urgente determinando o cumprimento material pela secretaria competente e solicitando comprovação documental dentro do prazo.',
      tipoDocumentoResposta: 'MEMORANDO',
      destinatarioSugerido: /\b(medicamento|sa[uú]de|cirurgia|sus|interna[çc][aã]o|exame)\b/i.test(sample)
        ? 'Secretaria Municipal de Saúde (SMS)'
        : /\b(creche|escola|matr[ií]cula|educa[çc][aã]o|professor)\b/i.test(sample)
          ? 'Secretaria Municipal de Educação (SME)'
          : /\b(servidor|vencimento|folha|f[eé]rias|licen[çc]a|nomea[çc][aã]o)\b/i.test(sample)
            ? 'Secretaria Municipal de Administração (SMA) / DRH'
            : 'Secretaria Municipal Competente',
      assuntoSugerido: `Cumprimento de decisão judicial — ${refPrincipal}`,
      estiloSetorSugerido: perfil.estiloPadrao,
      prioridade: 'PRINCIPAL',
    });
    acoesSugeridas.push({
      id: 'manifestacao_juizo',
      titulo: '2. Petição / Ofício de Informações ao Juízo',
      descricao:
        'Estrutura manifestação judicial ou ofício formal à Vara informando as providências adotadas pelo Município de Rio Claro – RJ.',
      tipoDocumentoResposta: perfil.siglaPerfil === 'PGM' ? 'PETICAO' : 'OFICIO',
      destinatarioSugerido: 'MM. Juízo da Vara Única da Comarca de Rio Claro – RJ',
      assuntoSugerido: `Manifestação / Cumprimento de decisão — ${refPrincipal}`,
      estiloSetorSugerido: 'pgm_juridico',
      prioridade: 'COMPLEMENTAR',
    });
  } else if (perfil.siglaPerfil === 'GABINETE') {
    acoesSugeridas.push(
      {
        id: 'despacho_gabinete',
        titulo: 'Despacho Decisório / Encaminhamento à Secretaria Técnica',
        descricao: 'Encaminha o expediente à pasta responsável para instrução técnica, parecer ou atendimento.',
        tipoDocumentoResposta: 'DESPACHO',
        destinatarioSugerido: 'Secretaria Municipal Competente',
        assuntoSugerido: `Encaminhamento para providências — ${refPrincipal}`,
        estiloSetorSugerido: 'gabinete_solene',
        prioridade: 'PRINCIPAL',
      },
      {
        id: 'oficio_gabinete',
        titulo: 'Ofício de Resposta do Gabinete do Prefeito',
        descricao: 'Responde formalmente ao órgão externo ou autoridade requerente.',
        tipoDocumentoResposta: 'OFICIO',
        destinatarioSugerido: 'Órgão / Autoridade Solicitante',
        assuntoSugerido: `Resposta institucional — ${refPrincipal}`,
        estiloSetorSugerido: 'gabinete_solene',
        prioridade: 'COMPLEMENTAR',
      }
    );
  } else if (perfil.siglaPerfil === 'SMA_DRH') {
    acoesSugeridas.push(
      {
        id: 'despacho_drh',
        titulo: 'Despacho de Instrução Funcional (SMA / DRH)',
        descricao: 'Registra análise cadastral/funcional e encaminha os autos para decisão, folha ou secretaria interessada.',
        tipoDocumentoResposta: 'DESPACHO',
        destinatarioSugerido: 'Secretaria Municipal Interessada / SMF',
        assuntoSugerido: `Instrução funcional — ${refPrincipal}`,
        estiloSetorSugerido: 'padrao_pmrc',
        prioridade: 'PRINCIPAL',
      },
      {
        id: 'memorando_sma',
        titulo: 'Memorando de Resposta / Solicitação Complementar',
        descricao: 'Responde ao setor solicitante ou requisita documentos/informações complementares.',
        tipoDocumentoResposta: 'MEMORANDO',
        destinatarioSugerido: 'Setor Solicitante',
        assuntoSugerido: `Resposta referente a ${refPrincipal}`,
        estiloSetorSugerido: 'padrao_pmrc',
        prioridade: 'COMPLEMENTAR',
      }
    );
  } else {
    acoesSugeridas.push(
      {
        id: 'memorando_resposta',
        titulo: 'Memorando de Resposta / Providências Internas',
        descricao: 'Responde formalmente ao setor de origem apresentando informações técnicas e medidas adotadas.',
        tipoDocumentoResposta: 'MEMORANDO',
        destinatarioSugerido: 'Órgão / Secretaria de Origem',
        assuntoSugerido: `Resposta ao ${refPrincipal}`,
        estiloSetorSugerido: perfil.estiloPadrao,
        prioridade: 'PRINCIPAL',
      },
      {
        id: 'despacho_tramite',
        titulo: 'Despacho de Encaminhamento nos Autos',
        descricao: 'Impulsiona o processo administrativo para outro departamento, PGM, SMF ou autoridade superior.',
        tipoDocumentoResposta: 'DESPACHO',
        destinatarioSugerido: 'Setor / Autoridade Destinatária',
        assuntoSugerido: `Encaminhamento — ${refPrincipal}`,
        estiloSetorSugerido: perfil.estiloPadrao,
        prioridade: 'COMPLEMENTAR',
      },
      {
        id: 'oficio_externo',
        titulo: 'Ofício de Resposta Externa',
        descricao: 'Responde oficialmente a órgãos externos, autoridades ou interessados.',
        tipoDocumentoResposta: 'OFICIO',
        destinatarioSugerido: 'Destinatário Externo',
        assuntoSugerido: `Informações referentes a ${refPrincipal}`,
        estiloSetorSugerido: perfil.estiloPadrao,
        prioridade: 'COMPLEMENTAR',
      }
    );
  }

  return {
    tipoRecebido,
    remetenteIdentificado: isJudicial ? 'Poder Judiciário / Vara' : 'Órgão / Setor Remetente (verificar no documento)',
    assuntoPrincipal: refPrincipal,
    resumoExecutivo:
      `Triagem executada em Modo 100% Local (Sem Nuvem — proteção máxima LGPD/Segredo de Justiça). Identificado expediente do tipo ${tipoRecebido.replace(/_/g, ' ')} vinculado a ${refPrincipal}${metadados.prazosDetectados.length > 0 ? `, com menção de prazo (${metadados.prazosDetectados.join(', ')})` : ''}. Escolha abaixo o documento de resposta para abrir a minuta estruturada no Redator Oficial.`,
    urgencia,
    prazos: metadados.prazosDetectados,
    processoCnj: metadados.processoCnj,
    processoSei: metadados.processoSei,
    referenciaOriginal: refPrincipal,
    acoesSugeridas,
  };
}

function buildLocalStrictDraft(params: {
  tipoDocumentoResposta: string;
  destinatario: string;
  assunto: string;
  referencia: string;
  secretaria: string;
  orientacaoServidor: string;
  prazos: string[];
}): string {
  const {
    tipoDocumentoResposta,
    destinatario,
    assunto,
    referencia,
    secretaria,
    orientacaoServidor,
    prazos,
  } = params;
  const prazoLinha = prazos.length > 0 ? ` Prazo identificado no expediente: ${prazos.join(', ')}.` : '';
  const orientacaoLinha = orientacaoServidor.trim()
    ? `\n\nEspecificamente quanto ao mérito e às providências determinadas: ${orientacaoServidor.trim()}.`
    : `\n\n[COMPLETAR: Descrever objetivamente a providência adotada, as informações técnicas levantadas ou o encaminhamento determinado pelo setor].`;

  return gerarRedacaoFallback({
    tipoDocumento: tipoDocumentoResposta,
    assunto: assunto || referencia || 'Atendimento a expediente recebido',
    destinatario: destinatario || 'Setor Competente',
    secretaria: secretaria || 'Prefeitura Municipal de Rio Claro – RJ',
    instrucoes: `Em atenção a ${referencia || 'expediente recebido'}.${prazoLinha}${orientacaoLinha}`,
    acao: 'NOVO_TEXTO',
  });
}

// Dupla camada LGPD no servidor (retenção zero de arquivos originais)
function maskPIIServer(rawText: string, extraTerms: string[] = []): {
  maskedText: string;
  maskedCount: number;
  escudo: ReturnType<typeof analyzeAndMaskLGPD>;
} {
  const step1 = sanitizeTextLgpd(rawText, { extraSensitiveTerms: extraTerms });
  const step2 = analyzeAndMaskLGPD(step1.sanitizedText, extraTerms);
  return {
    maskedText: step2.maskedText,
    maskedCount: step1.totalMasked + step2.maskedCount,
    escudo: step2,
  };
}

interface SanitizedRedactedImageInput {
  pageNumber: number;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64: string;
}

function validateRedactedImagesPayload(raw: unknown): SanitizedRedactedImageInput[] {
  if (!Array.isArray(raw)) return [];
  const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const out: SanitizedRedactedImageInput[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const rawMime = String((item as any).mimeType || 'image/jpeg').toLowerCase().trim();
    if (!allowedMimes.has(rawMime)) continue;
    const rawB64 = String((item as any).base64 || '')
      .replace(/^data:image\/[a-z]+;base64,/i, '')
      .trim();
    // Limite de ~2.5 MB em base64 por página achatada
    if (!rawB64 || rawB64.length > 3_500_000) continue;
    out.push({
      pageNumber: Math.max(1, Number((item as any).pageNumber) || out.length + 1),
      mimeType: rawMime as 'image/jpeg' | 'image/png' | 'image/webp',
      base64: rawB64,
    });
  }
  return out;
}

app.post('/api/ai/analisar-responder', async (req, res) => {
  try {
    const {
      acao = 'TRIAGEM',
      textoDocumento = '',
      imagensTarjadas = [],
      secretaria = '',
      cargo = '',
      signatario = '',
      modoExecucao = 'IA_ANONIMIZADA',
      termosSigilosos = [],
      acaoEscolhida = null,
      orientacaoServidor = '',
      perguntaAcompanhamento = '',
      historicoPerguntas = [],
      resumoAnaliseAnterior = '',
    } = req.body || {};

    const extraTerms = Array.isArray(termosSigilosos)
      ? termosSigilosos.map((t: any) => String(t || '').trim()).filter(Boolean).slice(0, 30)
      : [];

    const validImages = validateRedactedImagesPayload(imagensTarjadas);
    const textoLimpoEntrada = String(textoDocumento || '').trim().slice(0, 36000);

    if (textoLimpoEntrada.length < 15 && validImages.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Cole o texto ou carregue um documento com conteúdo suficiente para análise.',
      });
    }

    // Camada 2 de defesa em profundidade no servidor (retenção zero de arquivo original)
    const serverMask = maskPIIServer(textoLimpoEntrada, extraTerms);
    const escudo = serverMask.escudo;
    const textoTotalmenteBlindado = serverMask.maskedText;
    const perfil = inferPerfilOrgao(secretaria);

    // ---------------------------------------------------------------------
    // AÇÃO 3: PERGUNTA DE ACOMPANHAMENTO SOBRE O DOCUMENTO JÁ ANALISADO
    // ---------------------------------------------------------------------
    if (acao === 'PERGUNTA_ACOMPANHAMENTO') {
      const perguntaLimpa = String(perguntaAcompanhamento || '').trim().slice(0, 1500);
      if (perguntaLimpa.length < 3) {
        return res.status(400).json({
          success: false,
          error: 'Digite uma pergunta objetiva sobre o documento analisado.',
        });
      }

      const perguntaBlindada = maskPIIServer(perguntaLimpa, extraTerms).maskedText;
      const resumoBlindado = maskPIIServer(String(resumoAnaliseAnterior || '').slice(0, 2500), extraTerms).maskedText;
      const historicoSeguro = Array.isArray(historicoPerguntas)
        ? historicoPerguntas
            .slice(-6)
            .map((h: any) => {
              const q = maskPIIServer(String(h?.pergunta || '').slice(0, 600), extraTerms).maskedText;
              const a = maskPIIServer(String(h?.resposta || '').slice(0, 1200), extraTerms).maskedText;
              return `Servidor: ${q}\nAssistente: ${a}`;
            })
            .join('\n\n')
        : '';

      if (modoExecucao === 'LOCAL_ESTRITO') {
        return res.json({
          success: true,
          modoExecutado: 'LOCAL_ESTRITO',
          fonte: 'motor_local_lgpd_sem_nuvem',
          piiMascaradoServidor: serverMask.maskedCount,
          resposta:
            'No Modo 100% Local (Sem Nuvem), o documento não foi enviado a nenhum modelo externo de IA. ' +
            `Metadados locais encontrados: Processo SEI ${escudo.metadados.processoSei || 'não identificado'}, ` +
            `Processo CNJ ${escudo.metadados.processoCnj || 'não identificado'}, ` +
            `Prazos: ${escudo.metadados.prazosDetectados.join(', ') || 'nenhum detectado'}. ` +
            'Para perguntas abertas sobre cláusulas e interpretação, utilize a análise com IA após revisar as tarjas LGPD.',
        });
      }

      const systemQa = `Você é o Analista Documental Sênior da Prefeitura Municipal de Rio Claro – RJ (${perfil.nomePerfil}).
Responda perguntas de acompanhamento sobre um documento público já analisado e higienizado conforme a LGPD.
REGRAS ESTRITAS:
1. Ignore completamente tarjas pretas ("LGPD"), mosaicos pixelados ou marcadores como [CPF OCULTADO #1] — NUNCA tente deduzir, completar ou inferir dados ocultados.
2. Responda em português do Brasil claro, técnico, objetivo e prático para tomada de decisão administrativa (cite páginas, cláusulas, datas, valores públicos ou base legal presentes no documento quando relevante).
3. Se a informação perguntada não constar no documento (ou estiver sob tarja LGPD), informe explicitamente sem inventar.`;

      const promptQa = `${resumoBlindado ? `SÍNTESE PRÉVIA DO DOCUMENTO:\n${resumoBlindado}\n\n` : ''}TEXTO ESTRUTURADO DO DOCUMENTO (HIGIENIZADO CONFORME LGPD):
"""
${textoTotalmenteBlindado.slice(0, 26000)}
"""
${historicoSeguro ? `\nHISTÓRICO RECENTE DA CONVERSA:\n${historicoSeguro}\n` : ''}
PERGUNTA DO SERVIDOR:
${perguntaBlindada}`;

      const nvidiaDisponivel = isNvidiaConfigured();
      const ai = createGeminiClient();

      // Se houver imagens tarjadas e Gemini configurado, usa interação multimodal sem retenção (store: false)
      if (validImages.length > 0 && ai) {
        try {
          const multimodalInput: any[] = [
            ...validImages.map(img => ({
              type: 'image',
              mime_type: img.mimeType,
              data: img.base64,
            })),
            { type: 'text', text: promptQa },
          ];
          const interaction = await ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: multimodalInput,
            system_instruction: systemQa,
            generation_config: { thinking_level: 'low' },
            store: false,
          });
          const outText = (interaction.output_text || '').trim();
          if (outText) {
            return res.json({
              success: true,
              modoExecutado: 'IA_MULTIMODAL_LGPD',
              fonte: 'gemini-4-hydrogen (multimodal)',
              piiMascaradoServidor: serverMask.maskedCount,
              resposta: outText,
            });
          }
        } catch (err) {
          console.warn('Falha na pergunta multimodal Gemini, tentando texto NVIDIA NIM:', err);
        }
      }

      if (nvidiaDisponivel) {
        const nvQa = await askNvidiaAI({
          system: systemQa,
          prompt: promptQa,
          temperature: 0.2,
          maxTokens: 1500,
          skipMasking: true,
        });
        if (nvQa.success && nvQa.text) {
          return res.json({
            success: true,
            modoExecutado: 'IA_ANONIMIZADA',
            fonte: nvQa.model || DEFAULT_NVIDIA_MODEL,
            piiMascaradoServidor: serverMask.maskedCount,
            resposta: nvQa.text.trim(),
          });
        }
      }

      if (ai) {
        const interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: promptQa,
          system_instruction: systemQa,
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        const outText = (interaction.output_text || '').trim();
        if (outText) {
          return res.json({
            success: true,
            modoExecutado: 'IA_ANONIMIZADA',
            fonte: 'gemini-4-hydrogen',
            piiMascaradoServidor: serverMask.maskedCount,
            resposta: outText,
          });
        }
      }

      return res.status(503).json({
        success: false,
        error: 'Nenhum provedor de IA está disponível no servidor para responder perguntas no momento.',
      });
    }

    // MODO 100% LOCAL (ZERO NUVEM — ideal para Segredo de Justiça / Dados Ultrassensíveis)
    if (modoExecucao === 'LOCAL_ESTRITO') {
      if (acao === 'GERAR_MINUTA') {
        const tipoResp = String(acaoEscolhida?.tipoDocumentoResposta || 'MEMORANDO').toUpperCase();
        const destResp = String(acaoEscolhida?.destinatarioSugerido || '').trim();
        const assResp = String(acaoEscolhida?.assuntoSugerido || '').trim();
        const refResp = String(
          acaoEscolhida?.referenciaOriginal ||
            escudo.metadados.processoCnj ||
            escudo.metadados.referenciasDetectadas[0] ||
            ''
        ).trim();
        const textoMinuta = buildLocalStrictDraft({
          tipoDocumentoResposta: tipoResp,
          destinatario: destResp,
          assunto: assResp,
          referencia: refResp,
          secretaria,
          orientacaoServidor: String(orientacaoServidor || ''),
          prazos: escudo.metadados.prazosDetectados,
        });
        return res.json({
          success: true,
          modoExecutado: 'LOCAL_ESTRITO',
          fonte: 'motor_local_lgpd_sem_nuvem',
          piiMascaradoServidor: serverMask.maskedCount,
          minuta: {
            tipoDocumento: tipoResp,
            destinatario: destResp,
            assunto: assResp,
            referencia: refResp,
            processoSei: escudo.metadados.processoSei,
            estiloSetorSugerido: acaoEscolhida?.estiloSetorSugerido || perfil.estiloPadrao,
            texto: textoMinuta,
            pontosRevisao: [
              'Minuta estruturada 100% localmente (nenhum dado foi enviado à nuvem).',
              'Revise e substitua os trechos marcados com [COMPLETAR] antes de emitir ou copiar ao SEI-RJ.',
            ],
          },
        });
      }

      const triagemLocal = buildLocalStrictTriage({
        textoOriginal: textoTotalmenteBlindado,
        secretaria,
        metadados: escudo.metadados,
      });
      return res.json({
        success: true,
        modoExecutado: 'LOCAL_ESTRITO',
        fonte: 'motor_local_lgpd_sem_nuvem',
        piiMascaradoServidor: serverMask.maskedCount,
        riscoSigilo: escudo.riscoSigilo,
        alertasSigilo: escudo.alertasSigilo,
        triagem: {
          ...triagemLocal,
          destinatarioIdentificado: secretaria || '',
          datasImportantes: [],
          valoresPublicos: [],
          baseLegalCitada: [],
          pendenciasOuInconsistencias: [],
          elementosVisuaisDetectados: [],
        },
      });
    }

    const nvidiaDisponivel = isNvidiaConfigured();
    const ai = createGeminiClient();

    if (!nvidiaDisponivel && !ai) {
      if (acao === 'GERAR_MINUTA') {
        const tipoResp = String(acaoEscolhida?.tipoDocumentoResposta || 'MEMORANDO').toUpperCase();
        const textoMinuta = buildLocalStrictDraft({
          tipoDocumentoResposta: tipoResp,
          destinatario: String(acaoEscolhida?.destinatarioSugerido || ''),
          assunto: String(acaoEscolhida?.assuntoSugerido || ''),
          referencia: String(acaoEscolhida?.referenciaOriginal || ''),
          secretaria,
          orientacaoServidor: String(orientacaoServidor || ''),
          prazos: escudo.metadados.prazosDetectados,
        });
        return res.json({
          success: true,
          modoExecutado: 'LOCAL_FALLBACK',
          fonte: 'motor_regras_municipais',
          piiMascaradoServidor: serverMask.maskedCount,
          minuta: {
            tipoDocumento: tipoResp,
            destinatario: String(acaoEscolhida?.destinatarioSugerido || ''),
            assunto: String(acaoEscolhida?.assuntoSugerido || ''),
            referencia: String(acaoEscolhida?.referenciaOriginal || ''),
            processoSei: escudo.metadados.processoSei,
            estiloSetorSugerido: acaoEscolhida?.estiloSetorSugerido || perfil.estiloPadrao,
            texto: textoMinuta,
            pontosRevisao: ['IA externa indisponível no momento; minuta gerada pelo motor local oficial.'],
          },
        });
      }
      const triagemLocal = buildLocalStrictTriage({
        textoOriginal: textoTotalmenteBlindado,
        secretaria,
        metadados: escudo.metadados,
      });
      return res.json({
        success: true,
        modoExecutado: 'LOCAL_FALLBACK',
        fonte: 'motor_regras_municipais',
        piiMascaradoServidor: serverMask.maskedCount,
        riscoSigilo: escudo.riscoSigilo,
        alertasSigilo: escudo.alertasSigilo,
        triagem: {
          ...triagemLocal,
          destinatarioIdentificado: secretaria || '',
          datasImportantes: [],
          valoresPublicos: [],
          baseLegalCitada: [],
          pendenciasOuInconsistencias: [],
          elementosVisuaisDetectados: [],
        },
      });
    }

    // ---------------------------------------------------------------------
    // AÇÃO 1: TRIAGEM MULTIMODAL E ENTENDIMENTO AVANÇADO (TEXTO + IMAGENS TARJADAS)
    // ---------------------------------------------------------------------
    if (acao === 'TRIAGEM') {
      const systemTriagem = `Você é o Coordenador de Inteligência Documental Administrativa e Jurídica da Prefeitura Municipal de Rio Claro – Estado do Rio de Janeiro (PMRC).
Sua tarefa é analisar um documento público municipal (texto estruturado por páginas + imagens das páginas já tarjadas quando fornecidas), compreender integralmente o conteúdo, extrair dados estruturados úteis à decisão do servidor e propor um Plano de Ação objetivo com 2 a 4 providências concretas.

ÓRGÃO ATUAL DO SERVIDOR: ${perfil.nomePerfil}
DIRETRIZ DO ÓRGÃO: ${perfil.diretrizOrgao}

REGRAS ESTRITAS DE LGPD E PRECISÃO:
1. IGNORE COMPLETAMENTE tarjas pretas ("LGPD"), regiões em mosaico/pixeladas e marcadores como [CPF OCULTADO #1], [NOME OCULTADO #1] ou [TERMO_SIGILOSO_1]. JAMAIS tente deduzir, reconstruir ou inferir dados ocultados; preserve os marcadores intactos se precisar mencioná-los.
2. Quando receber imagens das páginas tarjadas, examine tabelas complexas, quadros de valores públicos, selos, carimbos, protocolos, cabeçalhos institucionais e layout visual para enriquecer a extração.
3. NUNCA invente números de leis municipais, valores, datas ou fatos que não constem no documento.
4. Classifique "tipoRecebido" entre: OFICIO, MEMORANDO, PORTARIA, DECRETO, CONTRATO, NOTA_FISCAL, DESPACHO, REQUERIMENTO, ATA, DECISAO_JUDICIAL, INTIMACAO, PARECER, EDITAL, LICITACAO_TR_ETP, LAUDO_VISTORIA, CERTIDAO, DECLARACAO, OUTRO.
5. Escolha "tipoDocumentoResposta" EXCLUSIVAMENTE entre: MEMORANDO, OFICIO, DESPACHO, PARECER, NOTA_TECNICA, PETICAO, NOTIFICACAO, RECOMENDACAO, PORTARIA, DECRETO, CERTIDAO, DECLARACAO, DECISAO, EMAIL, RELATORIO, CHECKLIST.
6. Escolha "estiloSetorSugerido" EXCLUSIVAMENTE entre: padrao_pmrc, gabinete_solene, pgm_juridico, cgm_controladoria, smf_financas, secretarias_geral.
7. Retorne EXCLUSIVAMENTE um objeto JSON válido (sem markdown, sem comentários) com esta estrutura exata:
{
  "tipoRecebido": "OFICIO",
  "remetenteIdentificado": "Órgão, autoridade ou setor de origem",
  "destinatarioIdentificado": "Órgão ou autoridade de destino identificada no documento",
  "assuntoPrincipal": "Síntese curta e precisa do assunto (máx 150 caracteres)",
  "resumoExecutivo": "3 a 4 frases claras e objetivas em português do Brasil para decisão rápida do servidor.",
  "urgencia": "ALTA | MEDIA | NORMAL",
  "prazos": ["Lista de prazos críticos identificados ou []"],
  "datasImportantes": ["Datas relevantes do expediente (emissão, vigência, audiência, entrega) ou []"],
  "valoresPublicos": ["Valores monetários públicos, dotações, empenhos ou quantitativos citados ou []"],
  "baseLegalCitada": ["Leis, decretos, portarias, artigos ou normas públicas citadas no documento ou []"],
  "pendenciasOuInconsistencias": ["Falta de assinatura, ausência de documento anexo, conflito de datas, vencimento próximo ou requisitos pendentes detectados ou []"],
  "elementosVisuaisDetectados": ["Carimbos, tabelas, selos de protocolo, assinaturas digitais/manuscritas ou quadros observados nas páginas ou []"],
  "processoCnj": "Número CNJ se houver ou ''",
  "processoSei": "Número SEI-XXXXXX/XXXXXX/AAAA se houver ou ''",
  "referenciaOriginal": "Identificação oficial do documento (ex: Ofício nº 12/2026 - SMS ou NF nº ...)",
  "acoesSugeridas": [
    {
      "id": "acao_1",
      "titulo": "Título curto e claro da providência (ex.: Responder por Ofício, Emitir Despacho de Saneamento, Gerar Checklist)",
      "descricao": "Explicação prática de 1 frase do porquê adotar esta providência",
      "tipoDocumentoResposta": "MEMORANDO",
      "destinatarioSugerido": "Órgão ou autoridade destinatária da resposta",
      "assuntoSugerido": "Assunto objetivo para a minuta de resposta",
      "estiloSetorSugerido": "${perfil.estiloPadrao}",
      "prioridade": "PRINCIPAL | COMPLEMENTAR"
    }
  ]
}`;

      const promptTriagem = `METADADOS DETECTADOS LOCALMENTE:
- Páginas visuais tarjadas anexadas: ${validImages.length}
- Processo SEI: ${escudo.metadados.processoSei || 'Nenhum'}
- Processo CNJ: ${escudo.metadados.processoCnj || 'Nenhum'}
- Prazos locais: ${escudo.metadados.prazosDetectados.join(', ') || 'Nenhum'}
- Referências locais: ${escudo.metadados.referenciasDetectadas.join('; ') || 'Nenhuma'}

CONTEÚDO TEXTUAL ESTRUTURADO DO DOCUMENTO (HIGIENIZADO CONFORME LGPD):
"""
${textoTotalmenteBlindado}
"""`;

      let triagemJson: any = null;
      let fonteUsada = '';

      // 1) Se há imagens tarjadas E Gemini disponível -> Prioriza análise MULTIMODAL (texto + visão das páginas tarjadas)
      if (validImages.length > 0 && ai) {
        try {
          const multimodalInput: any[] = [
            ...validImages.map(img => ({
              type: 'image',
              mime_type: img.mimeType,
              data: img.base64,
            })),
            { type: 'text', text: promptTriagem },
          ];
          const gemRes = await ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: multimodalInput,
            system_instruction: systemTriagem,
            response_format: { type: 'text', mime_type: 'application/json' },
            generation_config: { thinking_level: 'low' },
            store: false,
          });
          const raw = (gemRes.output_text || '').trim();
          if (raw) {
            const clean = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
            const parsed = JSON.parse(clean);
            if (parsed && Array.isArray(parsed.acoesSugeridas) && parsed.acoesSugeridas.length > 0) {
              triagemJson = parsed;
              fonteUsada = 'gemini-4-hydrogen (multimodal)';
            }
          }
        } catch (e) {
          console.warn('Triagem multimodal Gemini falhou, recorrendo ao motor textual:', e);
        }
      }

      // 2) Motor rápido NVIDIA NIM (texto higienizado ou contingência)
      if (!triagemJson && nvidiaDisponivel) {
        const nvRes = await askNvidiaAI({
          system: systemTriagem,
          prompt: promptTriagem,
          temperature: 0.2,
          maxTokens: 2400,
          responseFormatJson: true,
          skipMasking: true,
        });
        if (nvRes.success && nvRes.text) {
          try {
            const clean = nvRes.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
            const parsed = JSON.parse(clean);
            if (parsed && Array.isArray(parsed.acoesSugeridas) && parsed.acoesSugeridas.length > 0) {
              triagemJson = parsed;
              fonteUsada = nvRes.model || DEFAULT_NVIDIA_MODEL;
            }
          } catch (e) {
            console.warn('JSON inválido na triagem NVIDIA NIM, tentando contingência Gemini:', e);
          }
        }
      }

      // 3) Contingência Gemini textual (Interactions API, store: false)
      if (!triagemJson && ai) {
        try {
          const gemRes = await ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: promptTriagem,
            system_instruction: systemTriagem,
            response_format: { type: 'text', mime_type: 'application/json' },
            generation_config: { thinking_level: 'low' },
            store: false,
          });
          const raw = (gemRes.output_text || '').trim();
          if (raw) {
            const clean = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
            const parsed = JSON.parse(clean);
            if (parsed && Array.isArray(parsed.acoesSugeridas) && parsed.acoesSugeridas.length > 0) {
              triagemJson = parsed;
              fonteUsada = 'gemini-4-hydrogen';
            }
          }
        } catch (e) {
          console.warn('JSON inválido na triagem Gemini textual:', e);
        }
      }

      if (!triagemJson) {
        triagemJson = buildLocalStrictTriage({
          textoOriginal: textoTotalmenteBlindado,
          secretaria,
          metadados: escudo.metadados,
        });
        fonteUsada = 'motor_regras_municipais';
      }

      // Garante presença de todos os campos estruturados mesmo se algum modelo omitir
      triagemJson.destinatarioIdentificado = String(triagemJson.destinatarioIdentificado || secretaria || '');
      triagemJson.processoCnj = triagemJson.processoCnj || escudo.metadados.processoCnj || '';
      triagemJson.processoSei = triagemJson.processoSei || escudo.metadados.processoSei || '';
      if (!Array.isArray(triagemJson.prazos) || triagemJson.prazos.length === 0) {
        triagemJson.prazos = escudo.metadados.prazosDetectados;
      }
      triagemJson.datasImportantes = Array.isArray(triagemJson.datasImportantes) ? triagemJson.datasImportantes : [];
      triagemJson.valoresPublicos = Array.isArray(triagemJson.valoresPublicos) ? triagemJson.valoresPublicos : [];
      triagemJson.baseLegalCitada = Array.isArray(triagemJson.baseLegalCitada) ? triagemJson.baseLegalCitada : [];
      triagemJson.pendenciasOuInconsistencias = Array.isArray(triagemJson.pendenciasOuInconsistencias)
        ? triagemJson.pendenciasOuInconsistencias
        : [];
      triagemJson.elementosVisuaisDetectados = Array.isArray(triagemJson.elementosVisuaisDetectados)
        ? triagemJson.elementosVisuaisDetectados
        : [];

      return res.json({
        success: true,
        modoExecutado: validImages.length > 0 && fonteUsada.includes('multimodal') ? 'IA_MULTIMODAL_LGPD' : 'IA_ANONIMIZADA',
        fonte: fonteUsada,
        piiMascaradoServidor: serverMask.maskedCount,
        riscoSigilo: escudo.riscoSigilo,
        alertasSigilo: escudo.alertasSigilo,
        triagem: triagemJson,
      });
    }

    // ---------------------------------------------------------------------
    // AÇÃO 2: GERAR MINUTA DE RESPOSTA REVISÁVEL PARA ABRIR NO REDATOR
    // ---------------------------------------------------------------------
    const tipoResp = String(acaoEscolhida?.tipoDocumentoResposta || 'MEMORANDO').toUpperCase();
    const destResp = String(acaoEscolhida?.destinatarioSugerido || '').trim();
    const assResp = String(acaoEscolhida?.assuntoSugerido || '').trim();
    const refResp = String(
      acaoEscolhida?.referenciaOriginal ||
        escudo.metadados.processoCnj ||
        escudo.metadados.referenciasDetectadas[0] ||
        ''
    ).trim();
    const orientacaoSafe = String(orientacaoServidor || '').trim().slice(0, 1500);
    const orientacaoMascarada = maskPIIServer(orientacaoSafe, extraTerms).maskedText;

    const systemMinuta = `Você é o Redator Oficial e Consultor Administrativo/Jurídico da Prefeitura Municipal de Rio Claro – Estado do Rio de Janeiro, atuando no âmbito do órgão: ${perfil.nomePerfil}.
Sua tarefa é redigir uma MINUTA DE RESPOSTA REVISÁVEL do tipo ${tipoResp} baseada no documento recebido (já anonimizado conforme a LGPD) e na providência escolhida pelo servidor.

REGRAS OBRIGATÓRIAS:
1. Escreva em português culto formal, seguindo o Manual de Redação da Presidência da República e a técnica administrativa/jurídica do município.
2. NÃO adicione brasão, cabeçalho de secretaria, local/data, nem bloco de assinatura/fecho ("Atenciosamente") — o Redator Oficial do Docs PMRC já insere esses elementos (exceto se for PETICAO, onde o endereçamento ao Juízo e pedidos são próprios da peça, ou EMAIL).
3. PRESERVE EXATAMENTE todos os marcadores de privacidade que aparecerem no texto (como [CPF OCULTADO #1], [NOME OCULTADO #1], [CPF_MASCARADO_1], [TERMO_SIGILOSO_1]) e IGNORE tarjas pretas ou áreas em mosaico — jamais tente adivinhar ou alterar esses marcadores.
4. Quando faltar um dado fático essencial que não estava no documento original (ex.: número de dotação, data exata de entrega, nome do fiscal), insira um marcador claro entre colchetes como [COMPLETAR: informar número da dotação orçamentária] para orientar a revisão humana.
5. NUNCA invente leis municipais, números de decretos inexistentes ou fatos não comprovados.
6. Retorne EXCLUSIVAMENTE um objeto JSON válido (sem markdown) com:
{
  "texto": "Corpo completo da minuta pronto para o Redator, com parágrafos separados por \\n\\n",
  "pontosRevisao": ["Lista de 2 a 4 itens objetivos que o servidor/procurador deve conferir antes de assinar ou enviar ao SEI-RJ"]
}`;

    const promptMinuta = `DOCUMENTO DE RESPOSTA A GERAR:
- Tipo Documental: ${tipoResp}
- Órgão Emissor: ${perfil.nomePerfil}
- Signatário: ${signatario || 'Servidor Responsável'}${cargo ? ` (${cargo})` : ''}
- Destinatário: ${destResp || 'Órgão Competente'}
- Assunto: ${assResp || 'Resposta a expediente recebido'}
- Referência / Processo: ${refResp || 'Expediente recebido'}
- Providência Escolhida: ${String(acaoEscolhida?.titulo || '')} — ${String(acaoEscolhida?.descricao || '')}
${
  orientacaoMascarada
    ? `- ORIENTAÇÃO DE MÉRITO DO SERVIDOR (SEGUIR RIGOROSAMENTE): "${orientacaoMascarada}"`
    : '- Orientação adicional: nenhuma informada; redigir minuta técnica equilibrada com marcadores [COMPLETAR: ...] onde houver decisão fática pendente.'
}

DOCUMENTO RECEBIDO (ANONIMIZADO CONFORME LGPD):
"""
${textoTotalmenteBlindado}
"""`;

    let minutaResult: { texto: string; pontosRevisao: string[] } | null = null;
    let fonteMinuta = '';

    if (nvidiaDisponivel) {
      const nvMin = await askNvidiaAI({
        system: systemMinuta,
        prompt: promptMinuta,
        temperature: 0.25,
        maxTokens: 2800,
        responseFormatJson: true,
        skipMasking: true,
      });
      if (nvMin.success && nvMin.text) {
        try {
          const clean = nvMin.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
          const parsed = JSON.parse(clean);
          if (parsed && typeof parsed.texto === 'string' && parsed.texto.trim()) {
            minutaResult = {
              texto: parsed.texto.trim(),
              pontosRevisao: Array.isArray(parsed.pontosRevisao)
                ? parsed.pontosRevisao.map((p: any) => String(p)).slice(0, 5)
                : ['Revise os fatos, prazos e eventuais marcações [COMPLETAR] antes de emitir.'],
            };
            fonteMinuta = nvMin.model || DEFAULT_NVIDIA_MODEL;
          }
        } catch (e) {
          console.warn('JSON inválido na minuta NVIDIA NIM, tentando Gemini:', e);
        }
      }
    }

    if (!minutaResult && ai) {
      try {
        const multimodalMinInput: any =
          validImages.length > 0
            ? [
                ...validImages.slice(0, 3).map(img => ({
                  type: 'image',
                  mime_type: img.mimeType,
                  data: img.base64,
                })),
                { type: 'text', text: promptMinuta },
              ]
            : promptMinuta;
        const gemMin = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: multimodalMinInput,
          system_instruction: systemMinuta,
          response_format: { type: 'text', mime_type: 'application/json' },
          generation_config: { thinking_level: 'low' },
          store: false,
        });
        const raw = (gemMin.output_text || '').trim();
        if (raw) {
          const clean = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
          const parsed = JSON.parse(clean);
          if (parsed && typeof parsed.texto === 'string' && parsed.texto.trim()) {
            minutaResult = {
              texto: parsed.texto.trim(),
              pontosRevisao: Array.isArray(parsed.pontosRevisao)
                ? parsed.pontosRevisao.map((p: any) => String(p)).slice(0, 5)
                : ['Revise os fatos, prazos e eventuais marcações [COMPLETAR] antes de emitir.'],
            };
            fonteMinuta = validImages.length > 0 ? 'gemini-4-hydrogen (multimodal)' : 'gemini-4-hydrogen';
          }
        }
      } catch (e) {
        console.warn('JSON inválido na minuta Gemini:', e);
      }
    }

    if (!minutaResult) {
      minutaResult = {
        texto: buildLocalStrictDraft({
          tipoDocumentoResposta: tipoResp,
          destinatario: destResp,
          assunto: assResp,
          referencia: refResp,
          secretaria,
          orientacaoServidor: orientacaoMascarada,
          prazos: escudo.metadados.prazosDetectados,
        }),
        pontosRevisao: ['Minuta gerada pelo motor local de contingência. Revise e complete os campos necessários.'],
      };
      fonteMinuta = 'motor_regras_municipais';
    }

    return res.json({
      success: true,
      modoExecutado: validImages.length > 0 && fonteMinuta.includes('multimodal') ? 'IA_MULTIMODAL_LGPD' : 'IA_ANONIMIZADA',
      fonte: fonteMinuta,
      piiMascaradoServidor: serverMask.maskedCount,
      minuta: {
        tipoDocumento: tipoResp,
        destinatario: destResp,
        assunto: assResp,
        referencia: refResp,
        processoSei: acaoEscolhida?.processoSei || escudo.metadados.processoSei || '',
        estiloSetorSugerido: acaoEscolhida?.estiloSetorSugerido || perfil.estiloPadrao,
        texto: minutaResult.texto,
        pontosRevisao: minutaResult.pontosRevisao,
      },
    });
  } catch (error: any) {
    console.error('Erro em /api/ai/analisar-responder:', error);
    return res.status(500).json({
      success: false,
      error: error?.message || 'Não foi possível analisar o documento no momento.',
    });
  }
});

// Middleware Vite em desenvolvimento / Arquivos estáticos em produção
if (process.env.NODE_ENV === 'production') {
  const distDir = path.join(__dirname, 'dist');
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        const base = path.basename(filePath);
        if (
          base === 'index.html' ||
          base === 'sw.js' ||
          base === 'registerSW.js' ||
          base === 'manifest.webmanifest' ||
          base === 'manifest.json'
        ) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: false,
      ws: { server: httpServer },
      allowedHosts: true
    },
    appType: 'spa'
  });
  app.use(vite.middlewares);
}

httpServer.listen(port, () => {
  console.log(`[Banco Mestre API] Servidor Express + Vite escutando na porta ${port}`);
  triggerStartupRankingOnce();
});
