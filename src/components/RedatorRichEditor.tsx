import React, { useEffect, useImperativeHandle, useRef, forwardRef, useCallback, useState, useMemo } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Code2,
  Eye,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Sparkles,
  SpellCheck,
  Table as TableIcon,
  Trash2,
  X,
} from 'lucide-react';
import type { TamanhoFonteEstilo } from '../documentStyles';
import {
  ActiveParagraphInfo,
  ParagraphOverride,
  clampCm,
  computeParagraphIndentGeometry,
  countWhitespaceStats,
  formatParagraphDirective,
  hasAnyParagraphOverride,
  parseParagraphDirective,
  parsePtNumber,
  stripParagraphDirectives,
} from '../utils/paragraphFormatting';
import {
  TextCaseMode,
  computeDocumentMetrics,
  isMarkdownTableLine,
  renderTableBlockHtml,
  transformTextCase,
} from '../utils/editorTools';
import {
  ContextSuggestion,
  WritingIssue,
  WritingIssueKind,
  applyWritingIssueFix,
  getLocalContextSuggestions,
  runLocalProofread,
} from '../utils/officialWritingAssist';

export type RedatorInlineFormatKind = 'bold' | 'italic' | 'underline' | 'strike' | 'mark' | 'campo' | 'sup' | 'sub';
export type RedatorBlockFormatKind = 'ul' | 'ol' | 'quote' | 'hr' | 'inciso' | 'alinea';

export interface RedatorActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  mark: boolean;
  sup: boolean;
  sub: boolean;
  ul: boolean;
  ol: boolean;
  quote: boolean;
}

export interface RedatorRichEditorHandle {
  toggleFormat: (kind: RedatorInlineFormatKind) => void;
  applyBlock: (kind: RedatorBlockFormatKind) => void;
  clearFormatting: () => void;
  focus: () => void;
  updateActiveParagraph: (patch: Partial<ParagraphOverride>, replace?: boolean) => void;
  adjustActiveParagraphTab: (direcao: 'aumentar' | 'diminuir') => void;
  resetActiveParagraph: () => void;
  resetAllParagraphOverrides: () => void;
  insertText: (text: string) => void;
  insertTable: (markdownTable: string) => void;
  addTableRow: () => boolean;
  deleteTableRow: () => boolean;
  addTableColumn: () => boolean;
  deleteTableColumn: () => boolean;
  deleteActiveTable: () => boolean;
  transformCase: (caseMode: TextCaseMode) => boolean;
  selectNextPlaceholder: () => boolean;
  flushAndGetMarkup: () => string;
}

interface ActiveTableInfo {
  rowIndex: number;
  totalRows: number;
  colIndex: number;
  totalCols: number;
  isHeaderRow: boolean;
}

interface RedatorRichEditorProps {
  value: string;
  onChange: (novoTexto: string) => void;
  fonte: 'Times New Roman' | 'Arial' | 'Calibri';
  tamanhoFonte: TamanhoFonteEstilo;
  alinhamento: 'justify' | 'left' | 'center';
  espacamentoLinhas: number;
  recuoPrimeiraLinha: number;
  recuoSegundaLinha: number;
  margemEsquerda: number;
  margemDireita: number;
  showNonPrintingChars?: boolean;
  escopoParagrafo?: 'documento' | 'paragrafo';
  expanded?: boolean;
  onToggleExpanded?: () => void;
  showMetrics?: boolean;
  onOpenFindReplace?: () => void;
  disabled?: boolean;
  placeholder?: string;
  mode: 'visual' | 'codigo';
  onModeChange: (mode: 'visual' | 'codigo') => void;
  onTabular: (direcao: 'aumentar' | 'diminuir') => void;
  sanitizarTexto: (texto: string) => string;
  onActiveFormatsChange?: (formats: RedatorActiveFormats) => void;
  onActiveParagraphChange?: (info: ActiveParagraphInfo | null) => void;
  textareaFallbackRef?: React.RefObject<HTMLTextAreaElement | null>;
  tipoDocumento?: string;
  assunto?: string;
}

const ASSISTENTE_STORAGE_KEY = 'bm_redator_assistente_escrita_v1';

const ISSUE_KIND_META: Record<WritingIssueKind, { label: string; badgeClass: string }> = {
  ortografia: {
    label: 'Ortografia',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
  },
  gramatica: {
    label: 'Gramática',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  },
  pontuacao: {
    label: 'Pontuação',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
  },
  estilo_oficial: {
    label: 'Redação Oficial',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
  },
  ia: {
    label: 'IA',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800',
  },
};

const DEFAULT_ACTIVE_FORMATS: RedatorActiveFormats = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  mark: false,
  sup: false,
  sub: false,
  ul: false,
  ol: false,
  quote: false,
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function readOverrideFromElement(el: HTMLElement): ParagraphOverride {
  const ov: ParagraphOverride = {};
  const i1Attr = el.getAttribute('data-p-i1');
  if (i1Attr !== null && i1Attr !== '') {
    const n = parseFloat(i1Attr);
    if (Number.isFinite(n)) ov.i1 = clampCm(n, 0, 10);
  }
  const i2Attr = el.getAttribute('data-p-i2');
  if (i2Attr !== null && i2Attr !== '') {
    const n = parseFloat(i2Attr);
    if (Number.isFinite(n)) ov.i2 = clampCm(n, 0, 10);
  }
  const tabAttr = el.getAttribute('data-p-tab');
  if (tabAttr !== null && tabAttr !== '') {
    const n = parseInt(tabAttr, 10);
    if (Number.isFinite(n) && n > 0) ov.tab = Math.min(8, n);
  }
  const alAttr = el.getAttribute('data-p-al');
  if (alAttr === 'justify' || alAttr === 'left' || alAttr === 'center' || alAttr === 'right') {
    ov.al = alAttr;
  }
  const lhAttr = el.getAttribute('data-p-lh');
  if (lhAttr !== null && lhAttr !== '') {
    const n = parseFloat(lhAttr);
    if (Number.isFinite(n) && n >= 1 && n <= 3) ov.lh = Math.round(n * 100) / 100;
  }
  return ov;
}

function applyOverrideToElement(
  el: HTMLElement,
  ov: ParagraphOverride,
  globalI1: number,
  globalI2: number
) {
  const custom = hasAnyParagraphOverride(ov);
  if (ov.i1 !== undefined) el.setAttribute('data-p-i1', clampCm(ov.i1, 0, 10).toFixed(2));
  else el.removeAttribute('data-p-i1');

  if (ov.i2 !== undefined) el.setAttribute('data-p-i2', clampCm(ov.i2, 0, 10).toFixed(2));
  else el.removeAttribute('data-p-i2');

  if (ov.tab !== undefined && ov.tab > 0) el.setAttribute('data-p-tab', String(Math.min(8, ov.tab)));
  else el.removeAttribute('data-p-tab');

  if (ov.al) el.setAttribute('data-p-al', ov.al);
  else el.removeAttribute('data-p-al');

  if (ov.lh !== undefined) el.setAttribute('data-p-lh', String(Math.round(ov.lh * 100) / 100));
  else el.removeAttribute('data-p-lh');

  if (custom) {
    el.setAttribute('data-p-custom', '1');
    const geom = computeParagraphIndentGeometry(globalI1, globalI2, ov);
    if (ov.i1 !== undefined || ov.i2 !== undefined || (ov.tab !== undefined && ov.tab > 0)) {
      el.style.setProperty('--p-indent-1', geom.cssTextIndent);
      el.style.setProperty('--p-indent-2', geom.cssPaddingLeft);
    } else {
      el.style.removeProperty('--p-indent-1');
      el.style.removeProperty('--p-indent-2');
    }
    if (ov.al) el.style.textAlign = ov.al;
    else el.style.removeProperty('text-align');

    if (ov.lh !== undefined) el.style.setProperty('--p-line-height', String(ov.lh));
    else el.style.removeProperty('--p-line-height');
  } else {
    el.removeAttribute('data-p-custom');
    el.style.removeProperty('--p-indent-1');
    el.style.removeProperty('--p-indent-2');
    el.style.removeProperty('text-align');
    el.style.removeProperty('--p-line-height');
  }
}

function buildParagraphOpenTag(
  ov: ParagraphOverride | undefined,
  globalI1: number,
  globalI2: number
): string {
  if (!ov || !hasAnyParagraphOverride(ov)) return '<p>';
  const attrs: string[] = ['data-p-custom="1"'];
  const styles: string[] = [];

  if (ov.i1 !== undefined) attrs.push(`data-p-i1="${clampCm(ov.i1, 0, 10).toFixed(2)}"`);
  if (ov.i2 !== undefined) attrs.push(`data-p-i2="${clampCm(ov.i2, 0, 10).toFixed(2)}"`);
  if (ov.tab !== undefined && ov.tab > 0) attrs.push(`data-p-tab="${Math.min(8, ov.tab)}"`);
  if (ov.al) {
    attrs.push(`data-p-al="${ov.al}"`);
    styles.push(`text-align:${ov.al}`);
  }
  if (ov.lh !== undefined) {
    attrs.push(`data-p-lh="${ov.lh}"`);
    styles.push(`--p-line-height:${ov.lh}`);
  }
  if (ov.i1 !== undefined || ov.i2 !== undefined || (ov.tab !== undefined && ov.tab > 0)) {
    const geom = computeParagraphIndentGeometry(globalI1, globalI2, ov);
    styles.push(`--p-indent-1:${geom.cssTextIndent}`);
    styles.push(`--p-indent-2:${geom.cssPaddingLeft}`);
  }
  if (styles.length > 0) {
    attrs.push(`style="${styles.join(';')}"`);
  }
  return `<p ${attrs.join(' ')}>`;
}

/**
 * Converte o texto canônico do Redator (Markdown leve + tags seguras + diretivas {{p:...}}) em HTML limpo
 * para edição WYSIWYG em tempo real sem exibir códigos brutos ao usuário.
 */
export function redatorMarkupToEditorHtml(
  texto: string,
  sanitizarTexto: (t: string) => string,
  globalI1 = 1.5,
  globalI2 = 0
): string {
  if (!texto || !texto.trim()) return '';

  const textoLimpo = sanitizarTexto(texto).replace(/&nbsp;|&#160;|&#xA0;|&#9;|&#x9;/gi, ' ');
  let seguro = escapeHtml(textoLimpo);

  // Restaura tags seguras de formatação
  seguro = seguro
    .replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, '<u>$1</u>')
    .replace(/&lt;mark&gt;([\s\S]*?)&lt;\/mark&gt;/gi, '<mark>$1</mark>')
    .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/gi, '<strong>$1</strong>')
    .replace(/&lt;strong&gt;([\s\S]*?)&lt;\/strong&gt;/gi, '<strong>$1</strong>')
    .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/gi, '<em>$1</em>')
    .replace(/&lt;em&gt;([\s\S]*?)&lt;\/em&gt;/gi, '<em>$1</em>')
    .replace(/&lt;s&gt;([\s\S]*?)&lt;\/s&gt;/gi, '<del>$1</del>')
    .replace(/&lt;del&gt;([\s\S]*?)&lt;\/del&gt;/gi, '<del>$1</del>')
    .replace(/&lt;sup&gt;([\s\S]*?)&lt;\/sup&gt;/gi, '<sup>$1</sup>')
    .replace(/&lt;sub&gt;([\s\S]*?)&lt;\/sub&gt;/gi, '<sub>$1</sub>');

  // Formatação inline Markdown -> HTML semântico
  seguro = seguro.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  seguro = seguro.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');
  seguro = seguro.replace(/__(.+?)__/g, '<u>$1</u>');
  seguro = seguro.replace(/~~(.+?)~~/g, '<del>$1</del>');
  seguro = seguro.replace(/==(.+?)==/g, '<mark>$1</mark>');

  // Destaque visual para [CAMPOS] obrigatórios (mantém edição direta sem códigos)
  seguro = seguro.replace(
    /\[([A-ZÀ-Ú0-9_\-/\s]{3,})\]/g,
    '<span data-redator-campo="1" class="sgep-campo-badge">[$1]</span>'
  );

  const linhas = seguro.split('\n');
  let htmlFinal = '';
  let emListaUL = false;
  let emListaOL = false;
  let paragrafoAtual: string[] = [];
  let paragrafoOverrideAtual: ParagraphOverride | undefined = undefined;

  const fecharP = () => {
    if (paragrafoAtual.length > 0) {
      const openTag = buildParagraphOpenTag(paragrafoOverrideAtual, globalI1, globalI2);
      htmlFinal += `${openTag}${paragrafoAtual.join('<br>')}</p>`;
      paragrafoAtual = [];
      paragrafoOverrideAtual = undefined;
    }
  };

  const fecharListas = () => {
    if (emListaUL) {
      htmlFinal += '</ul>';
      emListaUL = false;
    }
    if (emListaOL) {
      htmlFinal += '</ol>';
      emListaOL = false;
    }
  };

  let tableBuffer: string[] = [];

  const fecharTabela = () => {
    if (tableBuffer.length === 0) return;
    const { html } = renderTableBlockHtml(tableBuffer, 'editor', (cell) => cell);
    if (html) htmlFinal += html;
    tableBuffer = [];
  };

  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i].replace(/^[\s\u00A0\u2000-\u200B\u202F\u205F\u3000\t]+|[\s\u00A0\u2000-\u200B\u202F\u205F\u3000\t]+$/g, '');
    if (!l) {
      fecharP();
      fecharListas();
      fecharTabela();
      continue;
    }

    if (isMarkdownTableLine(l)) {
      fecharP();
      fecharListas();
      tableBuffer.push(l);
      continue;
    } else if (tableBuffer.length > 0) {
      fecharTabela();
    }

    if (l === '---' || l === '***' || l === '___') {
      fecharP();
      fecharListas();
      htmlFinal += '<hr>';
      continue;
    }

    if (l.startsWith('&gt; ') || l.startsWith('> ')) {
      fecharP();
      fecharListas();
      const textoCitacao = l.replace(/^(&gt;|>)\s*/, '');
      htmlFinal += `<blockquote>${textoCitacao || '<br>'}</blockquote>`;
      continue;
    }

    if (l.startsWith('- ') || l.startsWith('• ') || l.startsWith('* ')) {
      fecharP();
      if (emListaOL) {
        htmlFinal += '</ol>';
        emListaOL = false;
      }
      if (!emListaUL) {
        htmlFinal += '<ul>';
        emListaUL = true;
      }
      const itemTexto = l.replace(/^([-•*])\s+/, '');
      htmlFinal += `<li>${itemTexto || '<br>'}</li>`;
      continue;
    }

    const numMatch = l.match(/^(\d+)\.\s+(.*)/);
    if (numMatch) {
      fecharP();
      if (emListaUL) {
        htmlFinal += '</ul>';
        emListaUL = false;
      }
      if (!emListaOL) {
        htmlFinal += '<ol>';
        emListaOL = true;
      }
      htmlFinal += `<li>${numMatch[2] || '<br>'}</li>`;
      continue;
    }

    fecharListas();
    const parsedDir = parseParagraphDirective(l);
    if (paragrafoAtual.length === 0 && parsedDir.hasCustom) {
      paragrafoOverrideAtual = parsedDir.override;
      if (parsedDir.cleanLine.trim()) {
        paragrafoAtual.push(parsedDir.cleanLine.trim());
      }
    } else {
      paragrafoAtual.push(parsedDir.cleanLine);
    }
  }

  fecharP();
  fecharListas();
  fecharTabela();

  return htmlFinal;
}

