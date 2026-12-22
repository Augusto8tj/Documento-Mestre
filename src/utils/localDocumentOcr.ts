/**
 * Motor 100% Local no Navegador para Leitura Híbrida de PDFs (pdfjs-dist) e Imagens + OCR WebAssembly (tesseract.js)
 * + Exportação de PDF Multipáginas já Tarjado (jsPDF).
 * Nenhum byte de documento ou imagem sai do dispositivo durante a renderização e o OCR.
 */

import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { jsPDF } from 'jspdf';
import {
  OcrWordBox,
  RedactionBox,
  detectRedactionBoxesFromWords,
} from './lgpdSanitizer';

// Configura o worker local do PDF.js empacotado pelo Vite (zero dependência de CDN externa)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LocalProcessedPage {
  pageIndex: number; // 0-based
  pageNumber: number; // 1-based
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  previewDataUrl: string;
  rawText: string;
  extractionMethod: 'TEXTO_NATIVO' | 'OCR_LOCAL' | 'OCR_PULADO';
  words: OcrWordBox[];
  autoBoxes: RedactionBox[];
}

export interface LocalProcessingProgress {
  phase: 'LOADING' | 'PDF_RENDER' | 'OCR_INIT' | 'OCR_PAGE' | 'DONE' | 'CANCELLED';
  currentPage: number;
  totalPages: number;
  percent: number;
  message: string;
}

export interface LocalDocumentLoadResult {
  fileName: string;
  fileType: 'PDF' | 'IMAGEM';
  totalPages: number;
  pages: LocalProcessedPage[];
  combinedRawText: string;
  ocrPagesCount: number;
  nativePagesCount: number;
  wasOcrCancelled: boolean;
}

const MAX_PDF_PAGES_LOCAL = 15;
const MAX_CANVAS_WIDTH = 2100;

/**
 * Pré-processamento leve em canvas auxiliar (escala de cinza + reforço suave de contraste)
 * para melhorar a leitura OCR de carimbos, fotocópias claras e digitalizações antigas.
 */
function createPreprocessedOcrCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const aux = document.createElement('canvas');
  aux.width = source.width;
  aux.height = source.height;
  const ctx = aux.getContext('2d', { willReadFrequently: true });
  if (!ctx) return source;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, aux.width, aux.height);
  ctx.drawImage(source, 0, 0);

  const imgData = ctx.getImageData(0, 0, aux.width, aux.height);
  const d = imgData.data;
  const contrast = 1.28;
  const intercept = 128 * (1 - contrast);

  for (let i = 0; i < d.length; i += 4) {
    // Luminância perceptiva (Rec. 709)
    const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    const adj = Math.max(0, Math.min(255, lum * contrast + intercept));
    d[i] = adj;
    d[i + 1] = adj;
    d[i + 2] = adj;
  }

  ctx.putImageData(imgData, 0, 0);
  return aux;
}

/**
 * Converte itens da camada de texto nativa do PDF.js em caixas de palavras em pixels do canvas.
 */
function extractPdfNativeWords(
  textContent: any,
  viewport: any
): { text: string; words: OcrWordBox[] } {
  const items: any[] = Array.isArray(textContent?.items) ? textContent.items : [];
  const words: OcrWordBox[] = [];
  const lineChunks: Array<{ y: number; x: number; str: string }> = [];

  for (const item of items) {
    const rawStr = typeof item?.str === 'string' ? item.str : '';
    if (!rawStr.trim()) continue;

    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.max(8, Math.hypot(tx[2], tx[3]) || Math.abs(tx[3]) || 12);
    const totalWidth = Math.max(4, (Number(item.width) || 0) * viewport.scale);
    const baseX = tx[4];
    const baseY = tx[5] - fontHeight * 0.85;

    lineChunks.push({ y: Math.round(baseY / 6) * 6, x: baseX, str: rawStr });

    // Quebra o item em palavras individuais interpolando posição X proporcionalmente
    const parts = rawStr.split(/(\s+)/);
    let charOffset = 0;
    const totalChars = Math.max(1, rawStr.length);

    for (const part of parts) {
      if (!part) continue;
      if (part.trim().length > 0) {
        const startRatio = charOffset / totalChars;
        const widthRatio = part.length / totalChars;
        words.push({
          text: part.trim(),
          confidence: 99,
          x: baseX + totalWidth * startRatio,
          y: baseY,
          width: Math.max(4, totalWidth * widthRatio),
          height: fontHeight * 1.15,
        });
      }
      charOffset += part.length;
    }
  }

  // Reconstrói o texto preservando linhas na ordem visual (topo -> baixo, esquerda -> direita)
  lineChunks.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: string[] = [];
  let currentY: number | null = null;
  let currentLine: string[] = [];

  for (const ch of lineChunks) {
    if (currentY === null || Math.abs(ch.y - currentY) <= 10) {
      currentLine.push(ch.str);
      if (currentY === null) currentY = ch.y;
    } else {
      lines.push(currentLine.join(' ').replace(/\s{2,}/g, ' ').trim());
      currentLine = [ch.str];
      currentY = ch.y;
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine.join(' ').replace(/\s{2,}/g, ' ').trim());
  }

  return {
    text: lines.filter(Boolean).join('\n'),
    words,
  };
}

