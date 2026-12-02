import { parseParagraphDirective, stripParagraphDirectives } from './paragraphFormatting';

export type TextCaseMode = 'upper' | 'lower' | 'sentence' | 'title';

const PT_LOWERCASE_WORDS = new Set([
  'a', 'o', 'as', 'os',
  'de', 'da', 'do', 'das', 'dos',
  'e', 'ou', 'nem',
  'em', 'na', 'no', 'nas', 'nos',
  'para', 'por', 'pela', 'pelo', 'pelas', 'pelos',
  'com', 'sem', 'sob', 'sobre',
  'ao', 'aos', 'à', 'às',
  'que', 'se',
]);

/**
 * Converte a capitalização de um texto respeitando regras do português brasileiro.
 */
export function transformTextCase(text: string, mode: TextCaseMode): string {
  if (!text) return text;
  if (mode === 'upper') return text.toLocaleUpperCase('pt-BR');
  if (mode === 'lower') return text.toLocaleLowerCase('pt-BR');

  if (mode === 'sentence') {
    const lower = text.toLocaleLowerCase('pt-BR');
    // Capitaliza a primeira letra do texto e a primeira letra após . ! ? ou quebra de linha
    return lower.replace(/(^|[.!?]\s+|\n\s*)([a-zà-ú])/giu, (_m, sep: string, ch: string) => {
      return `${sep}${ch.toLocaleUpperCase('pt-BR')}`;
    });
  }

  // Title Case em português
  const lower = text.toLocaleLowerCase('pt-BR');
  let wordIndex = 0;
  return lower.replace(/[a-zà-ú0-9]+/giu, (word) => {
    const idx = wordIndex++;
    if (idx > 0 && PT_LOWERCASE_WORDS.has(word)) {
      return word;
    }
    return word.charAt(0).toLocaleUpperCase('pt-BR') + word.slice(1);
  });
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFindRegex(query: string, caseSensitive: boolean, wholeWord: boolean, global = true): RegExp | null {
  if (!query) return null;
  const escaped = escapeRegExp(query);
  const pattern = wholeWord ? `(?<![A-Za-zÀ-Úà-ú0-9_])${escaped}(?![A-Za-zÀ-Úà-ú0-9_])` : escaped;
  const flags = `${global ? 'g' : ''}${caseSensitive ? '' : 'i'}u`;
  try {
    return new RegExp(pattern, flags);
  } catch {
    // Fallback sem lookbehind para navegadores mais antigos
    const simplePattern = wholeWord ? `\\b${escaped}\\b` : escaped;
    return new RegExp(simplePattern, `${global ? 'g' : ''}${caseSensitive ? '' : 'i'}`);
  }
}

/**
 * Conta ocorrências de um termo no texto canônico ignorando diretivas internas {{p:...}}.
 */
export function countFindMatches(
  text: string,
  query: string,
  caseSensitive = false,
  wholeWord = false
): number {
  if (!text || !query) return 0;
  const regex = buildFindRegex(query, caseSensitive, wholeWord, true);
  if (!regex) return 0;
  const clean = stripParagraphDirectives(text);
  const matches = clean.match(regex);
  return matches ? matches.length : 0;
}

/**
 * Substitui ocorrências (próxima ou todas) no texto canônico preservando intactas as diretivas {{p:...}}.
 */
export function replaceMatchesInMarkup(
  text: string,
  query: string,
  replacement: string,
  options: { caseSensitive?: boolean; wholeWord?: boolean; replaceAll?: boolean }
): { text: string; count: number } {
  if (!text || !query) return { text, count: 0 };
  const { caseSensitive = false, wholeWord = false, replaceAll = false } = options;
  const regex = buildFindRegex(query, caseSensitive, wholeWord, replaceAll);
  if (!regex) return { text, count: 0 };

  let totalReplaced = 0;
  const lines = text.split('\n');
  const updatedLines = lines.map((line) => {
    if (!replaceAll && totalReplaced > 0) return line;
    const matchDir = line.match(/^(\{\{p:[a-z0-9.=,\-\s]+\}\})/i);
    const prefix = matchDir ? matchDir[1] : '';
    const body = matchDir ? line.slice(prefix.length) : line;

    const localRegex = buildFindRegex(query, caseSensitive, wholeWord, replaceAll);
    if (!localRegex) return line;

    let lineReplaced = 0;
    const newBody = body.replace(localRegex, () => {
      lineReplaced++;
      return replacement;
    });
    totalReplaced += lineReplaced;
    return prefix + newBody;
  });

  return { text: updatedLines.join('\n'), count: totalReplaced };
}

/**
 * Helpers para Tabelas Oficiais em Markdown Pipe (| Col 1 | Col 2 |)
 */
export function isMarkdownTableLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.endsWith('|') && t.length >= 3 && t.includes('|');
}

