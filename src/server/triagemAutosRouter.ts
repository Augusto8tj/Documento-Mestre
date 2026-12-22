import express from 'express';
import { maskPIIReversible } from '../lib/piiMasking.ts';
import { isOllamaConfigured, routeTextCompletion } from '../ai/aiModelRouter.ts';

export const triagemAutosRouter = express.Router();

type ModoTriagem = 'SINDICANCIA_PAD' | 'PROCESSO_ADM' | 'REQUERIMENTO_RH' | 'OFICIO_DEMANDA';
type TipoDossieSugerido = 'SINDICANCIA' | 'PAD' | 'CAC_TAC' | 'PROCESSO_ADM';

interface PaginaEntrada {
  numero: number;
  texto: string;
  metodo?: string;
}

interface DocumentoEntrada {
  nomeArquivo: string;
  totalPaginas: number;
  paginasViaOcr?: number;
  paginas: PaginaEntrada[];
}

interface EtapaTrilhaRef {
  id: string;
  fase: number;
  titulo: string;
  obrigatoria: boolean;
  palavrasChaveMatch?: string[];
}

interface ContextoDossieEntrada {
  tipo?: string;
  titulo?: string;
  numeroProcesso?: string;
  portariaInstauracao?: string;
  dataInstauracao?: string;
  prazoDias?: number;
  sigiloso?: boolean;
  etapasTrilha?: EtapaTrilhaRef[];
}

interface ProximoPassoOrdenado {
  ordem: number;
  titulo: string;
  descricao: string;
  acaoTipo?:
    | 'CRIAR_DOSSIE'
    | 'ATUALIZAR_DOSSIE'
    | 'GERAR_PECA'
    | 'ABRIR_REDATOR'
    | 'ARQUIVAR_DRIVE'
    | 'PROVIDENCIA';
  etapaRitoId?: string;
}

const TRILHAS_PADRAO: Record<TipoDossieSugerido, EtapaTrilhaRef[]> = {
  SINDICANCIA: [
    { id: 'sind-denuncia', fase: 1, titulo: 'Registro de Ocorrência / Denúncia a Termo', obrigatoria: false, palavrasChaveMatch: ['denúncia', 'ocorrência', 'termo de ocorrência'] },
    { id: 'sind-representacao', fase: 1, titulo: 'Representação Disciplinar da Chefia', obrigatoria: false, palavrasChaveMatch: ['representação disciplinar', 'representação'] },
    { id: 'sind-portaria', fase: 1, titulo: 'Portaria de Instauração de Sindicância', obrigatoria: true, palavrasChaveMatch: ['portaria de instauração', 'instaura sindicância', 'comissão sindicante', 'portaria'] },
    { id: 'sind-ata-instalacao', fase: 1, titulo: 'Ata de Instalação e Deliberações da Comissão', obrigatoria: true, palavrasChaveMatch: ['ata de instalação', 'instalação e deliberações', 'instalação dos trabalhos'] },
    { id: 'sind-notificacao', fase: 2, titulo: 'Notificação Inicial do Servidor Investigado', obrigatoria: true, palavrasChaveMatch: ['notificação inicial', 'notificação prévia', 'notificação', 'citação'] },
    { id: 'sind-intimacao-testemunha', fase: 2, titulo: 'Intimação de Testemunha e Comunicação à Chefia', obrigatoria: false, palavrasChaveMatch: ['intimação de testemunha', 'intimação'] },
    { id: 'sind-oitiva', fase: 2, titulo: 'Termo de Oitiva de Testemunha / Declarante', obrigatoria: false, palavrasChaveMatch: ['termo de oitiva', 'oitiva', 'depoimento', 'declarações'] },
    { id: 'sind-interrogatorio', fase: 2, titulo: 'Termo de Interrogatório do Investigado', obrigatoria: false, palavrasChaveMatch: ['interrogatório'] },
    { id: 'sind-oficio-prorrogacao', fase: 3, titulo: 'Ofício de Pedido de Prorrogação de Prazo', obrigatoria: false, palavrasChaveMatch: ['pedido de prorrogação', 'solicitação de prorrogação'] },
    { id: 'sind-portaria-prorrogacao', fase: 3, titulo: 'Portaria de Prorrogação de Prazo', obrigatoria: false, palavrasChaveMatch: ['portaria de prorrogação', 'prorroga por', 'prorrogação de prazo'] },
    { id: 'sind-relatorio-final', fase: 4, titulo: 'Relatório Final Conclusivo da Sindicância', obrigatoria: true, palavrasChaveMatch: ['relatório final', 'relatório conclusivo'] },
    { id: 'sind-decisao', fase: 4, titulo: 'Decisão / Julgamento da Autoridade Superior', obrigatoria: true, palavrasChaveMatch: ['julgamento', 'decisão final', 'despacho decisório'] },
  ],
  PAD: [
    { id: 'pad-denuncia', fase: 1, titulo: 'Registro de Ocorrência / Representação Inicial', obrigatoria: false, palavrasChaveMatch: ['denúncia', 'representação'] },
    { id: 'pad-portaria', fase: 1, titulo: 'Portaria de Nomeação da Comissão de PAD', obrigatoria: true, palavrasChaveMatch: ['portaria', 'processo administrativo disciplinar', 'comissão processante'] },
    { id: 'pad-ata-instalacao', fase: 1, titulo: 'Ata de Instalação e Início dos Trabalhos', obrigatoria: true, palavrasChaveMatch: ['ata de instalação', 'instalação dos trabalhos', 'início dos trabalhos'] },
    { id: 'pad-citacao-inicial', fase: 2, titulo: 'Mandado de Citação Inicial / Notificação Prévia', obrigatoria: true, palavrasChaveMatch: ['citação inicial', 'mandado de citação', 'notificação prévia', 'citação'] },
    { id: 'pad-intimacao-testemunha', fase: 2, titulo: 'Intimação de Testemunha e Aviso à Chefia', obrigatoria: false, palavrasChaveMatch: ['intimação'] },
    { id: 'pad-oitiva', fase: 2, titulo: 'Termo de Oitiva de Testemunha / Declarante', obrigatoria: false, palavrasChaveMatch: ['termo de oitiva', 'oitiva', 'depoimento'] },
    { id: 'pad-interrogatorio', fase: 2, titulo: 'Termo de Interrogatório do(a) Acusado(a)', obrigatoria: true, palavrasChaveMatch: ['interrogatório'] },
    { id: 'pad-indiciacao', fase: 3, titulo: 'Termo de Indiciação e Citação para Defesa Escrita', obrigatoria: true, palavrasChaveMatch: ['termo de indiciação', 'indiciação', 'defesa escrita'] },
    { id: 'pad-oficio-prorrogacao', fase: 3, titulo: 'Ofício de Solicitação de Prorrogação de Prazo', obrigatoria: false, palavrasChaveMatch: ['solicitação de prorrogação', 'pedido de prorrogação'] },
    { id: 'pad-portaria-prorrogacao', fase: 3, titulo: 'Portaria de Prorrogação de Prazo do PAD', obrigatoria: false, palavrasChaveMatch: ['portaria de prorrogação', 'prorrogação de prazo'] },
    { id: 'pad-relatorio-final', fase: 4, titulo: 'Relatório Final Conclusivo do PAD', obrigatoria: true, palavrasChaveMatch: ['relatório final', 'relatório conclusivo'] },
    { id: 'pad-decisao', fase: 4, titulo: 'Decisão / Julgamento da Autoridade Superior', obrigatoria: true, palavrasChaveMatch: ['julgamento', 'decisão final'] },
  ],
  CAC_TAC: [
    { id: 'tac-ocorrencia', fase: 1, titulo: 'Registro de Ocorrência / Representação', obrigatoria: true, palavrasChaveMatch: ['ocorrência', 'representação'] },
    { id: 'tac-juntada', fase: 2, titulo: 'Termo de Juntada (Ficha Funcional e Requisitos)', obrigatoria: true, palavrasChaveMatch: ['juntada', 'ficha funcional'] },
    { id: 'tac-termo', fase: 3, titulo: 'Termo de Compromisso de Ajustamento de Conduta (CAC/TAC)', obrigatoria: true, palavrasChaveMatch: ['ajustamento de conduta', 'tac', 'cac'] },
    { id: 'tac-certidao-cumprimento', fase: 4, titulo: 'Certidão de Cumprimento Integral e Encerramento', obrigatoria: true, palavrasChaveMatch: ['certidão de cumprimento', 'cumprimento integral'] },
  ],
  PROCESSO_ADM: [
    { id: 'proc-abertura', fase: 1, titulo: 'Ofício / Memorando de Abertura', obrigatoria: true, palavrasChaveMatch: ['abertura', 'formalização', 'dfd', 'termo de referência'] },
    { id: 'proc-juntada', fase: 2, titulo: 'Termo de Juntada de Documentos', obrigatoria: false, palavrasChaveMatch: ['juntada', 'certidão', 'cotação', 'pesquisa de preços', 'dotação'] },
    { id: 'proc-despacho', fase: 3, titulo: 'Despacho de Instrução / Encaminhamento', obrigatoria: false, palavrasChaveMatch: ['despacho', 'parecer jurídico', 'encaminhamento'] },
    { id: 'proc-decisao', fase: 4, titulo: 'Decisão / Despacho Conclusivo', obrigatoria: true, palavrasChaveMatch: ['decisão', 'homologação', 'ratificação', 'contrato'] },
  ],
};

function normalizeStr(v: unknown, max = 300): string {
  return String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function parseBrDateToIso(br: string): string | undefined {
  const m = String(br || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return undefined;
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3]);
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12 || yyyy < 1990 || yyyy > 2100) return undefined;
  return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function restoreDeep<T>(value: T, restoreFn: (s: string) => string): T {
  if (typeof value === 'string') {
    return restoreFn(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => restoreDeep(item, restoreFn)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      out[k] = restoreDeep(v, restoreFn);
    }
    return out as T;
  }
  return value;
}

