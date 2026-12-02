import type { RedatorTipoDocumento } from '../documentTypes';
import {
  computeParagraphIndentGeometry,
  parseParagraphDirective,
  ParagraphOverride,
} from './paragraphFormatting';
import { isMarkdownTableLine, renderTableBlockHtml } from './editorTools';

export interface SeiDocumentTypeMapping {
  serieSei: string;
  modoRecomendado: 'INTERNO' | 'EXTERNO';
  orientacao: string;
}

export interface SeiApiStatusResponse {
  success: boolean;
  faseAtual: 'FASE_1_ASSISTIDO' | 'FASE_2_API_CONECTADA';
  apiConfigurada: boolean;
  siglaSistema?: string | null;
  unidadePadrao?: string | null;
  mensagem: string;
}

export interface SeiEnviarMinutaRequest {
  protocoloProcedimento: string;
  tipoDocumento: string;
  serieSei: string;
  assunto: string;
  destinatario?: string;
  htmlLimpo: string;
  textoPlano?: string;
  idUnidade?: string;
}

export interface SeiEnviarMinutaResponse {
  success: boolean;
  code?: string;
  protocoloDocumento?: string;
  linkAcesso?: string;
  fase?: string;
  error?: string;
  mensagem?: string;
}

export const SEI_PROCESSO_REGEX = /^SEI-\d{6}\/\d{6}\/\d{4}$/i;
const SEI_EMBEDDED_REGEX = /SEI-\d{6}\/\d{6}\/\d{4}/i;

/**
 * Formata automaticamente a entrada do usuário para o padrão oficial do SEI-RJ:
 * SEI-XXXXXX/XXXXXX/AAAA
 */
export function formatProcessoSeiInput(raw: string): string {
  const trimmed = String(raw || '').trim().toUpperCase();
  if (!trimmed) return '';

  // Se já estiver no formato exato SEI-XXXXXX/XXXXXX/AAAA
  if (SEI_PROCESSO_REGEX.test(trimmed)) {
    return trimmed;
  }

  // Extrai apenas dígitos se o usuário colou números ou SEI parcial
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 0) {
    return trimmed.startsWith('SEI') ? 'SEI-' : '';
  }

  const p1 = digits.slice(0, 6);
  const p2 = digits.slice(6, 12);
  const p3 = digits.slice(12, 16);

  if (digits.length <= 6) {
    return `SEI-${p1}`;
  }
  if (digits.length <= 12) {
    return `SEI-${p1}/${p2}`;
  }
  return `SEI-${p1}/${p2}/${p3}`;
}

export function isValidProcessoSei(val?: string | null): boolean {
  if (!val) return false;
  return SEI_PROCESSO_REGEX.test(String(val).trim());
}

/**
 * Extrai um número de processo SEI-RJ (SEI-XXXXXX/XXXXXX/AAAA) embutido em assunto, referência ou texto.
 */
export function extractProcessoSeiFromText(text?: string | null): string {
  if (!text) return '';
  const match = String(text).match(SEI_EMBEDDED_REGEX);
  return match ? match[0].toUpperCase() : '';
}

/**
 * Mapeamento de Tipos Documentais do Docs PMRC para Tipos/Séries oficiais do SEI-RJ.
 */