export function isMarkdownTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!isMarkdownTableLine(t)) return false;
  const inner = t.slice(1, -1);
  const parts = inner.split('|').map((c) => c.trim());
  return parts.length > 0 && parts.every((p) => /^:?-{2,}:?$/.test(p));
}

export function parseTableRowCells(line: string): string[] {
  const t = line.trim();
  const stripped = t.startsWith('|') ? t.slice(1) : t;
  const endStripped = stripped.endsWith('|') ? stripped.slice(0, -1) : stripped;
  return endStripped.split('|').map((cell) => cell.trim());
}

export function buildMarkdownTable(cols: number, dataRows: number): string {
  const safeCols = Math.max(2, Math.min(6, Math.round(cols)));
  const safeRows = Math.max(1, Math.min(12, Math.round(dataRows)));
  const header = `| ${Array.from({ length: safeCols }, (_, i) => `Coluna ${i + 1}`).join(' | ')} |`;
  const sep = `| ${Array.from({ length: safeCols }, () => '---').join(' | ')} |`;
  const body = Array.from({ length: safeRows }, (_, r) =>
    `| ${Array.from({ length: safeCols }, () => (r === 0 ? '[PREENCHER]' : '')).join(' | ')} |`
  );
  return [header, sep, ...body].join('\n');
}

export interface OfficialTablePreset {
  id: string;
  label: string;
  desc: string;
  markdown: string;
}

export const OFFICIAL_TABLE_PRESETS: OfficialTablePreset[] = [
  {
    id: 'servidores',
    label: 'Relação de Servidores',
    desc: 'Nome, Matrícula, Cargo e Lotação',
    markdown: [
      '| Nome do Servidor | Matrícula | Cargo / Função | Lotação |',
      '| --- | --- | --- | --- |',
      '| [NOME DO SERVIDOR] | [MATRÍCULA] | [CARGO] | [SECRETARIA] |',
      '| [NOME DO SERVIDOR] | [MATRÍCULA] | [CARGO] | [SECRETARIA] |',
    ].join('\n'),
  },
  {
    id: 'itens_custos',
    label: 'Planilha de Itens / Valores',
    desc: 'Item, Descrição, Qtd., Unitário e Total',
    markdown: [
      '| Item | Descrição | Qtd. | Valor Unit. (R$) | Total (R$) |',
      '| --- | --- | --- | --- | --- |',
      '| 01 | [DESCRIÇÃO DO ITEM] | 1 | R$ 0,00 | R$ 0,00 |',
      '| **Total Geral** | | | | **R$ 0,00** |',
    ].join('\n'),
  },
  {
    id: 'cronograma',
    label: 'Cronograma de Execução',
    desc: 'Etapa, Atividade, Responsável e Prazo',
    markdown: [
      '| Etapa | Atividade | Responsável | Prazo |',
      '| --- | --- | --- | --- |',
      '| 1 | [DESCRIÇÃO DA ETAPA] | [SETOR] | [DATA] |',
      '| 2 | [DESCRIÇÃO DA ETAPA] | [SETOR] | [DATA] |',
    ].join('\n'),
  },
  {
    id: 'anexos',
    label: 'Quadro de Anexos / Docs',
    desc: 'Nº, Documento, Folhas e Observação',
    markdown: [
      '| Nº | Documento / Referência | Fls. | Observação |',
      '| --- | --- | --- | --- |',
      '| 01 | [IDENTIFICAÇÃO DO DOCUMENTO] | [FLS] | [OBS] |',
      '| 02 | [IDENTIFICAÇÃO DO DOCUMENTO] | [FLS] | [OBS] |',
    ].join('\n'),
  },
];

/**
 * Renderiza linhas já formatadas de uma tabela Markdown em HTML limpo para Preview, Print/PDF, Word, SEI ou Editor Visual.
 */