function wrapInlinePreservingSpaces(content: string, open: string, close: string): string {
  if (!content) return '';
  const match = content.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return content;
  const [, leading, core, trailing] = match;
  if (!core) return content;
  return `${leading}${open}${core}${close}${trailing}`;
}

function serializeInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || '')
      .replace(/\u00A0/g, ' ')
      .replace(/\u200B/g, '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (tag === 'BR') return '\n';
  if (tag === 'HR') return '\n---\n';

  let inner = '';
  el.childNodes.forEach((child) => {
    inner += serializeInlineNode(child);
  });

  if (tag === 'STRONG' || tag === 'B') {
    return wrapInlinePreservingSpaces(inner, '**', '**');
  }
  if (tag === 'EM' || tag === 'I') {
    return wrapInlinePreservingSpaces(inner, '*', '*');
  }
  if (tag === 'U') {
    return wrapInlinePreservingSpaces(inner, '<u>', '</u>');
  }
  if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') {
    return wrapInlinePreservingSpaces(inner, '~~', '~~');
  }
  if (tag === 'MARK') {
    return wrapInlinePreservingSpaces(inner, '<mark>', '</mark>');
  }
  if (tag === 'SUP') {
    return wrapInlinePreservingSpaces(inner, '<sup>', '</sup>');
  }
  if (tag === 'SUB') {
    return wrapInlinePreservingSpaces(inner, '<sub>', '</sub>');
  }

  if (tag === 'SPAN') {
    // Badge de [CAMPO] serializa apenas o conteúdo textual já com colchetes
    if (el.getAttribute('data-redator-campo') === '1') {
      return inner;
    }
    let out = inner;
    const style = el.style;
    const fw = style.fontWeight;
    if (fw === 'bold' || fw === 'bolder' || (fw && Number(fw) >= 600)) {
      out = wrapInlinePreservingSpaces(out, '**', '**');
    }
    if (style.fontStyle === 'italic') {
      out = wrapInlinePreservingSpaces(out, '*', '*');
    }
    const td = `${style.textDecoration || ''} ${style.textDecorationLine || ''}`.toLowerCase();
    if (td.includes('underline')) {
      out = wrapInlinePreservingSpaces(out, '<u>', '</u>');
    }
    if (td.includes('line-through')) {
      out = wrapInlinePreservingSpaces(out, '~~', '~~');
    }
    const bg = (style.backgroundColor || '').toLowerCase();
    if (bg.includes('254, 240, 138') || bg.includes('#fef08a') || bg === 'yellow') {
      out = wrapInlinePreservingSpaces(out, '<mark>', '</mark>');
    }
    return out;
  }

  return inner;
}

function cleanBlockText(raw: string): string {
  // Remove um único \n final produzido por <br> sentinela do contentEditable
  const semTrailingBr = raw.endsWith('\n') ? raw.slice(0, -1) : raw;
  return semTrailingBr
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, '').replace(/^[ \t]+/g, ''))
    .join('\n')
    .trim();
}

/**
 * Converte o DOM editável (contentEditable) de volta para o texto canônico do Redator,
 * preservando 100% da compatibilidade com a Prévia Timbrada, PDF, Word (.doc), IA e rascunhos.
 */
