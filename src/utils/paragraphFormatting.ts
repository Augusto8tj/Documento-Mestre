export type ParagraphAlignment = 'justify' | 'left' | 'center' | 'right';

export interface ParagraphOverride {
  i1?: number; // Recuo individual da 1ª linha (cm)
  i2?: number; // Recuo individual da 2ª linha / continuação (cm)
  tab?: number; // Níveis extras de tabulação (cada nível = 1,25 cm)
  al?: ParagraphAlignment; // Alinhamento individual do parágrafo
  lh?: number; // Espaçamento entre linhas individual do parágrafo
}

export interface ActiveParagraphInfo {
  index: number; // 1-indexed para exibição ao usuário (Parágrafo 1, 2, ...)
  total: number;
  override: ParagraphOverride;
  hasCustom: boolean;
}

export type DocumentSectionFont = 'Times New Roman' | 'Arial' | 'Calibri';

export const DOCUMENT_FONT_OPTIONS: ReadonlyArray<DocumentSectionFont> = [
  'Arial',
  'Times New Roman',
  'Calibri',
];

export type DocumentSectionAlignment = 'left' | 'center' | 'right' | 'justify';

export interface DocumentTypographySizes {
  cabecalho: number; // pt — Cabeçalho / Timbre institucional (padrão 11pt)
  metadados: number; // pt — Nº, Data, Destinatário e Assunto (padrão 11pt)
  vocativo: number; // pt — Chamamento inicial / Vocativo (padrão 12pt)
  fecho: number; // pt — Fecho oficial (padrão 12pt)
  assinatura: number; // pt — Bloco de assinatura (padrão 11pt)
  fonteCabecalho?: DocumentSectionFont;
  fonteMetadados?: DocumentSectionFont;
  fonteVocativo?: DocumentSectionFont;
  fonteFecho?: DocumentSectionFont;
  fonteAssinatura?: DocumentSectionFont;
  alinhamentoCabecalho?: 'left' | 'center' | 'right';
  alinhamentoMetadados?: DocumentSectionAlignment;
  alinhamentoVocativo?: 'left' | 'center' | 'right';
  alinhamentoFecho?: DocumentSectionAlignment;
  recuoFechoCm?: number; // cm — Tabulação / recuo esquerdo do Fecho oficial (0 a 10 cm)
}

export const DEFAULT_DOCUMENT_TYPOGRAPHY: DocumentTypographySizes = {
  cabecalho: 11,
  metadados: 11,
  vocativo: 12,
  fecho: 12,
  assinatura: 11,
  fonteCabecalho: 'Arial',
  fonteMetadados: 'Arial',
  fonteVocativo: 'Arial',
  fonteFecho: 'Arial',
  fonteAssinatura: 'Arial',
  alinhamentoCabecalho: undefined,
  alinhamentoMetadados: 'left',
  alinhamentoVocativo: 'left',
  alinhamentoFecho: 'left',
  recuoFechoCm: 0,
};

export function normalizeSectionFont(val: unknown, fallback: DocumentSectionFont = 'Arial'): DocumentSectionFont {
  if (val === 'Times New Roman' || val === 'Arial' || val === 'Calibri') return val;
  return fallback;
}

export function normalizeSectionAlignment(
  val: unknown,
  fallback: DocumentSectionAlignment = 'left',
  allowJustify: boolean = true
): DocumentSectionAlignment {
  if (val === 'left' || val === 'center' || val === 'right') return val;
  if (allowJustify && val === 'justify') return 'justify';
  return fallback;
}

export function normalizeFechoRecuoCm(val: unknown): number {
  const n = typeof val === 'number' ? val : parseFloat(String(val ?? ''));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return clampCm(n, 0, 10);
}

export function sectionFontToCss(font?: DocumentSectionFont | null, mode: 'screen' | 'word' = 'screen'): string {
  const f = font || 'Arial';
  if (f === 'Times New Roman') {
    return mode === 'word' ? "'Times New Roman', Times, serif" : '"Times New Roman", Times, Georgia, serif';
  }
  if (f === 'Calibri') {
    return mode === 'word' ? 'Calibri, Candara, sans-serif' : 'Calibri, "Segoe UI", Arial, sans-serif';
  }
  return 'Arial, Helvetica, sans-serif';
}