function extractFirstJsonObject(raw: string): any | null {
  const cleaned = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const slice = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(slice);
  } catch {
    return null;
  }
}

function detectarModoETipoAutomatico(documentos: DocumentoEntrada[]): {
  modo: ModoTriagem;
  tipoDossieSugerido?: TipoDossieSugerido;
  prazoDiasSugerido?: number;
  sigilosoSugerido: boolean;
} {
  const amostra = documentos
    .map((d) => `${d.nomeArquivo}\n${d.paginas.map((p) => p.texto).join('\n')}`)
    .join('\n')
    .slice(0, 28000);

  let scorePad = 0;
  let scoreSind = 0;
  let scoreTac = 0;
  let scoreProc = 0;
  let scoreRh = 0;
  let scoreOficio = 0;

  if (/processo\s+administrativo\s+disciplinar|\bpad\b|termo\s+de\s+indicia[çc][aã]o|comiss[aã]o\s+processante/i.test(amostra)) scorePad += 8;
  if (/mandado\s+de\s+cita[çc][aã]o|defensor\s+dativo|revelia|indiciad[oa]/i.test(amostra)) scorePad += 4;
  if (/sindic[aâ]ncia|comiss[aã]o\s+sindicante|sindicad[oa]/i.test(amostra)) scoreSind += 8;
  if (/portaria\s+de\s+instaura|ata\s+de\s+instala[çc][aã]o|termo\s+de\s+oitiva|interrogat[oó]rio|apura[çc][aã]o\s+de\s+irregularidade/i.test(amostra)) {
    scoreSind += 4;
    scorePad += 3;
  }
  if (/ajustamento\s+de\s+conduta|\bcac\b|\btac\b|compromiss[aá]ri[oa]/i.test(amostra)) scoreTac += 9;

  if (/termo\s+de\s+refer[eê]ncia|estudo\s+t[eé]cnico\s+preliminar|\betp\b|\bdfd\b|lei\s*(?:federal\s*)?n[º°.]?\s*14\.133|preg[aã]o|dispensa\s+de\s+licita|dota[çc][aã]o\s+or[çc]ament|nota\s+de\s+empenho|pesquisa\s+de\s+pre[çc]o|certid[aã]o\s+negativa|contrato\s+administrativo|termo\s+aditivo/i.test(amostra)) {
    scoreProc += 8;
  }

  if (/requerimento|venho\s+requerer|f[eé]rias\s+regulament|licen[çc]a[\s-]pr[eê]mio|licen[çc]a\s+m[eé]dica|averba[çc][aã]o\s+de\s+tempo|tri[eê]nio|progress[aã]o\s+funcional|adicional\s+por\s+tempo|atestado\s+m[eé]dico|per[ií]cia\s+m[eé]dica|contracheque/i.test(amostra)) {
    scoreRh += 7;
  }

  if (/minist[eé]rio\s+p[uú]blico|promotoria\s+de\s+justi[çc]a|tribunal\s+de\s+contas|\btce\b|poder\s+judici[aá]rio|comarca\s+de|c[aâ]mara\s+municipal|of[ií]cio\s+n[º°.]?\s*\d|requisita\s+informa[çc][oõ]es|no\s+prazo\s+de\s+\d+\s*(?:dias|horas)/i.test(amostra)) {
    scoreOficio += 6;
  }

  const maxDisc = Math.max(scorePad, scoreSind, scoreTac);
  if (maxDisc >= 6 && maxDisc >= scoreProc && maxDisc >= scoreRh) {
    if (scoreTac >= scorePad && scoreTac >= scoreSind) {
      return { modo: 'SINDICANCIA_PAD', tipoDossieSugerido: 'CAC_TAC', prazoDiasSugerido: 30, sigilosoSugerido: true };
    }
    if (scorePad > scoreSind) {
      return { modo: 'SINDICANCIA_PAD', tipoDossieSugerido: 'PAD', prazoDiasSugerido: 60, sigilosoSugerido: true };
    }
    return { modo: 'SINDICANCIA_PAD', tipoDossieSugerido: 'SINDICANCIA', prazoDiasSugerido: 30, sigilosoSugerido: true };
  }

  if (scoreProc >= 6 && scoreProc >= scoreRh && scoreProc >= scoreOficio) {
    return { modo: 'PROCESSO_ADM', tipoDossieSugerido: 'PROCESSO_ADM', prazoDiasSugerido: 30, sigilosoSugerido: false };
  }

  if (scoreRh >= 6 && scoreRh >= scoreOficio) {
    const sigiloso = /atestado|laudo|cid\b|sa[uú]de|m[eé]dic|cpf|matr[ií]cula/i.test(amostra);
    return { modo: 'REQUERIMENTO_RH', tipoDossieSugerido: undefined, sigilosoSugerido: sigiloso };
  }

  return {
    modo: 'OFICIO_DEMANDA',
    tipoDossieSugerido: undefined,
    sigilosoSugerido: /sigilo|segredo\s+de\s+justi[çc]a|cpf|menor|crian[çc]a/i.test(amostra),
  };
}

function detectarTipoPecaLocal(texto: string, nomeArquivo: string): {
  tipoPeca: string;
  keywords: string[];
} {
  const joined = `${nomeArquivo}\n${texto}`.toLowerCase();
  const checks: Array<{ regex: RegExp; tipoPeca: string; keywords: string[] }> = [
    {
      regex: /portaria[^\n]{0,80}(prorrog|reconvoc)/i,
      tipoPeca: 'Portaria de Prorrogação / Recondução',
      keywords: ['prorrogação', 'portaria'],
    },
    {
      regex: /portaria[^\n]{0,80}(instaur|sindic|pad|processo\s+administrativo\s+disciplinar|comiss)/i,
      tipoPeca: 'Portaria de Instauração',
      keywords: ['portaria', 'instauração'],
    },
    {
      regex: /ata\s+de\s+instala|termo\s+de\s+instala|instala[çc][aã]o\s+dos\s+trabalhos/i,
      tipoPeca: 'Ata de Instalação e Início dos Trabalhos',
      keywords: ['ata de instalação', 'instalação'],
    },
    {
      regex: /termo\s+de\s+indicia|indicia[çc][aã]o\s+do\s+servidor/i,
      tipoPeca: 'Termo de Indiciação',
      keywords: ['indiciação', 'termo de indicia'],
    },
    {
      regex: /mandado\s+de\s+cita|termo\s+de\s+cita|cita[çc][aã]o\s+para\s+defesa/i,
      tipoPeca: 'Mandado / Termo de Citação',
      keywords: ['citação', 'mandado'],
    },
    {
      regex: /notifica[çc][aã]o\s+(inicial|pr[eé]via)|intima[çc][aã]o/i,
      tipoPeca: 'Notificação / Intimação',
      keywords: ['notificação', 'intimação'],
    },
    {
      regex: /termo\s+de\s+(oitiva|depoimento|declara[çc][oõ]es|interrogat[oó]rio)/i,
      tipoPeca: 'Termo de Oitiva / Depoimento',
      keywords: ['oitiva', 'depoimento', 'interrogatório'],
    },
    {
      regex: /defesa\s+(pr[eé]via|escrita)|alega[çc][oõ]es\s+finais/i,
      tipoPeca: 'Defesa Escrita / Alegações',
      keywords: ['defesa', 'alegações'],
    },
    {
      regex: /relat[oó]rio\s+final|relat[oó]rio\s+conclusivo/i,
      tipoPeca: 'Relatório Final da Comissão',
      keywords: ['relatório final', 'relatório conclusivo'],
    },
    {
      regex: /julgamento|decis[aã]o\s+final|despacho\s+decis[oó]rio/i,
      tipoPeca: 'Decisão / Julgamento da Autoridade',
      keywords: ['julgamento', 'decisão'],
    },
    {
      regex: /certid[aã]o\s+negativa|cnd|regularidade\s+do\s+fgts|crf|cndt|d[ií]vida\s+ativa/i,
      tipoPeca: 'Certidão de Regularidade Fiscal / Trabalhista',
      keywords: ['certidão', 'cnd', 'fgts'],
    },
    {
      regex: /termo\s+de\s+refer[eê]ncia|estudo\s+t[eé]cnico\s+preliminar|\betp\b|documento\s+de\s+formaliza[çc][aã]o/i,
      tipoPeca: 'Termo de Referência / DFD / ETP',
      keywords: ['termo de referência', 'dfd', 'etp'],
    },
    {
      regex: /pesquisa\s+de\s+pre[çc]o|mapa\s+comparativo|cota[çc][aã]o|or[çc]amento/i,
      tipoPeca: 'Pesquisa de Preços / Cotação',
      keywords: ['pesquisa de preços', 'cotação'],
    },
    {
      regex: /dota[çc][aã]o\s+or[çc]ament[aá]ria|nota\s+de\s+empenho|reserva\s+or[çc]ament/i,
      tipoPeca: 'Dotação Orçamentária / Empenho',
      keywords: ['dotação', 'empenho'],
    },
    {
      regex: /parecer\s+jur[ií]dico|procuradoria\s+geral/i,
      tipoPeca: 'Parecer Jurídico',
      keywords: ['parecer jurídico'],
    },
    {
      regex: /termo\s+aditivo|contrato\s+administrativo|extrato\s+de\s+contrato/i,
      tipoPeca: 'Contrato Administrativo / Aditivo',
      keywords: ['contrato', 'aditivo'],
    },
    {
      regex: /requerimento|solicita[çc][aã]o\s+de\s+(f[eé]rias|licen[çc]a|averba[çc][aã]o|progress[aã]o|tri[eê]nio|adicional)/i,
      tipoPeca: 'Requerimento de Servidor (RH)',
      keywords: ['requerimento'],
    },
    {
      regex: /atestado\s+m[eé]dico|laudo\s+m[eé]dico|per[ií]cia\s+m[eé]dica/i,
      tipoPeca: 'Atestado / Laudo Médico',
      keywords: ['laudo', 'atestado'],
    },
    {
      regex: /of[ií]cio|minist[eé]rio\s+p[uú]blico|tribunal\s+de\s+contas|poder\s+judici[aá]rio|mandado/i,
      tipoPeca: 'Ofício / Demanda Externa',
      keywords: ['ofício', 'demanda'],
    },
    {
      regex: /despacho|encaminhamento|memorando/i,
      tipoPeca: 'Despacho / Memorando Administrativo',
      keywords: ['despacho', 'memorando'],
    },
  ];

  for (const c of checks) {
    if (c.regex.test(joined)) {
      return { tipoPeca: c.tipoPeca, keywords: c.keywords };
    }
  }
  return { tipoPeca: 'Documento / Peça Administrativa', keywords: [] };
}