export function getSeiDocumentMapping(tipo: RedatorTipoDocumento | string): SeiDocumentTypeMapping {
  const code = String(tipo || 'MEMORANDO').toUpperCase();
  const map: Record<string, SeiDocumentTypeMapping> = {
    MEMORANDO: {
      serieSei: 'Memorando',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Memorando" no SEI-RJ e cole o HTML limpo (Ctrl+V). O SEI gera cabeçalho, número e assinatura.',
    },
    OFICIO: {
      serieSei: 'Ofício',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Ofício" no SEI-RJ e cole o HTML limpo. Para envio externo em papel timbrado, use PDF A4.',
    },
    DESPACHO: {
      serieSei: 'Despacho',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Despacho" no SEI-RJ e cole direto no editor para tramitação imediata.',
    },
    CIRCULAR: {
      serieSei: 'Ofício Circular / Memorando Circular',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Circular" no SEI-RJ e utilize o Bloco de Assinatura ou envio múltiplo de unidades.',
    },
    PARECER: {
      serieSei: 'Parecer Jurídico',
      modoRecomendado: 'INTERNO',
      orientacao: 'Ideal como Documento Interno "Parecer" no SEI-RJ (preserva Ementa, seções romanas e citações recuadas).',
    },
    NOTA_TECNICA: {
      serieSei: 'Nota Técnica / Cota',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Nota Técnica" no SEI-RJ e cole o conteúdo estruturado.',
    },
    PORTARIA: {
      serieSei: 'Portaria',
      modoRecomendado: 'INTERNO',
      orientacao: 'Pode ser incluída como Documento Interno "Portaria" no SEI-RJ ou anexada como Documento Externo (PDF) após publicação.',
    },
    DECRETO: {
      serieSei: 'Decreto (Minuta / Publicação)',
      modoRecomendado: 'EXTERNO',
      orientacao: 'Para minuta em análise, cole no Editor Interno do SEI; após assinatura do Prefeito, anexe o PDF pesquisável como Documento Externo.',
    },
    PROJETO_LEI: {
      serieSei: 'Projeto de Lei / Mensagem',
      modoRecomendado: 'INTERNO',
      orientacao: 'Cole a minuta articulada e a Mensagem como Documento Interno no processo legislativo do SEI-RJ.',
    },
    RESOLUCAO: {
      serieSei: 'Resolução / Instrução Normativa',
      modoRecomendado: 'INTERNO',
      orientacao: 'Cole o texto articulado no Editor Interno do SEI-RJ para validação e assinatura eletrônica.',
    },
    DECISAO: {
      serieSei: 'Decisão Administrativa',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Decisão" no SEI-RJ e assine eletronicamente nos autos.',
    },
    RECOMENDACAO: {
      serieSei: 'Recomendação',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Recomendação" no SEI-RJ (CGM/PGM).',
    },
    NOTIFICACAO: {
      serieSei: 'Notificação',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Notificação" no SEI-RJ ou gere PDF timbrado para ciência externa.',
    },
    CONTRATO: {
      serieSei: 'Minuta de Contrato / Termo Aditivo',
      modoRecomendado: 'INTERNO',
      orientacao: 'Cole as cláusulas no Editor Interno do SEI-RJ para análise jurídica (PGM) e assinatura eletrônica.',
    },
    ATA: {
      serieSei: 'Ata',
      modoRecomendado: 'INTERNO',
      orientacao: 'Cole no Editor Interno "Ata" do SEI-RJ; todos os membros da comissão podem assinar via Bloco de Assinatura.',
    },
    RELATORIO: {
      serieSei: 'Relatório Técnico / Circunstanciado',
      modoRecomendado: 'INTERNO',
      orientacao: 'Cole como Documento Interno "Relatório" no SEI-RJ ou anexe em PDF pesquisável se contiver anexos gráficos.',
    },
    CERTIDAO: {
      serieSei: 'Certidão',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Certidão" no SEI-RJ para emissão com código verificador nativo do SEI.',
    },
    DECLARACAO: {
      serieSei: 'Declaração',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Declaração" no SEI-RJ.',
    },
    EDITAL: {
      serieSei: 'Edital / Termo de Referência',
      modoRecomendado: 'EXTERNO',
      orientacao: 'Anexe o PDF pesquisável como Documento Externo ou cole a minuta no Editor Interno para aprovação da PGM.',
    },
    TERMO: {
      serieSei: 'Termo (TAC / CAC / Posse / Referência)',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno "Termo" no SEI-RJ para colheita de assinaturas eletrônicas múltiplas.',
    },
    ATO: {
      serieSei: 'Ato Administrativo / PAD',
      modoRecomendado: 'INTERNO',
      orientacao: 'Crie como Documento Interno no processo restrito/sigiloso do SEI-RJ e assine com os membros da comissão.',
    },
    PETICAO: {
      serieSei: 'Peça Judicial (Anexo de Processo)',
      modoRecomendado: 'EXTERNO',
      orientacao: 'Para peticionamento no TJRJ/PJe, exporte em PDF A4 timbrado; no SEI-RJ, anexe como Documento Externo.',
    },
    EMAIL: {
      serieSei: 'Correspondência Eletrônica (E-mail)',
      modoRecomendado: 'INTERNO',
      orientacao: 'Use o recurso "Enviar Correspondência Eletrônica" dentro do próprio processo no SEI-RJ.',
    },
  };

  return (
    map[code] || {
      serieSei: 'Documento Administrativo',
      modoRecomendado: 'INTERNO',
      orientacao: 'Cole o HTML limpo no Editor Interno do SEI-RJ ou anexe o PDF pesquisável como Documento Externo.',
    }
  );
}