export const FONT_SIZE_PT_OPTIONS = [8, 9, 10, 11, 12, 13, 14, 15, 16] as const;

export const LINE_SPACING_OPTIONS: ReadonlyArray<{ value: number; label: string; shortLabel: string }> = [
  { value: 1.0, label: '1,0 — Simples', shortLabel: '1,0' },
  { value: 1.15, label: '1,15 — Compacto', shortLabel: '1,15' },
  { value: 1.25, label: '1,25 — Confortável', shortLabel: '1,25' },
  { value: 1.5, label: '1,5 — Oficial PMRC ★', shortLabel: '1,5' },
  { value: 1.75, label: '1,75 — Amplo', shortLabel: '1,75' },
  { value: 2.0, label: '2,0 — Duplo', shortLabel: '2,0' },
];

export const TAB_STOP_CM = 1.25;

const DIRECTIVE_REGEX = /^\{\{p:([a-z0-9.=,\-\s]+)\}\}/i;
const DIRECTIVE_GLOBAL_REGEX = /\{\{p:[a-z0-9.=,\-\s]+\}\}/gi;

export function hasAnyParagraphOverride(override?: ParagraphOverride | null): boolean {
  if (!override) return false;
  return (
    override.i1 !== undefined ||
    override.i2 !== undefined ||
    (override.tab !== undefined && override.tab > 0) ||
    override.al !== undefined ||
    override.lh !== undefined
  );
}

export function clampCm(val: number, min = 0, max = 8): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(Math.max(min, Math.min(max, val)) * 100) / 100;
}

export function parseParagraphDirective(line: string): {
  override: ParagraphOverride;
  cleanLine: string;
  hasCustom: boolean;
} {
  const match = String(line || '').match(DIRECTIVE_REGEX);
  if (!match) {
    return { override: {}, cleanLine: line || '', hasCustom: false };
  }

  const rawPairs = match[1].split(',');
  const override: ParagraphOverride = {};

  for (const pair of rawPairs) {
    const [kRaw, vRaw] = pair.split('=');
    if (!kRaw || vRaw === undefined) continue;
    const k = kRaw.trim().toLowerCase();
    const v = vRaw.trim().toLowerCase();

    if (k === 'i1') {
      const n = parseFloat(v);
      if (Number.isFinite(n) && n >= 0 && n <= 10) override.i1 = clampCm(n, 0, 10);
    } else if (k === 'i2') {
      const n = parseFloat(v);
      if (Number.isFinite(n) && n >= 0 && n <= 10) override.i2 = clampCm(n, 0, 10);
    } else if (k === 'tab') {
      const n = parseInt(v, 10);
      if (Number.isFinite(n) && n > 0 && n <= 8) override.tab = n;
    } else if (k === 'al' && (v === 'justify' || v === 'left' || v === 'center' || v === 'right')) {
      override.al = v;
    } else if (k === 'lh') {
      const n = parseFloat(v);
      if (Number.isFinite(n) && n >= 1.0 && n <= 3.0) {
        override.lh = Math.round(n * 100) / 100;
      }
    }
  }

  const cleanLine = line.slice(match[0].length);
  return {
    override,
    cleanLine,
    hasCustom: hasAnyParagraphOverride(override),
  };
}

export function formatParagraphDirective(override?: ParagraphOverride | null): string {
  if (!override) return '';
  const parts: string[] = [];
  if (override.i1 !== undefined && Number.isFinite(override.i1)) {
    parts.push(`i1=${clampCm(override.i1, 0, 10).toFixed(2)}`);
  }
  if (override.i2 !== undefined && Number.isFinite(override.i2)) {
    parts.push(`i2=${clampCm(override.i2, 0, 10).toFixed(2)}`);
  }
  if (override.tab !== undefined && override.tab > 0) {
    parts.push(`tab=${Math.min(8, Math.max(0, Math.round(override.tab)))}`);
  }
  if (override.al) {
    parts.push(`al=${override.al}`);
  }
  if (override.lh !== undefined && Number.isFinite(override.lh)) {
    parts.push(`lh=${Math.round(override.lh * 100) / 100}`);
  }
  return parts.length > 0 ? `{{p:${parts.join(',')}}}` : '';
}