function extrairMetadadosRegex(textoGlobal: string) {
  const procSeiMatch = textoGlobal.match(
    /SEI[-\s]?\d{4,6}\/\d{4,6}\/\d{4}|Processo(?:\s+Administrativo(?:\s+Disciplinar)?)?\s*n[º°.]?\s*[\d./-]+/i
  );
  const portInstMatch = textoGlobal.match(/Portaria\s*n[º°.]?\s*\d{1,5}\/\d{4}/i);
  const dataInstMatch = textoGlobal.match(/(\d{2}\/\d{2}\/\d{4})/);

  const investigadoMatch = textoGlobal.match(
    /(?:servidor(?:a)?\s+(?:investigad[oa]|sindicad[oa]|indiciad[oa]|acusad[oa])|investigad[oa]|sindicad[oa]|indiciad[oa]|requerente)\s*[:–-]?\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç\s]{4,70}?)(?:,|;|\.|matr[ií]cula|cpf|\n|$)/i
  );
  const matriculaMatch = textoGlobal.match(/matr[ií]cula\s*(?:n[º°.]?\s*)?[:–-]?\s*([0-9./-]{3,16})/i);
  const remetenteMatch = textoGlobal.match(
    /(Minist[eé]rio\s+P[uú]blico[^\n,;]{0,60}|Tribunal\s+de\s+Contas[^\n,;]{0,50}|C[aâ]mara\s+Municipal[^\n,;]{0,50}|Secretaria\s+Municipal\s+de\s+[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç\s]{3,50})/i
  );

  const comissaoMembros: Array<{ funcao: string; nome: string; matricula?: string; cargo?: string }> = [];
  const membroRegex =
    /(Presidente|Secret[aá]ri[oa]|Vogal|Membro)\s*[:–-]\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç\s]{4,65}?)(?:,|;|\.|matr[ií]cula|\n|$)/gi;
  let mExec: RegExpExecArray | null;
  while ((mExec = membroRegex.exec(textoGlobal)) !== null && comissaoMembros.length < 4) {
    const nome = normalizeStr(mExec[2], 80);
    if (nome.split(' ').length >= 2) {
      comissaoMembros.push({
        funcao: normalizeStr(mExec[1], 30),
        nome,
      });
    }
  }

  return {
    numeroProcesso: procSeiMatch ? procSeiMatch[0].trim() : undefined,
    portariaInstauracao: portInstMatch ? portInstMatch[0].trim() : undefined,
    dataInstauracao: dataInstMatch ? parseBrDateToIso(dataInstMatch[1]) : undefined,
    investigadoNome: investigadoMatch ? normalizeStr(investigadoMatch[1], 90) : undefined,
    investigadoMatricula: matriculaMatch ? normalizeStr(matriculaMatch[1], 30) : undefined,
    remetenteIdentificado: remetenteMatch ? normalizeStr(remetenteMatch[1], 100) : undefined,
    comissaoMembros: comissaoMembros.length > 0 ? comissaoMembros : undefined,
  };
}

function gerarProximosPassosPadrao(params: {
  modo: ModoTriagem;
  tipoDossieSugerido?: TipoDossieSugerido;
  temContextoDossie: boolean;
  nextEtapa?: EtapaTrilhaRef;
  primeiraPendencia?: { titulo: string; acaoRecomendada?: string };
}): ProximoPassoOrdenado[] {
  const passos: ProximoPassoOrdenado[] = [];
  let ordem = 1;

  if (!params.temContextoDossie && (params.modo === 'SINDICANCIA_PAD' || params.modo === 'PROCESSO_ADM')) {
    passos.push({
      ordem: ordem++,
      titulo: 'Vincular ou lançar em Processos & Dossiês',
      descricao:
        params.tipoDossieSugerido === 'PAD' || params.tipoDossieSugerido === 'SINDICANCIA'
          ? 'Confirme no radar abaixo se este procedimento já possui Dossiê aberto ou lance um novo Dossiê pré-preenchido para controlar prazos e a trilha de 4 fases.'
          : 'Salve ou vincule este expediente em Processos & Dossiês para manter a coleção cronológica e o controle de prazos.',
      acaoTipo: 'CRIAR_DOSSIE',
    });
  } else if (params.temContextoDossie) {
    passos.push({
      ordem: ordem++,
      titulo: 'Aplicar triagem ao Dossiê atual',
      descricao: 'Sincronize etapas concluídas, variáveis extraídas e prorrogações detectadas sem sobrescrever campos já preenchidos.',
      acaoTipo: 'ATUALIZAR_DOSSIE',
    });
  }

  if (params.nextEtapa) {
    passos.push({
      ordem: ordem++,
      titulo: `Gerar próxima peça: ${params.nextEtapa.titulo}`,
      descricao: `Peça obrigatória pendente na Fase ${params.nextEtapa.fase} para dar regularidade formal aos autos.`,
      acaoTipo: 'GERAR_PECA',
      etapaRitoId: params.nextEtapa.id,
    });
  } else if (params.primeiraPendencia) {
    passos.push({
      ordem: ordem++,
      titulo: params.primeiraPendencia.acaoRecomendada || params.primeiraPendencia.titulo,
      descricao: `Pendência prioritária identificada na análise: ${params.primeiraPendencia.titulo}.`,
      acaoTipo: 'ABRIR_REDATOR',
    });
  }

  passos.push({
    ordem: ordem++,
    titulo: 'Revisar e emitir minuta oficial no Redator',
    descricao: 'Abra a minuta sugerida com numeração oficial, papel timbrado institucional e registro automático no Livro.',
    acaoTipo: 'ABRIR_REDATOR',
  });

  passos.push({
    ordem: ordem++,
    titulo: 'Arquivar autos no Google Drive (Opcional)',
    descricao: 'Compacte e envie os documentos originais ou sanitizados para a pasta oficial do processo.',
    acaoTipo: 'ARQUIVAR_DRIVE',
  });

  return passos;
}

