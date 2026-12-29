import type { RedatorBlockId } from '../components/RedatorStudioHelpers';

export type AuditoriaSecaoId =
  | 'cabecalho'
  | 'destinatario'
  | 'assunto'
  | 'vocativo'
  | 'corpo'
  | 'fecho'
  | 'assinatura';

export type AuditoriaCategoria =
  | 'ortografia'
  | 'redacao'
  | 'coerencia'
  | 'cabecalho'
  | 'assinatura'
  | 'conformidade';

export type AuditoriaSeveridade = 'erro' | 'atencao' | 'sugestao';

export type AuditoriaVeredito =
  | 'APROVADO'
  | 'AJUSTES_RECOMENDADOS'
  | 'REVISAO_NECESSARIA';

export type AuditoriaProfundidade = 'rapida' | 'aprofundada';

export interface ApontamentoAuditoria {
  id: string;
  secao: AuditoriaSecaoId;
  categoria: AuditoriaCategoria;
  severidade: AuditoriaSeveridade;
  titulo: string;
  trechoOriginal?: string;
  sugestaoCorrecao?: string;
  explicacao: string;
  origem: 'local' | 'ia';
  resolvido?: boolean;
  ignorado?: boolean;
}

export interface DocumentoAuditoriaPayload {
  tipoDocumento: string;
  tipoLabel: string;
  numero: string;
  data: string;
  secretaria: string;
  departamento: string;
  destinatario: string;
  totalDestinatarios: number;
  assunto: string;
  referenciaDoc: string;
  vocativo: string;
  texto: string;
  fecho: string;
  modoAssinatura: string;
  signatario: string;
  cargo: string;
  matricula: string;
  signatario2?: string;
  cargo2?: string;
  membrosComissaoCount?: number;
  membrosComissaoPreenchidos?: number;
  membrosComissaoResumo?: string;
  modoSeiAtivo: boolean;
  processoSei: string;
  processoSeiValido: boolean;
  somenteLocal?: boolean;
  profundidade?: AuditoriaProfundidade;
  achadosLocaisResumo?: string[];
  forcarNova?: boolean;
}

export interface DocumentoAuditoriaResultado {
  veredito: AuditoriaVeredito;
  resumoExecutivo: string;
  pontosFortes: string[];
  apontamentos: ApontamentoAuditoria[];
  auditadoEm: string;
  fonte: string;
  provedor?: string;
  piiProtegido?: boolean;
  somenteLocal?: boolean;
  profundidade?: AuditoriaProfundidade;
  failoverUsed?: boolean;
  latencyMs?: number;
  cacheHit?: boolean;
  docFingerprint?: string;
  emProgressoIA?: boolean;
}

/**
 * Gera uma assinatura rápida (FNV-1a) do conteúdo e metadados completos do documento para:
 * 1) Garantir isolamento entre documentos (nunca misturar balões de outro expediente);
 * 2) Detectar qualquer alteração em texto, data, referência, SEI ou assinatura/comissão;
 * 3) Sincronizar o aviso de conferência desatualizada com precisão.
 */