export interface BuildSeiHtmlParams {
  tipoDocumento: RedatorTipoDocumento | string;
  assunto?: string;
  destinatario?: string;
  referenciaDoc?: string;
  processoSei?: string;
  texto: string;
  vocativo?: string;
  fecho?: string;
  incluirAssunto?: boolean;
  incluirFecho?: boolean;
  recuoPrimeiraLinhaCm?: number;
  recuoSegundaLinhaCm?: number;
  espacamentoLinhas?: number;
}

function escapeHtmlBasic(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function applyInlineFormattingForSei(raw: string): string {
  let s = escapeHtmlBasic(raw);

  // Restaura tags simples de formatação já usadas no editor
  s = s
    .replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, '<u>$1</u>')
    .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/gi, '<strong>$1</strong>')
    .replace(/&lt;strong&gt;([\s\S]*?)&lt;\/strong&gt;/gi, '<strong>$1</strong>')
    .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/gi, '<em>$1</em>')
    .replace(/&lt;em&gt;([\s\S]*?)&lt;\/em&gt;/gi, '<em>$1</em>')
    .replace(/&lt;(?:s|del)&gt;([\s\S]*?)&lt;\/(?:s|del)&gt;/gi, '<s>$1</s>')
    .replace(/&lt;sup&gt;([\s\S]*?)&lt;\/sup&gt;/gi, '<sup>$1</sup>')
    .replace(/&lt;sub&gt;([\s\S]*?)&lt;\/sub&gt;/gi, '<sub>$1</sub>');

  // Markdown-lite do Redator Oficial
  s = s.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');
  s = s.replace(/__(.*?)__/g, '<u>$1</u>');
  s = s.replace(/~~(.*?)~~/g, '<s>$1</s>');
  s = s.replace(/==(.*?)==/g, '$1');

  return s;
}

/**
 * Converte o conteúdo do Redator Oficial em HTML limpo compatível com o CKEditor nativo do SEI-RJ:
 * - Sem brasão, sem cabeçalho timbrado duplicado, sem bloco de assinatura (o SEI insere automaticamente).
 * - Sem estilos mso-* do Word nem classes utilitárias Tailwind que quebram o editor do SEI.
 * - Preserva parágrafos justificados com recuo, negrito, itálico, sublinhado, listas e citações recuadas.
 */