function executarTriagemHeuristicaLocal(
  modo: ModoTriagem,
  documentos: DocumentoEntrada[],
  contexto?: ContextoDossieEntrada,
  autoMeta?: {
    modoDetectadoAutomaticamente: boolean;
    tipoDossieSugerido?: TipoDossieSugerido;
    prazoDiasSugerido?: number;
    sigilosoSugerido: boolean;
  }
) {
  const tipoDossieSugerido: TipoDossieSugerido | undefined =
    (contexto?.tipo as TipoDossieSugerido | undefined) ||
    autoMeta?.tipoDossieSugerido ||
    (modo === 'SINDICANCIA_PAD' ? 'SINDICANCIA' : modo === 'PROCESSO_ADM' ? 'PROCESSO_ADM' : undefined);

  const etapasTrilha =
    Array.isArray(contexto?.etapasTrilha) && contexto!.etapasTrilha!.length > 0
      ? contexto!.etapasTrilha!
      : tipoDossieSugerido
      ? TRILHAS_PADRAO[tipoDossieSugerido]
      : [];

  const textoGlobal = documentos
    .map((d) => d.paginas.map((p) => p.texto).join('\n'))
    .join('\n\n');

  const pecasIdentificadas: Array<{
    id: string;
    arquivo: string;
    folhas: string;
    tipoPeca: string;
    numeroDocumento?: string;
    dataDocumento?: string;
    etapaRitoId?: string;
    resumo: string;
    situacao: 'REGULAR' | 'ATENCAO' | 'PENDENTE' | 'VENCIDO';
  }> = [];

  const prorrogacoesDetectadas: Array<{
    data: string;
    diasAdicionados: number;
    portaria?: string;
    motivo?: string;
  }> = [];

  const hojeIso = new Date().toISOString().slice(0, 10);
  let totalPaginasLidas = 0;
  let paginasViaOcr = 0;

  documentos.forEach((doc, docIdx) => {
    totalPaginasLidas += doc.paginas.length || doc.totalPaginas || 1;
    paginasViaOcr += doc.paginasViaOcr || 0;
    const textoDoc = doc.paginas.map((p) => p.texto).join('\n');
    const det = detectarTipoPecaLocal(textoDoc, doc.nomeArquivo);

    const numMatch = textoDoc.match(
      /(?:Portaria|Of[ií]cio|Memorando|Despacho|Contrato|Processo|Ata)\s*(?:n[º°.]?\s*)?(\d{1,5}(?:\/\d{2,4})?)/i
    );
    const dataMatch = textoDoc.match(/(\d{2}\/\d{2}\/\d{4})/);
    const dataIso = dataMatch ? parseBrDateToIso(dataMatch[1]) : undefined;

    let etapaMatchId: string | undefined;
    const lowerDoc = `${doc.nomeArquivo}\n${det.tipoPeca}\n${textoDoc.slice(0, 2500)}`.toLowerCase();
    for (const et of etapasTrilha) {
      const kws =
        Array.isArray(et.palavrasChaveMatch) && et.palavrasChaveMatch.length > 0
          ? et.palavrasChaveMatch
          : [et.titulo.toLowerCase()];
      if (kws.some((kw) => kw && lowerDoc.includes(kw.toLowerCase()))) {
        etapaMatchId = et.id;
        break;
      }
    }

    let situacao: 'REGULAR' | 'ATENCAO' | 'PENDENTE' | 'VENCIDO' = 'REGULAR';
    const validadeMatch = textoDoc.match(/(?:v[aá]lid[ao]\s+at[eé]|vencimento|validade)\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (validadeMatch) {
      const valIso = parseBrDateToIso(validadeMatch[1]);
      if (valIso && valIso < hojeIso) {
        situacao = 'VENCIDO';
      }
    }

    const prorrogMatch = textoDoc.match(/prorrog[a-zçãõ]*[^\n]{0,120}?(\d{1,3})\s*(?:\([^)]+\)\s*)?dias/i);
    if (prorrogMatch) {
      const dias = Number(prorrogMatch[1]);
      if (dias >= 5 && dias <= 180) {
        const portMatch = textoDoc.match(/Portaria\s*(?:n[º°.]?\s*)?[\d./-]+/i);
        prorrogacoesDetectadas.push({
          data: dataIso || hojeIso,
          diasAdicionados: dias,
          portaria: portMatch ? portMatch[0].trim() : undefined,
          motivo: `Prorrogação de ${dias} dias identificada em "${doc.nomeArquivo}"`,
        });
      }
    }

    const resumoCurto = normalizeStr(
      textoDoc.replace(/\s+/g, ' ').slice(0, 180) || 'Conteúdo extraído sem texto legível.',
      180
    );

    pecasIdentificadas.push({
      id: `peca-${docIdx + 1}`,
      arquivo: doc.nomeArquivo,
      folhas: doc.paginas.length > 1 ? `Págs. 1–${doc.paginas.length}` : 'Pág. 1',
      tipoPeca: det.tipoPeca,
      numeroDocumento: numMatch ? numMatch[0].trim() : undefined,
      dataDocumento: dataMatch ? dataMatch[1] : undefined,
      etapaRitoId: etapaMatchId,
      resumo: resumoCurto,
      situacao,
    });
  });

  const metaRegex = extrairMetadadosRegex(textoGlobal);

  const pendencias: Array<{
    id: string;
    severidade: 'ALTA' | 'MEDIA' | 'BAIXA';
    categoria: 'NULIDADE' | 'PRAZO' | 'DOCUMENTO_FALTANTE' | 'CERTIDAO_VENCIDA' | 'PROVIDENCIA';
    titulo: string;
    descricao: string;
    etapaSugeridaId?: string;
    acaoRecomendada?: string;
  }> = [];

  const checklistDocumentos: Array<{ item: string; presente: boolean; observacao?: string }> = [];
  let proximaEtapaId: string | undefined;

  if (modo === 'SINDICANCIA_PAD' && etapasTrilha.length > 0) {
    const etapasEncontradas = new Set(pecasIdentificadas.map((p) => p.etapaRitoId).filter(Boolean));
    for (const et of etapasTrilha) {
      const presente = etapasEncontradas.has(et.id);
      checklistDocumentos.push({
        item: `Fase ${et.fase} · ${et.titulo}`,
        presente,
        observacao: presente
          ? 'Identificada nos autos enviados'
          : et.obrigatoria
          ? 'Peça obrigatória não localizada'
          : 'Opcional conforme o caso',
      });
      if (!presente && et.obrigatoria && !proximaEtapaId) {
        proximaEtapaId = et.id;
      }
      if (!presente && et.obrigatoria && pendencias.length < 6) {
        const riscoNulidade = /instala|cita|notifica|defesa|relat|indicia/i.test(et.titulo);
        pendencias.push({
          id: `pend-etapa-${et.id}`,
          severidade: riscoNulidade ? 'ALTA' : 'MEDIA',
          categoria: riscoNulidade ? 'NULIDADE' : 'DOCUMENTO_FALTANTE',
          titulo: `Peça obrigatória ausente: ${et.titulo}`,
          descricao: riscoNulidade
            ? `Não foi localizada nos autos a peça "${et.titulo}". Sua ausência pode gerar nulidade processual.`
            : `A etapa "${et.titulo}" (Fase ${et.fase}) ainda não consta nos documentos enviados.`,
          etapaSugeridaId: et.id,
          acaoRecomendada: `Gerar "${et.titulo}" no Redator Oficial`,
        });
      }
    }
  } else if (modo === 'PROCESSO_ADM') {
    const itensAdm = [
      { label: 'Termo de Referência / DFD / ETP', re: /termo\s+de\s+refer[eê]ncia|dfd|estudo\s+t[eé]cnico/i },
      { label: 'Pesquisa de Preços / Mapa Comparativo', re: /pesquisa\s+de\s+pre[çc]o|cota[çc][aã]o|mapa\s+comparativo/i },
      { label: 'Dotação Orçamentária / Reserva', re: /dota[çc][aã]o|empenho|or[çc]ament/i },
      { label: 'Certidões de Regularidade Fiscal (CNDs/FGTS)', re: /certid[aã]o|cnd|fgts|crf|cndt/i },
      { label: 'Parecer Jurídico (Procuradoria)', re: /parecer\s+jur[ií]dico|procuradoria/i },
      { label: 'Minuta / Termo de Contrato ou Aditivo', re: /contrato|aditivo|vig[eê]ncia/i },
    ];
    itensAdm.forEach((it, idx) => {
      const ok = it.re.test(textoGlobal);
      checklistDocumentos.push({ item: it.label, presente: ok });
      if (!ok) {
        pendencias.push({
          id: `pend-adm-${idx}`,
          severidade: idx < 4 ? 'ALTA' : 'MEDIA',
          categoria: 'DOCUMENTO_FALTANTE',
          titulo: `Ausente nos autos: ${it.label}`,
          descricao: `Não foi identificada referência documental a "${it.label}" nos documentos analisados.`,
          acaoRecomendada: `Solicitar juntada de ${it.label}`,
        });
      }
    });
  } else if (modo === 'REQUERIMENTO_RH') {
    const itensRh = [
      { label: 'Requerimento funcional assinado pelo servidor', re: /requerimento|venho\s+requerer|solicito/i },
      { label: 'Identificação funcional (Matrícula / Cargo / Lotação)', re: /matr[ií]cula|cargo|lota[çc][aã]o/i },
      { label: 'Ciência / Anuência da Chefia Imediata', re: /chefia|ciente|de\s+acordo|anu[eê]ncia|secret[aá]ri/i },
      {
        label: 'Documento comprobatório anexo (Certidão / Laudo / Portaria)',
        re: /certid[aã]o|laudo|atestado|portaria|comprovante|contracheque/i,
      },
    ];
    itensRh.forEach((it, idx) => {
      const ok = it.re.test(textoGlobal);
      checklistDocumentos.push({ item: it.label, presente: ok });
      if (!ok) {
        pendencias.push({
          id: `pend-rh-${idx}`,
          severidade: 'ALTA',
          categoria: 'DOCUMENTO_FALTANTE',
          titulo: `Pendência documental do servidor: ${it.label}`,
          descricao: `O item "${it.label}" não foi identificado no requerimento ou anexos enviados.`,
          acaoRecomendada: `Notificar servidor para complementar: ${it.label}`,
        });
      }
    });
  } else {
    const prazoMatch = textoGlobal.match(/prazo\s+de\s+(\d{1,3})\s*(?:\([^)]+\)\s*)?(?:dias|horas)/i);
    if (prazoMatch) {
      pendencias.push({
        id: 'pend-oficio-prazo',
        severidade: 'ALTA',
        categoria: 'PRAZO',
        titulo: `Prazo de resposta identificado: ${prazoMatch[0]}`,
        descricao: 'Demanda externa com prazo expresso exige resposta formal tempestiva.',
        acaoRecomendada: 'Elaborar Ofício de Resposta no Redator Oficial',
      });
    }
  }

  pecasIdentificadas
    .filter((p) => p.situacao === 'VENCIDO')
    .forEach((p, i) => {
      pendencias.unshift({
        id: `pend-venc-${i}`,
        severidade: 'ALTA',
        categoria: 'CERTIDAO_VENCIDA',
        titulo: `Documento com validade expirada: ${p.arquivo}`,
        descricao: `A peça "${p.tipoPeca}" (${p.arquivo}) apresenta data de validade anterior à data atual.`,
        acaoRecomendada: 'Solicitar emissão de certidão atualizada antes do prosseguimento',
      });
    });

  const nivelRiscoGeral: 'REGULAR' | 'ATENCAO' | 'CRITICO' = pendencias.some((p) => p.severidade === 'ALTA')
    ? 'CRITICO'
    : pendencias.length > 0
    ? 'ATENCAO'
    : 'REGULAR';

  const urgencia: 'ALTA' | 'MEDIA' | 'NORMAL' =
    nivelRiscoGeral === 'CRITICO' || /urgent[eí]|imediato|prazo\s+de\s+[1-5]\s*(?:dias|horas)|minist[eé]rio\s+p[uú]blico|mandado/i.test(textoGlobal)
      ? 'ALTA'
      : nivelRiscoGeral === 'ATENCAO'
      ? 'MEDIA'
      : 'NORMAL';

  const nextEtapaObj = proximaEtapaId ? etapasTrilha.find((e) => e.id === proximaEtapaId) : undefined;

  const tipoLabelCurto =
    tipoDossieSugerido === 'PAD'
      ? 'PAD'
      : tipoDossieSugerido === 'SINDICANCIA'
      ? 'Sindicância'
      : tipoDossieSugerido === 'CAC_TAC'
      ? 'CAC/TAC'
      : 'Processo Adm.';

  const tituloSugerido = [
    tipoLabelCurto,
    metaRegex.portariaInstauracao || metaRegex.numeroProcesso || undefined,
    metaRegex.investigadoNome ? `— ${metaRegex.investigadoNome}` : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    ultimaTriagemEm: new Date().toISOString(),
    modo,
    modoDetectadoAutomaticamente: Boolean(autoMeta?.modoDetectadoAutomaticamente),
    tipoDossieSugerido,
    tituloSugerido: tituloSugerido || undefined,
    sigilosoSugerido: autoMeta?.sigilosoSugerido ?? (modo === 'SINDICANCIA_PAD'),
    prazoDiasSugerido: autoMeta?.prazoDiasSugerido ?? (tipoDossieSugerido === 'PAD' ? 60 : 30),
    urgencia,
    remetenteIdentificado: metaRegex.remetenteIdentificado,
    modeloUtilizado: 'Análise Estrutural Local (OCR + Regras PMRC)',
    modoPrivacidade: 'HEURISTICO_LOCAL' as const,
    totalArquivosLidos: documentos.length,
    totalPaginasLidas,
    paginasViaOcr,
    faseAtualResumo: nextEtapaObj
      ? `Fase ${nextEtapaObj.fase} — Pendente: ${nextEtapaObj.titulo}`
      : modo === 'REQUERIMENTO_RH'
      ? 'Conferência documental de Requerimento RH'
      : modo === 'PROCESSO_ADM'
      ? 'Auditoria de instrução de Processo Administrativo'
      : 'Triagem inicial concluída',
    statusSugerido: modo === 'SINDICANCIA_PAD' ? ('EM_INSTRUCAO' as const) : undefined,
    nivelRiscoGeral,
    resumoSituacao: `Foram analisados ${documentos.length} arquivo(s) (${totalPaginasLidas} página(s)). Identificadas ${pecasIdentificadas.length} peça(s) e ${pendencias.length} pendência(s) prioritária(s).`,
    analisePrazos:
      prorrogacoesDetectadas.length > 0
        ? `Foram localizadas ${prorrogacoesDetectadas.length} portaria(s) de prorrogação nos autos. Recomenda-se aplicar ao dossiê para recálculo do prazo legal.`
        : 'Confira a data da Portaria de Instauração e eventual necessidade de prorrogação antes do vencimento do prazo.',
    proximaEtapaId,
    proximaAcaoSugerida: nextEtapaObj
      ? `Elaborar e juntar aos autos: ${nextEtapaObj.titulo}.`
      : pendencias[0]?.acaoRecomendada || 'Revisar o inventário das peças e prosseguir com a instrução.',
    proximosPassosOrdenados: gerarProximosPassosPadrao({
      modo,
      tipoDossieSugerido,
      temContextoDossie: Boolean(contexto?.titulo || contexto?.numeroProcesso),
      nextEtapa: nextEtapaObj,
      primeiraPendencia: pendencias[0],
    }),
    pecasIdentificadas,
    pendencias,
    checklistDocumentos,
    prorrogacoesDetectadas,
    dadosExtraidos: {
      numeroProcesso: metaRegex.numeroProcesso,
      portariaInstauracao: metaRegex.portariaInstauracao,
      dataInstauracao: metaRegex.dataInstauracao,
      investigadoNome: metaRegex.investigadoNome,
      investigadoMatricula: metaRegex.investigadoMatricula,
      comissaoMembros: metaRegex.comissaoMembros,
    },
    minutaSugerida: {
      tipoDocumento: modo === 'REQUERIMENTO_RH' ? 'DESPACHO' : 'OFICIO',
      destinatario:
        modo === 'REQUERIMENTO_RH'
          ? 'Servidor Requerente / Chefia Imediata'
          : modo === 'SINDICANCIA_PAD'
          ? 'Autoridade Instauradora / Comissão Processante'
          : metaRegex.remetenteIdentificado || 'Setor Responsável',
      assunto:
        modo === 'REQUERIMENTO_RH'
          ? 'Solicitação de Complementação Documental — Requerimento Funcional'
          : modo === 'PROCESSO_ADM'
          ? 'Saneamento e Regularização Documental de Processo Administrativo'
          : 'Encaminhamento / Providências Decorrentes da Triagem dos Autos',
      referencia: metaRegex.numeroProcesso || contexto?.numeroProcesso || '',
      corpoSugerido:
        pendencias.length > 0
          ? `Após análise documental dos autos encaminhados, constataram-se as seguintes pendências para regularização:\n\n${pendencias
              .map((p, i) => `${i + 1}. ${p.titulo}: ${p.descricao}`)
              .join('\n')}\n\nSolicita-se o atendimento no prazo regulamentar para regular prosseguimento do feito.`
          : 'Após conferência dos documentos juntados aos autos, verifica-se a regularidade formal das peças analisadas, encaminhando-se o feito para prosseguimento.',
    },
  };
}