/**
 * Executa Tesseract.js (WebAssembly 100% local) sobre páginas selecionadas,
 * extraindo blocks -> paragraphs -> lines -> words com confiança >= 38.
 * Sempre encerra o worker em finally para zero vazamento de memória.
 */
async function runLocalTesseractOnPages(
  targetPages: LocalProcessedPage[],
  options: {
    signal?: AbortSignal;
    onProgress?: (p: LocalProcessingProgress) => void;
    totalDocPages: number;
    extraSensitiveTerms?: string[];
    maskSeiProcessos?: boolean;
  }
): Promise<{ wasCancelled: boolean }> {
  if (targetPages.length === 0) return { wasCancelled: false };
  if (options.signal?.aborted) {
    for (const p of targetPages) p.extractionMethod = 'OCR_PULADO';
    return { wasCancelled: true };
  }

  options.onProgress?.({
    phase: 'OCR_INIT',
    currentPage: targetPages[0].pageNumber,
    totalPages: options.totalDocPages,
    percent: 15,
    message: 'Carregando motor OCR local (Português) — nenhum dado sai do seu dispositivo...',
  });

  const tesseract = await import('tesseract.js');
  let worker: any = null;
  let wasCancelled = false;

  const abortHandler = () => {
    wasCancelled = true;
    if (worker) {
      worker.terminate().catch(() => {});
    }
  };
  options.signal?.addEventListener('abort', abortHandler, { once: true });

  try {
    try {
      worker = await tesseract.createWorker('por', undefined, {
        logger: (m: any) => {
          if (m?.status === 'recognizing text' && typeof m.progress === 'number') {
            options.onProgress?.({
              phase: 'OCR_PAGE',
              currentPage: currentProcessingPageNumber,
              totalPages: options.totalDocPages,
              percent: Math.min(98, Math.round(20 + m.progress * 75)),
              message: `OCR 100% local na página ${currentProcessingPageNumber} de ${options.totalDocPages} (${Math.round(m.progress * 100)}%) — nenhum dado sai do dispositivo`,
            });
          }
        },
      });
    } catch {
      // Fallback automático para inglês se o pacote 'por' falhar
      worker = await tesseract.createWorker('eng');
    }

    let currentProcessingPageNumber = targetPages[0].pageNumber;

    for (let idx = 0; idx < targetPages.length; idx++) {
      const page = targetPages[idx];
      currentProcessingPageNumber = page.pageNumber;

      if (options.signal?.aborted || wasCancelled) {
        wasCancelled = true;
        page.extractionMethod = 'OCR_PULADO';
        continue;
      }

      options.onProgress?.({
        phase: 'OCR_PAGE',
        currentPage: page.pageNumber,
        totalPages: options.totalDocPages,
        percent: Math.round(20 + (idx / Math.max(1, targetPages.length)) * 70),
        message: `Lendo página ${page.pageNumber} de ${options.totalDocPages} via OCR local (Português)...`,
      });

      const preprocessed = createPreprocessedOcrCanvas(page.canvas);
      const result = await worker.recognize(preprocessed, undefined, {
        blocks: true,
        text: true,
      });

      if (options.signal?.aborted || wasCancelled) {
        wasCancelled = true;
        page.extractionMethod = 'OCR_PULADO';
        continue;
      }

      const extractedWords: OcrWordBox[] = [];
      const blocks: any[] = Array.isArray(result?.data?.blocks) ? result.data.blocks : [];
      let lineCounter = 0;

      for (const block of blocks) {
        const paragraphs: any[] = Array.isArray(block?.paragraphs) ? block.paragraphs : [];
        for (const para of paragraphs) {
          const lines: any[] = Array.isArray(para?.lines) ? para.lines : [];
          for (const line of lines) {
            lineCounter += 1;
            const words: any[] = Array.isArray(line?.words) ? line.words : [];
            for (const w of words) {
              const txt = String(w?.text || '').trim();
              const conf = Number(w?.confidence ?? 0);
              const bbox = w?.bbox;
              if (!txt || conf < 38 || !bbox) continue;
              const width = Number(bbox.x1) - Number(bbox.x0);
              const height = Number(bbox.y1) - Number(bbox.y0);
              if (width <= 1 || height <= 1) continue;
              extractedWords.push({
                text: txt,
                confidence: conf,
                x: Number(bbox.x0),
                y: Number(bbox.y0),
                width,
                height,
                lineIndex: lineCounter,
              });
            }
          }
        }
      }

      page.words = extractedWords;
      page.rawText = String(result?.data?.text || '').trim();
      page.extractionMethod = 'OCR_LOCAL';
      page.autoBoxes = detectRedactionBoxesFromWords(
        extractedWords,
        page.width,
        page.height,
        page.pageIndex,
        {
          extraSensitiveTerms: options.extraSensitiveTerms,
          maskSeiProcessos: options.maskSeiProcessos,
        }
      );
    }
  } catch (err) {
    if (options.signal?.aborted || wasCancelled) {
      wasCancelled = true;
      for (const p of targetPages) {
        if (p.extractionMethod !== 'OCR_LOCAL') p.extractionMethod = 'OCR_PULADO';
      }
    } else {
      throw err;
    }
  } finally {
    options.signal?.removeEventListener('abort', abortHandler);
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignora erro se já encerrado no abort
      }
    }
  }

  return { wasCancelled };
}