export function buildSeiCleanHtml(params: BuildSeiHtmlParams): {
  html: string;
  plainText: string;
} {
  const {
    tipoDocumento,
    assunto = '',
    destinatario = '',
    referenciaDoc = '',
    processoSei = '',
    texto = '',
    vocativo = '',
    fecho = '',
    incluirAssunto = true,
    incluirFecho = true,
    recuoPrimeiraLinhaCm = 1.5,
    recuoSegundaLinhaCm = 0,
    espacamentoLinhas = 1.5,
  } = params;

  const tipoUpper = String(tipoDocumento || 'MEMORANDO').toUpperCase();
  const baseI1 = Number.isFinite(recuoPrimeiraLinhaCm) ? Math.max(0, recuoPrimeiraLinhaCm) : 1.5;
  const baseI2 = Number.isFinite(recuoSegundaLinhaCm) ? Math.max(0, recuoSegundaLinhaCm) : 0;
  const baseLh = Number.isFinite(espacamentoLinhas) ? espacamentoLinhas : 1.5;
  const indentVal = `${baseI1.toFixed(2)}cm`;

  const blocosHtml: string[] = [];
  const blocosTexto: string[] = [];

  // Metadados enxutos opcionais (apenas se relevantes para o corpo no Editor do SEI)
  if (incluirAssunto) {
    if (destinatario.trim() && ['MEMORANDO', 'OFICIO', 'DESPACHO', 'CIRCULAR', 'NOTIFICACAO'].includes(tipoUpper)) {
      const destLine = destinatario.trim();
      blocosHtml.push(
        `<p style="text-align:left; margin:0 0 8pt 0;"><strong>Ao(À):</strong> ${escapeHtmlBasic(destLine)}</p>`
      );
      blocosTexto.push(`Ao(À): ${destLine}`);
    }
    if (processoSei.trim()) {
      blocosHtml.push(
        `<p style="text-align:left; margin:0 0 8pt 0;"><strong>Processo SEI-RJ:</strong> ${escapeHtmlBasic(processoSei.trim())}</p>`
      );
      blocosTexto.push(`Processo SEI-RJ: ${processoSei.trim()}`);
    }
    if (referenciaDoc.trim()) {
      blocosHtml.push(
        `<p style="text-align:left; margin:0 0 8pt 0;"><strong>Referência:</strong> ${escapeHtmlBasic(referenciaDoc.trim())}</p>`
      );
      blocosTexto.push(`Referência: ${referenciaDoc.trim()}`);
    }
    if (assunto.trim()) {
      const label = ['DECRETO', 'PORTARIA', 'PROJETO_LEI', 'RESOLUCAO', 'PARECER'].includes(tipoUpper)
        ? 'Ementa'
        : 'Assunto';
      blocosHtml.push(
        `<p style="text-align:justify; margin:0 0 12pt 0;"><strong>${label}:</strong> ${escapeHtmlBasic(assunto.trim())}</p>`
      );
      blocosTexto.push(`${label}: ${assunto.trim()}`);
    }
  }

  // Chamamento inicial (Vocativo) opcional
  if (vocativo.trim()) {
    blocosHtml.push(
      `<p style="text-align:left; text-indent:0; margin:0 0 10pt 0;"><strong>${escapeHtmlBasic(vocativo.trim())}</strong></p>`
    );
    blocosTexto.push(vocativo.trim());
  }

  // Corpo limpo do documento
  const cleanedRaw = String(texto || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ');

  const linhas = cleanedRaw.split('\n');
  let paragrafoAtual: string[] = [];
  let paragrafoOverrideAtual: ParagraphOverride | undefined = undefined;
  let emUL = false;
  let emOL = false;

  const fecharParagrafo = () => {
    if (paragrafoAtual.length === 0) return;
    const joinedHtml = paragrafoAtual.map(l => applyInlineFormattingForSei(l)).join('<br />');
    const joinedPlain = paragrafoAtual
      .map(l =>
        l
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/__(.*?)__/g, '$1')
          .replace(/~~(.*?)~~/g, '$1')
          .replace(/==(.*?)==/g, '$1')
      )
      .join('\n');
    const geom = computeParagraphIndentGeometry(baseI1, baseI2, paragrafoOverrideAtual);
    const alignCss = paragrafoOverrideAtual?.al || 'justify';
    const lhCss = paragrafoOverrideAtual?.lh || baseLh;
    const padCss = geom.effectiveI2 > 0 ? ` padding-left:${geom.cssPaddingLeft};` : '';
    blocosHtml.push(
      `<p class="Texto_Justificado_Recuo_Primeira_Linha" style="text-align:${alignCss}; text-indent:${geom.cssTextIndent};${padCss} margin:6pt 0; line-height:${lhCss};">${joinedHtml}</p>`
    );
    blocosTexto.push(joinedPlain);
    paragrafoAtual = [];
    paragrafoOverrideAtual = undefined;
  };

  const fecharListas = () => {
    if (emUL) {
      blocosHtml.push('</ul>');
      emUL = false;
    }
    if (emOL) {
      blocosHtml.push('</ol>');
      emOL = false;
    }
  };

  let tableBuffer: string[] = [];

  const fecharTabela = () => {
    if (tableBuffer.length === 0) return;
    const { html, plainLines } = renderTableBlockHtml(tableBuffer, 'sei', applyInlineFormattingForSei);
    if (html) {
      blocosHtml.push(html);
      blocosTexto.push(plainLines.join('\n'));
    }
    tableBuffer = [];
  };

  for (const rawLine of linhas) {
    const l = rawLine.trim();
    if (!l) {
      fecharParagrafo();
      fecharListas();
      fecharTabela();
      continue;
    }

    if (isMarkdownTableLine(l)) {
      fecharParagrafo();
      fecharListas();
      tableBuffer.push(l);
      continue;
    } else if (tableBuffer.length > 0) {
      fecharTabela();
    }

    if (l === '---' || l === '***' || l === '___') {
      fecharParagrafo();
      fecharListas();
      blocosHtml.push('<hr />');
      blocosTexto.push('---');
      continue;
    }

    if (/^#{1,3}\s+/.test(l)) {
      fecharParagrafo();
      fecharListas();
      const titulo = l.replace(/^#{1,3}\s+/, '');
      blocosHtml.push(
        `<p style="text-align:left; margin:12pt 0 6pt 0;"><strong>${applyInlineFormattingForSei(titulo)}</strong></p>`
      );
      blocosTexto.push(titulo.toUpperCase());
      continue;
    }

    if (l.startsWith('> ')) {
      fecharParagrafo();
      fecharListas();
      const citacao = l.replace(/^>\s*/, '');
      blocosHtml.push(
        `<p class="Citacao" style="text-align:justify; margin:8pt 0 8pt 4cm; font-size:10pt; line-height:1.3;">${applyInlineFormattingForSei(citacao)}</p>`
      );
      blocosTexto.push(`    "${citacao}"`);
      continue;
    }

    if (/^[-•*]\s+/.test(l)) {
      fecharParagrafo();
      if (emOL) {
        blocosHtml.push('</ol>');
        emOL = false;
      }
      if (!emUL) {
        blocosHtml.push('<ul style="margin:6pt 0 6pt 1.5cm;">');
        emUL = true;
      }
      const item = l.replace(/^[-•*]\s+/, '');
      blocosHtml.push(`<li style="text-align:justify; margin-bottom:4pt;">${applyInlineFormattingForSei(item)}</li>`);
      blocosTexto.push(`- ${item}`);
      continue;
    }

    const olMatch = l.match(/^(\d+)[.)]\s+(.*)$/);
    if (olMatch) {
      fecharParagrafo();
      if (emUL) {
        blocosHtml.push('</ul>');
        emUL = false;
      }
      if (!emOL) {
        blocosHtml.push('<ol style="margin:6pt 0 6pt 1.5cm;">');
        emOL = true;
      }
      blocosHtml.push(`<li style="text-align:justify; margin-bottom:4pt;">${applyInlineFormattingForSei(olMatch[2])}</li>`);
      blocosTexto.push(`${olMatch[1]}. ${olMatch[2]}`);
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

  fecharParagrafo();
  fecharListas();
  fecharTabela();

  if (incluirFecho && fecho.trim()) {
    blocosHtml.push(
      `<p class="Texto_Justificado_Recuo_Primeira_Linha" style="text-align:justify; text-indent:${indentVal}; margin:12pt 0 6pt 0;">${applyInlineFormattingForSei(fecho.trim())}</p>`
    );
    blocosTexto.push(fecho.trim());
  }

  return {
    html: blocosHtml.join('\n'),
    plainText: blocosTexto.join('\n\n'),
  };
}

/**
 * Copia HTML limpo (text/html) + texto simples (text/plain) para colagem direta no Editor CKEditor do SEI-RJ.
 */
export async function copyDocumentForSei(params: BuildSeiHtmlParams): Promise<{
  ok: boolean;
  usedRichHtml: boolean;
  html: string;
  plainText: string;
}> {
  const { html, plainText } = buildSeiCleanHtml(params);

  // 1. API moderna ClipboardItem (Chrome/Edge/Firefox/Safari recentes)
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined' && 'ClipboardItem' in window) {
      const htmlBlob = new Blob([html], { type: 'text/html' });
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      const item = new (window as any).ClipboardItem({
        'text/html': htmlBlob,
        'text/plain': textBlob,
      });
      await navigator.clipboard.write([item]);
      return { ok: true, usedRichHtml: true, html, plainText };
    }
  } catch {
    // Continua para fallback DOM rich-copy (comum dentro de iframes com política de clipboard)
  }

  // 2. Fallback DOM rich-copy (preserva formatação HTML ao colar no SEI-RJ)
  try {
    const container = document.createElement('div');
    container.setAttribute('contenteditable', 'true');
    container.style.position = 'fixed';
    container.style.left = '-9999px';
    container.style.top = '0';
    container.style.opacity = '0';
    container.innerHTML = html;
    document.body.appendChild(container);

    const range = document.createRange();
    range.selectNodeContents(container);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    const copied = document.execCommand('copy');
    selection?.removeAllRanges();
    document.body.removeChild(container);
    if (copied) {
      return { ok: true, usedRichHtml: true, html, plainText };
    }
  } catch {
    // Fallback final texto simples
  }

  try {
    await navigator.clipboard.writeText(plainText);
    return { ok: true, usedRichHtml: false, html, plainText };
  } catch {
    return { ok: false, usedRichHtml: false, html, plainText };
  }
}