export function domToRedatorMarkup(root: HTMLElement): string {
  const blocks: string[] = [];
  let inlineBuffer = '';

  const flushInlineBuffer = () => {
    const cleaned = cleanBlockText(inlineBuffer);
    if (cleaned) blocks.push(cleaned);
    inlineBuffer = '';
  };

  const processNode = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      inlineBuffer += (node.textContent || '')
        .replace(/\u00A0/g, ' ')
        .replace(/\u200B/g, '');
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'HR') {
      flushInlineBuffer();
      blocks.push('---');
      return;
    }

    if (tag === 'UL') {
      flushInlineBuffer();
      const items: string[] = [];
      el.querySelectorAll(':scope > li').forEach((li) => {
        let liText = '';
        li.childNodes.forEach((c) => {
          liText += serializeInlineNode(c);
        });
        const cleaned = cleanBlockText(liText).replace(/\n+/g, ' ');
        if (cleaned) items.push(`- ${cleaned}`);
      });
      if (items.length > 0) blocks.push(items.join('\n'));
      return;
    }

    if (tag === 'OL') {
      flushInlineBuffer();
      const items: string[] = [];
      let idx = 1;
      el.querySelectorAll(':scope > li').forEach((li) => {
        let liText = '';
        li.childNodes.forEach((c) => {
          liText += serializeInlineNode(c);
        });
        const cleaned = cleanBlockText(liText).replace(/\n+/g, ' ');
        if (cleaned) {
          items.push(`${idx}. ${cleaned}`);
          idx++;
        }
      });
      if (items.length > 0) blocks.push(items.join('\n'));
      return;
    }

    if (tag === 'BLOCKQUOTE') {
      flushInlineBuffer();
      let qText = '';
      el.childNodes.forEach((c) => {
        qText += serializeInlineNode(c);
      });
      const lines = cleanBlockText(qText)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => `> ${l}`);
      if (lines.length > 0) blocks.push(lines.join('\n'));
      return;
    }

    if (tag === 'TABLE') {
      flushInlineBuffer();
      const rows: string[][] = [];
      el.querySelectorAll('tr').forEach((tr) => {
        const cells: string[] = [];
        tr.querySelectorAll(':scope > th, :scope > td').forEach((cell) => {
          let cellText = '';
          cell.childNodes.forEach((c) => {
            cellText += serializeInlineNode(c);
          });
          const cleaned = cleanBlockText(cellText)
            .replace(/\n+/g, ' ')
            .replace(/\|/g, '/');
          cells.push(cleaned);
        });
        if (cells.length > 0) rows.push(cells);
      });
      if (rows.length > 0) {
        const colCount = Math.max(...rows.map((r) => r.length), 1);
        const norm = rows.map((r) => {
          const out = [...r];
          while (out.length < colCount) out.push('');
          return out;
        });
        const mdLines: string[] = [];
        mdLines.push(`| ${norm[0].join(' | ')} |`);
        mdLines.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`);
        for (let r = 1; r < norm.length; r++) {
          mdLines.push(`| ${norm[r].join(' | ')} |`);
        }
        blocks.push(mdLines.join('\n'));
      }
      return;
    }

    if (tag === 'P' || tag === 'DIV' || tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
      flushInlineBuffer();
      // Se um DIV contém outros blocos (p/div/ul/ol/blockquote/hr/table), desce recursivamente
      const hasNestedBlocks = Array.from(el.children).some((child) =>
        ['P', 'DIV', 'UL', 'OL', 'BLOCKQUOTE', 'HR', 'TABLE'].includes(child.tagName.toUpperCase())
      );
      if (hasNestedBlocks) {
        el.childNodes.forEach((child) => processNode(child));
        flushInlineBuffer();
        return;
      }

      let pText = '';
      el.childNodes.forEach((c) => {
        pText += serializeInlineNode(c);
      });
      const cleaned = cleanBlockText(pText);
      if (cleaned) {
        const ov = readOverrideFromElement(el);
        const dirPrefix = formatParagraphDirective(ov);
        blocks.push(`${dirPrefix}${cleaned}`);
      }
      return;
    }

    // Elementos inline soltos na raiz
    inlineBuffer += serializeInlineNode(el);
  };

  root.childNodes.forEach((child) => processNode(child));
  flushInlineBuffer();

  return blocks.join('\n\n');
}

function getFontFamilyCss(fonte: 'Times New Roman' | 'Arial' | 'Calibri'): string {
  if (fonte === 'Arial') return 'Arial, Helvetica, sans-serif';
  if (fonte === 'Calibri') return 'Calibri, "Segoe UI", Arial, sans-serif';
  return '"Times New Roman", Times, Georgia, serif';
}

function getAlinhamentoLabel(alinhamento: 'justify' | 'left' | 'center'): string {
  if (alinhamento === 'center') return 'Centralizado';
  if (alinhamento === 'left') return 'À Esquerda';
  return 'Justificado';
}

function findAncestorTag(node: Node | null, root: HTMLElement, tagNames: string[]): HTMLElement | null {
  let curr: Node | null = node;
  while (curr && curr !== root) {
    if (curr.nodeType === Node.ELEMENT_NODE) {
      const el = curr as HTMLElement;
      if (tagNames.includes(el.tagName.toUpperCase())) {
        return el;
      }
    }
    curr = curr.parentNode;
  }
  return null;
}

function unwrapElement(el: HTMLElement) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
}

function decorateMirrorWithInvisibles(
  sourceRoot: HTMLElement,
  mirrorRoot: HTMLElement,
  globalI1: number,
  globalI2: number
) {
  mirrorRoot.innerHTML = sourceRoot.innerHTML;

  // Insere marcadores de tabulação/recuo nos parágrafos que possuem deslocamento
  mirrorRoot.querySelectorAll('p').forEach((p) => {
    const pEl = p as HTMLElement;
    const ov = readOverrideFromElement(pEl);
    const geom = computeParagraphIndentGeometry(globalI1, globalI2, ov);
    if (geom.tabStops > 0 || geom.effectiveI1 > 0 || geom.effectiveI2 > 0) {
      const arrows = geom.tabStops > 0 ? '→'.repeat(Math.min(4, geom.tabStops)) : '⇥';
      const tabBadge = document.createElement('span');
      tabBadge.className = 'sgep-vis-tab-mark';
      tabBadge.textContent = arrows;
      pEl.insertBefore(tabBadge, pEl.firstChild);
    }
  });

  // Marca quebras de linha suaves (<br>) dentro dos blocos (ignora <br> sentinela no final do bloco)
  mirrorRoot.querySelectorAll('br').forEach((br) => {
    if (br.nextSibling) {
      const marker = document.createElement('span');
      marker.className = 'sgep-vis-br';
      br.parentNode?.insertBefore(marker, br);
    }
  });

  // Envolve espaços em nós de texto com spans de largura idêntica para exibir · sem deslocar linhas
  const walker = document.createTreeWalker(mirrorRoot, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let curr = walker.nextNode();
  while (curr) {
    const parentEl = curr.parentElement;
    if (parentEl && !parentEl.classList.contains('sgep-vis-tab-mark')) {
      textNodes.push(curr as Text);
    }
    curr = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const text = textNode.nodeValue || '';
    if (!text.includes(' ') && !text.includes('\u00A0')) continue;
    const frag = document.createDocumentFragment();
    let buffer = '';

    const flushBuffer = () => {
      if (buffer) {
        frag.appendChild(document.createTextNode(buffer));
        buffer = '';
      }
    };

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ' ' || ch === '\u00A0') {
        flushBuffer();
        const isDup =
          text[i - 1] === ' ' ||
          text[i - 1] === '\u00A0' ||
          text[i + 1] === ' ' ||
          text[i + 1] === '\u00A0';
        const sp = document.createElement('span');
        sp.className = isDup ? 'sgep-vis-sp sgep-vis-sp-dup' : 'sgep-vis-sp';
        sp.textContent = ch;
        frag.appendChild(sp);
      } else {
        buffer += ch;
      }
    }
    flushBuffer();
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

export const RedatorRichEditor = forwardRef<RedatorRichEditorHandle, RedatorRichEditorProps>(
  (
    {
      value,
      onChange,
      fonte,
      tamanhoFonte,
      alinhamento,
      espacamentoLinhas,
      recuoPrimeiraLinha,
      recuoSegundaLinha,
      margemEsquerda,
      margemDireita,
      showNonPrintingChars = false,
      escopoParagrafo = 'documento',
      expanded = false,
      onToggleExpanded,
      showMetrics = false,
      onOpenFindReplace,
      disabled = false,
      placeholder = 'Digite o teor do documento oficial ou utilize a barra de ferramentas de formatação e régua de parágrafos acima...',
      mode,
      onModeChange,
      onTabular,
      sanitizarTexto,
      onActiveFormatsChange,
      onActiveParagraphChange,
      textareaFallbackRef,
      tipoDocumento,
      assunto,
    },
    ref
  ) => {
    const editorRef = useRef<HTMLDivElement>(null);
    const mirrorRef = useRef<HTMLDivElement>(null);
    const lastSyncedMarkupRef = useRef<string | null>(null);
    const lastModeRef = useRef<'visual' | 'codigo'>(mode);
    const lastActiveParagraphElRef = useRef<HTMLElement | null>(null);
    const lastActiveTableCellRef = useRef<{ table: HTMLTableElement; cell: HTMLTableCellElement } | null>(null);
    const sanitizarRef = useRef(sanitizarTexto);
    sanitizarRef.current = sanitizarTexto;
    const [activeParagraphState, setActiveParagraphState] = useState<ActiveParagraphInfo | null>(null);
    const [activeTableInfo, setActiveTableInfo] = useState<ActiveTableInfo | null>(null);

    // Estado do Corretor Ortográfico/Redação Oficial e Sugestões Contextuais
    const [assistenteAtivo, setAssistenteAtivo] = useState<boolean>(() => {
      try {
        const saved = localStorage.getItem(ASSISTENTE_STORAGE_KEY);
        return saved === null ? true : saved === '1';
      } catch {
        return true;
      }
    });
    const [debouncedValue, setDebouncedValue] = useState<string>(value);
    const [cursorContext, setCursorContext] = useState<string>('');
    const [ignoredIssueIds, setIgnoredIssueIds] = useState<Set<string>>(() => new Set());
    const [aiIssues, setAiIssues] = useState<WritingIssue[]>([]);
    const [aiReviewRan, setAiReviewRan] = useState<boolean>(false);
    const [aiReviewPiiProtected, setAiReviewPiiProtected] = useState<boolean>(false);
    const [isLoadingAiReview, setIsLoadingAiReview] = useState<boolean>(false);
    const [aiSuggestions, setAiSuggestions] = useState<ContextSuggestion[]>([]);
    const [isLoadingAiSuggest, setIsLoadingAiSuggest] = useState<boolean>(false);
    const [isProofreadOpen, setIsProofreadOpen] = useState<boolean>(false);
    const [assistError, setAssistError] = useState<string | null>(null);

    useEffect(() => {
      try {
        localStorage.setItem(ASSISTENTE_STORAGE_KEY, assistenteAtivo ? '1' : '0');
      } catch {}
    }, [assistenteAtivo]);

    useEffect(() => {
      const t = window.setTimeout(() => {
        setDebouncedValue(value);
      }, 280);
      return () => window.clearTimeout(t);
    }, [value]);

    // Limpa sugestões antigas da IA assim que o texto é alterado
    useEffect(() => {
      setAiSuggestions((prev) => (prev.length > 0 ? [] : prev));
    }, [value]);

    const localIssues = useMemo<WritingIssue[]>(() => {
      if (!assistenteAtivo) return [];
      return runLocalProofread(debouncedValue, ignoredIssueIds);
    }, [assistenteAtivo, debouncedValue, ignoredIssueIds]);

    const allIssues = useMemo<WritingIssue[]>(() => {
      if (!assistenteAtivo) return [];
      const seenOriginals = new Set<string>(localIssues.map((i) => i.original.toLowerCase()));
      const activeAi = aiIssues.filter((item) => {
        if (ignoredIssueIds.has(item.id)) return false;
        if (!value.includes(item.original)) return false;
        const key = item.original.toLowerCase();
        if (seenOriginals.has(key)) return false;
        seenOriginals.add(key);
        return true;
      });
      return [...localIssues, ...activeAi];
    }, [assistenteAtivo, localIssues, aiIssues, ignoredIssueIds, value]);

    const localSuggestions = useMemo<ContextSuggestion[]>(() => {
      if (!assistenteAtivo) return [];
      return getLocalContextSuggestions(cursorContext, tipoDocumento);
    }, [assistenteAtivo, cursorContext, tipoDocumento]);

    const displayedSuggestions = useMemo<ContextSuggestion[]>(() => {
      if (!assistenteAtivo) return [];
      const seen = new Set<string>();
      const merged: ContextSuggestion[] = [];
      for (const s of [...aiSuggestions, ...localSuggestions]) {
        const key = s.label.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push(s);
        if (merged.length >= 5) break;
      }
      return merged;
    }, [assistenteAtivo, aiSuggestions, localSuggestions]);

    const syncInvisiblesMirror = useCallback(() => {
      if (!showNonPrintingChars || mode !== 'visual') return;
      const el = editorRef.current;
      const mirror = mirrorRef.current;
      if (!el || !mirror) return;
      mirror.style.width = `${el.clientWidth}px`;
      decorateMirrorWithInvisibles(el, mirror, recuoPrimeiraLinha, recuoSegundaLinha);
      mirror.scrollTop = el.scrollTop;
    }, [showNonPrintingChars, mode, recuoPrimeiraLinha, recuoSegundaLinha]);

    // Sincroniza HTML inicial e atualizações externas (IA, Modelos, Undo/Redo, Importação, Troca de Modo)
    useEffect(() => {
      if (mode !== 'visual') {
        lastModeRef.current = mode;
        return;
      }
      const el = editorRef.current;
      if (!el) return;

      const switchedToVisual = lastModeRef.current !== 'visual' || lastSyncedMarkupRef.current === null;
      lastModeRef.current = mode;

      if (!switchedToVisual && value === lastSyncedMarkupRef.current) {
        return;
      }

      const nextHtml = redatorMarkupToEditorHtml(value, sanitizarRef.current, recuoPrimeiraLinha, recuoSegundaLinha);
      if (el.innerHTML !== nextHtml) {
        el.innerHTML = nextHtml;
      }
      lastSyncedMarkupRef.current = value;
      syncInvisiblesMirror();
    }, [value, mode, recuoPrimeiraLinha, recuoSegundaLinha, syncInvisiblesMirror]);

    // Atualiza geometria visual de parágrafos customizados quando a régua global muda
    useEffect(() => {
      if (mode !== 'visual') return;
      const el = editorRef.current;
      if (!el) return;
      el.querySelectorAll('p[data-p-custom="1"]').forEach((p) => {
        const pEl = p as HTMLElement;
        const ov = readOverrideFromElement(pEl);
        applyOverrideToElement(pEl, ov, recuoPrimeiraLinha, recuoSegundaLinha);
      });
      syncInvisiblesMirror();
    }, [mode, recuoPrimeiraLinha, recuoSegundaLinha, espacamentoLinhas, fonte, tamanhoFonte, alinhamento, margemEsquerda, margemDireita, syncInvisiblesMirror]);

    // Mantém largura do espelho sincronizada com redimensionamentos da janela/modal
    useEffect(() => {
      if (!showNonPrintingChars || mode !== 'visual') return;
      const el = editorRef.current;
      if (!el) return;
      syncInvisiblesMirror();
      if (typeof ResizeObserver === 'undefined') return;
      const obs = new ResizeObserver(() => {
        syncInvisiblesMirror();
      });
      obs.observe(el);
      return () => obs.disconnect();
    }, [showNonPrintingChars, mode, syncInvisiblesMirror]);

    // Emite mudanças do DOM visual para o estado canônico redatorTexto
    const emitFromDom = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      const markup = domToRedatorMarkup(el);
      syncInvisiblesMirror();
      if (markup === lastSyncedMarkupRef.current) return;
      lastSyncedMarkupRef.current = markup;
      onChange(markup);
    }, [onChange, syncInvisiblesMirror]);

    const getParagraphElements = useCallback((): HTMLElement[] => {
      const el = editorRef.current;
      if (!el) return [];
      return Array.from(el.children).filter((child) => {
        const tag = child.tagName.toUpperCase();
        return tag === 'P' || tag === 'DIV';
      }) as HTMLElement[];
    }, []);

    const getSelectedParagraphElements = useCallback((): HTMLElement[] => {
      const el = editorRef.current;
      if (!el) return [];
      const allPs = getParagraphElements();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        const startP = findAncestorTag(range.startContainer, el, ['P', 'DIV']);
        const endP = findAncestorTag(range.endContainer, el, ['P', 'DIV']);
        if (startP && endP && startP !== endP) {
          const iStart = allPs.indexOf(startP);
          const iEnd = allPs.indexOf(endP);
          if (iStart !== -1 && iEnd !== -1) {
            const from = Math.min(iStart, iEnd);
            const to = Math.max(iStart, iEnd);
            return allPs.slice(from, to + 1);
          }
        }
        if (startP && startP !== el) {
          lastActiveParagraphElRef.current = startP;
          return [startP];
        }
      }
      if (lastActiveParagraphElRef.current && el.contains(lastActiveParagraphElRef.current)) {
        return [lastActiveParagraphElRef.current];
      }
      return allPs.length > 0 ? [allPs[0]] : [];
    }, [getParagraphElements]);

    const reportActiveParagraph = useCallback(() => {
      const el = editorRef.current;
      if (!el || mode !== 'visual') {
        setActiveParagraphState(null);
        onActiveParagraphChange?.(null);
        return;
      }
      const allPs = getParagraphElements();
      if (allPs.length === 0) {
        setActiveParagraphState(null);
        onActiveParagraphChange?.(null);
        return;
      }
      const sel = window.getSelection();
      let activeP: HTMLElement | null = null;
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        activeP = findAncestorTag(sel.anchorNode, el, ['P', 'DIV']);
        if (activeP && activeP !== el) {
          lastActiveParagraphElRef.current = activeP;
        }
      }
      if (!activeP || !el.contains(activeP)) {
        activeP =
          lastActiveParagraphElRef.current && el.contains(lastActiveParagraphElRef.current)
            ? lastActiveParagraphElRef.current
            : allPs[0];
      }
      const idx = Math.max(0, allPs.indexOf(activeP));
      const ov = readOverrideFromElement(activeP);
      const info: ActiveParagraphInfo = {
        index: idx + 1,
        total: allPs.length,
        override: ov,
        hasCustom: hasAnyParagraphOverride(ov),
      };
      setActiveParagraphState(info);
      onActiveParagraphChange?.(info);
    }, [mode, getParagraphElements, onActiveParagraphChange]);

    const getActiveTableContext = useCallback((): {
      table: HTMLTableElement;
      tr: HTMLTableRowElement;
      cell: HTMLTableCellElement;
    } | null => {
      const el = editorRef.current;
      if (!el || mode !== 'visual') return null;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const cell = findAncestorTag(sel.anchorNode, el, ['TD', 'TH']) as HTMLTableCellElement | null;
        const tr = cell ? (findAncestorTag(cell, el, ['TR']) as HTMLTableRowElement | null) : null;
        const table = tr ? (findAncestorTag(tr, el, ['TABLE']) as HTMLTableElement | null) : null;
        if (cell && tr && table) {
          lastActiveTableCellRef.current = { table, cell };
          return { table, tr, cell };
        }
      }
      const saved = lastActiveTableCellRef.current;
      if (saved && el.contains(saved.table) && el.contains(saved.cell)) {
        const tr = findAncestorTag(saved.cell, el, ['TR']) as HTMLTableRowElement | null;
        if (tr) return { table: saved.table, tr, cell: saved.cell };
      }
      return null;
    }, [mode]);

    const refreshActiveTableInfo = useCallback(() => {
      const el = editorRef.current;
      if (!el || mode !== 'visual') {
        lastActiveTableCellRef.current = null;
        setActiveTableInfo(null);
        return;
      }
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const cell = findAncestorTag(sel.anchorNode, el, ['TD', 'TH']) as HTMLTableCellElement | null;
        const tr = cell ? (findAncestorTag(cell, el, ['TR']) as HTMLTableRowElement | null) : null;
        const table = tr ? (findAncestorTag(tr, el, ['TABLE']) as HTMLTableElement | null) : null;
        if (cell && tr && table) {
          lastActiveTableCellRef.current = { table, cell };
          const allRows = Array.from(table.querySelectorAll('tr'));
          const rowIndex = Math.max(1, allRows.indexOf(tr) + 1);
          const rowCells = Array.from(tr.children);
          const colIndex = Math.max(1, rowCells.indexOf(cell) + 1);
          const totalCols = Math.max(1, ...allRows.map((r) => r.children.length));
          const isHeaderRow = tr.parentElement?.tagName.toUpperCase() === 'THEAD' || cell.tagName.toUpperCase() === 'TH';
          setActiveTableInfo({
            rowIndex,
            totalRows: allRows.length,
            colIndex,
            totalCols,
            isHeaderRow,
          });
          return;
        }
        // Cursor está dentro do editor, mas fora de qualquer tabela
        lastActiveTableCellRef.current = null;
        setActiveTableInfo(null);
        return;
      }
      // Se o foco saiu momentaneamente do editor (ex.: clicando em um botão), valida se a última célula ainda existe
      const saved = lastActiveTableCellRef.current;
      if (saved && el.contains(saved.table) && el.contains(saved.cell)) {
        const tr = findAncestorTag(saved.cell, el, ['TR']) as HTMLTableRowElement | null;
        if (tr) {
          const allRows = Array.from(saved.table.querySelectorAll('tr'));
          const rowIndex = Math.max(1, allRows.indexOf(tr) + 1);
          const rowCells = Array.from(tr.children);
          const colIndex = Math.max(1, rowCells.indexOf(saved.cell) + 1);
          const totalCols = Math.max(1, ...allRows.map((r) => r.children.length));
          const isHeaderRow =
            tr.parentElement?.tagName.toUpperCase() === 'THEAD' || saved.cell.tagName.toUpperCase() === 'TH';
          setActiveTableInfo({
            rowIndex,
            totalRows: allRows.length,
            colIndex,
            totalCols,
            isHeaderRow,
          });
          return;
        }
      }
      lastActiveTableCellRef.current = null;
      setActiveTableInfo(null);
    }, [mode]);

    const focusTableCell = useCallback(
      (cell: HTMLTableCellElement, table: HTMLTableElement) => {
        const el = editorRef.current;
        if (!el) return;
        el.focus();
        lastActiveTableCellRef.current = { table, cell };
        const sel = window.getSelection();
        if (sel) {
          const r = document.createRange();
          r.selectNodeContents(cell);
          r.collapse(false);
          sel.removeAllRanges();
          sel.addRange(r);
        }
        refreshActiveTableInfo();
      },
      [refreshActiveTableInfo]
    );

    const removeTableCleanly = useCallback(
      (table: HTMLTableElement) => {
        const el = editorRef.current;
        if (!el) return;
        const nextEl = table.nextElementSibling as HTMLElement | null;
        const prevEl = table.previousElementSibling as HTMLElement | null;
        let focusTarget: HTMLElement | null = nextEl || prevEl;
        if (!focusTarget) {
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          table.after(p);
          focusTarget = p;
        }
        table.remove();
        lastActiveTableCellRef.current = null;
        setActiveTableInfo(null);
        el.focus();
        const sel = window.getSelection();
        if (sel && focusTarget) {
          const r = document.createRange();
          r.setStart(focusTarget, 0);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }
        emitFromDom();
      },
      [emitFromDom]
    );

    const handleAddTableRow = useCallback((): boolean => {
      const ctx = getActiveTableContext();
      if (!ctx) return false;
      const { table, tr } = ctx;
      const colCount = Math.max(1, tr.children.length);
      const newTr = document.createElement('tr');
      for (let c = 0; c < colCount; c++) {
        const td = document.createElement('td');
        td.innerHTML = '<br>';
        newTr.appendChild(td);
      }
      if (tr.parentElement?.tagName.toUpperCase() === 'THEAD') {
        let tbody = table.querySelector('tbody');
        if (!tbody) {
          tbody = document.createElement('tbody');
          table.appendChild(tbody);
        }
        tbody.prepend(newTr);
      } else {
        tr.after(newTr);
      }
      const firstCell = newTr.querySelector('td') as HTMLTableCellElement | null;
      if (firstCell) focusTableCell(firstCell, table);
      emitFromDom();
      return true;
    }, [getActiveTableContext, focusTableCell, emitFromDom]);

    const handleDeleteTableRow = useCallback((): boolean => {
      const ctx = getActiveTableContext();
      if (!ctx) return false;
      const { table, tr, cell } = ctx;
      const allRows = Array.from(table.querySelectorAll('tr'));
      if (allRows.length <= 1) {
        removeTableCleanly(table);
        return true;
      }

      const rowIdx = allRows.indexOf(tr);
      const colIdx = Math.max(0, Array.from(tr.children).indexOf(cell));
      const isHeader = tr.parentElement?.tagName.toUpperCase() === 'THEAD';

      if (isHeader) {
        const thead = tr.parentElement;
        const tbody = table.querySelector('tbody');
        const firstBodyRow = tbody?.querySelector('tr');
        tr.remove();
        if (thead && firstBodyRow) {
          const promotedTr = document.createElement('tr');
          Array.from(firstBodyRow.children).forEach((td) => {
            const th = document.createElement('th');
            th.innerHTML = td.innerHTML || '<br>';
            promotedTr.appendChild(th);
          });
          thead.appendChild(promotedTr);
          firstBodyRow.remove();
          const targetCell = promotedTr.children[Math.min(colIdx, promotedTr.children.length - 1)] as
            | HTMLTableCellElement
            | undefined;
          if (targetCell) focusTableCell(targetCell, table);
        }
      } else {
        const nextTargetRow = allRows[rowIdx + 1] || allRows[rowIdx - 1];
        tr.remove();
        if (nextTargetRow) {
          const targetCell = nextTargetRow.children[Math.min(colIdx, nextTargetRow.children.length - 1)] as
            | HTMLTableCellElement
            | undefined;
          if (targetCell) focusTableCell(targetCell, table);
        }
      }

      emitFromDom();
      return true;
    }, [getActiveTableContext, removeTableCleanly, focusTableCell, emitFromDom]);

    const handleAddTableColumn = useCallback((): boolean => {
      const ctx = getActiveTableContext();
      if (!ctx) return false;
      const { table, tr, cell } = ctx;
      const allRows = Array.from(table.querySelectorAll('tr'));
      const currentCols = Math.max(1, ...allRows.map((r) => r.children.length));
      if (currentCols >= 8) return false;

      const colIdx = Math.max(0, Array.from(tr.children).indexOf(cell));
      let cellToFocus: HTMLTableCellElement | null = null;

      allRows.forEach((row) => {
        const isHeadRow = row.parentElement?.tagName.toUpperCase() === 'THEAD';
        const newCell = document.createElement(isHeadRow ? 'th' : 'td') as HTMLTableCellElement;
        newCell.innerHTML = isHeadRow ? `Coluna ${currentCols + 1}` : '<br>';
        const refCell = row.children[colIdx];
        if (refCell) {
          refCell.after(newCell);
        } else {
          row.appendChild(newCell);
        }
        if (row === tr) {
          cellToFocus = newCell;
        }
      });

      if (cellToFocus) focusTableCell(cellToFocus, table);
      emitFromDom();
      return true;
    }, [getActiveTableContext, focusTableCell, emitFromDom]);

    const handleDeleteTableColumn = useCallback((): boolean => {
      const ctx = getActiveTableContext();
      if (!ctx) return false;
      const { table, tr, cell } = ctx;
      const allRows = Array.from(table.querySelectorAll('tr'));
      const totalCols = Math.max(1, ...allRows.map((r) => r.children.length));
      if (totalCols <= 1) {
        removeTableCleanly(table);
        return true;
      }

      const colIdx = Math.max(0, Array.from(tr.children).indexOf(cell));
      allRows.forEach((row) => {
        const target = row.children[colIdx];
        if (target) target.remove();
      });

      const remainingCells = Array.from(tr.children);
      if (remainingCells.length > 0) {
        const nextCell = remainingCells[Math.min(colIdx, remainingCells.length - 1)] as HTMLTableCellElement;
        focusTableCell(nextCell, table);
      } else {
        removeTableCleanly(table);
        return true;
      }

      emitFromDom();
      return true;
    }, [getActiveTableContext, removeTableCleanly, focusTableCell, emitFromDom]);

    const handleDeleteActiveTable = useCallback((): boolean => {
      const ctx = getActiveTableContext();
      if (!ctx) return false;
      removeTableCleanly(ctx.table);
      return true;
    }, [getActiveTableContext, removeTableCleanly]);

    const refreshCursorContext = useCallback(() => {
      if (!assistenteAtivo) return;
      if (mode === 'visual') {
        const el = editorRef.current;
        const sel = window.getSelection();
        if (el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
          try {
            const curRange = sel.getRangeAt(0);
            const block =
              findAncestorTag(curRange.startContainer, el, ['P', 'DIV', 'LI', 'BLOCKQUOTE', 'TD', 'TH']) || el;
            const beforeRange = document.createRange();
            beforeRange.setStart(block, 0);
            beforeRange.setEnd(curRange.startContainer, curRange.startOffset);
            const txt = beforeRange.toString().replace(/\u00A0/g, ' ');
            setCursorContext(txt.slice(-300));
            return;
          } catch {
            // fallback abaixo
          }
        }
        const plain = stripParagraphDirectives(value);
        setCursorContext(plain.slice(-300));
        return;
      }

      const ta = textareaFallbackRef?.current;
      if (ta) {
        const pos = ta.selectionStart ?? ta.value.length;
        setCursorContext(ta.value.slice(Math.max(0, pos - 300), pos));
      } else {
        setCursorContext(value.slice(-300));
      }
    }, [assistenteAtivo, mode, value, textareaFallbackRef]);

    useEffect(() => {
      if (!assistenteAtivo) return;
      refreshCursorContext();
    }, [assistenteAtivo, value, mode, refreshCursorContext]);

    // Detecta formatações ativas na posição atual do cursor para acender os botões da barra
    const updateActiveFormats = useCallback(() => {
      reportActiveParagraph();
      refreshActiveTableInfo();
      refreshCursorContext();
      if (!onActiveFormatsChange) return;
      if (mode !== 'visual') {
        onActiveFormatsChange(DEFAULT_ACTIVE_FORMATS);
        return;
      }
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
        onActiveFormatsChange(DEFAULT_ACTIVE_FORMATS);
        return;
      }

      try {
        const anchor = sel.anchorNode;
        const bold =
          document.queryCommandState('bold') || !!findAncestorTag(anchor, el, ['STRONG', 'B']);
        const italic =
          document.queryCommandState('italic') || !!findAncestorTag(anchor, el, ['EM', 'I']);
        const underline =
          document.queryCommandState('underline') || !!findAncestorTag(anchor, el, ['U']);
        const strike =
          document.queryCommandState('strikeThrough') ||
          !!findAncestorTag(anchor, el, ['DEL', 'S', 'STRIKE']);
        const mark = !!findAncestorTag(anchor, el, ['MARK']);
        const sup =
          document.queryCommandState('superscript') || !!findAncestorTag(anchor, el, ['SUP']);
        const sub =
          document.queryCommandState('subscript') || !!findAncestorTag(anchor, el, ['SUB']);
        const ul =
          document.queryCommandState('insertUnorderedList') || !!findAncestorTag(anchor, el, ['UL']);
        const ol =
          document.queryCommandState('insertOrderedList') || !!findAncestorTag(anchor, el, ['OL']);
        const quote = !!findAncestorTag(anchor, el, ['BLOCKQUOTE']);

        onActiveFormatsChange({ bold, italic, underline, strike, mark, sup, sub, ul, ol, quote });
      } catch {
        onActiveFormatsChange(DEFAULT_ACTIVE_FORMATS);
      }
    }, [mode, onActiveFormatsChange, reportActiveParagraph, refreshActiveTableInfo, refreshCursorContext]);

    useEffect(() => {
      if (mode !== 'visual') return;
      const handleSelectionChange = () => updateActiveFormats();
      document.addEventListener('selectionchange', handleSelectionChange);
      return () => document.removeEventListener('selectionchange', handleSelectionChange);
    }, [mode, updateActiveFormats]);

    // Garante que existe uma seleção válida dentro do editor antes de aplicar comandos
    const ensureSelectionInsideEditor = useCallback((): Range | null => {
      const el = editorRef.current;
      if (!el) return null;
      el.focus();
      try {
        document.execCommand('defaultParagraphSeparator', false, 'p');
      } catch {
        // Ignora em navegadores sem suporte
      }
      const sel = window.getSelection();
      if (!sel) return null;

      if (sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        return sel.getRangeAt(0);
      }

      // Coloca o cursor no final do conteúdo
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      return range;
    }, []);

    const toggleMarkOrCampo = useCallback(
      (kind: 'mark' | 'campo') => {
        const el = editorRef.current;
        if (!el) return;
        const range = ensureSelectionInsideEditor();
        const sel = window.getSelection();
        if (!range || !sel) return;

        if (kind === 'mark') {
          const existingMark = findAncestorTag(range.commonAncestorContainer, el, ['MARK']);
          if (existingMark) {
            unwrapElement(existingMark);
            emitFromDom();
            updateActiveFormats();
            return;
          }

          const markEl = document.createElement('mark');
          if (range.collapsed) {
            markEl.textContent = 'texto destacado';
            range.insertNode(markEl);
            const newRange = document.createRange();
            newRange.selectNodeContents(markEl);
            sel.removeAllRanges();
            sel.addRange(newRange);
          } else {
            const frag = range.extractContents();
            markEl.appendChild(frag);
            range.insertNode(markEl);
            const newRange = document.createRange();
            newRange.selectNodeContents(markEl);
            sel.removeAllRanges();
            sel.addRange(newRange);
          }
          emitFromDom();
          updateActiveFormats();
          return;
        }

        // Inserir [CAMPO]
        const span = document.createElement('span');
        span.setAttribute('data-redator-campo', '1');
        span.className = 'sgep-campo-badge';
        const selectedText = range.toString().trim();
        const cleanLabel = selectedText.replace(/^\[|\]$/g, '') || 'PREENCHER';
        span.textContent = `[${cleanLabel.toUpperCase()}]`;

        range.deleteContents();
        range.insertNode(span);
        const spaceAfter = document.createTextNode(' ');
        span.after(spaceAfter);

        const newRange = document.createRange();
        newRange.setStartAfter(spaceAfter);
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);

        emitFromDom();
        updateActiveFormats();
      },
      [ensureSelectionInsideEditor, emitFromDom, updateActiveFormats]
    );

    const toggleBlockquote = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      const range = ensureSelectionInsideEditor();
      const sel = window.getSelection();
      if (!range || !sel) return;

      const existingQuote = findAncestorTag(range.commonAncestorContainer, el, ['BLOCKQUOTE']);
      if (existingQuote) {
        const p = document.createElement('p');
        while (existingQuote.firstChild) {
          p.appendChild(existingQuote.firstChild);
        }
        existingQuote.replaceWith(p);
        const r = document.createRange();
        r.selectNodeContents(p);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
        emitFromDom();
        updateActiveFormats();
        return;
      }

      const currentBlock = findAncestorTag(range.commonAncestorContainer, el, ['P', 'DIV', 'LI']);
      const bq = document.createElement('blockquote');
      if (currentBlock && currentBlock !== el && currentBlock.tagName !== 'LI') {
        while (currentBlock.firstChild) {
          bq.appendChild(currentBlock.firstChild);
        }
        if (!bq.textContent?.trim()) {
          bq.textContent = 'Transcrição de artigo de lei ou parecer';
        }
        currentBlock.replaceWith(bq);
      } else {
        const selected = range.toString().trim();
        bq.textContent = selected || 'Transcrição de artigo de lei ou parecer';
        range.deleteContents();
        range.insertNode(bq);
      }

      const r = document.createRange();
      r.selectNodeContents(bq);
      sel.removeAllRanges();
      sel.addRange(r);

      emitFromDom();
      updateActiveFormats();
    }, [ensureSelectionInsideEditor, emitFromDom, updateActiveFormats]);

    const insertHorizontalRule = useCallback(() => {
      const el = editorRef.current;
      if (!el) return;
      const range = ensureSelectionInsideEditor();
      const sel = window.getSelection();
      if (!range || !sel) return;

      const hr = document.createElement('hr');
      const nextP = document.createElement('p');
      nextP.innerHTML = '<br>';

      const currentBlock = findAncestorTag(range.commonAncestorContainer, el, [
        'P',
        'DIV',
        'BLOCKQUOTE',
        'UL',
        'OL',
      ]);

      if (currentBlock && currentBlock.parentNode === el) {
        currentBlock.after(hr, nextP);
      } else {
        el.appendChild(hr);
        el.appendChild(nextP);
      }

      const r = document.createRange();
      r.setStart(nextP, 0);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);

      emitFromDom();
      updateActiveFormats();
    }, [ensureSelectionInsideEditor, emitFromDom, updateActiveFormats]);

    const insertNormativePrefix = useCallback(
      (prefixo: string, placeholderText: string) => {
        const el = editorRef.current;
        if (!el) return;
        const range = ensureSelectionInsideEditor();
        const sel = window.getSelection();
        if (!range || !sel) return;

        const selectedText = range.toString();
        if (selectedText.trim()) {
          const lines = selectedText.split('\n').filter((l) => l.trim());
          const frag = document.createDocumentFragment();
          let lastP: HTMLParagraphElement | null = null;
          lines.forEach((line) => {
            const p = document.createElement('p');
            p.textContent = `${prefixo}${line.trim()}`;
            frag.appendChild(p);
            lastP = p;
          });
          range.deleteContents();
          range.insertNode(frag);
          if (lastP) {
            const r = document.createRange();
            r.selectNodeContents(lastP);
            r.collapse(false);
            sel.removeAllRanges();
            sel.addRange(r);
          }
        } else {
          const p = document.createElement('p');
          p.textContent = `${prefixo}${placeholderText}`;
          const currentBlock = findAncestorTag(range.commonAncestorContainer, el, [
            'P',
            'DIV',
            'BLOCKQUOTE',
            'UL',
            'OL',
          ]);
          if (currentBlock && currentBlock.parentNode === el) {
            if (!currentBlock.textContent?.trim()) {
              currentBlock.replaceWith(p);
            } else {
              currentBlock.after(p);
            }
          } else {
            el.appendChild(p);
          }

          // Seleciona o texto de exemplo após o prefixo para substituição imediata
          const textNode = p.firstChild;
          if (textNode) {
            const r = document.createRange();
            r.setStart(textNode, prefixo.length);
            r.setEnd(textNode, p.textContent.length);
            sel.removeAllRanges();
            sel.addRange(r);
          }
        }

        emitFromDom();
        updateActiveFormats();
      },
      [ensureSelectionInsideEditor, emitFromDom, updateActiveFormats]
    );

    // Fallback para quando o usuário estiver no modo Código (Texto Puro)
    const applyTextareaFallback = useCallback(
      (antes: string, depois: string, placeholderText: string) => {
        const ta = textareaFallbackRef?.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const val = ta.value;
        const hasSel = start !== end;
        const selected = val.substring(start, end) || placeholderText;
        const next = val.substring(0, start) + antes + selected + depois + val.substring(end);
        onChange(next);
        setTimeout(() => {
          ta.focus();
          ta.setSelectionRange(
            start + antes.length,
            start + antes.length + (hasSel ? selected.length : placeholderText.length)
          );
        }, 10);
      },
      [textareaFallbackRef, onChange]
    );

    const applyTextareaPrefixFallback = useCallback(
      (prefixo: string, placeholderText: string) => {
        const ta = textareaFallbackRef?.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const val = ta.value;
        const sel = val.substring(start, end);
        let novo = '';
        if (sel) {
          novo = sel
            .split('\n')
            .map((l) => (l.trim() ? `${prefixo}${l}` : l))
            .join('\n');
        } else {
          novo = prefixo === '---' ? '\n---\n' : `\n${prefixo}${placeholderText}\n`;
        }
        const next = val.substring(0, start) + novo + val.substring(end);
        onChange(next);
        setTimeout(() => {
          ta.focus();
          ta.setSelectionRange(start + novo.length, start + novo.length);
        }, 10);
      },
      [textareaFallbackRef, onChange]
    );

    useImperativeHandle(
      ref,
      () => ({
        flushAndGetMarkup: () => {
          if (mode === 'visual' && editorRef.current) {
            const markup = domToRedatorMarkup(editorRef.current);
            if (markup !== lastSyncedMarkupRef.current) {
              lastSyncedMarkupRef.current = markup;
              onChange(markup);
            }
            return markup;
          }
          if (textareaFallbackRef?.current) {
            return textareaFallbackRef.current.value;
          }
          return value;
        },
        focus: () => {
          if (mode === 'visual') {
            editorRef.current?.focus();
          } else {
            textareaFallbackRef?.current?.focus();
          }
        },
        toggleFormat: (kind) => {
          if (mode === 'codigo') {
            const map: Record<RedatorInlineFormatKind, [string, string, string]> = {
              bold: ['**', '**', 'texto em negrito'],
              italic: ['*', '*', 'texto em itálico'],
              underline: ['<u>', '</u>', 'texto sublinhado'],
              strike: ['~~', '~~', 'texto tachado'],
              mark: ['<mark>', '</mark>', 'texto destacado'],
              campo: ['[', ']', 'PREENCHER'],
              sup: ['<sup>', '</sup>', '2'],
              sub: ['<sub>', '</sub>', '2'],
            };
            const [a, d, ph] = map[kind];
            applyTextareaFallback(a, d, ph);
            return;
          }

          if (kind === 'mark' || kind === 'campo') {
            toggleMarkOrCampo(kind);
            return;
          }

          const range = ensureSelectionInsideEditor();
          if (!range) return;

          const cmdMap: Record<'bold' | 'italic' | 'underline' | 'strike' | 'sup' | 'sub', string> = {
            bold: 'bold',
            italic: 'italic',
            underline: 'underline',
            strike: 'strikeThrough',
            sup: 'superscript',
            sub: 'subscript',
          };

          const labelMap: Record<'bold' | 'italic' | 'underline' | 'strike' | 'sup' | 'sub', string> = {
            bold: 'texto em negrito',
            italic: 'texto em itálico',
            underline: 'texto sublinhado',
            strike: 'texto tachado',
            sup: '2',
            sub: '2',
          };

          const tagMap: Record<'bold' | 'italic' | 'underline' | 'strike' | 'sup' | 'sub', string> = {
            bold: 'strong',
            italic: 'em',
            underline: 'u',
            strike: 'del',
            sup: 'sup',
            sub: 'sub',
          };

          // Se não há texto selecionado e o editor está vazio, insere exemplo já formatado e selecionado
          const el = editorRef.current;
          if (range.collapsed && el && !el.textContent?.trim()) {
            const p = document.createElement('p');
            const node = document.createElement(tagMap[kind]);
            node.textContent = labelMap[kind];
            p.appendChild(node);
            el.innerHTML = '';
            el.appendChild(p);
            const sel = window.getSelection();
            if (sel) {
              const r = document.createRange();
              r.selectNodeContents(node);
              sel.removeAllRanges();
              sel.addRange(r);
            }
            emitFromDom();
            updateActiveFormats();
            return;
          }

          document.execCommand(cmdMap[kind], false);
          emitFromDom();
          updateActiveFormats();
        },
        applyBlock: (kind) => {
          if (mode === 'codigo') {
            const map: Record<RedatorBlockFormatKind, [string, string]> = {
              ul: ['- ', 'Item da lista'],
              ol: ['1. ', 'Item numerado'],
              quote: ['> ', 'Transcrição de artigo de lei ou parecer'],
              hr: ['---', ''],
              inciso: ['I - ', 'Disposição normativa'],
              alinea: ['a) ', 'Alínea correspondente'],
            };
            const [pref, ph] = map[kind];
            applyTextareaPrefixFallback(pref, ph);
            return;
          }

          if (kind === 'quote') {
            toggleBlockquote();
            return;
          }
          if (kind === 'hr') {
            insertHorizontalRule();
            return;
          }
          if (kind === 'inciso') {
            insertNormativePrefix('I - ', 'Disposição normativa');
            return;
          }
          if (kind === 'alinea') {
            insertNormativePrefix('a) ', 'Alínea correspondente');
            return;
          }

          ensureSelectionInsideEditor();
          document.execCommand(kind === 'ul' ? 'insertUnorderedList' : 'insertOrderedList', false);
          emitFromDom();
          updateActiveFormats();
        },
        clearFormatting: () => {
          const limparTextoBruto = (str: string) =>
            sanitizarTexto(
              stripParagraphDirectives(str)
                .replace(/\*\*/g, '')
                .replace(/(?<!\*)\*(?!\*)/g, '')
                .replace(/<u>|<\/u>/gi, '')
                .replace(/<mark>|<\/mark>/gi, '')
                .replace(/<sup>|<\/sup>/gi, '')
                .replace(/<sub>|<\/sub>/gi, '')
                .replace(/~~/g, '')
                .replace(/<del>|<\/del>/gi, '')
                .replace(/<s>|<\/s>/gi, '')
                .replace(/^[-•*]\s+/gm, '')
                .replace(/^\d+\.\s+/gm, '')
                .replace(/^[IVXLCDM]+\s*[-–]\s*/gm, '')
                .replace(/^[a-z]\)\s*/gm, '')
                .replace(/^>\s+/gm, '')
                .replace(/^---\s*$/gm, '')
            );

          if (mode === 'codigo') {
            const ta = textareaFallbackRef?.current;
            if (!ta) {
              onChange(limparTextoBruto(value));
              return;
            }
            const start = ta.selectionStart;
            const end = ta.selectionEnd;
            const sel = ta.value.substring(start, end);
            const next = sel
              ? ta.value.substring(0, start) + limparTextoBruto(sel) + ta.value.substring(end)
              : limparTextoBruto(ta.value);
            onChange(next);
            return;
          }

          const el = editorRef.current;
          const sel = window.getSelection();
          if (el && sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.anchorNode)) {
            document.execCommand('removeFormat', false);
            const markAnc = findAncestorTag(sel.anchorNode, el, ['MARK', 'U', 'DEL', 'S', 'STRONG', 'B', 'EM', 'I', 'SUP', 'SUB']);
            if (markAnc) unwrapElement(markAnc);
            emitFromDom();
            updateActiveFormats();
            return;
          }

          const limpo = limparTextoBruto(value);
          if (el) {
            el.innerHTML = redatorMarkupToEditorHtml(limpo, sanitizarRef.current, recuoPrimeiraLinha, recuoSegundaLinha);
          }
          lastSyncedMarkupRef.current = limpo;
          onChange(limpo);
          syncInvisiblesMirror();
          updateActiveFormats();
        },
        updateActiveParagraph: (patch, replace = false) => {
          if (mode !== 'visual') return;
          const targets = getSelectedParagraphElements();
          if (targets.length === 0) return;
          for (const target of targets) {
            const current = replace ? {} : readOverrideFromElement(target);
            const next: ParagraphOverride = { ...current, ...patch };
            // Remove chaves explícitas undefined
            if (patch.i1 === undefined && 'i1' in patch) delete next.i1;
            if (patch.i2 === undefined && 'i2' in patch) delete next.i2;
            if (patch.tab === undefined && 'tab' in patch) delete next.tab;
            if (next.tab !== undefined && next.tab <= 0) delete next.tab;
            if (patch.al === undefined && 'al' in patch) delete next.al;
            if (patch.lh === undefined && 'lh' in patch) delete next.lh;
            applyOverrideToElement(target, next, recuoPrimeiraLinha, recuoSegundaLinha);
          }
          emitFromDom();
          reportActiveParagraph();
        },
        adjustActiveParagraphTab: (direcao) => {
          if (mode !== 'visual') return;
          const targets = getSelectedParagraphElements();
          if (targets.length === 0) return;
          for (const target of targets) {
            const current = readOverrideFromElement(target);
            const curTab = current.tab || 0;
            const nextTab = direcao === 'aumentar' ? Math.min(6, curTab + 1) : Math.max(0, curTab - 1);
            const next: ParagraphOverride = { ...current };
            if (nextTab > 0) next.tab = nextTab;
            else delete next.tab;
            applyOverrideToElement(target, next, recuoPrimeiraLinha, recuoSegundaLinha);
          }
          emitFromDom();
          reportActiveParagraph();
        },
        resetActiveParagraph: () => {
          if (mode !== 'visual') return;
          const targets = getSelectedParagraphElements();
          if (targets.length === 0) return;
          for (const target of targets) {
            applyOverrideToElement(target, {}, recuoPrimeiraLinha, recuoSegundaLinha);
          }
          emitFromDom();
          reportActiveParagraph();
        },
        resetAllParagraphOverrides: () => {
          const el = editorRef.current;
          if (mode === 'visual' && el) {
            el.querySelectorAll('p[data-p-custom="1"]').forEach((p) => {
              applyOverrideToElement(p as HTMLElement, {}, recuoPrimeiraLinha, recuoSegundaLinha);
            });
            emitFromDom();
            reportActiveParagraph();
            return;
          }
          const cleaned = stripParagraphDirectives(value);
          if (cleaned !== value) onChange(cleaned);
        },
        insertText: (text) => {
          if (!text) return;
          if (mode === 'codigo') {
            const ta = textareaFallbackRef?.current;
            if (!ta) {
              onChange(value + text);
              return;
            }
            const start = ta.selectionStart;
            const end = ta.selectionEnd;
            const next = ta.value.substring(0, start) + text + ta.value.substring(end);
            onChange(next);
            setTimeout(() => {
              ta.focus();
              const pos = start + text.length;
              ta.setSelectionRange(pos, pos);
            }, 10);
            return;
          }

          const range = ensureSelectionInsideEditor();
          if (!range) return;
          document.execCommand('insertText', false, text);
          emitFromDom();
          updateActiveFormats();
        },
        insertTable: (markdownTable) => {
          if (!markdownTable.trim()) return;
          if (mode === 'codigo') {
            const ta = textareaFallbackRef?.current;
            const block = `\n\n${markdownTable.trim()}\n\n`;
            if (!ta) {
              onChange((value ? value.trimEnd() : '') + block);
              return;
            }
            const start = ta.selectionStart;
            const end = ta.selectionEnd;
            const next = ta.value.substring(0, start) + block + ta.value.substring(end);
            onChange(next);
            setTimeout(() => {
              ta.focus();
              const pos = start + block.length;
              ta.setSelectionRange(pos, pos);
            }, 10);
            return;
          }

          const el = editorRef.current;
          if (!el) return;
          const range = ensureSelectionInsideEditor();
          const sel = window.getSelection();
          if (!range || !sel) return;

          const tableHtml = redatorMarkupToEditorHtml(markdownTable, sanitizarRef.current, recuoPrimeiraLinha, recuoSegundaLinha);
          const temp = document.createElement('div');
          temp.innerHTML = tableHtml;
          const tableEl = temp.querySelector('table');
          if (!tableEl) return;

          const afterP = document.createElement('p');
          afterP.innerHTML = '<br>';

          const currentBlock = findAncestorTag(range.commonAncestorContainer, el, [
            'P',
            'DIV',
            'BLOCKQUOTE',
            'UL',
            'OL',
            'TABLE',
          ]);

          if (currentBlock && currentBlock.parentNode === el) {
            currentBlock.after(tableEl, afterP);
          } else {
            el.appendChild(tableEl);
            el.appendChild(afterP);
          }

          // Foca na primeira célula editável do corpo da tabela
          const firstCell = tableEl.querySelector('tbody td') || tableEl.querySelector('th');
          if (firstCell) {
            const r = document.createRange();
            r.selectNodeContents(firstCell);
            sel.removeAllRanges();
            sel.addRange(r);
          }

          emitFromDom();
          updateActiveFormats();
        },
        addTableRow: () => handleAddTableRow(),
        deleteTableRow: () => handleDeleteTableRow(),
        addTableColumn: () => handleAddTableColumn(),
        deleteTableColumn: () => handleDeleteTableColumn(),
        deleteActiveTable: () => handleDeleteActiveTable(),
        transformCase: (caseMode) => {
          if (mode === 'codigo') {
            const ta = textareaFallbackRef?.current;
            if (!ta) return false;
            const start = ta.selectionStart;
            const end = ta.selectionEnd;
            if (start === end) return false;
            const selected = ta.value.substring(start, end);
            const transformed = transformTextCase(selected, caseMode);
            const next = ta.value.substring(0, start) + transformed + ta.value.substring(end);
            onChange(next);
            setTimeout(() => {
              ta.focus();
              ta.setSelectionRange(start, start + transformed.length);
            }, 10);
            return true;
          }

          const el = editorRef.current;
          if (!el) return false;
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.anchorNode)) {
            const range = sel.getRangeAt(0);
            const selectedText = range.toString();
            if (!selectedText.trim()) return false;
            const transformed = transformTextCase(selectedText, caseMode);
            document.execCommand('insertText', false, transformed);
            emitFromDom();
            updateActiveFormats();
            return true;
          }

          // Se não há seleção de texto, aplica no parágrafo ativo atual
          const targets = getSelectedParagraphElements();
          if (targets.length === 0) return false;
          const target = targets[0];
          const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
          const nodes: Text[] = [];
          let curr = walker.nextNode();
          while (curr) {
            nodes.push(curr as Text);
            curr = walker.nextNode();
          }
          if (nodes.length === 0) return false;
          const fullText = nodes.map((n) => n.nodeValue || '').join('');
          const converted = transformTextCase(fullText, caseMode);
          let cursor = 0;
          for (const tn of nodes) {
            const len = (tn.nodeValue || '').length;
            tn.nodeValue = converted.slice(cursor, cursor + len);
            cursor += len;
          }
          emitFromDom();
          updateActiveFormats();
          return true;
        },
        selectNextPlaceholder: () => {
          if (mode === 'codigo') {
            const ta = textareaFallbackRef?.current;
            if (!ta) return false;
            const regex = /\[([A-ZÀ-Ú0-9_\-/\s]{3,})\]/g;
            const startAfter = ta.selectionEnd || 0;
            let match: RegExpExecArray | null = null;
            let firstMatch: RegExpExecArray | null = null;
            let m: RegExpExecArray | null;
            while ((m = regex.exec(ta.value)) !== null) {
              if (!firstMatch) firstMatch = m;
              if (m.index >= startAfter) {
                match = m;
                break;
              }
            }
            const chosen = match || firstMatch;
            if (!chosen) return false;
            ta.focus();
            ta.setSelectionRange(chosen.index, chosen.index + chosen[0].length);
            return true;
          }

          const el = editorRef.current;
          if (!el) return false;
          const badges = Array.from(el.querySelectorAll('span[data-redator-campo="1"]')) as HTMLElement[];
          if (badges.length === 0) {
            // Fallback: busca texto literal [CAMPO] em nós de texto
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            let node = walker.nextNode();
            while (node) {
              const txt = node.nodeValue || '';
              const m = txt.match(/\[([A-ZÀ-Ú0-9_\-/\s]{3,})\]/);
              if (m && m.index !== undefined) {
                el.focus();
                const r = document.createRange();
                r.setStart(node, m.index);
                r.setEnd(node, m.index + m[0].length);
                const sel = window.getSelection();
                sel?.removeAllRanges();
                sel?.addRange(r);
                (node.parentElement as HTMLElement | null)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return true;
              }
              node = walker.nextNode();
            }
            return false;
          }

          const sel = window.getSelection();
          let nextIdx = 0;
          if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
            const currentBadge = findAncestorTag(sel.anchorNode, el, ['SPAN']);
            const curIdx = currentBadge ? badges.indexOf(currentBadge) : -1;
            if (curIdx !== -1) {
              nextIdx = (curIdx + 1) % badges.length;
            }
          }
          const targetBadge = badges[nextIdx];
          el.focus();
          const r = document.createRange();
          r.selectNodeContents(targetBadge);
          sel?.removeAllRanges();
          sel?.addRange(r);
          targetBadge.scrollIntoView({ behavior: 'smooth', block: 'center' });
          updateActiveFormats();
          return true;
        },
      }),
      [
        mode,
        value,
        onChange,
        sanitizarTexto,
        recuoPrimeiraLinha,
        recuoSegundaLinha,
        textareaFallbackRef,
        applyTextareaFallback,
        applyTextareaPrefixFallback,
        toggleMarkOrCampo,
        ensureSelectionInsideEditor,
        emitFromDom,
        updateActiveFormats,
        reportActiveParagraph,
        getSelectedParagraphElements,
        syncInvisiblesMirror,
        toggleBlockquote,
        insertHorizontalRule,
        insertNormativePrefix,
        handleAddTableRow,
        handleDeleteTableRow,
        handleAddTableColumn,
        handleDeleteTableColumn,
        handleDeleteActiveTable,
      ]
    );

    const handlePasteVisual = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const pasted = e.clipboardData?.getData('text/plain') || '';
      const limpo = sanitizarTexto(pasted);
      if (!limpo) return;

      // Insere texto limpo preservando quebras de parágrafo sem trazer sujeira HTML externa
      const paragrafos = limpo.split(/\n{2,}/);
      if (paragrafos.length === 1 && !limpo.includes('\n')) {
        document.execCommand('insertText', false, limpo);
      } else {
        const html = paragrafos
          .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
          .join('');
        document.execCommand('insertHTML', false, html);
      }
      emitFromDom();
      updateActiveFormats();
    };

    const handleApplyContextSuggestion = useCallback(
      (suggestion: ContextSuggestion) => {
        if (disabled) return;
        setAssistError(null);

        const formatWithSmartSpace = (beforeText: string, rawInsert: string): string => {
          if (suggestion.replacePrefixLen > 0) return rawInsert;
          if (!beforeText) return rawInsert;
          const lastChar = beforeText.slice(-1);
          const firstChar = rawInsert.slice(0, 1);
          if (
            suggestion.kind === 'ia' &&
            lastChar &&
            !/[\s(\[\n]/.test(lastChar) &&
            firstChar &&
            !/^[\s,.;:!?)\]]/.test(firstChar)
          ) {
            return ` ${rawInsert}`;
          }
          return rawInsert;
        };

        if (mode === 'visual') {
          const range = ensureSelectionInsideEditor();
          const sel = window.getSelection();
          if (range && sel) {
            if (suggestion.replacePrefixLen > 0) {
              if (
                range.startContainer.nodeType === Node.TEXT_NODE &&
                range.startOffset >= suggestion.replacePrefixLen
              ) {
                range.setStart(range.startContainer, range.startOffset - suggestion.replacePrefixLen);
                sel.removeAllRanges();
                sel.addRange(range);
              }
            }
            const textToInsert = formatWithSmartSpace(cursorContext, suggestion.insertText);
            document.execCommand('insertText', false, textToInsert);
            emitFromDom();
            updateActiveFormats();
            setAiSuggestions([]);
            window.setTimeout(refreshCursorContext, 10);
          }
          return;
        }

        const ta = textareaFallbackRef?.current;
        if (ta) {
          const curStart = ta.selectionStart ?? ta.value.length;
          const curEnd = ta.selectionEnd ?? ta.value.length;
          const replaceStart = Math.max(0, curStart - suggestion.replacePrefixLen);
          const beforeText = ta.value.slice(0, replaceStart);
          const textToInsert = formatWithSmartSpace(beforeText, suggestion.insertText);
          const nextText = beforeText + textToInsert + ta.value.slice(curEnd);
          onChange(nextText);
          setAiSuggestions([]);
          const nextPos = replaceStart + textToInsert.length;
          window.setTimeout(() => {
            ta.focus();
            ta.setSelectionRange(nextPos, nextPos);
            refreshCursorContext();
          }, 10);
        } else {
          const textToInsert = formatWithSmartSpace(value, suggestion.insertText);
          onChange(
            value.slice(0, Math.max(0, value.length - suggestion.replacePrefixLen)) + textToInsert
          );
          setAiSuggestions([]);
        }
      },
      [
        disabled,
        mode,
        ensureSelectionInsideEditor,
        cursorContext,
        emitFromDom,
        updateActiveFormats,
        refreshCursorContext,
        textareaFallbackRef,
        onChange,
        value,
      ]
    );

    const handleFetchAiCompletions = useCallback(async () => {
      if (disabled || isLoadingAiSuggest) return;
      setIsLoadingAiSuggest(true);
      setAssistError(null);
      try {
        const res = await fetch('/api/ai/corretor-contexto', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            modo: 'completar',
            texto: value,
            trechoAntesCursor: cursorContext || stripParagraphDirectives(value).slice(-1200),
            tipoDocumento: tipoDocumento || 'Ofício',
            assunto: assunto || '',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          setAssistError(data?.error || 'Não foi possível gerar sugestões contextuais pela IA.');
          return;
        }
        const rawList = Array.isArray(data.sugestoes) ? data.sugestoes : [];
        const mapped: ContextSuggestion[] = rawList.map((item: { texto: string; detalhe?: string }, idx: number) => ({
          id: `ai-sug-${idx}-${item.texto.slice(0, 18)}`,
          label: item.texto,
          insertText: item.texto,
          replacePrefixLen: 0,
          kind: 'ia',
          detail: item.detalhe || 'Sugestão IA',
        }));
        setAiSuggestions(mapped);
        if (mapped.length === 0) {
          setAssistError('Nenhuma continuação contextual sugerida para o trecho atual.');
        }
      } catch {
        setAssistError('Falha de conexão ao consultar sugestões contextuais da IA.');
      } finally {
        setIsLoadingAiSuggest(false);
      }
    }, [disabled, isLoadingAiSuggest, value, cursorContext, tipoDocumento, assunto]);

    const handleRunAiReview = useCallback(async () => {
      if (disabled || isLoadingAiReview) return;
      if (!value.trim()) {
        setAssistError('Digite o texto do documento antes de acionar a revisão por IA.');
        setIsProofreadOpen(true);
        return;
      }
      setIsLoadingAiReview(true);
      setAssistError(null);
      setIsProofreadOpen(true);
      try {
        const res = await fetch('/api/ai/corretor-contexto', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            modo: 'revisar',
            texto: value,
            tipoDocumento: tipoDocumento || 'Ofício',
            assunto: assunto || '',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          setAssistError(data?.error || 'Não foi possível concluir a revisão ortográfica/gramatical pela IA.');
          return;
        }
        const rawCorrecoes = Array.isArray(data.correcoes) ? data.correcoes : [];
        const mapped: WritingIssue[] = rawCorrecoes.map(
          (c: { original: string; sugestao: string; tipo?: string; explicacao?: string }, idx: number) => {
            const tipoMap: WritingIssueKind =
              c.tipo === 'ortografia'
                ? 'ortografia'
                : c.tipo === 'pontuacao'
                  ? 'pontuacao'
                  : c.tipo === 'oficial'
                    ? 'estilo_oficial'
                    : c.tipo === 'gramatica'
                      ? 'gramatica'
                      : 'ia';
            return {
              id: `ai-rev-${idx}-${c.original.toLowerCase()}`,
              tipo: tipoMap,
              original: c.original,
              sugestao: c.sugestao,
              explicacao: c.explicacao || 'Sugestão de ajuste pela revisão contextual de IA.',
              origem: 'ia',
            };
          }
        );
        setAiIssues(mapped);
        setAiReviewRan(true);
        setAiReviewPiiProtected(Boolean(data.piiProtegido));
      } catch {
        setAssistError('Falha de conexão ao executar a revisão por IA.');
      } finally {
        setIsLoadingAiReview(false);
      }
    }, [disabled, isLoadingAiReview, value, tipoDocumento, assunto]);

    const handleApplyIssue = useCallback(
      (issue: WritingIssue) => {
        const updated = applyWritingIssueFix(value, issue);
        if (updated !== value) {
          onChange(updated);
        }
        if (issue.origem === 'ia') {
          setAiIssues((prev) => prev.filter((i) => i.id !== issue.id));
        }
      },
      [value, onChange]
    );

    const handleApplyAllIssues = useCallback(() => {
      if (allIssues.length === 0) return;
      let current = value;
      for (const issue of allIssues) {
        current = applyWritingIssueFix(current, issue);
      }
      if (current !== value) {
        onChange(current);
      }
      setAiIssues([]);
    }, [allIssues, value, onChange]);

    const handleIgnoreIssue = useCallback((issueId: string) => {
      setIgnoredIssueIds((prev) => {
        const next = new Set(prev);
        next.add(issueId);
        return next;
      });
      setAiIssues((prev) => prev.filter((i) => i.id !== issueId));
    }, []);

    const handleKeyDownVisual = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        if (aiSuggestions.length > 0) {
          e.preventDefault();
          setAiSuggestions([]);
          return;
        }
        if (isProofreadOpen) {
          e.preventDefault();
          setIsProofreadOpen(false);
          return;
        }
      }

      if (e.ctrlKey && e.code === 'Space' && assistenteAtivo && !disabled) {
        e.preventDefault();
        handleFetchAiCompletions();
        return;
      }

      if (e.key === 'Tab') {
        const el = editorRef.current;
        const sel = window.getSelection();
        // Dentro de célula de tabela: Tab navega para próxima/anterior célula (como no Word!)
        if (el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
          const cell = findAncestorTag(sel.anchorNode, el, ['TD', 'TH']);
          const table = cell ? findAncestorTag(cell, el, ['TABLE']) : null;
          if (cell && table) {
            e.preventDefault();
            const allCells = Array.from(table.querySelectorAll('th, td')) as HTMLElement[];
            const curIdx = allCells.indexOf(cell);
            const nextIdx = e.shiftKey ? curIdx - 1 : curIdx + 1;
            if (nextIdx >= 0 && nextIdx < allCells.length) {
              const r = document.createRange();
              r.selectNodeContents(allCells[nextIdx]);
              sel.removeAllRanges();
              sel.addRange(r);
            } else if (!e.shiftKey) {
              // Tab na última célula adiciona automaticamente uma nova linha à tabela!
              const tbody = table.querySelector('tbody') || table;
              const lastRow = tbody.querySelector('tr:last-child');
              const cols = lastRow ? lastRow.children.length : 2;
              const newTr = document.createElement('tr');
              for (let c = 0; c < cols; c++) {
                const td = document.createElement('td');
                td.innerHTML = '<br>';
                newTr.appendChild(td);
              }
              tbody.appendChild(newTr);
              const firstNewTd = newTr.querySelector('td');
              if (firstNewTd) {
                const r = document.createRange();
                r.setStart(firstNewTd, 0);
                r.collapse(true);
                sel.removeAllRanges();
                sel.addRange(r);
              }
              emitFromDom();
            }
            return;
          }
        }

        e.preventDefault();
        if (escopoParagrafo === 'paragrafo') {
          const targets = getSelectedParagraphElements();
          for (const target of targets) {
            const current = readOverrideFromElement(target);
            const curTab = current.tab || 0;
            const nextTab = e.shiftKey ? Math.max(0, curTab - 1) : Math.min(6, curTab + 1);
            const next: ParagraphOverride = { ...current };
            if (nextTab > 0) next.tab = nextTab;
            else delete next.tab;
            applyOverrideToElement(target, next, recuoPrimeiraLinha, recuoSegundaLinha);
          }
          emitFromDom();
          reportActiveParagraph();
        } else {
          onTabular(e.shiftKey ? 'diminuir' : 'aumentar');
        }
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'b') {
          e.preventDefault();
          document.execCommand('bold', false);
          emitFromDom();
          updateActiveFormats();
        } else if (k === 'i') {
          e.preventDefault();
          document.execCommand('italic', false);
          emitFromDom();
          updateActiveFormats();
        } else if (k === 'u') {
          e.preventDefault();
          document.execCommand('underline', false);
          emitFromDom();
          updateActiveFormats();
        } else if (k === 'h' && onOpenFindReplace) {
          e.preventDefault();
          onOpenFindReplace();
        }
      }
    };

    // Cálculos exatos de recuo de 1ª e 2ª linha e margem visual proporcional no editor
    const recuo1 = Number.isFinite(recuoPrimeiraLinha) ? Math.max(0, recuoPrimeiraLinha) : 0;
    const recuo2 = Number.isFinite(recuoSegundaLinha) ? Math.max(0, recuoSegundaLinha) : 0;
    const lineHeightVal = Number.isFinite(espacamentoLinhas) ? espacamentoLinhas : 1.5;
    const diffIndentCm = (recuo1 - recuo2).toFixed(2);
    const padLeftCm = recuo2.toFixed(2);

    // Converte margens A4 (cm) em padding horizontal perceptível sem espremer telas menores
    const visualPadLeftPx = Math.round(Math.min(48, Math.max(12, margemEsquerda * 9)));
    const visualPadRightPx = Math.round(Math.min(44, Math.max(12, margemDireita * 9)));

    const editorStyle: React.CSSProperties & Record<string, string | number> = {
      fontFamily: getFontFamilyCss(fonte),
      fontSize: tamanhoFonte,
      textAlign: alinhamento,
      paddingLeft: `${visualPadLeftPx}px`,
      paddingRight: `${visualPadRightPx}px`,
      '--redator-indent-1': recuo2 > 0 ? `${diffIndentCm}cm` : recuo1 > 0 ? `${recuo1.toFixed(2)}cm` : '0cm',
      '--redator-indent-2': recuo2 > 0 ? `${padLeftCm}cm` : '0cm',
      '--redator-line-height': String(lineHeightVal),
    };

    const isVazio = !value.trim();
    const wsStats = showNonPrintingChars ? countWhitespaceStats(value) : null;
    const metrics = showMetrics
      ? computeDocumentMetrics(value, {
          fontSizePt: parsePtNumber(tamanhoFonte),
          lineHeight: lineHeightVal,
          margemEsq: margemEsquerda,
          margemDir: margemDireita,
        })
      : null;

    const heightClasses = expanded
      ? 'min-h-[420px] max-h-[70vh]'
      : 'min-h-[220px] max-h-[460px]';

    return (
      <div className="border border-slate-300 dark:border-slate-700 border-t-0 rounded-b-xl bg-white dark:bg-slate-800 shadow-sm overflow-hidden transition-colors">
        {/* Barra Contextual de Edição de Tabela (aparece automaticamente ao clicar em qualquer célula) */}
        {mode === 'visual' && activeTableInfo && !disabled && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-emerald-50/90 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-900/70 text-[11px]">
            <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-semibold">
              <TableIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Tabela ativa</span>
              <span className="text-[10px] font-normal text-emerald-700 dark:text-emerald-300 tabular-nums">
                Linha {activeTableInfo.rowIndex}/{activeTableInfo.totalRows} · Coluna {activeTableInfo.colIndex}/{activeTableInfo.totalCols}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleAddTableRow}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold text-[10px] transition-colors cursor-pointer whitespace-nowrap"
                title="Inserir nova linha abaixo da linha atual"
              >
                <Plus className="w-3 h-3" />
                <span>Linha</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDeleteTableRow}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 font-semibold text-[10px] transition-colors cursor-pointer whitespace-nowrap"
                title="Excluir a linha onde o cursor está posicionado"
              >
                <Minus className="w-3 h-3" />
                <span>Excluir Linha</span>
              </button>
              <span className="w-px h-3.5 bg-emerald-200 dark:bg-emerald-800 mx-0.5" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleAddTableColumn}
                disabled={activeTableInfo.totalCols >= 8}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold text-[10px] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                title="Inserir nova coluna à direita (até 8 colunas)"
              >
                <Plus className="w-3 h-3" />
                <span>Coluna</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDeleteTableColumn}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 font-semibold text-[10px] transition-colors cursor-pointer whitespace-nowrap"
                title="Excluir a coluna onde o cursor está posicionado"
              >
                <Minus className="w-3 h-3" />
                <span>Excluir Coluna</span>
              </button>
              <span className="w-px h-3.5 bg-emerald-200 dark:bg-emerald-800 mx-0.5" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDeleteActiveTable}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/70 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold text-[10px] transition-colors cursor-pointer whitespace-nowrap"
                title="Excluir toda a tabela ativa"
              >
                <Trash2 className="w-3 h-3" />
                <span>Excluir Tabela</span>
              </button>
            </div>
          </div>
        )}
        {mode === 'visual' ? (
          <div className="relative">
            {isVazio && (
              <div
                aria-hidden="true"
                style={{
                  fontFamily: getFontFamilyCss(fonte),
                  fontSize: tamanhoFonte,
                  lineHeight: lineHeightVal,
                  paddingLeft: `${visualPadLeftPx}px`,
                  paddingRight: `${visualPadRightPx}px`,
                }}
                className="pointer-events-none select-none absolute inset-x-0 top-3.5 text-slate-400 dark:text-slate-500"
              >
                {placeholder}
              </div>
            )}
            <div
              ref={editorRef}
              contentEditable={!disabled}
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label="Texto do Documento (Redação Oficial)"
              spellCheck
              onInput={() => {
                emitFromDom();
                updateActiveFormats();
              }}
              onScroll={(e) => {
                if (mirrorRef.current) {
                  mirrorRef.current.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              onFocus={() => {
                try {
                  document.execCommand('defaultParagraphSeparator', false, 'p');
                } catch {}
                updateActiveFormats();
              }}
              onBlur={() => {
                emitFromDom();
              }}
              onKeyUp={updateActiveFormats}
              onMouseUp={updateActiveFormats}
              onKeyDown={handleKeyDownVisual}
              onPaste={handlePasteVisual}
              style={editorStyle}
              className={`sgep-rich-editor ${heightClasses} overflow-y-auto py-3.5 text-slate-900 dark:text-slate-100 focus:outline-hidden transition-all ${
                disabled ? 'opacity-40 pointer-events-none' : ''
              }`}
            />
            {showNonPrintingChars && (
              <div
                ref={mirrorRef}
                aria-hidden="true"
                style={editorStyle}
                className="sgep-rich-editor sgep-invisibles-mirror absolute top-0 left-0 bottom-0 py-3.5 z-10"
              />
            )}
          </div>
        ) : (
          <textarea
            ref={textareaFallbackRef}
            rows={expanded ? 18 : 9}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData?.getData('text/plain');
              if (pasted !== undefined) {
                e.preventDefault();
                const ta = e.currentTarget;
                const start = ta.selectionStart;
                const end = ta.selectionEnd;
                const limpo = sanitizarTexto(pasted);
                const novoTexto = ta.value.substring(0, start) + limpo + ta.value.substring(end);
                onChange(novoTexto);
                setTimeout(() => {
                  ta.focus();
                  const pos = start + limpo.length;
                  ta.setSelectionRange(pos, pos);
                }, 10);
              }
            }}
            onKeyUp={refreshCursorContext}
            onClick={refreshCursorContext}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (aiSuggestions.length > 0) {
                  e.preventDefault();
                  setAiSuggestions([]);
                  return;
                }
                if (isProofreadOpen) {
                  e.preventDefault();
                  setIsProofreadOpen(false);
                  return;
                }
              }
              if (e.ctrlKey && e.code === 'Space' && assistenteAtivo && !disabled) {
                e.preventDefault();
                handleFetchAiCompletions();
                return;
              }
              if (e.key === 'Tab') {
                e.preventDefault();
                onTabular(e.shiftKey ? 'diminuir' : 'aumentar');
              } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h' && onOpenFindReplace) {
                e.preventDefault();
                onOpenFindReplace();
              }
            }}
            style={{
              tabSize: 4,
              MozTabSize: 4,
              lineHeight: lineHeightVal,
            }}
            className={`w-full px-3.5 py-3 bg-white dark:bg-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-hidden transition-opacity ${
              disabled ? 'opacity-40 pointer-events-none' : ''
            }`}
            placeholder={placeholder}
          />
        )}

        {/* Legenda de Caracteres Não Imprimíveis (quando ativo) */}
        {showNonPrintingChars && wsStats && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 bg-sky-50/90 dark:bg-sky-950/50 border-t border-sky-200 dark:border-sky-800/80 text-[10px] text-sky-900 dark:text-sky-200">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="font-bold">Marcas de Formatação Visíveis:</span>
              <span>
                <strong className="text-blue-600 dark:text-blue-400">¶</strong> {wsStats.paragrafos} parágrafo(s)
              </span>
              <span>
                <strong className="text-blue-600 dark:text-blue-400">·</strong> espaços
              </span>
              <span>
                <strong className="text-sky-600 dark:text-sky-400">↵</strong> {wsStats.quebrasLinha} quebra(s)
              </span>
              <span>
                <strong className="text-indigo-600 dark:text-indigo-400">→ / ⇥</strong> recuos/tabs
              </span>
              {wsStats.espacosDuplos > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-bold">
                  ·· {wsStats.espacosDuplos} espaço(s) duplo(s)
                </span>
              )}
            </div>
            {wsStats.espacosDuplos > 0 && (
              <button
                type="button"
                onClick={() => {
                  const limpo = value.replace(/[ ]{2,}/g, ' ');
                  if (limpo !== value) onChange(limpo);
                }}
                className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] cursor-pointer transition-colors"
              >
                Remover espaços duplos
              </button>
            )}
          </div>
        )}

        {/* Faixa de Sugestões Contextuais & Corretor de Redação Oficial */}
        {assistenteAtivo && !disabled && (
          <div className="border-t border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/50">
            <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-1.5">
              {/* Sugestões de Palavras e Continuações por Contexto */}
              <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 mr-0.5 shrink-0"
                  title="Clique em uma sugestão para completar no cursor ou pressione Ctrl+Espaço para continuações por IA"
                >
                  <Sparkles className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
                  <span className="hidden sm:inline">Completar:</span>
                </span>

                {displayedSuggestions.length > 0 ? (
                  displayedSuggestions.map((sug) => (
                    <button
                      key={sug.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleApplyContextSuggestion(sug)}
                      className={`inline-flex items-center gap-1 max-w-[260px] truncate px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                        sug.kind === 'ia'
                          ? 'bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 dark:hover:bg-purple-900/60 border-purple-200 dark:border-purple-800 text-purple-900 dark:text-purple-100'
                          : sug.kind === 'expressao'
                            ? 'bg-indigo-50/90 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-100'
                            : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-300/80 dark:border-slate-600 text-slate-800 dark:text-slate-100'
                      }`}
                      title={
                        sug.detail
                          ? `${sug.detail}: clique para inserir "${sug.insertText.trim()}"`
                          : `Clique para completar com "${sug.insertText.trim()}"`
                      }
                    >
                      {sug.kind === 'ia' && <Sparkles className="w-2.5 h-2.5 text-purple-600 dark:text-purple-300 shrink-0" />}
                      <span className="truncate">{sug.label}</span>
                    </button>
                  ))
                ) : (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 italic">
                    Continue digitando ou pressione <kbd className="px-1 py-0.2 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[9px] not-italic border border-slate-300/80 dark:border-slate-700">Ctrl+Espaço</kbd> para completar
                  </span>
                )}

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleFetchAiCompletions}
                  disabled={isLoadingAiSuggest}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-600/10 hover:bg-purple-600/20 dark:bg-purple-500/20 dark:hover:bg-purple-500/30 border border-purple-300/80 dark:border-purple-700 text-purple-800 dark:text-purple-200 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  title="Gerar continuações contextuais com IA para a frase atual (Atalho: Ctrl+Espaço)"
                >
                  {isLoadingAiSuggest ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  <span>IA Completar</span>
                </button>
              </div>

              {/* Controles do Corretor Ortográfico & Revisão IA */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setIsProofreadOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                    allIssues.length > 0
                      ? 'bg-amber-100/90 dark:bg-amber-950/60 hover:bg-amber-200/80 dark:hover:bg-amber-900/70 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  }`}
                  title={
                    allIssues.length > 0
                      ? `Abrir painel do corretor (${allIssues.length} sugestão/ões encontrada(s))`
                      : 'Nenhum erro local detectado — clique para abrir o painel do corretor'
                  }
                >
                  {allIssues.length > 0 ? (
                    <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>
                    {allIssues.length > 0
                      ? `${allIssues.length} ${allIssues.length === 1 ? 'ajuste' : 'ajustes'}`
                      : 'Sem erros'}
                  </span>
                </button>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleRunAiReview}
                  disabled={isLoadingAiReview || !value.trim()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-45"
                  title="Executar revisão profunda de gramática, crase, concordância e redação oficial com IA (LGPD)"
                >
                  {isLoadingAiReview ? (
                    <Loader2 className="w-3 h-3 animate-spin text-indigo-600 dark:text-indigo-400" />
                  ) : (
                    <SpellCheck className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                  )}
                  <span className="hidden sm:inline">Revisar IA</span>
                </button>
              </div>
            </div>

            {/* Erro discreto fora do painel caso ocorra em IA Completar */}
            {assistError && !isProofreadOpen && (
              <div className="flex items-center justify-between gap-2 px-3 py-1 bg-rose-50 dark:bg-rose-950/50 border-t border-rose-200 dark:border-rose-900/70 text-[10px] text-rose-800 dark:text-rose-200">
                <span className="truncate">{assistError}</span>
                <button
                  type="button"
                  onClick={() => setAssistError(null)}
                  className="p-0.5 rounded hover:bg-rose-200/60 dark:hover:bg-rose-900/60 cursor-pointer shrink-0"
                  aria-label="Fechar aviso"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Painel Expansível do Corretor Ortográfico e de Redação Oficial */}
            {isProofreadOpen && (
              <div className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/95 px-3 py-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    <SpellCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Corretor Ortográfico e de Redação Oficial</span>
                    {aiReviewRan && (
                      <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-800 text-[9px] font-semibold">
                        Revisão IA ativa{aiReviewPiiProtected ? ' · LGPD' : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {allIssues.length > 1 && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={handleApplyAllIssues}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition-colors cursor-pointer"
                        title="Aplicar todas as correções listadas de uma vez"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>Aplicar todas ({allIssues.length})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={handleRunAiReview}
                      disabled={isLoadingAiReview || !value.trim()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-45"
                    >
                      {isLoadingAiReview ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>{isLoadingAiReview ? 'Revisando...' : 'Revisar com IA'}</span>
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setIsProofreadOpen(false)}
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-pointer"
                      aria-label="Fechar painel do corretor"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {assistError && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-800 dark:text-rose-200">
                    <span>{assistError}</span>
                    <button
                      type="button"
                      onClick={() => setAssistError(null)}
                      className="p-0.5 rounded hover:bg-rose-200/60 dark:hover:bg-rose-900/60 cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {allIssues.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/70 text-[11px] text-emerald-900 dark:text-emerald-200">
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        {aiReviewRan
                          ? 'Texto revisado: nenhum erro ortográfico, gramatical ou de redação oficial encontrado.'
                          : 'Nenhum erro local detectado. Acione "Revisar com IA" para análise contextual de crase e concordância.'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/70 border border-slate-200 dark:border-slate-700 rounded-md">
                    {allIssues.map((issue) => {
                      const meta = ISSUE_KIND_META[issue.tipo] || ISSUE_KIND_META.ortografia;
                      return (
                        <div
                          key={issue.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span
                                className={`px-1.5 py-0.2 rounded border text-[9px] font-bold uppercase tracking-tight ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                              {issue.origem === 'ia' && issue.tipo !== 'ia' && (
                                <span className="px-1 py-0.2 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 text-[9px] font-bold">
                                  IA
                                </span>
                              )}
                              <span className="line-through text-rose-700 dark:text-rose-300 font-mono text-[11px]">
                                {issue.original}
                              </span>
                              <span className="text-slate-400">→</span>
                              <span className="font-semibold text-emerald-700 dark:text-emerald-300 font-mono text-[11px]">
                                {issue.sugestao}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                              {issue.explicacao}
                            </p>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleApplyIssue(issue)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition-colors cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Corrigir</span>
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleIgnoreIssue(issue.id)}
                              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 text-[10px] font-semibold transition-colors cursor-pointer"
                            >
                              Ignorar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Barra de Status da Edição em Tempo Real, Métricas A4 & Alternador Visual/Código */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-700/80 text-[10px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold text-slate-700 dark:text-slate-300">{fonte}</span>
            <span>•</span>
            <span>{tamanhoFonte}</span>
            <span>•</span>
            <span>Entrelinhas: <strong className="text-slate-700 dark:text-slate-200">{String(lineHeightVal).replace('.', ',')}</strong></span>
            <span>•</span>
            <span>{getAlinhamentoLabel(alinhamento)}</span>
            <span>•</span>
            <span>
              1ª linha: <strong className="text-slate-700 dark:text-slate-200">{recuo1.toFixed(2).replace('.', ',')} cm</strong>
            </span>
            {recuo2 > 0 && (
              <>
                <span>•</span>
                <span>
                  2ª linha: <strong className="text-slate-700 dark:text-slate-200">{recuo2.toFixed(2).replace('.', ',')} cm</strong>
                </span>
              </>
            )}
            {mode === 'visual' && activeParagraphState && (
              <>
                <span>•</span>
                <span className={activeParagraphState.hasCustom ? 'text-indigo-700 dark:text-indigo-300 font-bold' : ''}>
                  Parág. {activeParagraphState.index}/{activeParagraphState.total}
                  {activeParagraphState.hasCustom ? ' ★' : ''}
                </span>
              </>
            )}
            {metrics && (
              <>
                <span>•</span>
                <span title={`${metrics.caracteres} caracteres • Leitura estimada: ~${metrics.tempoLeituraMin} min`}>
                  <strong className="text-slate-700 dark:text-slate-200">{metrics.palavras}</strong> pal. •{' '}
                  <strong className="text-slate-700 dark:text-slate-200">~{metrics.paginasEstimadas}</strong> pág. A4
                </span>
                {metrics.camposPendentes.length > 0 && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (ref && typeof ref !== 'function' && ref.current) {
                        ref.current.selectNextPlaceholder();
                      }
                    }}
                    className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 hover:bg-amber-200 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-bold text-[10px] cursor-pointer transition-colors"
                    title="Clique para saltar e selecionar o próximo [CAMPO] pendente de preenchimento"
                  >
                    {metrics.camposPendentes.length} [CAMPO] • Ir ao próximo →
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setAssistenteAtivo((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold transition-all cursor-pointer ${
                assistenteAtivo
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 font-bold'
                  : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-300/70 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
              title={
                assistenteAtivo
                  ? 'Ocultar corretor ortográfico e sugestões de contexto'
                  : 'Ativar corretor ortográfico e sugestões de contexto'
              }
            >
              <SpellCheck className="w-3 h-3" />
              <span className="hidden sm:inline">Corretor</span>
            </button>

            {onToggleExpanded && (
              <button
                type="button"
                onClick={onToggleExpanded}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold transition-all cursor-pointer ${
                  expanded
                    ? 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700 font-bold'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300/70 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title={expanded ? 'Restaurar altura padrão do editor' : 'Expandir área do editor (Modo Foco para textos longos)'}
              >
                {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                <span className="hidden sm:inline">{expanded ? 'Reduzir' : 'Expandir'}</span>
              </button>
            )}

            <div className="inline-flex items-center bg-slate-200/80 dark:bg-slate-800 p-0.5 rounded-md border border-slate-300/60 dark:border-slate-700">
              <button
                type="button"
                onClick={() => onModeChange('visual')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer ${
                  mode === 'visual'
                    ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-2xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
                title="Exibe negrito, itálico, fonte, recuos, tabelas e margens em tempo real sem códigos"
              >
                <Eye className="w-3 h-3" />
                <span>Visual (Tempo Real)</span>
              </button>
              <button
                type="button"
                onClick={() => onModeChange('codigo')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer ${
                  mode === 'codigo'
                    ? 'bg-white dark:bg-slate-700 text-indigo-700 dark:text-indigo-300 shadow-2xs font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
                title="Alternar para edição de texto puro com marcações"
              >
                <Code2 className="w-3 h-3" />
                <span>Código</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

RedatorRichEditor.displayName = 'RedatorRichEditor';