triagemAutosRouter.post('/triagem-autos', async (req, res) => {
  try {
    const rawModo = String(req.body?.modo || 'AUTO').trim().toUpperCase();
    const rawDocs: any[] = Array.isArray(req.body?.documentos) ? req.body.documentos.slice(0, 30) : [];
    if (rawDocs.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Envie ao menos um documento (PDF, imagem, Word/ODT ou texto colado) para iniciar a triagem.',
      });
    }

    const documentos: DocumentoEntrada[] = rawDocs.map((d, idx) => {
      const rawPages: any[] = Array.isArray(d?.paginas) ? d.paginas.slice(0, 35) : [];
      const paginas: PaginaEntrada[] =
        rawPages.length > 0
          ? rawPages.map((p, pIdx) => ({
              numero: Number(p?.numero) || pIdx + 1,
              texto: String(p?.texto || '').slice(0, 12000),
              metodo: typeof p?.metodo === 'string' ? p.metodo : undefined,
            }))
          : [
              {
                numero: 1,
                texto: String(d?.texto || '').slice(0, 20000),
              },
            ];
      return {
        nomeArquivo: normalizeStr(d?.nomeArquivo || `Documento_${idx + 1}.pdf`, 140),
        totalPaginas: Number(d?.totalPaginas) || paginas.length,
        paginasViaOcr: Number(d?.paginasViaOcr) || 0,
        paginas,
      };
    });

    const isAutoMode = rawModo === 'AUTO' || rawModo === '';
    const autoDet = detectarModoETipoAutomatico(documentos);
    const modo: ModoTriagem = isAutoMode
      ? autoDet.modo
      : rawModo === 'PROCESSO_ADM' || rawModo === 'REQUERIMENTO_RH' || rawModo === 'OFICIO_DEMANDA'
      ? rawModo
      : 'SINDICANCIA_PAD';

    const contextoDossieRaw: ContextoDossieEntrada | undefined =
      req.body?.contextoDossie && typeof req.body.contextoDossie === 'object'
        ? {
            tipo: normalizeStr(req.body.contextoDossie.tipo, 40) || undefined,
            titulo: normalizeStr(req.body.contextoDossie.titulo, 160) || undefined,
            numeroProcesso: normalizeStr(req.body.contextoDossie.numeroProcesso, 80) || undefined,
            portariaInstauracao: normalizeStr(req.body.contextoDossie.portariaInstauracao, 80) || undefined,
            dataInstauracao: normalizeStr(req.body.contextoDossie.dataInstauracao, 20) || undefined,
            prazoDias: Number(req.body.contextoDossie.prazoDias) || undefined,
            sigiloso: Boolean(req.body.contextoDossie.sigiloso),
            etapasTrilha: Array.isArray(req.body.contextoDossie.etapasTrilha)
              ? req.body.contextoDossie.etapasTrilha.slice(0, 30).map((e: any) => ({
                  id: normalizeStr(e?.id, 60),
                  fase: Number(e?.fase) || 1,
                  titulo: normalizeStr(e?.titulo, 120),
                  obrigatoria: Boolean(e?.obrigatoria),
                  palavrasChaveMatch: Array.isArray(e?.palavrasChaveMatch)
                    ? e.palavrasChaveMatch.map((k: any) => String(k || '').slice(0, 50)).filter(Boolean)
                    : undefined,
                }))
              : undefined,
          }
        : undefined;

    const tipoDossieEfetivo: TipoDossieSugerido | undefined =
      (contextoDossieRaw?.tipo as TipoDossieSugerido | undefined) ||
      (modo === 'SINDICANCIA_PAD'
        ? autoDet.tipoDossieSugerido && autoDet.tipoDossieSugerido !== 'PROCESSO_ADM'
          ? autoDet.tipoDossieSugerido
          : 'SINDICANCIA'
        : modo === 'PROCESSO_ADM'
        ? 'PROCESSO_ADM'
        : undefined);

    const etapasTrilhaEfetiva: EtapaTrilhaRef[] =
      contextoDossieRaw?.etapasTrilha && contextoDossieRaw.etapasTrilha.length > 0
        ? contextoDossieRaw.etapasTrilha
        : tipoDossieEfetivo
        ? TRILHAS_PADRAO[tipoDossieEfetivo]
        : [];

    const contextoEfetivo: ContextoDossieEntrada | undefined = contextoDossieRaw
      ? { ...contextoDossieRaw, etapasTrilha: etapasTrilhaEfetiva }
      : etapasTrilhaEfetiva.length > 0
      ? { tipo: tipoDossieEfetivo, etapasTrilha: etapasTrilhaEfetiva }
      : undefined;

    const prefs = req.body?.preferenciasPrivacidade || {};
    const mascararLgpd = prefs.mascararLgpd !== false;
    const somenteLocal = Boolean(prefs.somenteLocal);
    const priorizarOllamaLocal = Boolean(
      prefs.priorizarOllamaLocal || contextoDossieRaw?.sigiloso || autoDet.sigilosoSugerido || somenteLocal
    );

    const baseHeuristica = executarTriagemHeuristicaLocal(modo, documentos, contextoEfetivo, {
      modoDetectadoAutomaticamente: isAutoMode,
      tipoDossieSugerido: tipoDossieEfetivo,
      prazoDiasSugerido: autoDet.prazoDiasSugerido,
      sigilosoSugerido: autoDet.sigilosoSugerido,
    });

    if (somenteLocal && !isOllamaConfigured()) {
      return res.json({
        success: true,
        triagem: baseHeuristica,
        aviso:
          'Modo 100% local sem servidor Ollama configurado: foi aplicada a triagem estrutural determinística no servidor.',
      });
    }

    const MAX_CORPUS_CHARS = 22000;
    const perDocBudget = Math.max(1200, Math.floor(MAX_CORPUS_CHARS / Math.max(1, documentos.length)));
    const blocosCorpus: string[] = [];

    for (const doc of documentos) {
      let acc = `=== ARQUIVO: ${doc.nomeArquivo} (${doc.totalPaginas} pág.) ===\n`;
      for (const p of doc.paginas) {
        const cleanPage = String(p.texto || '').replace(/\r/g, '').trim();
        if (!cleanPage) continue;
        const chunk = `[Pág. ${p.numero}] ${cleanPage}\n`;
        if (acc.length + chunk.length > perDocBudget) {
          const rest = Math.max(0, perDocBudget - acc.length - 30);
          if (rest > 80) acc += `${chunk.slice(0, rest)} [...]\n`;
          break;
        }
        acc += chunk;
      }
      blocosCorpus.push(acc);
    }

    const corpusOriginal = blocosCorpus.join('\n').slice(0, MAX_CORPUS_CHARS);
    const piiGuard = mascararLgpd
      ? maskPIIReversible(corpusOriginal)
      : { masked: corpusOriginal, restore: (s: string) => s, maskedCount: 0 };

    const hojeIso = new Date().toISOString().slice(0, 10);
    const instrucoesPorModo: Record<ModoTriagem, string> = {
      SINDICANCIA_PAD: `Você é especialista em Direito Administrativo Disciplinar Municipal (Sindicância, PAD e CAC/TAC — Prefeitura Municipal de Rio Claro – RJ).
Analise TODAS as folhas/documentos enviados dos autos e:
1. Classifique o procedimento em "tipoDossieSugerido" (SINDICANCIA, PAD ou CAC_TAC) e sugira um "tituloSugerido" institucional claro.
2. Classifique cada peça com folhas e datas e vincule ao "etapaRitoId" exato da lista de etapas fornecida abaixo.
3. Detecte TODAS as portarias de prorrogação com data (YYYY-MM-DD) e dias adicionados.
4. Aponte riscos reais de NULIDADE, pendências e ordene os próximos passos obrigatórios em "proximosPassosOrdenados".
5. Extraia variáveis do processo (investigado, matrícula, cargo, lotação, portaria, data de instauração YYYY-MM-DD, membros da comissão, resumo dos fatos e enquadramento legal).`,
      PROCESSO_ADM: `Você é auditor técnico de Processos Administrativos Municipais (Licitações, Contratos, Convênios e Compras — Lei 14.133/2021).
Analise todas as peças enviadas e:
1. Sugira "tipoDossieSugerido": "PROCESSO_ADM" e um "tituloSugerido" claro para o dossiê.
2. Liste cada documento encontrado com folhas e datas e verifique o checklist obrigatório (DFD/TR/ETP, Pesquisa de Preços, Dotação Orçamentária, Certidões Fiscais, Parecer Jurídico, Contrato/Aditivos).
3. Identifique certidões vencidas comparando com hoje (${hojeIso}), prazos e ordene os próximos passos em "proximosPassosOrdenados".
4. Sugira uma minuta formal de despacho/ofício de saneamento listando exatamente as pendências.`,
      REQUERIMENTO_RH: `Você é analista sênior do Departamento de Gestão de Pessoas (SGEP/SGRH — Prefeitura Municipal de Rio Claro – RJ).
Analise o requerimento do servidor e anexos e:
1. Identifique o pedido principal do servidor, urgência e cada comprovante anexado.
2. Monte um checklist objetivo indicando o que está PRESENTE e o que está FALTANDO cobrar do servidor ou da chefia imediata.
3. Ordene os próximos passos em "proximosPassosOrdenados" e redija uma minuta objetiva de despacho/notificação.`,
      OFICIO_DEMANDA: `Você é chefe de gabinete / assessor técnico administrativo da Prefeitura Municipal de Rio Claro – RJ.
Analise os ofícios/demandas externas recebidas (MP, TCE, Poder Judiciário, Câmara Municipal, Secretarias) e:
1. Identifique remetente ("remetenteIdentificado"), urgência ("ALTA" | "MEDIA" | "NORMAL"), prazos expressos, base legal, processo SEI/CNJ e documentos anexos.
2. Aponte pendências, ordene os próximos passos em "proximosPassosOrdenados" e indique providências.
3. Redija uma minuta formal de Ofício de resposta pronta para revisão no Redator Oficial.`,
    };

    const trilhaContextoStr =
      etapasTrilhaEfetiva.length > 0
        ? `\nETAPAS OFICIAIS DO RITO (use exatamente estes IDs em etapaRitoId, etapaSugeridaId e proximaEtapaId):\n${etapasTrilhaEfetiva
            .map((e) => `- id="${e.id}" | Fase ${e.fase} | ${e.obrigatoria ? 'OBRIGATÓRIA' : 'OPCIONAL'} | ${e.titulo}`)
            .join('\n')}`
        : '';

    const dossieResumoStr = contextoDossieRaw
      ? `\nCONTEXTO DO DOSSIÊ ATUAL:
- Tipo: ${contextoDossieRaw.tipo || modo}
- Título: ${contextoDossieRaw.titulo || 'Não informado'}
- Processo/SEI: ${contextoDossieRaw.numeroProcesso || 'Não informado'}
- Portaria de Instauração: ${contextoDossieRaw.portariaInstauracao || 'Não informada'}
- Data de Instauração: ${contextoDossieRaw.dataInstauracao || 'Não informada'}
- Prazo inicial: ${contextoDossieRaw.prazoDias || 30} dias
- Data de hoje: ${hojeIso}`
      : `\nModo detectado: ${modo}${tipoDossieEfetivo ? ` (Tipo provável: ${tipoDossieEfetivo})` : ''}\nData de hoje: ${hojeIso}`;

    const promptFinal = `${dossieResumoStr}${trilhaContextoStr}

DOCUMENTOS EXTRAÍDOS DOS AUTOS (leitura 100% local):
${piiGuard.masked}

RETORNE EXCLUSIVAMENTE UM JSON VÁLIDO (sem markdown fora do JSON) seguindo EXATAMENTE esta estrutura:
{
  "tipoDossieSugerido": "SINDICANCIA | PAD | CAC_TAC | PROCESSO_ADM ou vazio",
  "tituloSugerido": "Título objetivo do dossiê/expediente (ex: Sindicância — Portaria nº 045/2026)",
  "sigilosoSugerido": true,
  "prazoDiasSugerido": 30,
  "urgencia": "ALTA | MEDIA | NORMAL",
  "remetenteIdentificado": "Órgão/setor remetente se aplicável",
  "faseAtualResumo": "Texto curto com o estado atual",
  "statusSugerido": "INSTAURADO | EM_INSTRUCAO | DEFESA | RELATORIO_FINAL | JULGAMENTO | ENCERRADO | ARQUIVADO",
  "nivelRiscoGeral": "REGULAR | ATENCAO | CRITICO",
  "resumoSituacao": "Síntese clara em 2 a 4 frases sobre a situação real dos autos.",
  "analisePrazos": "Análise objetiva de prazos, datas, validade de certidões ou necessidade de prorrogação.",
  "proximaEtapaId": "ID exato da próxima etapa obrigatória pendente (ou vazio)",
  "proximaAcaoSugerida": "Ação concreta e imediata recomendada.",
  "proximosPassosOrdenados": [
    {
      "ordem": 1,
      "titulo": "Título curto do passo",
      "descricao": "Explicação prática em 1 frase",
      "acaoTipo": "CRIAR_DOSSIE | ATUALIZAR_DOSSIE | GERAR_PECA | ABRIR_REDATOR | ARQUIVAR_DRIVE | PROVIDENCIA",
      "etapaRitoId": "ID da etapa se acaoTipo=GERAR_PECA"
    }
  ],
  "pecasIdentificadas": [
    {
      "arquivo": "nome do arquivo",
      "folhas": "ex: Págs. 1–3",
      "tipoPeca": "Nome formal da peça",
      "numeroDocumento": "ex: Portaria nº 045/2026 (opcional)",
      "dataDocumento": "dd/mm/aaaa (opcional)",
      "etapaRitoId": "ID da etapa se aplicável",
      "resumo": "Resumo factual em 1 frase",
      "situacao": "REGULAR | ATENCAO | PENDENTE | VENCIDO"
    }
  ],
  "pendencias": [
    {
      "severidade": "ALTA | MEDIA | BAIXA",
      "categoria": "NULIDADE | PRAZO | DOCUMENTO_FALTANTE | CERTIDAO_VENCIDA | PROVIDENCIA",
      "titulo": "Título objetivo da pendência",
      "descricao": "Explicação prática do risco ou documento faltante",
      "etapaSugeridaId": "ID da etapa se aplicável",
      "acaoRecomendada": "O que fazer agora"
    }
  ],
  "checklistDocumentos": [
    { "item": "Nome do documento/etapa exigida", "presente": true, "observacao": "Nota breve" }
  ],
  "prorrogacoesDetectadas": [
    { "data": "YYYY-MM-DD", "diasAdicionados": 30, "portaria": "Portaria nº ...", "motivo": "Motivo breve" }
  ],
  "dadosExtraidos": {
    "numeroProcesso": "",
    "portariaInstauracao": "",
    "dataInstauracao": "YYYY-MM-DD ou vazio",
    "investigadoNome": "",
    "investigadoMatricula": "",
    "investigadoCargo": "",
    "investigadoLotacao": "",
    "autoridadeNome": "",
    "autoridadeCargo": "",
    "resumoFatos": "",
    "enquadramentoLegal": "",
    "comissaoMembros": [{ "funcao": "Presidente", "nome": "", "matricula": "", "cargo": "" }]
  },
  "minutaSugerida": {
    "tipoDocumento": "OFICIO | DESPACHO | MEMORANDO | PORTARIA | ATA",
    "destinatario": "",
    "assunto": "",
    "referencia": "",
    "corpoSugerido": "Texto oficial pronto em português formal para revisão no Redator Oficial (sem cabeçalho nem assinatura)."
  }
}`;

    const aiRes = await routeTextCompletion({
      task: `triagem_autos:${modo.toLowerCase()}`,
      prompt: promptFinal,
      systemInstruction: instrucoesPorModo[modo],
      temperature: 0.2,
      maxTokens: 2600,
      responseFormatJson: true,
      preferLocalOllama: priorizarOllamaLocal,
      localOnly: somenteLocal,
      timeoutMs: priorizarOllamaLocal ? 70000 : 35000,
    });

    if (!aiRes.success || !aiRes.text) {
      return res.json({
        success: true,
        triagem: baseHeuristica,
        aviso:
          'Modelos de IA temporariamente indisponíveis — exibindo a Triagem Estrutural Local (OCR + regras oficiais). Você pode tentar novamente com IA quando desejar.',
      });
    }

    const parsedRaw = extractFirstJsonObject(aiRes.text);
    if (!parsedRaw || typeof parsedRaw !== 'object') {
      return res.json({
        success: true,
        triagem: {
          ...baseHeuristica,
          resumoSituacao: piiGuard.restore(aiRes.text.slice(0, 900)),
          modeloUtilizado: aiRes.displayName || aiRes.modelId || baseHeuristica.modeloUtilizado,
          modoPrivacidade: aiRes.provider === 'ollama' ? 'OLLAMA_LOCAL' : 'LGPD_MASCARADO',
        },
        aviso: 'A IA retornou texto livre; os dados estruturados foram complementados pela análise local.',
      });
    }

    const parsed = restoreDeep(parsedRaw, piiGuard.restore);

    const validTiposDossie: TipoDossieSugerido[] = ['SINDICANCIA', 'PAD', 'CAC_TAC', 'PROCESSO_ADM'];
    const tipoDossieParsed = String(parsed.tipoDossieSugerido || '').toUpperCase().trim() as TipoDossieSugerido;
    const tipoDossieFinal: TipoDossieSugerido | undefined = validTiposDossie.includes(tipoDossieParsed)
      ? tipoDossieParsed
      : baseHeuristica.tipoDossieSugerido;

    const pecasFinais =
      Array.isArray(parsed.pecasIdentificadas) && parsed.pecasIdentificadas.length > 0
        ? parsed.pecasIdentificadas.slice(0, 40).map((p: any, idx: number) => ({
            id: `peca-ai-${idx + 1}`,
            arquivo: normalizeStr(p?.arquivo || documentos[idx]?.nomeArquivo || `Documento ${idx + 1}`, 140),
            folhas: normalizeStr(p?.folhas || 'Pág. 1', 40),
            tipoPeca: normalizeStr(p?.tipoPeca || 'Peça Administrativa', 120),
            numeroDocumento: normalizeStr(p?.numeroDocumento, 80) || undefined,
            dataDocumento: normalizeStr(p?.dataDocumento, 30) || undefined,
            etapaRitoId: normalizeStr(p?.etapaRitoId, 60) || baseHeuristica.pecasIdentificadas[idx]?.etapaRitoId || undefined,
            resumo: normalizeStr(p?.resumo || '', 260),
            situacao: (['REGULAR', 'ATENCAO', 'PENDENTE', 'VENCIDO'].includes(String(p?.situacao || '').toUpperCase())
              ? String(p.situacao).toUpperCase()
              : 'REGULAR') as 'REGULAR' | 'ATENCAO' | 'PENDENTE' | 'VENCIDO',
          }))
        : baseHeuristica.pecasIdentificadas;

    const pendenciasFinais =
      Array.isArray(parsed.pendencias) && parsed.pendencias.length > 0
        ? parsed.pendencias.slice(0, 20).map((p: any, idx: number) => ({
            id: `pend-ai-${idx + 1}`,
            severidade: (['ALTA', 'MEDIA', 'BAIXA'].includes(String(p?.severidade || '').toUpperCase())
              ? String(p.severidade).toUpperCase()
              : 'MEDIA') as 'ALTA' | 'MEDIA' | 'BAIXA',
            categoria: (['NULIDADE', 'PRAZO', 'DOCUMENTO_FALTANTE', 'CERTIDAO_VENCIDA', 'PROVIDENCIA'].includes(
              String(p?.categoria || '').toUpperCase()
            )
              ? String(p.categoria).toUpperCase()
              : 'PROVIDENCIA') as
              | 'NULIDADE'
              | 'PRAZO'
              | 'DOCUMENTO_FALTANTE'
              | 'CERTIDAO_VENCIDA'
              | 'PROVIDENCIA',
            titulo: normalizeStr(p?.titulo || 'Pendência identificada', 140),
            descricao: normalizeStr(p?.descricao || '', 360),
            etapaSugeridaId: normalizeStr(p?.etapaSugeridaId, 60) || undefined,
            acaoRecomendada: normalizeStr(p?.acaoRecomendada, 180) || undefined,
          }))
        : baseHeuristica.pendencias;

    const checklistFinal =
      Array.isArray(parsed.checklistDocumentos) && parsed.checklistDocumentos.length > 0
        ? parsed.checklistDocumentos.slice(0, 25).map((c: any) => ({
            item: normalizeStr(c?.item || '', 140),
            presente: Boolean(c?.presente),
            observacao: normalizeStr(c?.observacao, 180) || undefined,
          }))
        : baseHeuristica.checklistDocumentos;

    const prorrogacoesFinais =
      Array.isArray(parsed.prorrogacoesDetectadas) && parsed.prorrogacoesDetectadas.length > 0
        ? parsed.prorrogacoesDetectadas
            .filter((p: any) => Number(p?.diasAdicionados) > 0)
            .slice(0, 10)
            .map((p: any) => ({
              data: /^\d{4}-\d{2}-\d{2}$/.test(String(p?.data || ''))
                ? String(p.data)
                : parseBrDateToIso(String(p?.data || '')) || hojeIso,
              diasAdicionados: Math.max(1, Math.min(180, Number(p.diasAdicionados) || 30)),
              portaria: normalizeStr(p?.portaria, 80) || undefined,
              motivo: normalizeStr(p?.motivo, 180) || undefined,
            }))
        : baseHeuristica.prorrogacoesDetectadas;

    const validAcaoTipos = new Set([
      'CRIAR_DOSSIE',
      'ATUALIZAR_DOSSIE',
      'GERAR_PECA',
      'ABRIR_REDATOR',
      'ARQUIVAR_DRIVE',
      'PROVIDENCIA',
    ]);
    const passosFinais: ProximoPassoOrdenado[] =
      Array.isArray(parsed.proximosPassosOrdenados) && parsed.proximosPassosOrdenados.length > 0
        ? parsed.proximosPassosOrdenados
            .slice(0, 5)
            .map((st: any, i: number) => ({
              ordem: Number(st?.ordem) || i + 1,
              titulo: normalizeStr(st?.titulo || '', 120),
              descricao: normalizeStr(st?.descricao || '', 240),
              acaoTipo: validAcaoTipos.has(String(st?.acaoTipo || '').toUpperCase())
                ? (String(st.acaoTipo).toUpperCase() as ProximoPassoOrdenado['acaoTipo'])
                : 'PROVIDENCIA',
              etapaRitoId: normalizeStr(st?.etapaRitoId, 60) || undefined,
            }))
            .filter((st: ProximoPassoOrdenado) => Boolean(st.titulo))
        : baseHeuristica.proximosPassosOrdenados || [];

    const ex = parsed.dadosExtraidos && typeof parsed.dadosExtraidos === 'object' ? parsed.dadosExtraidos : {};
    const validStatuses = [
      'INSTAURADO',
      'EM_INSTRUCAO',
      'DEFESA',
      'RELATORIO_FINAL',
      'JULGAMENTO',
      'ENCERRADO',
      'ARQUIVADO',
    ];
    const statusSugerido = validStatuses.includes(String(parsed.statusSugerido || '').toUpperCase())
      ? String(parsed.statusSugerido).toUpperCase()
      : baseHeuristica.statusSugerido;

    const comissaoAi = Array.isArray(ex.comissaoMembros)
      ? ex.comissaoMembros
          .slice(0, 5)
          .map((m: any) => ({
            funcao: normalizeStr(m?.funcao || 'Membro', 40),
            nome: normalizeStr(m?.nome || '', 120),
            matricula: normalizeStr(m?.matricula, 30) || undefined,
            cargo: normalizeStr(m?.cargo, 80) || undefined,
          }))
          .filter((m: any) => Boolean(m.nome))
      : [];

    const triagemConsolidada = {
      ultimaTriagemEm: new Date().toISOString(),
      modo,
      modoDetectadoAutomaticamente: isAutoMode,
      tipoDossieSugerido: tipoDossieFinal,
      tituloSugerido: normalizeStr(parsed.tituloSugerido || baseHeuristica.tituloSugerido, 160) || undefined,
      sigilosoSugerido:
        typeof parsed.sigilosoSugerido === 'boolean' ? parsed.sigilosoSugerido : baseHeuristica.sigilosoSugerido,
      prazoDiasSugerido:
        Number(parsed.prazoDiasSugerido) >= 5 && Number(parsed.prazoDiasSugerido) <= 365
          ? Number(parsed.prazoDiasSugerido)
          : tipoDossieFinal === 'PAD'
          ? 60
          : baseHeuristica.prazoDiasSugerido,
      urgencia: (['ALTA', 'MEDIA', 'NORMAL'].includes(String(parsed.urgencia || '').toUpperCase())
        ? String(parsed.urgencia).toUpperCase()
        : baseHeuristica.urgencia) as 'ALTA' | 'MEDIA' | 'NORMAL',
      remetenteIdentificado:
        normalizeStr(parsed.remetenteIdentificado || baseHeuristica.remetenteIdentificado, 120) || undefined,
      modeloUtilizado: `${aiRes.displayName || aiRes.modelId}${aiRes.custoZero ? ' (Custo Zero)' : ''}`,
      modoPrivacidade: aiRes.provider === 'ollama' ? 'OLLAMA_LOCAL' : 'LGPD_MASCARADO',
      totalArquivosLidos: baseHeuristica.totalArquivosLidos,
      totalPaginasLidas: baseHeuristica.totalPaginasLidas,
      paginasViaOcr: baseHeuristica.paginasViaOcr,
      faseAtualResumo: normalizeStr(parsed.faseAtualResumo || baseHeuristica.faseAtualResumo, 180),
      statusSugerido,
      nivelRiscoGeral: ['REGULAR', 'ATENCAO', 'CRITICO'].includes(String(parsed.nivelRiscoGeral || '').toUpperCase())
        ? String(parsed.nivelRiscoGeral).toUpperCase()
        : baseHeuristica.nivelRiscoGeral,
      resumoSituacao: normalizeStr(parsed.resumoSituacao || baseHeuristica.resumoSituacao, 900),
      analisePrazos: normalizeStr(parsed.analisePrazos || baseHeuristica.analisePrazos, 600),
      proximaEtapaId: normalizeStr(parsed.proximaEtapaId || baseHeuristica.proximaEtapaId, 60) || undefined,
      proximaAcaoSugerida: normalizeStr(parsed.proximaAcaoSugerida || baseHeuristica.proximaAcaoSugerida, 260),
      proximosPassosOrdenados: passosFinais,
      pecasIdentificadas: pecasFinais,
      pendencias: pendenciasFinais,
      checklistDocumentos: checklistFinal,
      prorrogacoesDetectadas: prorrogacoesFinais,
      dadosExtraidos: {
        numeroProcesso: normalizeStr(ex.numeroProcesso || baseHeuristica.dadosExtraidos?.numeroProcesso, 80) || undefined,
        portariaInstauracao:
          normalizeStr(ex.portariaInstauracao || baseHeuristica.dadosExtraidos?.portariaInstauracao, 80) || undefined,
        dataInstauracao:
          (/^\d{4}-\d{2}-\d{2}$/.test(String(ex.dataInstauracao || ''))
            ? String(ex.dataInstauracao)
            : parseBrDateToIso(String(ex.dataInstauracao || '')) || baseHeuristica.dadosExtraidos?.dataInstauracao) ||
          undefined,
        investigadoNome:
          normalizeStr(ex.investigadoNome || baseHeuristica.dadosExtraidos?.investigadoNome, 140) || undefined,
        investigadoMatricula:
          normalizeStr(ex.investigadoMatricula || baseHeuristica.dadosExtraidos?.investigadoMatricula, 40) || undefined,
        investigadoCargo: normalizeStr(ex.investigadoCargo, 100) || undefined,
        investigadoLotacao: normalizeStr(ex.investigadoLotacao, 120) || undefined,
        autoridadeNome: normalizeStr(ex.autoridadeNome, 140) || undefined,
        autoridadeCargo: normalizeStr(ex.autoridadeCargo, 100) || undefined,
        resumoFatos: normalizeStr(ex.resumoFatos, 700) || undefined,
        enquadramentoLegal: normalizeStr(ex.enquadramentoLegal, 220) || undefined,
        comissaoMembros:
          comissaoAi.length > 0 ? comissaoAi : baseHeuristica.dadosExtraidos?.comissaoMembros || undefined,
      },
      minutaSugerida:
        parsed.minutaSugerida && typeof parsed.minutaSugerida === 'object'
          ? {
              tipoDocumento: normalizeStr(parsed.minutaSugerida.tipoDocumento || 'OFICIO', 40).toUpperCase(),
              destinatario: normalizeStr(parsed.minutaSugerida.destinatario || '', 140),
              assunto: normalizeStr(parsed.minutaSugerida.assunto || '', 200),
              referencia: normalizeStr(parsed.minutaSugerida.referencia || '', 120),
              corpoSugerido: String(parsed.minutaSugerida.corpoSugerido || '').trim().slice(0, 5000),
            }
          : baseHeuristica.minutaSugerida,
    };

    return res.json({
      success: true,
      triagem: triagemConsolidada,
      latenciaMs: aiRes.latencyMs,
      provider: aiRes.provider,
      piiProtegidos: piiGuard.maskedCount || 0,
    });
  } catch (err: any) {
    console.error('[Triagem Autos] Erro inesperado:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Erro interno ao executar a triagem inteligente dos autos.',
    });
  }
});