/**
 * Carrega uma imagem (PNG, JPG, WebP) em <canvas> local.
 */
async function loadImageToCanvas(file: File): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível decodificar a imagem enviada.'));
      el.src = objectUrl;
    });

    const scale =
      img.naturalWidth > MAX_CANVAS_WIDTH ? MAX_CANVAS_WIDTH / img.naturalWidth : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível no navegador.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Pipeline Híbrido 100% Local para PDFs multipáginas e Imagens (PNG/JPG/WebP).
 */
export async function processVisualDocumentLocally(
  file: File,
  options: {
    signal?: AbortSignal;
    skipAutoOcr?: boolean;
    maxPages?: number;
    extraSensitiveTerms?: string[];
    maskSeiProcessos?: boolean;
    onProgress?: (p: LocalProcessingProgress) => void;
  } = {}
): Promise<LocalDocumentLoadResult> {
  const nameLower = (file.name || '').toLowerCase();
  const isPdf = file.type === 'application/pdf' || nameLower.endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(nameLower);

  if (!isPdf && !isImage) {
    throw new Error('Formato não suportado para leitura visual. Envie PDF, PNG, JPG ou WebP.');
  }

  const pages: LocalProcessedPage[] = [];
  const pagesNeedingOcr: LocalProcessedPage[] = [];
  let nativePagesCount = 0;

  if (isPdf) {
    options.onProgress?.({
      phase: 'LOADING',
      currentPage: 0,
      totalPages: 1,
      percent: 5,
      message: 'Abrindo PDF localmente no navegador...',
    });

    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdfDoc = await loadingTask.promise;

    try {
      const pageCap = Math.max(1, Math.min(35, options.maxPages ?? MAX_PDF_PAGES_LOCAL));
      const totalPages = Math.min(pdfDoc.numPages, pageCap);

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        options.onProgress?.({
          phase: 'PDF_RENDER',
          currentPage: pageNum,
          totalPages,
          percent: Math.round(5 + (pageNum / totalPages) * 15),
          message: `Renderizando página ${pageNum} de ${totalPages} em alta definição (100% local)...`,
        });

        const pdfPage = await pdfDoc.getPage(pageNum);
        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const desiredScale = Math.min(2.0, MAX_CANVAS_WIDTH / Math.max(1, baseViewport.width));
        const viewport = pdfPage.getViewport({ scale: desiredScale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D indisponível no navegador.');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await pdfPage.render({ canvasContext: ctx, viewport, canvas } as any).promise;

        // 1. Tenta extrair camada de texto nativa com coordenadas
        const textContent = await pdfPage.getTextContent();
        const native = extractPdfNativeWords(textContent, viewport);
        const hasRichNativeText = native.text.replace(/\s+/g, '').length >= 40 && native.words.length >= 6;

        const pageObj: LocalProcessedPage = {
          pageIndex: pageNum - 1,
          pageNumber: pageNum,
          width: canvas.width,
          height: canvas.height,
          canvas,
          previewDataUrl: canvas.toDataURL('image/jpeg', 0.8),
          rawText: native.text,
          extractionMethod: hasRichNativeText ? 'TEXTO_NATIVO' : 'OCR_PULADO',
          words: native.words,
          autoBoxes: hasRichNativeText
            ? detectRedactionBoxesFromWords(
                native.words,
                canvas.width,
                canvas.height,
                pageNum - 1,
                {
                  extraSensitiveTerms: options.extraSensitiveTerms,
                  maskSeiProcessos: options.maskSeiProcessos,
                }
              )
            : [],
        };

        pages.push(pageObj);
        if (hasRichNativeText) {
          nativePagesCount += 1;
        } else if (!options.skipAutoOcr) {
          pagesNeedingOcr.push(pageObj);
        }
      }
    } finally {
      await Promise.resolve(pdfDoc.cleanup?.()).catch(() => {});
      await loadingTask.destroy().catch(() => {});
    }
  } else {
    options.onProgress?.({
      phase: 'LOADING',
      currentPage: 1,
      totalPages: 1,
      percent: 10,
      message: 'Carregando imagem localmente no navegador...',
    });

    const canvas = await loadImageToCanvas(file);
    const pageObj: LocalProcessedPage = {
      pageIndex: 0,
      pageNumber: 1,
      width: canvas.width,
      height: canvas.height,
      canvas,
      previewDataUrl: canvas.toDataURL('image/jpeg', 0.86),
      rawText: '',
      extractionMethod: 'OCR_PULADO',
      words: [],
      autoBoxes: [],
    };
    pages.push(pageObj);
    if (!options.skipAutoOcr) {
      pagesNeedingOcr.push(pageObj);
    }
  }

  let wasOcrCancelled = false;
  if (pagesNeedingOcr.length > 0) {
    const ocrRes = await runLocalTesseractOnPages(pagesNeedingOcr, {
      signal: options.signal,
      onProgress: options.onProgress,
      totalDocPages: pages.length,
      extraSensitiveTerms: options.extraSensitiveTerms,
      maskSeiProcessos: options.maskSeiProcessos,
    });
    wasOcrCancelled = ocrRes.wasCancelled;
  }

  const ocrPagesCount = pages.filter(p => p.extractionMethod === 'OCR_LOCAL').length;

  const combinedRawText = pages
    .map(p => {
      const body = p.rawText.trim() || '[Página visual sem texto extraído — enviada como imagem tarjada]';
      return `--- Página ${p.pageNumber} ---\n${body}`;
    })
    .join('\n\n');

  options.onProgress?.({
    phase: wasOcrCancelled ? 'CANCELLED' : 'DONE',
    currentPage: pages.length,
    totalPages: pages.length,
    percent: 100,
    message: wasOcrCancelled
      ? 'OCR interrompido pelo usuário. Você pode aplicar tarjas manuais normalmente.'
      : 'Leitura local concluída. Revise as tarjas LGPD antes de prosseguir.',
  });

  return {
    fileName: file.name || (isPdf ? 'documento.pdf' : 'imagem.png'),
    fileType: isPdf ? 'PDF' : 'IMAGEM',
    totalPages: pages.length,
    pages,
    combinedRawText,
    ocrPagesCount,
    nativePagesCount,
    wasOcrCancelled,
  };
}

/**
 * Monta um PDF multipáginas (A4/proporcional) contendo EXCLUSIVAMENTE as páginas já achatadas e
 * irreversivelmente tarjadas, pronto para download local ou envio ao Google Drive/Apps Script.
 */
export function buildRedactedPdfFromFlattenedPages(
  flattenedPages: Array<{ dataUrl: string; width: number; height: number }>,
  baseFileName = 'documento-tarjado-lgpd'
): { blob: Blob; base64: string; fileName: string } {
  if (flattenedPages.length === 0) {
    throw new Error('Nenhuma página tarjada disponível para gerar o PDF.');
  }

  const first = flattenedPages[0];
  const firstOrientation = first.width > first.height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation: firstOrientation,
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  flattenedPages.forEach((page, idx) => {
    const orientation = page.width > page.height ? 'landscape' : 'portrait';
    if (idx > 0) {
      pdf.addPage('a4', orientation);
    }
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const ratio = Math.min(pageW / Math.max(1, page.width), pageH / Math.max(1, page.height));
    const drawW = page.width * ratio;
    const drawH = page.height * ratio;
    const offsetX = (pageW - drawW) / 2;
    const offsetY = (pageH - drawH) / 2;

    pdf.addImage(page.dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  });

  const cleanBase = baseFileName
    .replace(/\.(pdf|png|jpe?g|webp)$/i, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .slice(0, 60);
  const fileName = `${cleanBase || 'documento'}_LGPD_TARJADO.pdf`;
  const blob = pdf.output('blob');
  const dataUri = pdf.output('datauristring');
  const base64 = dataUri.replace(/^data:application\/pdf[^,]*,/, '');

  return { blob, base64, fileName };
}

/** Dispara download seguro do Blob no navegador sem usar window.open. */
export function triggerSafeBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
