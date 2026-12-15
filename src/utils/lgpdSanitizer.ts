/**
 * Motor Cirúrgico de Detecção e Blindagem LGPD (Lei nº 13.709/2018)
 * Atua em duas camadas sincronizadas:
 *  1) Texto extraído (PDF nativo / OCR / texto colado) — preservação normativa + mascaramento reversível
 *  2) Coordenadas de palavras (OCR / PDF) — detecção direta, janela contígua de 2 palavras,
 *     detecção contextual à direita de rótulos, guarda de tamanho máximo e fusão por linha,
 *     além de destruição irreversível de pixels no ImageData do <canvas>.
 */

export type RedactionCategory =
  | 'CPF'
  | 'CNPJ'
  | 'CNS_CARTAO'
  | 'PIS_PASEP'
  | 'EMAIL'
  | 'TELEFONE'
  | 'CEP'
  | 'RG'
  | 'MATRICULA'
  | 'BANCO'
  | 'DATA_NASCIMENTO'
  | 'CREDENCIAIS'
  | 'PROCESSO_SIGILOSO'
  | 'CONTEXTUAL_NOME'
  | 'CONTEXTUAL_ENDERECO'
  | 'MANUAL';

export type RedactionVisualMode = 'tarja' | 'mosaico';

export interface OcrWordBox {
  text: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
  lineIndex?: number;
}

export interface RedactionBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  category: RedactionCategory;
  label: string;
  source: 'auto' | 'manual';
  pageIndex: number;
}

export interface BrushStroke {
  id: string;
  points: Array<{ x: number; y: number }>;
  size: number;
  pageIndex: number;
}

export interface LgpdSanitizeItem {
  token: string;
  original: string;
  category: RedactionCategory;
}

export interface LgpdTextSanitizationResult {
  sanitizedText: string;
  totalMasked: number;
  countsByCategory: Partial<Record<RedactionCategory, number>>;
  preservedNormatives: string[];
  items: LgpdSanitizeItem[];
  restore: (output: string) => string;
}

export const REDACTION_CATEGORY_META: Record<
  RedactionCategory,
  { label: string; tokenPrefix: string }
> = {
  CPF: { label: 'CPF', tokenPrefix: 'CPF OCULTADO' },
  CNPJ: { label: 'CNPJ', tokenPrefix: 'CNPJ OCULTADO' },
  CNS_CARTAO: { label: 'Cartão / CNS', tokenPrefix: 'CARTÃO/CNS OCULTADO' },
  PIS_PASEP: { label: 'PIS / PASEP', tokenPrefix: 'PIS/PASEP OCULTADO' },
  EMAIL: { label: 'E-mail', tokenPrefix: 'E-MAIL OCULTADO' },
  TELEFONE: { label: 'Telefone / WhatsApp', tokenPrefix: 'TELEFONE OCULTADO' },
  CEP: { label: 'CEP', tokenPrefix: 'CEP OCULTADO' },
  RG: { label: 'RG / Identidade', tokenPrefix: 'RG OCULTADO' },
  MATRICULA: { label: 'Matrícula Funcional', tokenPrefix: 'MATRÍCULA OCULTADA' },
  BANCO: { label: 'Dados Bancários / PIX', tokenPrefix: 'CONTA BANCÁRIA OCULTADA' },
  DATA_NASCIMENTO: { label: 'Data de Nascimento', tokenPrefix: 'DATA NASC. OCULTADA' },
  CREDENCIAIS: { label: 'Credencial / Senha', tokenPrefix: 'CREDENCIAL OCULTADA' },
  PROCESSO_SIGILOSO: { label: 'Processo Sigiloso / SEI', tokenPrefix: 'PROCESSO SIGILOSO OCULTADO' },
  CONTEXTUAL_NOME: { label: 'Nome / Assinatura (Contextual)', tokenPrefix: 'NOME OCULTADO' },
  CONTEXTUAL_ENDERECO: { label: 'Endereço Residencial', tokenPrefix: 'ENDEREÇO OCULTADO' },
  MANUAL: { label: 'Ocultação Manual', tokenPrefix: 'DADO OCULTADO' },
};