export function computeAuditoriaDocFingerprint(fields: {
  tipoDocumento: string;
  numero: string;
  data?: string;
  destinatario: string;
  assunto: string;
  referenciaDoc?: string;
  vocativo: string;
  texto: string;
  fecho: string;
  modoAssinatura?: string;
  signatario: string;
  cargo: string;
  signatario2?: string;
  cargo2?: string;
  membrosComissaoResumo?: string;
  modoSeiAtivo?: boolean;
  processoSei: string;
}): string {
  const raw = [
    fields.tipoDocumento || '',
    fields.numero || '',
    fields.data || '',
    fields.destinatario || '',
    fields.assunto || '',
    fields.referenciaDoc || '',
    fields.vocativo || '',
    fields.texto || '',
    fields.fecho || '',
    fields.modoAssinatura || '',
    fields.signatario || '',
    fields.cargo || '',
    fields.signatario2 || '',
    fields.cargo2 || '',
    fields.membrosComissaoResumo || '',
    fields.modoSeiAtivo ? 'SEI1' : 'SEI0',
    fields.processoSei || '',
  ].join('\u001f');

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${raw.length}`;
}

export const AUDITORIA_SECAO_LABELS: Record<AuditoriaSecaoId, string> = {
  cabecalho: 'Cabeçalho e Identificação',
  destinatario: 'Destinatário',
  assunto: 'Assunto / Ementa',
  vocativo: 'Vocativo',
  corpo: 'Corpo do Texto',
  fecho: 'Fecho Oficial',
  assinatura: 'Assinatura',
};

export const AUDITORIA_CATEGORIA_LABELS: Record<AuditoriaCategoria, string> = {
  ortografia: 'Ortografia e Gramática',
  redacao: 'Redação Oficial',
  coerencia: 'Coerência e Clareza',
  cabecalho: 'Cabeçalho e SEI',
  assinatura: 'Assinatura e Fecho',
  conformidade: 'Conformidade e LGPD',
};

export const AUDITORIA_SEVERIDADE_LABELS: Record<AuditoriaSeveridade, string> = {
  erro: 'Erro',
  atencao: 'Atenção',
  sugestao: 'Sugestão',
};

export function mapSecaoParaBlocoRedator(secao: AuditoriaSecaoId): RedatorBlockId {
  switch (secao) {
    case 'cabecalho':
    case 'destinatario':
    case 'assunto':
      return 'identificacao';
    case 'vocativo':
    case 'corpo':
      return 'redacao';
    case 'fecho':
    case 'assinatura':
      return 'assinatura';
  }
}

function stripRichSyntax(raw: string): string {
  return String(raw || '')
    .replace(/\{\{p:[^}]*\}\}/g, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/==([^=\n]+)==/g, '$1')
    .replace(/\^\^([^\^\n]+)\^\^/g, '$1')
    .replace(/,,([^,\n]+),,/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1');
}

function makeLocalId(prefix: string, idx: number): string {
  return `loc_${prefix}_${idx}`;
}

/**
 * Auditoria determinística instantânea (funciona 100% offline e complementa a auditoria por IA).
 * Verifica todos os elementos oficiais do documento segundo o Manual de Redação da Presidência
 * da República (MRPR) e as normas institucionais da PMRC.
 */
export function executarAuditoriaLocalDocumento(
  doc: DocumentoAuditoriaPayload
): ApontamentoAuditoria[] {
  const achados: ApontamentoAuditoria[] = [];
  const tipoUpper = (doc.tipoDocumento || '').toUpperCase();
  const textoLimpo = stripRichSyntax(doc.texto || '').trim();
  const destTrim = (doc.destinatario || '').trim();
  const assuntoTrim = (doc.assunto || '').trim();
  const vocativoTrim = (doc.vocativo || '').trim();
  const fechoTrim = (doc.fecho || '').trim();

  // 1. Cabeçalho / Identificação / SEI
  if (!doc.data.trim()) {
    achados.push({
      id: makeLocalId('data', 1),
      secao: 'cabecalho',
      categoria: 'cabecalho',
      severidade: 'erro',
      titulo: 'Local e data ausentes',
      explicacao: 'Todo expediente oficial deve informar município e data por extenso (ex.: Rio Claro – RJ, 23 de dezembro de 2026).',
      origem: 'local',
    });
  }

  if (doc.processoSei.trim() && !doc.processoSeiValido) {
    achados.push({
      id: makeLocalId('sei', 1),
      secao: 'cabecalho',
      categoria: 'cabecalho',
      severidade: 'erro',
      titulo: 'Formato do Nº Processo SEI-RJ inválido',
      trechoOriginal: doc.processoSei.trim(),
      explicacao: 'O número do SEI-RJ deve seguir o padrão estadual SEI-XXXXXX/XXXXXX/AAAA.',
      origem: 'local',
    });
  }

  // 2. Destinatário
  const precisaDestinatario = !['DECRETO', 'PORTARIA', 'PROJETO_LEI', 'ATA', 'CERTIDAO', 'DECLARACAO', 'EDITAL', 'RESOLUCAO', 'INSTRUCAO_NORMATIVA'].includes(tipoUpper);
  if (precisaDestinatario && !destTrim && doc.totalDestinatarios === 0) {
    achados.push({
      id: makeLocalId('dest', 1),
      secao: 'destinatario',
      categoria: 'cabecalho',
      severidade: 'erro',
      titulo: 'Destinatário não informado',
      explicacao: `Informe o órgão, autoridade ou setor destinatário deste ${doc.tipoLabel} antes da emissão.`,
      origem: 'local',
    });
  }

  if (tipoUpper === 'MEMORANDO' && /\b(minist[eé]rio p[uú]blico|tribunal|juiz|ju[ií]zo|c[aâ]mara municipal|defensoria|pol[ií]cia|governador|delegacia)\b/i.test(destTrim)) {
    achados.push({
      id: makeLocalId('especie_dest', 1),
      secao: 'destinatario',
      categoria: 'cabecalho',
      severidade: 'atencao',
      titulo: 'Espécie Memorando para órgão externo',
      trechoOriginal: destTrim,
      explicacao: 'Memorandos são usados para comunicação interna entre setores da Prefeitura. Para órgãos externos ou autoridades de outros Poderes, recomenda-se usar Ofício.',
      origem: 'local',
    });
  }

  // 3. Assunto / Ementa
  if (!assuntoTrim) {
    achados.push({
      id: makeLocalId('assunto', 1),
      secao: 'assunto',
      categoria: 'cabecalho',
      severidade: 'erro',
      titulo: 'Assunto / Ementa em branco',
      explicacao: 'O assunto resume o objeto do expediente e facilita o protocolo, a busca no Livro e a tramitação no SEI-RJ.',
      origem: 'local',
    });
  } else if (assuntoTrim.length > 180) {
    achados.push({
      id: makeLocalId('assunto_longo', 1),
      secao: 'assunto',
      categoria: 'redacao',
      severidade: 'sugestao',
      titulo: 'Assunto muito extenso',
      trechoOriginal: assuntoTrim.slice(0, 70),
      explicacao: 'Prefira um assunto conciso e objetivo (idealmente até 120 caracteres), deixando os detalhes para o primeiro parágrafo.',
      origem: 'local',
    });
  } else if (assuntoTrim.endsWith('.') && tipoUpper !== 'DECRETO' && tipoUpper !== 'PORTARIA' && tipoUpper !== 'PROJETO_LEI') {
    achados.push({
      id: makeLocalId('assunto_ponto', 1),
      secao: 'assunto',
      categoria: 'redacao',
      severidade: 'sugestao',
      titulo: 'Ponto final dispensável no Assunto',
      trechoOriginal: assuntoTrim,
      sugestaoCorrecao: assuntoTrim.replace(/\.+$/, ''),
      explicacao: 'Pelo Manual de Redação Oficial, a linha de Assunto em ofícios e memorandos dispensa ponto final.',
      origem: 'local',
    });
  }

  // 4. Vocativo e coerência com Fecho Oficial (MRPR)
  const ehAtoSoleneOuNormativo = [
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
  const autoridadeSuperiorRegex =
    /\b(prefeit[oa]|excelent[ií]ssim[oa]|juiz|ju[ií]za|desembargador|promotor|procurador-geral|ministr[oa]|governador|deputad[oa]|senador|vereador|presidente da c[aâ]mara)\b/i;
  const ehAutoridadeSuperior = autoridadeSuperiorRegex.test(`${destTrim} ${vocativoTrim}`);

  if (!ehAtoSoleneOuNormativo && vocativoTrim && !/[,:]$/.test(vocativoTrim)) {
    achados.push({
      id: makeLocalId('voc_virgula', 1),
      secao: 'vocativo',
      categoria: 'ortografia',
      severidade: 'atencao',
      titulo: 'Vocativo sem vírgula final',
      trechoOriginal: vocativoTrim,
      sugestaoCorrecao: `${vocativoTrim},`,
      explicacao: 'Na norma oficial, o vocativo deve ser encerrado por vírgula (ex.: "Prezado(a) Senhor(a),").',
      origem: 'local',
    });
  }

  if (fechoTrim) {
    if (!ehAtoSoleneOuNormativo && ehAutoridadeSuperior && /^atenciosamente/i.test(fechoTrim)) {
      achados.push({
        id: makeLocalId('fecho_hierarquia', 1),
        secao: 'fecho',
        categoria: 'assinatura',
        severidade: 'atencao',
        titulo: 'Fecho recomendado: "Respeitosamente,"',
        trechoOriginal: fechoTrim,
        sugestaoCorrecao: 'Respeitosamente,',
        explicacao: 'Pelo Manual de Redação da Presidência da República, emprega-se "Respeitosamente," para autoridades superiores (Prefeito, Juízes, Promotores, Presidente da Câmara, Governador).',
        origem: 'local',
      });
    }
    if (!/[,.\u2026]$/.test(fechoTrim)) {
      achados.push({
        id: makeLocalId('fecho_pont', 1),
        secao: 'fecho',
        categoria: 'ortografia',
        severidade: 'sugestao',
        titulo: 'Fecho sem vírgula final',
        trechoOriginal: fechoTrim,
        sugestaoCorrecao: `${fechoTrim},`,
        explicacao: 'O fecho oficial ("Atenciosamente," ou "Respeitosamente,") deve terminar com vírgula.',
        origem: 'local',
      });
    }
  } else if (precisaDestinatario && !ehAtoSoleneOuNormativo && tipoUpper !== 'DESPACHO') {
    achados.push({
      id: makeLocalId('fecho_ausente', 1),
      secao: 'fecho',
      categoria: 'assinatura',
      severidade: 'atencao',
      titulo: 'Fecho oficial ausente',
      sugestaoCorrecao: ehAutoridadeSuperior ? 'Respeitosamente,' : 'Atenciosamente,',
      explicacao: 'Inclua o fecho oficial padronizado ("Atenciosamente," ou "Respeitosamente,") antes da assinatura.',
      origem: 'local',
    });
  }

  // 5. Corpo do Texto — campos pendentes, clichês/vícios, repetições, espaços e LGPD
  if (textoLimpo.length < 20) {
    achados.push({
      id: makeLocalId('corpo_curto', 1),
      secao: 'corpo',
      categoria: 'coerencia',
      severidade: 'erro',
      titulo: 'Corpo do documento muito curto ou vazio',
      explicacao: 'Desenvolva a exposição do assunto, a justificativa administrativa e a providência ou solicitação esperada.',
      origem: 'local',
    });
  } else {
    // Campos [ENTRE COLCHETES] não preenchidos
    const placeholders = Array.from(new Set(textoLimpo.match(/\[[^\]]{2,80}\]/g) || []));
    placeholders.slice(0, 5).forEach((ph, idx) => {
      achados.push({
        id: makeLocalId('campo', idx + 1),
        secao: 'corpo',
        categoria: 'conformidade',
        severidade: 'erro',
        titulo: 'Campo entre colchetes não preenchido',
        trechoOriginal: ph,
        explicacao: `O marcador ${ph} ainda precisa ser substituído pela informação real antes da emissão.`,
        origem: 'local',
      });
    });

    // Palavras repetidas em sequência (ex.: "que que", "de de", "o o")
    const dupWordRegex = /\b([A-Za-zÀ-ÿ]{2,})\s+\1\b/gi;
    let mDup: RegExpExecArray | null;
    let dupIdx = 0;
    while ((mDup = dupWordRegex.exec(textoLimpo)) !== null && dupIdx < 3) {
      const original = mDup[0];
      const single = mDup[1];
      dupIdx += 1;
      achados.push({
        id: makeLocalId('rep', dupIdx),
        secao: 'corpo',
        categoria: 'ortografia',
        severidade: 'erro',
        titulo: 'Palavra repetida em sequência',
        trechoOriginal: original,
        sugestaoCorrecao: single,
        explicacao: `A palavra "${single}" aparece duplicada em "${original}".`,
        origem: 'local',
      });
    }

    // Vícios comuns de redação oficial (MRPR)
    const viciosOficiais: Array<{
      regex: RegExp;
      titulo: string;
      sugestao: (match: string) => string;
      explicacao: string;
      severidade: AuditoriaSeveridade;
    }> = [
      {
        regex: /\bvenho\s+(?:atrav[eé]s|por\s+meio)\s+dest[ea]\b/gi,
        titulo: 'Fórmula arcaica de abertura',
        sugestao: () => 'Comunico / Encaminho',
        explicacao: 'O Manual de Redação Oficial recomenda iniciar de forma direta e impessoal, evitando "venho através deste" (prefira "Encaminho...", "Solicito..." ou "Informo...").',
        severidade: 'sugestao',
      },
      {
        regex: /\ba\s+n[ií]vel\s+de\b/gi,
        titulo: 'Expressão inadequada ("a nível de")',
        sugestao: () => 'em âmbito de',
        explicacao: 'Prefira "em âmbito de", "no plano de" ou "quanto a" em textos oficiais.',
        severidade: 'atencao',
      },
      {
        regex: /\bface\s+ao\s+exposto\b/gi,
        titulo: 'Regência de "em face de"',
        sugestao: () => 'Diante do exposto',
        explicacao: 'A forma culta e recomendada na redação oficial é "Diante do exposto" ou "Em face do exposto".',
        severidade: 'atencao',
      },
      {
        regex: /\bsegue\s+em\s+anexo\b/gi,
        titulo: 'Uso de "em anexo"',
        sugestao: () => 'segue anexo',
        explicacao: 'Na norma culta, "anexo" concorda com o substantivo (ex.: "segue anexa a planilha" ou "seguem anexos os documentos").',
        severidade: 'sugestao',
      },
      {
        regex: /\bestar\s+(?:enviando|encaminhando|solicitando|verificando|informando|realizando|analisando)\b/gi,
        titulo: 'Gerundismo no texto oficial',
        sugestao: (m) => {
          const ger = m.split(/\s+/)[1]?.toLowerCase() || '';
          const map: Record<string, string> = {
            enviando: 'enviar',
            encaminhando: 'encaminhar',
            solicitando: 'solicitar',
            verificando: 'verificar',
            informando: 'informar',
            realizando: 'realizar',
            analisando: 'analisar',
          };
          return map[ger] || m;
        },
        explicacao: 'Evite construções com gerundismo ("estar enviando"); use o verbo direto no infinitivo ou futuro.',
        severidade: 'atencao',
      },
    ];

    let vicioIdx = 0;
    for (const regra of viciosOficiais) {
      const found = textoLimpo.match(regra.regex);
      if (found && found[0] && vicioIdx < 4) {
        vicioIdx += 1;
        achados.push({
          id: makeLocalId('vicio', vicioIdx),
          secao: 'corpo',
          categoria: 'redacao',
          severidade: regra.severidade,
          titulo: regra.titulo,
          trechoOriginal: found[0],
          sugestaoCorrecao: regra.sugestao(found[0]),
          explicacao: regra.explicacao,
          origem: 'local',
        });
      }
    }

    // Parágrafos excessivamente longos (prejudicam compreensão)
    const paragrafos = textoLimpo.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
    const pLongo = paragrafos.find(p => p.length > 700 && !p.startsWith('|'));
    if (pLongo) {
      const inicioParagrafo = pLongo.split(/\s+/).slice(0, 7).join(' ');
      achados.push({
        id: makeLocalId('par_longo', 1),
        secao: 'corpo',
        categoria: 'coerencia',
        severidade: 'sugestao',
        titulo: 'Parágrafo muito extenso',
        trechoOriginal: inicioParagrafo,
        explicacao: 'Este parágrafo tem mais de 700 caracteres. Dividi-lo em dois parágrafos objetivos melhora a legibilidade e a compreensão administrativa.',
        origem: 'local',
      });
    }

    // Atenção LGPD (CPF completo exposto no corpo)
    const cpfMatch = textoLimpo.match(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/);
    if (cpfMatch && cpfMatch[0]) {
      achados.push({
        id: makeLocalId('lgpd_cpf', 1),
        secao: 'corpo',
        categoria: 'conformidade',
        severidade: 'atencao',
        titulo: 'CPF completo visível no corpo (LGPD)',
        trechoOriginal: cpfMatch[0],
        explicacao: 'Confirme se a divulgação integral do CPF é estritamente necessária (Lei 13.709/2018). Em publicações ou circulares, prefira mascarar dígitos intermediários.',
        origem: 'local',
      });
    }
  }

  // 6. Assinatura
  const ehComissao = doc.modoAssinatura !== 'INDIVIDUAL' && doc.modoAssinatura !== 'DUPLA_REFERENDO';
  if (!ehComissao) {
    if (!doc.signatario.trim()) {
      achados.push({
        id: makeLocalId('sig_nome', 1),
        secao: 'assinatura',
        categoria: 'assinatura',
        severidade: 'erro',
        titulo: 'Signatário não preenchido',
        explicacao: 'Informe o nome completo da autoridade ou servidor responsável pela assinatura no Bloco 03.',
        origem: 'local',
      });
    }
    if (doc.signatario.trim() && !doc.cargo.trim()) {
      achados.push({
        id: makeLocalId('sig_cargo', 1),
        secao: 'assinatura',
        categoria: 'assinatura',
        severidade: 'atencao',
        titulo: 'Cargo ou função do signatário vazio',
        explicacao: 'Inclua o cargo efetivo, cargo em comissão ou função gratificada abaixo do nome do signatário.',
        origem: 'local',
      });
    }
    if (doc.modoAssinatura === 'DUPLA_REFERENDO' && !(doc.signatario2 || '').trim()) {
      achados.push({
        id: makeLocalId('sig2', 1),
        secao: 'assinatura',
        categoria: 'assinatura',
        severidade: 'erro',
        titulo: '2ª assinatura (Referendo) incompleta',
        explicacao: 'O modo Assinatura Dupla / Referendo está ativo, mas o nome da 2ª autoridade não foi preenchido.',
        origem: 'local',
      });
    }
    if (
      ['DECRETO', 'PROJETO_LEI'].includes(tipoUpper) &&
      doc.modoAssinatura === 'INDIVIDUAL'
    ) {
      achados.push({
        id: makeLocalId('dupla_rec', 1),
        secao: 'assinatura',
        categoria: 'assinatura',
        severidade: 'sugestao',
        titulo: 'Considere Assinatura Dupla / Referendo',
        explicacao: `Em ${doc.tipoLabel}, costuma-se utilizar assinatura do Prefeito com referendo do Secretário da pasta ou Procurador-Geral.`,
        origem: 'local',
      });
    }
  } else {
    if ((doc.membrosComissaoPreenchidos || 0) < 2) {
      achados.push({
        id: makeLocalId('comissao', 1),
        secao: 'assinatura',
        categoria: 'assinatura',
        severidade: 'atencao',
        titulo: 'Membros da comissão incompletos',
        explicacao: 'Preencha ao menos Presidente e Secretário (ou trio completo) no Bloco 03 e clique em "Sincronizar no Texto".',
        origem: 'local',
      });
    }
  }

  return achados;
}

/**
 * Deduplica e mescla apontamentos locais + IA ordenando estritamente na ordem de leitura do documento
 * (Cabeçalho -> Destinatário -> Assunto -> Vocativo -> Corpo na ordem real dos parágrafos -> Fecho -> Assinatura),
 * garantindo que os balões numerados (1, 2, 3...) nunca cruzem linhas ou fiquem fora de sequência.
 */
export function mesclarApontamentosAuditoria(
  locais: ApontamentoAuditoria[],
  daIa: ApontamentoAuditoria[],
  textoCorpoReferencia?: string
): ApontamentoAuditoria[] {
  const result: ApontamentoAuditoria[] = [];
  const seenKeys = new Set<string>();

  const makeKey = (a: ApontamentoAuditoria) => {
    const trecho = (a.trechoOriginal || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const titulo = (a.titulo || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 32);
    return trecho ? `${a.secao}|${trecho}` : `${a.secao}|${titulo}`;
  };

  for (const item of [...locais, ...daIa]) {
    if (!item || !item.titulo || !item.explicacao) continue;
    // Descarta sugestões inúteis onde original == sugestão
    if (
      item.trechoOriginal &&
      item.sugestaoCorrecao &&
      item.trechoOriginal.trim().toLowerCase() === item.sugestaoCorrecao.trim().toLowerCase()
    ) {
      continue;
    }
    const key = makeKey(item);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    result.push(item);
  }

  const sevWeight: Record<AuditoriaSeveridade, number> = {
    erro: 0,
    atencao: 1,
    sugestao: 2,
  };
  const secWeight: Record<AuditoriaSecaoId, number> = {
    cabecalho: 0,
    destinatario: 1,
    assunto: 2,
    vocativo: 3,
    corpo: 4,
    fecho: 5,
    assinatura: 6,
  };

  const corpoLower = stripRichSyntax(textoCorpoReferencia || '')
    .toLowerCase()
    .replace(/\s+/g, ' ');

  const getCorpoOffset = (a: ApontamentoAuditoria): number => {
    if (a.secao !== 'corpo' || !corpoLower || !a.trechoOriginal) return Number.MAX_SAFE_INTEGER;
    const needle = stripRichSyntax(a.trechoOriginal).toLowerCase().replace(/\s+/g, ' ').trim();
    if (!needle) return Number.MAX_SAFE_INTEGER;
    const idx = corpoLower.indexOf(needle);
    return idx !== -1 ? idx : Number.MAX_SAFE_INTEGER - 1;
  };

  return result.sort((a, b) => {
    if (secWeight[a.secao] !== secWeight[b.secao]) {
      return secWeight[a.secao] - secWeight[b.secao];
    }
    if (a.secao === 'corpo' && corpoLower) {
      const offA = getCorpoOffset(a);
      const offB = getCorpoOffset(b);
      if (offA !== offB) return offA - offB;
    }
    return sevWeight[a.severidade] - sevWeight[b.severidade];
  });
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildSnippetRegex(cleanSnippet: string, allowInlineTags: boolean): RegExp {
  const tokenPattern = (tok: string): string =>
    escapeRegExp(escapeHtmlAttr(tok))
      .replace(/[-–—]/g, '(?:-|–|—|&ndash;|&mdash;)')
      .replace(/["“”]/g, '(?:&quot;|"|“|”)')
      .replace(/['‘’]/g, "(?:'|&#39;|&apos;|‘|’)");

  const separator = allowInlineTags
    ? '(?:\\s|&nbsp;|<\\/?(?:strong|b|em|i|u|s|span|small)\\b[^>]*>)+'
    : '(?:\\s|&nbsp;)+';

  const core = cleanSnippet.split(' ').map(tokenPattern).join(separator);

  const firstAlnum = /[A-Za-zÀ-ÿ0-9]/.test(cleanSnippet[0]);
  const lastAlnum = /[A-Za-zÀ-ÿ0-9]/.test(cleanSnippet[cleanSnippet.length - 1]);
  const bounded =
    (firstAlnum ? '(?<![A-Za-zÀ-ÿ0-9])' : '') +
    core +
    (lastAlnum ? '(?![A-Za-zÀ-ÿ0-9])' : '');

  try {
    return new RegExp(bounded, 'i');
  } catch {
    return new RegExp(core, 'i');
  }
}

/**
 * Injeta marcações interativas (<mark data-audit-id="..."> + pino numerado <sup data-audit-id="...">)
 * diretamente nos trechos exatos do HTML da prévia A4, respeitando fronteiras de palavra
 * e tolerando tags inline (<strong>, <em>, <u>) sem jamais quebrar o HTML.
 * Usado EXCLUSIVAMENTE na visualização interativa em tela (nunca na impressão/PDF/Word).
 */
export function injectAuditHighlightsIntoHtml(
  html: string,
  apontamentosCorpo: Array<{ item: ApontamentoAuditoria; numero: number }>,
  activeAuditId: string | null
): { html: string; matchedIds: Set<string> } {
  const matchedIds = new Set<string>();
  if (!html || apontamentosCorpo.length === 0) {
    return { html, matchedIds };
  }

  let currentHtml = html;

  for (const { item, numero } of apontamentosCorpo) {
    if (item.resolvido || item.ignorado) continue;
    const rawSnippet = stripRichSyntax(item.trechoOriginal || '').trim();
    if (!rawSnippet || rawSnippet.length < 2) continue;

    const cleanSnippet = rawSnippet.replace(/\s+/g, ' ');
    const isActive = activeAuditId === item.id;
    const styleBase =
      item.severidade === 'erro'
        ? isActive
          ? 'background:#fecdd3;color:#881337;border-bottom:2px solid #e11d48;box-shadow:0 0 0 2px rgba(225,29,72,0.28);'
          : 'background:#ffe4e6;color:#9f1239;border-bottom:2px solid #f43f5e;'
        : item.severidade === 'atencao'
        ? isActive
          ? 'background:#fde68a;color:#78350f;border-bottom:2px solid #d97706;box-shadow:0 0 0 2px rgba(217,119,6,0.28);'
          : 'background:#fef3c7;color:#92400e;border-bottom:2px solid #f59e0b;'
        : isActive
        ? 'background:#bae6fd;color:#0c4a6e;border-bottom:2px solid #0284c7;box-shadow:0 0 0 2px rgba(2,132,199,0.28);'
        : 'background:#e0f2fe;color:#075985;border-bottom:2px solid #38bdf8;';

    const badgeBg =
      item.severidade === 'erro'
        ? '#e11d48'
        : item.severidade === 'atencao'
        ? '#d97706'
        : '#0284c7';

    const buildHighlightMarkup = (matchedText: string) =>
      `<mark data-audit-id="${escapeHtmlAttr(item.id)}" ` +
      `title="${escapeHtmlAttr(`#${numero} ${item.titulo} — Clique para abrir balão`)}" ` +
      `style="${styleBase}padding:0 2px;border-radius:3px;cursor:pointer;position:relative;transition:all .15s;">` +
      `${matchedText}` +
      `<sup data-audit-id="${escapeHtmlAttr(item.id)}" style="display:inline-flex;align-items:center;justify-content:center;margin-left:2px;min-width:14px;height:14px;padding:0 3px;border-radius:9999px;background:${badgeBg};color:#ffffff;font-family:ui-sans-serif,system-ui,sans-serif;font-size:9px;font-weight:700;line-height:1;vertical-align:super;cursor:pointer;">${numero}</sup>` +
      `</mark>`;

    // Passada 1: busca precisa dentro de um único nó de texto (com fronteiras de palavra)
    const regexNode = buildSnippetRegex(cleanSnippet, false);
    const parts = currentHtml.split(/(<[^>]+>)/g);
    let insideMark = false;
    let replaced = false;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (part.startsWith('<')) {
        if (/^<mark\b/i.test(part)) insideMark = true;
        else if (/^<\/mark>/i.test(part)) insideMark = false;
        continue;
      }
      if (insideMark || replaced) continue;

      const match = regexNode.exec(part);
      if (match) {
        const matchedText = match[0];
        parts[i] =
          part.slice(0, match.index) +
          buildHighlightMarkup(matchedText) +
          part.slice(match.index + matchedText.length);
        matchedIds.add(item.id);
        replaced = true;
      }
    }

    if (replaced) {
      currentHtml = parts.join('');
      continue;
    }

    // Passada 2: tolera tags inline (<strong>, <em>, <u>, <span>) no meio do trecho sem cruzar blocos ou <mark>
    const regexCrossInline = buildSnippetRegex(cleanSnippet, true);
    const segments = currentHtml.split(/(<mark\b[^>]*>[\s\S]*?<\/mark>)/gi);
    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s];
      if (!seg || /^<mark\b/i.test(seg)) continue;
      const mCross = regexCrossInline.exec(seg);
      if (mCross && mCross[0]) {
        const matchedSlice = mCross[0];
        // Garante equilíbrio de tags inline dentro do recorte para não quebrar a árvore DOM
        const openTags = (matchedSlice.match(/<(strong|b|em|i|u|s|span|small)\b[^>]*>/gi) || []).length;
        const closeTags = (matchedSlice.match(/<\/(strong|b|em|i|u|s|span|small)>/gi) || []).length;
        if (openTags === closeTags) {
          segments[s] =
            seg.slice(0, mCross.index) +
            buildHighlightMarkup(matchedSlice) +
            seg.slice(mCross.index + matchedSlice.length);
        } else {
          // Quando a tag inline começa antes ou termina depois, ancora apenas o pino numerado ao final sem quebrar a tag
          segments[s] =
            seg.slice(0, mCross.index + matchedSlice.length) +
            `<sup data-audit-id="${escapeHtmlAttr(item.id)}" title="${escapeHtmlAttr(`#${numero} ${item.titulo} — Clique para abrir balão`)}" style="display:inline-flex;align-items:center;justify-content:center;margin-left:2px;min-width:14px;height:14px;padding:0 3px;border-radius:9999px;background:${badgeBg};color:#ffffff;font-family:ui-sans-serif,system-ui,sans-serif;font-size:9px;font-weight:700;line-height:1;vertical-align:super;cursor:pointer;">${numero}</sup>` +
            seg.slice(mCross.index + matchedSlice.length);
        }
        matchedIds.add(item.id);
        replaced = true;
        break;
      }
    }

    if (replaced) {
      currentHtml = segments.join('');
    }
  }

  return { html: currentHtml, matchedIds };
}

/**
 * Substitui de forma segura a primeira ocorrência de trechoOriginal por sugestaoCorrecao
 * no texto bruto do Redator, respeitando fronteiras de palavra e preservando diretivas {{p:...}}.
 */
export function aplicarCorrecaoNoTextoBruto(
  textoAtual: string,
  trechoOriginal: string,
  sugestaoCorrecao: string
): { atualizado: string; aplicado: boolean } {
  const orig = stripRichSyntax(trechoOriginal || '').trim();
  const sug = (sugestaoCorrecao || '').trim();
  if (!orig || !sug || orig.toLowerCase() === sug.toLowerCase()) {
    return { atualizado: textoAtual, aplicado: false };
  }

  const firstAlnum = /[A-Za-zÀ-ÿ0-9]/.test(orig[0]);
  const lastAlnum = /[A-Za-zÀ-ÿ0-9]/.test(orig[orig.length - 1]);

  const tokenFlex = orig
    .split(/\s+/)
    .map(tok =>
      escapeRegExp(tok)
        .replace(/[-–—]/g, '[-–—]')
        .replace(/["“”]/g, '["“”]')
        .replace(/['‘’]/g, "['‘’]")
    )
    .join('\\s+');

  const boundedSource =
    (firstAlnum ? '(?<![A-Za-zÀ-ÿ0-9])' : '') +
    tokenFlex +
    (lastAlnum ? '(?![A-Za-zÀ-ÿ0-9])' : '');

  // 1) Tenta primeiro correspondência sensível a maiúsculas/minúsculas com fronteira de palavra
  try {
    const exactRx = new RegExp(boundedSource);
    if (exactRx.test(textoAtual)) {
      return {
        atualizado: textoAtual.replace(exactRx, sug),
        aplicado: true,
      };
    }
  } catch {
    const idxExact = textoAtual.indexOf(orig);
    if (idxExact !== -1) {
      return {
        atualizado:
          textoAtual.slice(0, idxExact) +
          sug +
          textoAtual.slice(idxExact + orig.length),
        aplicado: true,
      };
    }
  }

  // 2) Fallback case-insensitive mantendo fronteira de palavra
  try {
    const flexRx = new RegExp(boundedSource, 'i');
    if (flexRx.test(textoAtual)) {
      return {
        atualizado: textoAtual.replace(flexRx, sug),
        aplicado: true,
      };
    }
  } catch {
    const simpleRx = new RegExp(tokenFlex, 'i');
    if (simpleRx.test(textoAtual)) {
      return {
        atualizado: textoAtual.replace(simpleRx, sug),
        aplicado: true,
      };
    }
  }

  return { atualizado: textoAtual, aplicado: false };
}
