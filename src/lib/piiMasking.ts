/**
 * Motor de Higienização de Dados e Escudo LGPD (Lei nº 13.709/2018)
 * Garante que dados pessoais e sensíveis sejam pseudonimizados de forma reversível
 * antes de qualquer envio a provedores externos de IA, além de detectar gatilhos de
 * Segredo de Justiça (CPC art. 189) e dados sensíveis (LGPD art. 5º, II).
 */

const CPF_FORMATTED_REGEX = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const CPF_RAW_REGEX = /(?<!\d)\d{11}(?!\d)/g;
const CNPJ_FORMATTED_REGEX = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g;
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
const TELEFONE_REGEX = /(?:\+55\s*)?(?:\(\s*\d{2}\s*\)\s*|\b\d{2}\s+)(?:9\d{4}|\d{4})[-\s]?\d{4}\b/g;
const CEP_REGEX = /\b\d{5}-\d{3}\b/g;
const RG_CONTEXT_REGEX = /\b((?:RG|R\.G\.|Carteira\s+de\s+Identidade|Identidade\s+Civil)\s*(?:n[º°]?\.?|[:\-])?\s*)([0-9]{1,3}(?:\.[0-9]{3}){1,2}-?[0-9Xx]|[0-9]{7,11}-?[0-9Xx])\b/gi;
const CNS_CONTEXT_REGEX = /\b((?:CNS|Cart[aã]o\s+(?:Nacional\s+de\s+Sa[uú]de|SUS))\s*(?:n[º°]?\.?|[:\-])?\s*)(\d{3}[\s.]?\d{4}[\s.]?\d{4}[\s.]?\d{4}|\d{15})\b/gi;
const PIS_NIS_CONTEXT_REGEX = /\b((?:PIS|PASEP|NIS|NIT|Cad[UÚ]nico)\s*(?:\/(?:PASEP|NIS|NIT))?\s*(?:n[º°]?\.?|[:\-])?\s*)(\d{3}\.\d{5}\.\d{2}-\d|\d{11})\b/gi;
const BANCO_CONTEXT_REGEX = /\b((?:Ag[eê]ncia|Ag\.|Conta\s*(?:Corrente|Poupan[çc]a)?|C\/C|C\/P|Chave\s+PIX|PIX)\s*(?:n[º°]?\.?|[:\-])?\s*)([A-Za-z0-9._/@-]{4,36})/gi;
const ENDERECO_CONTEXT_REGEX = /\b((?:residente|domiciliad[oa]|endere[çc]o)\s+(?:na|no|em|:)\s*)((?:Rua|Av\.|Avenida|Travessa|Tv\.|Estrada|Rodovia|Pra[çc]a|Alameda|Largo)\s+[^\n;]{6,90})/gi;

const PROCESSO_CNJ_REGEX = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/g;
const PROCESSO_SEI_REGEX = /\bSEI-\d{6}\/\d{6}\/\d{4}\b/gi;
const PRAZO_REGEX = /\b(?:prazo\s+(?:de\s+|m[aá]ximo\s+de\s+|improrrog[aá]vel\s+de\s+)?|em\s+at[eé]\s+|no\s+prazo\s+de\s+)(\d{1,3}\s*(?:\([a-zà-ú\s]+\)\s*)?(?:horas?|dias?\s*[uú]teis|dias?\s*corridos|dias?))\b/gi;
const REF_DOC_REGEX = /\b((?:Of[ií]cio|Memorando|Despacho|Portaria|Decreto|Processo\s+Administrativo|Parecer|Nota\s+T[eé]cnica|Mandado|Intima[çc][aã]o)\s*(?:Circular\s*)?(?:n[º°]?\.?)?\s*[0-9]{1,6}(?:\/\d{2,4})?(?:\s*-\s*[A-Z]{2,10})?)\b/gi;

export type CategoriaPII =
  | 'CPF'
  | 'CNPJ'
  | 'EMAIL'
  | 'TELEFONE'
  | 'RG'
  | 'CNS_SUS'
  | 'PIS_NIS'
  | 'DADO_BANCARIO'
  | 'ENDERECO'
  | 'CEP'
  | 'TERMO_SIGILOSO';

export interface ItemMascaradoLGPD {
  token: string;
  categoria: CategoriaPII;
  original: string;
}