// Leis, decretos e normas públicas conhecidas que JAMAIS devem ser mascaradas
const KNOWN_PUBLIC_NORMS = new Set([
  '13.709/2018',
  '13709/2018',
  '12.527/2011',
  '12527/2011',
  '14.133/2021',
  '14133/2021',
  '48.209/2022',
  '48209/2022',
  '8.666/1993',
  '8666/1993',
  '8.112/1990',
  '8112/1990',
  '9.784/1999',
  '9784/1999',
  '8.429/1992',
  '12.016/2009',
  '6.830/1980',
  '4.320/1964',
  '101/2000',
  '95/1998',
  '4.657/1942',
  '20.910/1932',
]);

const NORMATIVE_LEAD_REGEX =
  /\b(?:lei(?:\s+(?:federal|estadual|municipal|complementar|org[aâ]nica))?|lc|decreto(?:-lei)?|portaria|resolu[çc][aã]o|instru[çc][aã]o\s+normativa|delibera[çc][aã]o|emenda|medida\s+provis[oó]ria|art(?:igo)?\.?|par[aá]grafo|inciso|s[uú]mula)\s*(?:n[º°o]?\.?)?\s*$/i;

function normalizeAccents(val: string): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Verifica se um trecho numérico está protegido como norma pública (Lei, Decreto, Portaria). */
export function isNormativeProtected(value: string, precedingContext = ''): boolean {
  const clean = value.trim().replace(/[,;.)]+$/, '');
  if (KNOWN_PUBLIC_NORMS.has(clean)) return true;
  if (/^\d{1,3}\.\d{3}\/(?:19|20)\d{2}$/.test(clean) && NORMATIVE_LEAD_REGEX.test(precedingContext)) {
    return true;
  }
  if (NORMATIVE_LEAD_REGEX.test(precedingContext)) {
    return true;
  }
  return false;
}

// ============================================================================
// 1. SANITIZAÇÃO DE TEXTO (PRESERVANDO LEIS PÚBLICAS + MASCARAMENTO CIRÚRGICO)
// ============================================================================