/**
 * Perguntas sob demanda (follow-up Q&A) sobre os documentos já carregados na Central de Triagem,
 * mantendo blindagem LGPD reversível e roteamento IA custo zero.
 */
triagemAutosRouter.post('/triagem-autos/perguntar', async (req, res) => {
  try {
    const pergunta = normalizeStr(req.body?.pergunta, 600);
    if (!pergunta || pergunta.length < 3) {
      return res.status(400).json({ success: false, error: 'Digite uma pergunta objetiva sobre os documentos.' });
    }

    const contextoDocumentos = String(req.body?.contextoDocumentos || '').slice(0, 18000);
    const resumoTriagem = String(req.body?.resumoTriagem || '').slice(0, 3000);
    if (!contextoDocumentos && !resumoTriagem) {
      return res.status(400).json({
        success: false,
        error: 'Nenhum documento ou resultado de triagem disponível para consulta.',
      });
    }

    const prefs = req.body?.preferenciasPrivacidade || {};
    const mascararLgpd = prefs.mascararLgpd !== false;
    const somenteLocal = Boolean(prefs.somenteLocal);
    const priorizarOllamaLocal = Boolean(prefs.priorizarOllamaLocal || somenteLocal);

    const blocoCompleto = `${resumoTriagem ? `RESUMO DA TRIAGEM:\n${resumoTriagem}\n\n` : ''}TRECHOS DOS DOCUMENTOS:\n${contextoDocumentos}\n\nPERGUNTA DO SERVIDOR:\n${pergunta}`;
    const piiGuard = mascararLgpd
      ? maskPIIReversible(blocoCompleto)
      : { masked: blocoCompleto, restore: (s: string) => s, maskedCount: 0 };

    if (somenteLocal && !isOllamaConfigured()) {
      return res.status(503).json({
        success: false,
        error: 'Modo somente local ativo, mas nenhum servidor Ollama está configurado no momento.',
      });
    }

    const aiRes = await routeTextCompletion({
      task: 'triagem_autos:perguntar',
      prompt: piiGuard.masked,
      systemInstruction:
        'Você é um consultor técnico administrativo da Prefeitura Municipal de Rio Claro – RJ. Responda de forma objetiva, clara e fundamentada EXCLUSIVAMENTE nos documentos e na triagem fornecidos. Se uma informação não constar nos autos, informe claramente que não consta nos documentos enviados. Responda em português formal e conciso (máximo 2 parágrafos ou lista curta).',
      temperature: 0.2,
      maxTokens: 900,
      preferLocalOllama: priorizarOllamaLocal,
      localOnly: somenteLocal,
      timeoutMs: priorizarOllamaLocal ? 45000 : 25000,
    });

    if (!aiRes.success || !aiRes.text) {
      return res.status(503).json({
        success: false,
        error: aiRes.error || 'Nenhum modelo de IA respondeu à consulta no momento.',
      });
    }

    return res.json({
      success: true,
      resposta: piiGuard.restore(aiRes.text.trim()),
      modeloUtilizado: `${aiRes.displayName || aiRes.modelId}${aiRes.custoZero ? ' (Custo Zero)' : ''}`,
      modoPrivacidade: aiRes.provider === 'ollama' ? 'OLLAMA_LOCAL' : 'LGPD_MASCARADO',
      latenciaMs: aiRes.latencyMs,
      piiProtegidos: piiGuard.maskedCount || 0,
    });
  } catch (err: any) {
    console.error('[Triagem Autos / Perguntar] Erro:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Erro interno ao responder pergunta sobre os autos.',
    });
  }
});