export interface AlertaSigiloLGPD {
  codigo: 'SEGREDO_JUSTICA' | 'MENOR_INCAPAZ' | 'SAUDE_CLINICO' | 'DISCIPLINAR_PAD' | 'FISCAL_BANCARIO';
  titulo: string;
  descricao: string;
  nivel: 'ALTO' | 'MODERADO';
}

export interface MetadadosLocaisDocumento {
  processoSei: string;
  processoCnj: string;
  prazosDetectados: string[];
  referenciasDetectadas: string[];
}

export interface EscudoLGPDResult {
  maskedText: string;
  maskedCount: number;
  itensMascarados: ItemMascaradoLGPD[];
  contagemPorCategoria: Partial<Record<CategoriaPII, number>>;
  riscoSigilo: 'BAIXO' | 'MODERADO' | 'ALTO';
  alertasSigilo: AlertaSigiloLGPD[];
  metadados: MetadadosLocaisDocumento;
  restore: (output: string) => string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detecta gatilhos de segredo de justiça (CPC art. 189) e dados pessoais sensíveis (LGPD art. 5º, II).
 */
export function detectSensitiveTriggersLGPD(text: string): {
  riscoSigilo: 'BAIXO' | 'MODERADO' | 'ALTO';
  alertasSigilo: AlertaSigiloLGPD[];
} {
  const sample = String(text || '');
  const alertas: AlertaSigiloLGPD[] = [];

  if (/\b(segredo\s+de\s+justi[çc]a|tramita\s+em\s+segredo|art\.?\s*189\s*(?:do\s*)?CPC|acesso\s+restrito|documento\s+sigiloso|sigilo\s+absoluto)\b/i.test(sample)) {
    alertas.push({
      codigo: 'SEGREDO_JUSTICA',
      titulo: 'Segredo de Justiça / Sigilo Processual (CPC art. 189)',
      descricao: 'Foram encontrados indícios de tramitação sob sigilo. Recomenda-se usar o Modo 100% Local (Sem Nuvem) ou mascarar integralmente as partes.',
      nivel: 'ALTO',
    });
  }

  if (/\b(menor\s+(?:imp[uú]bere|p[uú]bere|de\s+idade)|crian[çc]a\s+e\s+(?:do\s+)?adolescente|\bECA\b|Estatuto\s+da\s+Crian[çc]a|curatela|interdi[çc][aã]o|guarda\s+de\s+menor|conselho\s+tutelar)\b/i.test(sample)) {
    alertas.push({
      codigo: 'MENOR_INCAPAZ',
      titulo: 'Proteção de Criança, Adolescente ou Incapaz (LGPD art. 14 / ECA)',
      descricao: 'Dados envolvendo menores/incapazes exigem anonimização reforçada de nomes e endereços ou processamento 100% local.',
      nivel: 'ALTO',
    });
  }

  if (/\b(CID[-\s]?10|CID[-\s]?11|laudo\s+m[eé]dico|prontu[aá]rio\s+m[eé]dico|atestado\s+m[eé]dico|doen[çc]a\s+grave|fornecimento\s+de\s+medicamento|cirurgia\s+de\s+urg[eê]ncia|interna[çc][aã]o\s+hospitalar|oncologia|psiqui[aá]tr|transtorno\s+do\s+espectro|autismo)\b/i.test(sample)) {
    alertas.push({
      codigo: 'SAUDE_CLINICO',
      titulo: 'Dados Sensíveis de Saúde / Clínicos (LGPD art. 5º, II)',
      descricao: 'O texto cita informações médicas, CID ou medicamentos. Mascarar o nome do paciente e do diagnóstico protege a privacidade do titular.',
      nivel: 'ALTO',
    });
  }

  if (/\b(processo\s+administrativo\s+disciplinar|\bPAD\b|sindic[aâ]ncia\s+(?:administrativa|disciplinar)|termo\s+de\s+indicia[çc][aã]o|infra[çc][aã]o\s+disciplinar|comiss[aã]o\s+processante)\b/i.test(sample)) {
    alertas.push({
      codigo: 'DISCIPLINAR_PAD',
      titulo: 'Procedimento Disciplinar / PAD ou Sindicância',
      descricao: 'Matéria funcional restrita. Recomenda-se mascarar nomes de servidores investigados/testemunhas antes do envio.',
      nivel: 'MODERADO',
    });
  }

  if (/\b(sigilo\s+fiscal|sigilo\s+banc[aá]rio|sisbajud|bacenjud|renajud|bloqueio\s+de\s+valores|penhora\s+on-?line|declara[çc][aã]o\s+de\s+imposto\s+de\s+renda|contracheque|holerite)\b/i.test(sample)) {
    alertas.push({
      codigo: 'FISCAL_BANCARIO',
      titulo: 'Dados Fiscais, Bancários ou Remuneratórios Restritos',
      descricao: 'Contas bancárias, PIX e CPFs são mascarados automaticamente; verifique se há valores ou nomes que também devam ser ocultados.',
      nivel: 'MODERADO',
    });
  }

  const hasAlto = alertas.some(a => a.nivel === 'ALTO');
  const riscoSigilo: 'BAIXO' | 'MODERADO' | 'ALTO' = hasAlto
    ? 'ALTO'
    : alertas.length > 0
      ? 'MODERADO'
      : 'BAIXO';

  return { riscoSigilo, alertasSigilo: alertas };
}

/**
 * Extrai localmente metadados administrativos (SEI, CNJ, prazos, referências) sem nuvem.
 */
export function extractLocalDocumentMetadata(text: string): MetadadosLocaisDocumento {
  const sample = String(text || '');
  const seiMatches = sample.match(PROCESSO_SEI_REGEX) || [];
  const cnjMatches = sample.match(PROCESSO_CNJ_REGEX) || [];

  const prazosSet = new Set<string>();
  let pm: RegExpExecArray | null;
  PRAZO_REGEX.lastIndex = 0;
  while ((pm = PRAZO_REGEX.exec(sample)) !== null && prazosSet.size < 5) {
    const clean = pm[1].replace(/\s+/g, ' ').trim();
    if (clean) prazosSet.add(clean);
  }

  const refsSet = new Set<string>();
  let rm: RegExpExecArray | null;
  REF_DOC_REGEX.lastIndex = 0;
  while ((rm = REF_DOC_REGEX.exec(sample)) !== null && refsSet.size < 6) {
    const clean = rm[1].replace(/\s+/g, ' ').trim();
    if (clean && clean.length >= 6) refsSet.add(clean);
  }

  return {
    processoSei: seiMatches[0] ? seiMatches[0].toUpperCase() : '',
    processoCnj: cnjMatches[0] || '',
    prazosDetectados: Array.from(prazosSet),
    referenciasDetectadas: Array.from(refsSet),
  };
}

/**
 * Escudo LGPD completo e reversível:
 * Mascara dados pessoais, financeiros, contatos e termos sigilosos manuais,
 * preservando números processuais oficiais (SEI/CNJ) para que a IA entenda o fluxo.
 */
export function analyzeAndMaskLGPD(
  text: string,
  extraSecretTerms: string[] = []
): EscudoLGPDResult {
  const raw = String(text || '');
  const metadados = extractLocalDocumentMetadata(raw);
  const { riscoSigilo, alertasSigilo } = detectSensitiveTriggersLGPD(raw);

  if (!raw.trim()) {
    return {
      maskedText: '',
      maskedCount: 0,
      itensMascarados: [],
      contagemPorCategoria: {},
      riscoSigilo,
      alertasSigilo,
      metadados,
      restore: (out: string) => out,
    };
  }

  const items: ItemMascaradoLGPD[] = [];
  const originalToToken = new Map<string, string>();
  const counters: Record<CategoriaPII, number> = {
    CPF: 0,
    CNPJ: 0,
    EMAIL: 0,
    TELEFONE: 0,
    RG: 0,
    CNS_SUS: 0,
    PIS_NIS: 0,
    DADO_BANCARIO: 0,
    ENDERECO: 0,
    CEP: 0,
    TERMO_SIGILOSO: 0,
  };

  const getOrCreateToken = (original: string, categoria: CategoriaPII): string => {
    const trimmed = original.trim();
    if (!trimmed) return original;
    // Nunca mascara um marcador que já foi criado
    if (/^\[[A-Z_]+_\d+\]$/.test(trimmed)) return original;

    const existing = originalToToken.get(trimmed.toLowerCase());
    if (existing) return existing;

    counters[categoria] += 1;
    const token = `[${categoria}_MASCARADO_${counters[categoria]}]`;
    originalToToken.set(trimmed.toLowerCase(), token);
    items.push({ token, categoria, original: trimmed });
    return token;
  };

  let masked = raw;

  // 1. Termos sigilosos informados manualmente pelo servidor (ex: nomes de partes/pacientes/doenças)
  const cleanExtras = Array.from(
    new Set(
      extraSecretTerms
        .map(t => String(t || '').trim())
        .filter(t => t.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  for (const term of cleanExtras) {
    const regex = new RegExp(escapeRegExp(term), 'gi');
    masked = masked.replace(regex, (match) => getOrCreateToken(match, 'TERMO_SIGILOSO'));
  }

  // 2. Identificadores contextuais (CNS, PIS/NIS, RG, Dados Bancários/PIX, Endereço)
  masked = masked.replace(CNS_CONTEXT_REGEX, (_full, prefix, val) => `${prefix}${getOrCreateToken(val, 'CNS_SUS')}`);
  masked = masked.replace(PIS_NIS_CONTEXT_REGEX, (_full, prefix, val) => `${prefix}${getOrCreateToken(val, 'PIS_NIS')}`);
  masked = masked.replace(RG_CONTEXT_REGEX, (_full, prefix, val) => `${prefix}${getOrCreateToken(val, 'RG')}`);
  masked = masked.replace(BANCO_CONTEXT_REGEX, (_full, prefix, val) => `${prefix}${getOrCreateToken(val, 'DADO_BANCARIO')}`);
  masked = masked.replace(ENDERECO_CONTEXT_REGEX, (_full, prefix, val) => `${prefix}${getOrCreateToken(val, 'ENDERECO')}`);

  // 3. Identificadores padronizados (CNPJ, CPF, E-mail, Telefone, CEP)
  masked = masked.replace(CNPJ_FORMATTED_REGEX, (m) => getOrCreateToken(m, 'CNPJ'));
  masked = masked.replace(CPF_FORMATTED_REGEX, (m) => getOrCreateToken(m, 'CPF'));
  masked = masked.replace(EMAIL_REGEX, (m) => getOrCreateToken(m, 'EMAIL'));
  masked = masked.replace(TELEFONE_REGEX, (m) => getOrCreateToken(m, 'TELEFONE'));
  masked = masked.replace(CEP_REGEX, (m) => getOrCreateToken(m, 'CEP'));
  // CPF sem pontuação (11 dígitos isolados, evitando capturar números já parte de CNJ/SEI)
  masked = masked.replace(CPF_RAW_REGEX, (m) => getOrCreateToken(m, 'CPF'));

  const contagemPorCategoria: Partial<Record<CategoriaPII, number>> = {};
  for (const cat of Object.keys(counters) as CategoriaPII[]) {
    if (counters[cat] > 0) contagemPorCategoria[cat] = counters[cat];
  }

  const restore = (output: string): string => {
    if (!output || items.length === 0) return output;
    let restored = output;
    for (const item of items) {
      restored = restored.split(item.token).join(item.original);
    }
    return restored;
  };

  return {
    maskedText: masked,
    maskedCount: items.length,
    itensMascarados: items,
    contagemPorCategoria,
    riscoSigilo,
    alertasSigilo,
    metadados,
    restore,
  };
}

/**
 * Mascara irreversivelmente dados pessoais básicos antes do envio para provedores externos.
 */
export function maskPII(text: string): string {
  if (!text) return '';
  return analyzeAndMaskLGPD(text).maskedText;
}

export interface ReversiblePIIResult {
  masked: string;
  maskedCount: number;
  restore: (output: string) => string;
}

/**
 * Compatibilidade retroativa: mascara dados pessoais de forma reversível (CPF, CNPJ, e-mail,
 * telefone, RG, CNS, PIS/NIS, dados bancários, endereço/CEP) antes de enviar à IA.
 */
export function maskPIIReversible(
  text: string,
  extraSecretTerms: string[] = []
): ReversiblePIIResult {
  const res = analyzeAndMaskLGPD(text, extraSecretTerms);
  return {
    masked: res.maskedText,
    maskedCount: res.maskedCount,
    restore: res.restore,
  };
}