export function sanitizeTextLgpd(
  rawText: string,
  options: {
    extraSensitiveTerms?: string[];
    maskSeiProcessos?: boolean;
  } = {}
): LgpdTextSanitizationResult {
  const originalText = String(rawText || '');
  const countsByCategory: Partial<Record<RedactionCategory, number>> = {};
  const preservedNormatives: string[] = [];
  const items: LgpdSanitizeItem[] = [];
  const valueToToken = new Map<string, string>();
  const extraTerms = (options.extraSensitiveTerms || []).map(t => t.trim()).filter(t => t.length >= 2);
  const maskSei = Boolean(options.maskSeiProcessos);

  const registerMask = (original: string, category: RedactionCategory): string => {
    const trimmed = original.trim();
    if (!trimmed) return original;
    const key = `${category}::${trimmed.toLowerCase()}`;
    const existing = valueToToken.get(key);
    if (existing) return existing;

    const nextIdx = (countsByCategory[category] || 0) + 1;
    countsByCategory[category] = nextIdx;
    const meta = REDACTION_CATEGORY_META[category];
    const token = `[${meta.tokenPrefix} #${nextIdx}]`;
    valueToToken.set(key, token);
    items.push({ token, original: trimmed, category });
    return token;
  };

  let text = originalText;

  // 1) Termos sigilosos manuais definidos pelo servidor
  for (const term of extraTerms) {
    const rx = new RegExp(escapeRegExp(term), 'gi');
    text = text.replace(rx, match => registerMask(match, 'MANUAL'));
  }

  // 2) E-mails
  text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, m =>
    registerMask(m, 'EMAIL')
  );

  // 3) CNPJ formatado
  text = text.replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, m => registerMask(m, 'CNPJ'));

  // 4) CPF formatado, com espaços ou 11 dígitos isolados (preservando normas/processos)
  text = text.replace(
    /\b\d{3}[.\s]\d{3}[.\s]\d{3}[-\s]\d{2}\b/g,
    (match, offset, full) => {
      const before = full.slice(Math.max(0, offset - 35), offset);
      if (isNormativeProtected(match, before)) {
        preservedNormatives.push(match);
        return match;
      }
      return registerMask(match, 'CPF');
    }
  );

  // 5) CNS / Cartão (15 a 19 dígitos agrupados ou contínuos)
  text = text.replace(
    /(?<!\d)(?:\d{4}[\s.-]?){3}\d{3,7}(?!\d)|(?<!\d)\d{3}[\s.]\d{4}[\s.]\d{4}[\s.]\d{4}(?!\d)|(?<!\d)\d{15,19}(?!\d)/g,
    (match, offset, full) => {
      const before = full.slice(Math.max(0, offset - 35), offset);
      if (isNormativeProtected(match, before)) {
        preservedNormatives.push(match);
        return match;
      }
      return registerMask(match, 'CNS_CARTAO');
    }
  );

  // 6) PIS / PASEP / NIS formatado ou rotulado
  text = text.replace(
    /\b((?:PIS|PASEP|NIS|NIT|Cad[UÚ]nico)(?:\/(?:PASEP|NIS|NIT))?\s*(?:n[º°]?\.?|[:\-])?\s*)(\d{3}\.\d{5}\.\d{2}-\d|\d{11})\b/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'PIS_PASEP')}`
  );
  text = text.replace(/\b\d{3}\.\d{5}\.\d{2}-\d\b/g, m => registerMask(m, 'PIS_PASEP'));

  // 7) Telefones / WhatsApp BR
  text = text.replace(
    /(?:\+55\s*)?(?:\(\s*\d{2}\s*\)\s*|\b[1-9]\d\s+)(?:9\s?\d{4}|\d{4})[-\s]?\d{4}\b/g,
    m => registerMask(m, 'TELEFONE')
  );

  // 8) CEP
  text = text.replace(/\b\d{5}-\d{3}\b/g, (match, offset, full) => {
    const before = full.slice(Math.max(0, offset - 30), offset);
    if (isNormativeProtected(match, before)) {
      preservedNormatives.push(match);
      return match;
    }
    return registerMask(match, 'CEP');
  });

  // 9) RG rotulado
  text = text.replace(
    /\b((?:RG|R\.G\.|Identidade(?:\s+Civil)?|C\.?I\.?)\s*(?:n[º°]?\.?|[:\-])?\s*)([0-9]{1,3}(?:\.[0-9]{3}){1,2}-?[0-9Xx]|[0-9]{6,11}-?[0-9Xx])\b/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'RG')}`
  );

  // 10) Matrícula funcional rotulada
  text = text.replace(
    /\b((?:Matr[ií]cula(?:\s+Funcional)?|Matr\.?|Mat\.?|ID\s+Funcional|Registro\s+Funcional)\s*(?:n[º°]?\.?|[:\-])?\s*)([0-9][0-9./-]{2,14})\b/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'MATRICULA')}`
  );

  // 11) Agência / Conta bancária / PIX
  text = text.replace(
    /\b((?:Ag[eê]ncia|Ag\.|Conta(?:\s+(?:Corrente|Poupan[çc]a|Sal[aá]rio))?|C\/C|C\/P|Chave\s+PIX|PIX)\s*(?:n[º°]?\.?|[:\-])?\s*)([A-Za-z0-9._/@-]{4,36})/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'BANCO')}`
  );

  // 12) Data de Nascimento rotulada
  text = text.replace(
    /\b((?:Data\s+de\s+Nascimento|Dt\.?\s*Nasc\.?|Nascimento|Nasc\.?|Nascid[oa]\s+em)\s*[:\-]?\s*)(\d{2}\/\d{2}\/\d{2,4})\b/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'DATA_NASCIMENTO')}`
  );

  // 13) Credenciais / Senhas / Tokens
  text = text.replace(
    /\b((?:Senha(?:\s+Provis[oó]ria)?|Password|PIN|Token\s+de\s+Acesso|C[oó]digo\s+de\s+Acesso)\s*[:=\-]\s*)([^\s,;]{3,40})/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'CREDENCIAIS')}`
  );

  // 14) Processos sigilosos / SEI (quando explicitamente sigilosos ou modo estrito)
  if (maskSei) {
    text = text.replace(/\bSEI-\d{6}\/\d{6}\/\d{4}\b/gi, m =>
      registerMask(m, 'PROCESSO_SIGILOSO')
    );
  }
  text = text.replace(
    /\b((?:Segredo\s+de\s+Justi[çc]a|Processo\s+Sigiloso|Sindic[aâ]ncia\s+Sigilosa|PAD\s+Sigiloso)[^:\n]{0,30}[:\-]?\s*)(SEI-\d{6}\/\d{6}\/\d{4}|\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'PROCESSO_SIGILOSO')}`
  );

  // 15) CPF puro de 11 dígitos restante (exceto quando precedido por termos normativos)
  text = text.replace(/(?<!\d)\d{11}(?!\d)/g, (match, offset, full) => {
    const before = full.slice(Math.max(0, offset - 35), offset);
    if (isNormativeProtected(match, before)) {
      preservedNormatives.push(match);
      return match;
    }
    return registerMask(match, 'CPF');
  });

  // 16) Detecção contextual de Nomes após rótulos sensíveis (somente até fim da linha ou próximo rótulo com ':')
  text = text.replace(
    /\b((?:Interessad[oa]|Requerente|Benefici[aá]ri[oa]|Paciente|Mun[ií]cipe|Investigad[oa]|Indiciad[oa]|Sindicad[oa]|Assinado\s+(?:eletronicamente\s+|digitalmente\s+)?por|Autenticado\s+por)\s*[:\-]\s*)([^:\n|]{3,70}?)(?=\s{3,}|\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ú]{2,18}\s*:|\n|$)/gi,
    (_m, prefix, val) => {
      const cleaned = String(val || '').trim();
      if (!cleaned || /^\[/.test(cleaned)) return `${prefix}${val}`;
      return `${prefix}${registerMask(cleaned, 'CONTEXTUAL_NOME')}`;
    }
  );

  // 17) Endereço residencial rotulado
  text = text.replace(
    /\b((?:Endere[çc]o(?:\s+Residencial)?|Residente\s+(?:na|no|em)|Domiciliad[oa]\s+(?:na|no|em))\s*[:\-]?\s*)((?:Rua|R\.|Av\.|Avenida|Travessa|Tv\.|Estrada|Rodovia|Pra[çc]a|Alameda|Largo|Beco|Servid[aã]o)[^\n;]{5,90})/gi,
    (_m, prefix, val) => `${prefix}${registerMask(val, 'CONTEXTUAL_ENDERECO')}`
  );

  const restore = (output: string): string => {
    let result = String(output || '');
    for (const item of items) {
      result = result.replace(new RegExp(escapeRegExp(item.token), 'g'), item.original);
    }
    return result;
  };

  return {
    sanitizedText: text,
    totalMasked: items.length,
    countsByCategory,
    preservedNormatives: Array.from(new Set(preservedNormatives)),
    items,
    restore,
  };
}

// ============================================================================
// 2. DETECÇÃO CIRÚRGICA DE CAIXAS EM COORDENADAS OCR / PDF
// ============================================================================

const DIRECT_WORD_PATTERNS: Array<{ category: RedactionCategory; regex: RegExp }> = [
  { category: 'EMAIL', regex: /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/ },
  { category: 'CNPJ', regex: /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/ },
  { category: 'CPF', regex: /^\d{3}[.\s]\d{3}[.\s]\d{3}[-\s]\d{2}$/ },
  { category: 'CPF', regex: /^\d{11}$/ },
  { category: 'CNS_CARTAO', regex: /^(?:\d{4}[\s.-]?){3}\d{3,7}$|^\d{15,19}$/ },
  { category: 'PIS_PASEP', regex: /^\d{3}\.\d{5}\.\d{2}-\d$/ },
  { category: 'TELEFONE', regex: /^(?:\+55\s*)?(?:\(?\d{2}\)?[\s.-]?)(?:9\s?\d{4}|\d{4})[\s.-]?\d{4}$/ },
  { category: 'CEP', regex: /^\d{5}-\d{3}$/ },
];

interface ContextualLabelRule {
  patterns: RegExp[];
  category: RedactionCategory;
  maxWords: number;
}

const CONTEXTUAL_LABEL_RULES: ContextualLabelRule[] = [
  {
    patterns: [
      /^interessad[oa]:?$/i,
      /^requerente:?$/i,
      /^beneficiari[oa]:?$/i,
      /^paciente:?$/i,
      /^municipe:?$/i,
      /^investigad[oa]:?$/i,
      /^indiciad[oa]:?$/i,
      /^sindicad[oa]:?$/i,
      /^assinado\s+(?:eletronicamente\s+|digitalmente\s+)?por:?$/i,
      /^autenticado\s+por:?$/i,
    ],
    category: 'CONTEXTUAL_NOME',
    maxWords: 7,
  },
  {
    patterns: [/^cpf:?$/i, /^c\.p\.f\.?:?$/i],
    category: 'CPF',
    maxWords: 4,
  },
  {
    patterns: [/^rg:?$/i, /^r\.g\.?:?$/i, /^identidade:?$/i],
    category: 'RG',
    maxWords: 3,
  },
  {
    patterns: [/^matricula:?$/i, /^mat\.?:?$/i, /^matr\.?:?$/i],
    category: 'MATRICULA',
    maxWords: 2,
  },
  {
    patterns: [/^endereco:?$/i, /^residente:?$/i, /^domiciliad[oa]:?$/i],
    category: 'CONTEXTUAL_ENDERECO',
    maxWords: 10,
  },
  {
    patterns: [/^nascimento:?$/i, /^nasc\.?:?$/i, /^data\s+de\s+nascimento:?$/i],
    category: 'DATA_NASCIMENTO',
    maxWords: 3,
  },
  {
    patterns: [/^agencia:?$/i, /^conta:?$/i, /^pix:?$/i],
    category: 'BANCO',
    maxWords: 3,
  },
  {
    patterns: [/^telefone:?$/i, /^celular:?$/i, /^whatsapp:?$/i, /^fone:?$/i],
    category: 'TELEFONE',
    maxWords: 4,
  },
  {
    patterns: [/^e-?mail:?$/i],
    category: 'EMAIL',
    maxWords: 2,
  },
  {
    patterns: [/^senha:?$/i, /^password:?$/i, /^pin:?$/i],
    category: 'CREDENCIAIS',
    maxWords: 2,
  },
  {
    patterns: [/^pis\/?pasep:?$/i, /^pis:?$/i, /^nis:?$/i],
    category: 'PIS_PASEP',
    maxWords: 3,
  },
];

// Palavras-chave que encerram um bloco contextual à direita
const STOP_LABEL_REGEX = /^[A-Za-zÀ-ÿ0-9/.\-()]{2,24}:$/;
const PUBLIC_FIELD_STOP_WORDS = new Set([
  'cargo',
  'secretaria',
  'orgao',
  'setor',
  'departamento',
  'processo',
  'data',
  'protocolo',
  'folha',
  'fls',
  'pagina',
  'assunto',
  'numero',
  'valor',
  'situacao',
  'status',
]);

function groupWordsIntoLines(words: OcrWordBox[]): OcrWordBox[][] {
  const valid = words
    .filter(w => w.text.trim().length > 0 && w.width > 1 && w.height > 1)
    .slice()
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const lines: OcrWordBox[][] = [];
  for (const w of valid) {
    const wCenterY = w.y + w.height / 2;
    let placed = false;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 6); i--) {
      const line = lines[i];
      const ref = line[0];
      const refCenterY = ref.y + ref.height / 2;
      const tol = Math.max(ref.height, w.height) * 0.65;
      if (Math.abs(wCenterY - refCenterY) <= tol) {
        line.push(w);
        placed = true;
        break;
      }
    }
    if (!placed) {
      lines.push([w]);
    }
  }

  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
  }
  return lines;
}

function classifyDirectToken(token: string, precedingText: string): RedactionCategory | null {
  const cleaned = token.trim().replace(/^[([]+|[.,;:)\]]+$/g, '');
  if (!cleaned || cleaned.length < 6) return null;
  if (isNormativeProtected(cleaned, precedingText)) return null;

  for (const rule of DIRECT_WORD_PATTERNS) {
    if (rule.regex.test(cleaned)) {
      return rule.category;
    }
  }
  return null;
}

function isBoxWithinSafeAutoLimits(
  box: { width: number; height: number },
  pageWidth: number,
  pageHeight: number
): boolean {
  if (box.width <= 2 || box.height <= 2) return false;
  if (pageWidth > 0 && box.width > pageWidth * 0.65) return false;
  if (pageHeight > 0 && box.height > pageHeight * 0.14) return false;
  return true;
}

/**
 * Funde apenas caixas coladas ou sobrepostas na MESMA linha horizontal.
 */
export function mergeOverlappingBoxes(
  boxes: RedactionBox[],
  pageWidth: number,
  pageHeight: number
): RedactionBox[] {
  if (boxes.length <= 1) return boxes;
  const sorted = boxes.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const merged: RedactionBox[] = [];

  for (const box of sorted) {
    let absorbed = false;
    for (let i = 0; i < merged.length; i++) {
      const prev = merged[i];
      if (prev.pageIndex !== box.pageIndex || prev.source !== box.source) continue;

      const overlapY =
        Math.min(prev.y + prev.height, box.y + box.height) - Math.max(prev.y, box.y);
      const minH = Math.min(prev.height, box.height);
      const sameLine = minH > 0 && overlapY / minH >= 0.5;

      const horizontalGap = Math.max(
        box.x - (prev.x + prev.width),
        prev.x - (box.x + box.width)
      );

      if (sameLine && horizontalGap <= 10) {
        const nextX = Math.min(prev.x, box.x);
        const nextY = Math.min(prev.y, box.y);
        const nextRight = Math.max(prev.x + prev.width, box.x + box.width);
        const nextBottom = Math.max(prev.y + prev.height, box.y + box.height);
        const candidate = {
          width: nextRight - nextX,
          height: nextBottom - nextY,
        };
        if (isBoxWithinSafeAutoLimits(candidate, pageWidth, pageHeight)) {
          merged[i] = {
            ...prev,
            x: nextX,
            y: nextY,
            width: candidate.width,
            height: candidate.height,
          };
          absorbed = true;
          break;
        }
      }
    }
    if (!absorbed) {
      merged.push({ ...box });
    }
  }

  return merged;
}

/**
 * Detecta automaticamente caixas LGPD sobre palavras extraídas de uma página (PDF ou OCR).
 */
export function detectRedactionBoxesFromWords(
  words: OcrWordBox[],
  pageWidth: number,
  pageHeight: number,
  pageIndex: number,
  options: {
    extraSensitiveTerms?: string[];
    maskSeiProcessos?: boolean;
  } = {}
): RedactionBox[] {
  const lines = groupWordsIntoLines(words);
  const rawBoxes: RedactionBox[] = [];
  const extraNormalized = (options.extraSensitiveTerms || [])
    .map(t => normalizeAccents(t.trim()))
    .filter(t => t.length >= 2);
  const maskSei = Boolean(options.maskSeiProcessos);

  const pushBox = (
    x: number,
    y: number,
    width: number,
    height: number,
    category: RedactionCategory
  ) => {
    if (!isBoxWithinSafeAutoLimits({ width, height }, pageWidth, pageHeight)) return;
    rawBoxes.push({
      id: makeId('lgpd'),
      x: Math.max(0, x),
      y: Math.max(0, y),
      width,
      height,
      category,
      label: REDACTION_CATEGORY_META[category].label,
      source: 'auto',
      pageIndex,
    });
  };

  for (const line of lines) {
    const avgHeight =
      line.reduce((acc, w) => acc + w.height, 0) / Math.max(1, line.length);

    for (let i = 0; i < line.length; i++) {
      const w = line[i];
      const preceding = line
        .slice(Math.max(0, i - 3), i)
        .map(item => item.text)
        .join(' ');

      // A) Termos sigilosos manuais
      const normWord = normalizeAccents(w.text);
      if (extraNormalized.some(t => normWord.includes(t) && t.length >= 3)) {
        pushBox(w.x, w.y, w.width, w.height, 'MANUAL');
      }

      // B) SEI explícito se modo estrito ativo
      if (maskSei && /SEI-\d{6}\/\d{6}\/\d{4}/i.test(w.text)) {
        pushBox(w.x, w.y, w.width, w.height, 'PROCESSO_SIGILOSO');
        continue;
      }

      // C) Padrão direto em 1 palavra
      const directCat = classifyDirectToken(w.text, preceding);
      if (directCat) {
        pushBox(w.x, w.y, w.width, w.height, directCat);
        continue;
      }

      // D) Janela contígua de 2 palavras (pega telefones/CPFs/datas quebrados)
      if (i + 1 < line.length) {
        const w2 = line[i + 1];
        const gap = w2.x - (w.x + w.width);
        if (gap >= -4 && gap <= Math.max(avgHeight * 2.2, 24)) {
          const joined = `${w.text} ${w2.text}`;
          const joinedTight = `${w.text}${w2.text}`;
          const pairCat =
            classifyDirectToken(joined, preceding) ||
            classifyDirectToken(joinedTight, preceding);
          if (pairCat) {
            const x = Math.min(w.x, w2.x);
            const y = Math.min(w.y, w2.y);
            const right = Math.max(w.x + w.width, w2.x + w2.width);
            const bottom = Math.max(w.y + w.height, w2.y + w2.height);
            pushBox(x, y, right - x, bottom - y, pairCat);
            i += 1;
            continue;
          }
        }
      }

      // E) Detecção contextual por rótulo (1 a 3 palavras formando o rótulo)
      let matchedRule: ContextualLabelRule | null = null;
      let labelEndIndex = i;

      for (const span of [3, 2, 1]) {
        if (i + span - 1 >= line.length) continue;
        const phrase = normalizeAccents(
          line
            .slice(i, i + span)
            .map(item => item.text)
            .join(' ')
            .trim()
        );
        const found = CONTEXTUAL_LABEL_RULES.find(r =>
          r.patterns.some(p => p.test(phrase))
        );
        if (found) {
          // Exige ":" no final do rótulo OU frase composta como "assinado por" / "autenticado por"
          const lastText = line[i + span - 1].text.trim();
          const hasColon = lastText.endsWith(':') || (line[i + span]?.text.trim() === ':');
          const isSignaturePhrase = /^(assinado|autenticado|data\s+de\s+nascimento)/i.test(phrase);
          if (hasColon || isSignaturePhrase) {
            matchedRule = found;
            labelEndIndex = line[i + span]?.text.trim() === ':' ? i + span : i + span - 1;
            break;
          }
        }
      }

      if (matchedRule) {
        const valueWords: OcrWordBox[] = [];
        let cursorRight = line[labelEndIndex].x + line[labelEndIndex].width;
        const maxGap = Math.max(avgHeight * 3.2, 48);

        for (
          let j = labelEndIndex + 1;
          j < line.length && valueWords.length < matchedRule.maxWords;
          j++
        ) {
          const cand = line[j];
          const gap = cand.x - cursorRight;
          if (gap > maxGap) break; // Parou na lacuna de coluna

          const candTrim = cand.text.trim();
          const candNorm = normalizeAccents(candTrim.replace(/:$/, ''));
          if (STOP_LABEL_REGEX.test(candTrim) || PUBLIC_FIELD_STOP_WORDS.has(candNorm)) {
            break; // Parou no próximo rótulo público
          }
          if (valueWords.length > 0 && isNormativeProtected(candTrim, valueWords.map(v => v.text).join(' '))) {
            break;
          }

          valueWords.push(cand);
          cursorRight = Math.max(cursorRight, cand.x + cand.width);
        }

        if (valueWords.length > 0) {
          const x = Math.min(...valueWords.map(v => v.x));
          const y = Math.min(...valueWords.map(v => v.y));
          const right = Math.max(...valueWords.map(v => v.x + v.width));
          const bottom = Math.max(...valueWords.map(v => v.y + v.height));
          pushBox(x, y, right - x, bottom - y, matchedRule.category);
          i = labelEndIndex + valueWords.length;
        }
      }
    }
  }

  return mergeOverlappingBoxes(rawBoxes, pageWidth, pageHeight);
}

// ============================================================================
// 3. DESTRUIÇÃO IRREVERSÍVEL DE PIXELS NO IMAGEDATA DO <CANVAS>
// ============================================================================

/**
 * Embaralha irreversivelmente os pixels reais (ImageData) dentro de um retângulo
 * e devolve o ImageData modificado — impossibilitando recuperação por inversão ou filtro.
 */
function scrambleAndPixelateRect(
  imgData: ImageData,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  mode: RedactionVisualMode
): void {
  const { width, height, data } = imgData;
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(width, Math.ceil(rx + rw));
  const y1 = Math.min(height, Math.ceil(ry + rh));
  if (x1 <= x0 || y1 <= y0) return;

  if (mode === 'tarja') {
    // Sobrescreve diretamente cada pixel no buffer com preto-ardósia opaco (#0A0E17)
    for (let y = y0; y < y1; y++) {
      let rowOffset = (y * width + x0) * 4;
      for (let x = x0; x < x1; x++) {
        data[rowOffset] = 10;
        data[rowOffset + 1] = 14;
        data[rowOffset + 2] = 23;
        data[rowOffset + 3] = 255;
        rowOffset += 4;
      }
    }
    return;
  }

  // Modo 'mosaico': coleta blocos grossos, mistura tons com ruído pseudo-aleatório e sobrescreve pixels reais
  const blockSize = Math.max(9, Math.min(18, Math.round(Math.min(x1 - x0, y1 - y0) / 2.2) || 10));
  for (let by = y0; by < y1; by += blockSize) {
    for (let bx = x0; bx < x1; bx += blockSize) {
      const bx1 = Math.min(x1, bx + blockSize);
      const by1 = Math.min(y1, by + blockSize);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;

      for (let y = by; y < by1; y++) {
        for (let x = bx; x < bx1; x++) {
          const idx = (y * width + x) * 4;
          rSum += data[idx];
          gSum += data[idx + 1];
          bSum += data[idx + 2];
          count++;
        }
      }

      // Embaralhamento irreversível: mistura média do bloco com jitter determinístico de alta entropia
      const jitter = ((Math.sin(bx * 12.9898 + by * 78.233) * 43758.5453) % 1) * 56 - 28;
      const baseR = Math.max(25, Math.min(220, Math.round((rSum / Math.max(1, count)) * 0.55 + 95 + jitter)));
      const baseG = Math.max(25, Math.min(220, Math.round((gSum / Math.max(1, count)) * 0.55 + 95 - jitter * 0.6)));
      const baseB = Math.max(25, Math.min(225, Math.round((bSum / Math.max(1, count)) * 0.55 + 102 + jitter * 0.5)));

      for (let y = by; y < by1; y++) {
        for (let x = bx; x < bx1; x++) {
          const idx = (y * width + x) * 4;
          data[idx] = baseR;
          data[idx + 1] = baseG;
          data[idx + 2] = baseB;
          data[idx + 3] = 255;
        }
      }
    }
  }
}

/**
 * Aplica todas as tarjas (com margem ajustada) e traços de pincel com DESTRUIÇÃO IRREVERSÍVEL
 * diretamente no ImageData de um novo <canvas> achatado e retorna DataURL JPEG livre de EXIF.
 */
export function flattenPageWithIrreversibleRedactions(params: {
  sourceCanvas: HTMLCanvasElement;
  boxes: RedactionBox[];
  strokes: BrushStroke[];
  mode: RedactionVisualMode;
  autoMarginPx: number;
  jpegQuality?: number;
}): { canvas: HTMLCanvasElement; dataUrl: string; base64: string } {
  const { sourceCanvas, boxes, strokes, mode, autoMarginPx, jpegQuality = 0.86 } = params;

  const out = document.createElement('canvas');
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Contexto 2D indisponível para achatar a imagem tarjada.');
  }

  // Fundo branco para garantir que PNGs transparentes fiquem limpos no JPEG/PDF
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(sourceCanvas, 0, 0);

  // 1) Destruição irreversível diretamente no ImageData para todas as caixas e segmentos de pincel
  const imgData = ctx.getImageData(0, 0, out.width, out.height);

  for (const box of boxes) {
    const pad = box.source === 'auto' ? autoMarginPx : 0;
    scrambleAndPixelateRect(
      imgData,
      box.x - pad,
      box.y - pad,
      box.width + pad * 2,
      box.height + pad * 2,
      mode
    );
  }

  for (const stroke of strokes) {
    const radius = Math.max(4, stroke.size / 2);
    for (let i = 0; i < stroke.points.length; i++) {
      const p1 = stroke.points[i];
      scrambleAndPixelateRect(
        imgData,
        p1.x - radius,
        p1.y - radius,
        radius * 2,
        radius * 2,
        mode
      );
      if (i + 1 < stroke.points.length) {
        const p2 = stroke.points[i + 1];
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const steps = Math.max(1, Math.ceil(dist / Math.max(2, radius * 0.45)));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const ix = p1.x + (p2.x - p1.x) * t;
          const iy = p1.y + (p2.y - p1.y) * t;
          scrambleAndPixelateRect(
            imgData,
            ix - radius,
            iy - radius,
            radius * 2,
            radius * 2,
            mode
          );
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // 2) Acabamento visual claro ("LGPD" na tarja preta ou borda discreta no mosaico)
  if (mode === 'tarja') {
    for (const box of boxes) {
      const pad = box.source === 'auto' ? autoMarginPx : 0;
      const bx = Math.max(0, box.x - pad);
      const by = Math.max(0, box.y - pad);
      const bw = Math.min(out.width - bx, box.width + pad * 2);
      const bh = Math.min(out.height - by, box.height + pad * 2);
      if (bw >= 34 && bh >= 14) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
        const fontSize = Math.max(9, Math.min(13, Math.floor(bh * 0.52)));
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('LGPD', bx + bw / 2, by + bh / 2);
      }
    }
  } else {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 1;
    for (const box of boxes) {
      const pad = box.source === 'auto' ? autoMarginPx : 0;
      ctx.strokeRect(
        Math.max(0, box.x - pad),
        Math.max(0, box.y - pad),
        box.width + pad * 2,
        box.height + pad * 2
      );
    }
  }

  // 3) Exporta JPEG achatado sem EXIF
  const dataUrl = out.toDataURL('image/jpeg', jpegQuality);
  const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
  return { canvas: out, dataUrl, base64 };
}