export function renderTableBlockHtml(
  rawLines: string[],
  mode: 'preview' | 'word' | 'print' | 'sei' | 'editor',
  formatCell: (raw: string) => string,
  fontSizeCss = '11pt'
): { html: string; plainLines: string[] } {
  const parsedRows: string[][] = [];
  let hasHeaderSeparator = false;

  for (let i = 0; i < rawLines.length; i++) {
    if (i === 1 && isMarkdownTableSeparator(rawLines[i])) {
      hasHeaderSeparator = true;
      continue;
    }
    if (isMarkdownTableSeparator(rawLines[i])) continue;
    parsedRows.push(parseTableRowCells(rawLines[i]));
  }

  if (parsedRows.length === 0) return { html: '', plainLines: [] };
  const colCount = Math.max(...parsedRows.map((r) => r.length), 1);
  const normalized = parsedRows.map((r) => {
    const out = [...r];
    while (out.length < colCount) out.push('');
    return out;
  });

  const headerRow = hasHeaderSeparator || normalized.length > 1 ? normalized[0] : null;
  const bodyRows = headerRow ? normalized.slice(1) : normalized;
  const plainLines = normalized.map((r) => r.join(' | '));

  if (mode === 'editor') {
    const thead = headerRow
      ? `<thead><tr>${headerRow.map((c) => `<th>${formatCell(c) || '<br>'}</th>`).join('')}</tr></thead>`
      : '';
    const tbody = `<tbody>${bodyRows
      .map((row) => `<tr>${row.map((c) => `<td>${formatCell(c) || '<br>'}</td>`).join('')}</tr>`)
      .join('')}</tbody>`;
    return { html: `<table>${thead}${tbody}</table>`, plainLines };
  }

  if (mode === 'word') {
    const thead = headerRow
      ? `<thead><tr>${headerRow
          .map(
            (c) =>
              `<th style="border: 1pt solid #64748b; background-color: #f1f5f9; padding: 4pt 6pt; text-align: left; font-weight: bold; font-size: ${fontSizeCss}; color: #0f172a;">${formatCell(c)}</th>`
          )
          .join('')}</tr></thead>`
      : '';
    const tbody = `<tbody>${bodyRows
      .map(
        (row) =>
          `<tr>${row
            .map(
              (c) =>
                `<td style="border: 1pt solid #94a3b8; padding: 4pt 6pt; text-align: left; font-size: ${fontSizeCss}; vertical-align: top;">${formatCell(c) || '&nbsp;'}</td>`
            )
            .join('')}</tr>`
      )
      .join('')}</tbody>`;
    return {
      html: `<table style="width: 100%; border-collapse: collapse; margin: 8pt 0 10pt 0; mso-table-lspace: 0pt; mso-table-rspace: 0pt;">${thead}${tbody}</table>`,
      plainLines,
    };
  }

  if (mode === 'sei') {
    const thead = headerRow
      ? `<thead><tr>${headerRow
          .map(
            (c) =>
              `<th style="border:1px solid #333333; background-color:#eeeeee; padding:4px 6px; text-align:left; font-weight:bold;">${formatCell(c)}</th>`
          )
          .join('')}</tr></thead>`
      : '';
    const tbody = `<tbody>${bodyRows
      .map(
        (row) =>
          `<tr>${row
            .map(
              (c) =>
                `<td style="border:1px solid #333333; padding:4px 6px; text-align:left; vertical-align:top;">${formatCell(c) || '&nbsp;'}</td>`
            )
            .join('')}</tr>`
      )
      .join('')}</tbody>`;
    return {
      html: `<table style="width:100%; border-collapse:collapse; margin:8pt 0;">${thead}${tbody}</table>`,
      plainLines,
    };
  }

  // Preview e Print/PDF
  const thead = headerRow
    ? `<thead><tr>${headerRow
        .map(
          (c) =>
            `<th style="border: 1px solid #94a3b8; background-color: #f1f5f9; color: #0f172a; padding: 5px 7px; text-align: left; font-weight: 700; font-size: ${fontSizeCss};">${formatCell(c)}</th>`
        )
        .join('')}</tr></thead>`
    : '';
  const tbody = `<tbody>${bodyRows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (c) =>
              `<td style="border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; font-size: ${fontSizeCss}; vertical-align: top;">${formatCell(c) || '&nbsp;'}</td>`
          )
          .join('')}</tr>`
    )
    .join('')}</tbody>`;
  return {
    html: `<table style="width: 100%; border-collapse: collapse; margin: 10px 0 12px 0; text-indent: 0; break-inside: avoid;">${thead}${tbody}</table>`,
    plainLines,
  };
}

export interface SymbolItem {
  char: string;
  label: string;
}

export const OFFICIAL_SYMBOLS_JURIDICOS: SymbolItem[] = [
  { char: '§', label: 'Parágrafo (§)' },
  { char: '§§', label: 'Parágrafos (§§)' },
  { char: 'º', label: 'Ordinal masculino (º)' },
  { char: 'ª', label: 'Ordinal feminino (ª)' },
  { char: 'nº ', label: 'Número (nº)' },
  { char: 'Art. ', label: 'Artigo (Art.)' },
  { char: 'Inc. ', label: 'Inciso (Inc.)' },
  { char: '—', label: 'Travessão oficial (—)' },
  { char: '–', label: 'Meia-risca (–)' },
  { char: '“”', label: 'Aspas tipográficas' },
  { char: '«»', label: 'Aspas latinas' },
  { char: 'R$ ', label: 'Real brasileiro (R$)' },
  { char: '• ', label: 'Marcador (•)' },
  { char: '✓', label: 'Verificado (✓)' },
  { char: '°', label: 'Grau (°)' },
  { char: '²', label: 'Ao quadrado (²)' },
  { char: '³', label: 'Ao cubo (³)' },
  { char: '±', label: 'Mais ou menos (±)' },
  { char: '×', label: 'Multiplicação (×)' },
  { char: '½', label: 'Um meio (½)' },
  { char: '©', label: 'Copyright (©)' },
  { char: '®', label: 'Marca Registrada (®)' },
];

const MESES_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

export function formatDataPorExtenso(isoDate?: string, cidadeUf = 'Rio Claro/RJ'): string {
  let d = new Date();
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, day] = isoDate.split('-').map(Number);
    d = new Date(y, m - 1, day);
  }
  const dia = d.getDate();
  const diaStr = dia === 1 ? '1º' : String(dia).padStart(2, '0');
  const mes = MESES_PT[d.getMonth()] || 'janeiro';
  const ano = d.getFullYear();
  return `${cidadeUf}, ${diaStr} de ${mes} de ${ano}`;
}

export interface DocumentMetrics {
  palavras: number;
  caracteres: number;
  paragrafos: number;
  camposPendentes: string[];
  paginasEstimadas: number;
  tempoLeituraMin: number;
}

/**
 * Calcula métricas em tempo real do documento (palavras, caracteres, pendências [CAMPO] e estimativa de páginas A4).
 */
export function computeDocumentMetrics(
  rawText: string,
  options?: { fontSizePt?: number; lineHeight?: number; margemEsq?: number; margemDir?: number }
): DocumentMetrics {
  if (!rawText || !rawText.trim()) {
    return {
      palavras: 0,
      caracteres: 0,
      paragrafos: 0,
      camposPendentes: [],
      paginasEstimadas: 1,
      tempoLeituraMin: 1,
    };
  }

  const semDir = stripParagraphDirectives(rawText);
  const camposMatches = semDir.match(/\[([A-ZÀ-Ú0-9_\-/\s]{3,})\]/g) || [];

  // Remove tags/markdown leves para contagem fiel de palavras e caracteres
  const textoVisivel = semDir
    .replace(/<\/?(?:u|mark|b|strong|i|em|s|del|sup|sub)>/gi, '')
    .replace(/\*\*/g, '')
    .replace(/~~/g, '')
    .replace(/==/g, '')
    .replace(/^\|[\s\-:|]+\|$/gm, '')
    .replace(/\|/g, ' ');

  const palavrasArr = textoVisivel
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && w !== '---');
  const palavras = palavrasArr.length;
  const caracteres = textoVisivel.replace(/\n+/g, ' ').trim().length;

  const blocos = rawText
    .split(/\n{2,}/)
    .map((b) => parseParagraphDirective(b).cleanLine.trim())
    .filter(Boolean);
  const paragrafos = blocos.length;

  // Estimativa realista de páginas A4 considerando cabeçalho/assinatura (~35% da 1ª página), fonte, entrelinhas e margens
  const pt = options?.fontSizePt ?? 12;
  const lh = options?.lineHeight ?? 1.5;
  const usableWidthCm = Math.max(8, 21 - (options?.margemEsq ?? 2.5) - (options?.margemDir ?? 2.0));
  const widthFactor = usableWidthCm / 16.5;
  const fontFactor = 12 / Math.max(8, pt);
  const lhFactor = 1.5 / Math.max(1.0, lh);

  // Em A4 12pt entrelinha 1,5 com timbre+assinatura, cabem ~240 palavras na 1ª pág e ~340 nas seguintes
  const wordsFirstPage = Math.max(100, Math.round(240 * widthFactor * fontFactor * lhFactor));
  const wordsNextPage = Math.max(140, Math.round(340 * widthFactor * fontFactor * lhFactor));

  let paginasEstimadas = 1;
  if (palavras > wordsFirstPage) {
    paginasEstimadas = 1 + Math.ceil((palavras - wordsFirstPage) / wordsNextPage);
  }

  const tempoLeituraMin = Math.max(1, Math.ceil(palavras / 190));

  return {
    palavras,
    caracteres,
    paragrafos,
    camposPendentes: camposMatches,
    paginasEstimadas,
    tempoLeituraMin,
  };
}