export function stripParagraphDirectives(text: string): string {
  if (!text) return '';
  return text.replace(DIRECTIVE_GLOBAL_REGEX, '');
}

export function computeParagraphIndentGeometry(
  globalI1: number,
  globalI2: number,
  override?: ParagraphOverride | null
): {
  effectiveI1: number;
  effectiveI2: number;
  tabStops: number;
  cssPaddingLeft: string;
  cssTextIndent: string;
  wordMarginLeft: string;
  wordTextIndent: string;
} {
  const tabStops = Math.max(0, Math.min(8, Math.round(override?.tab || 0)));
  const tabShiftCm = tabStops * TAB_STOP_CM;
  const baseI1 = override?.i1 !== undefined ? override.i1 : (Number.isFinite(globalI1) ? Math.max(0, globalI1) : 0);
  const baseI2 = override?.i2 !== undefined ? override.i2 : (Number.isFinite(globalI2) ? Math.max(0, globalI2) : 0);

  const effectiveI1 = clampCm(baseI1 + tabShiftCm, 0, 12);
  const effectiveI2 = clampCm(baseI2 + tabShiftCm, 0, 12);
  const diffIndent = Math.round((effectiveI1 - effectiveI2) * 100) / 100;

  const cssPaddingLeft = effectiveI2 > 0 ? `${effectiveI2.toFixed(2)}cm` : '0cm';
  const cssTextIndent = effectiveI2 > 0
    ? `${diffIndent.toFixed(2)}cm`
    : effectiveI1 > 0
      ? `${effectiveI1.toFixed(2)}cm`
      : '0cm';

  return {
    effectiveI1,
    effectiveI2,
    tabStops,
    cssPaddingLeft,
    cssTextIndent,
    wordMarginLeft: effectiveI2 > 0 ? `${effectiveI2.toFixed(2)}cm` : '0',
    wordTextIndent: effectiveI2 > 0
      ? `${diffIndent.toFixed(2)}cm`
      : effectiveI1 > 0
        ? `${effectiveI1.toFixed(2)}cm`
        : '0',
  };
}

export function parsePtNumber(size: string, fallback = 12): number {
  const n = parseFloat(String(size || '').replace(/pt$/i, ''));
  return Number.isFinite(n) && n >= 7 && n <= 24 ? n : fallback;
}

/**
 * Converte pontos (pt) para unidade visual proporcional:
 * - Na prévia compacta do Redator: escala leve (~0.95x em px) para caber com harmonia na folha simulada.
 * - Na impressão timbrada / PDF: usa pt/px real (1pt = 1.333px).
 */
export function ptToScreenFontSize(pt: number, mode: 'preview' | 'print' = 'print'): string {
  const clamped = Math.max(7.5, Math.min(22, pt));
  if (mode === 'preview') {
    const px = Math.round(clamped * 1.02 * 10) / 10;
    return `${px}px`;
  }
  return `${clamped}pt`;
}

export function countWhitespaceStats(text: string): {
  paragrafos: number;
  quebrasLinha: number;
  espacosDuplos: number;
  paragrafosPersonalizados: number;
} {
  if (!text || !text.trim()) {
    return { paragrafos: 0, quebrasLinha: 0, espacosDuplos: 0, paragrafosPersonalizados: 0 };
  }
  const blocks = text.split(/\n{2,}/).filter(b => b.trim().length > 0);
  let quebrasLinha = 0;
  let espacosDuplos = 0;
  let paragrafosPersonalizados = 0;

  for (const b of blocks) {
    const { hasCustom, cleanLine } = parseParagraphDirective(b);
    if (hasCustom) paragrafosPersonalizados++;
    const lineBreaks = (cleanLine.match(/\n/g) || []).length;
    quebrasLinha += lineBreaks;
    const dupSpaces = (cleanLine.match(/ {2,}/g) || []).length;
    espacosDuplos += dupSpaces;
  }

  return {
    paragrafos: blocks.length,
    quebrasLinha,
    espacosDuplos,
    paragrafosPersonalizados,
  };
}
