import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  Paintbrush,
  Square,
  MousePointer2,
  Undo2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Download,
  CloudUpload,
  FileText,
  Sparkles,
  Lock,
  Eye,
  EyeOff,
  SlidersHorizontal,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Loader2,
} from 'lucide-react';
import {
  BrushStroke,
  REDACTION_CATEGORY_META,
  RedactionBox,
  RedactionCategory,
  RedactionVisualMode,
  detectRedactionBoxesFromWords,
  flattenPageWithIrreversibleRedactions,
  sanitizeTextLgpd,
} from '../utils/lgpdSanitizer';
import {
  LocalDocumentLoadResult,
  buildRedactedPdfFromFlattenedPages,
  triggerSafeBlobDownload,
} from '../utils/localDocumentOcr';

export interface FlattenedRedactedPage {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
  base64: string;
}

export interface LgpdVisualConfirmPayload {
  sanitizedText: string;
  flattenedPages: FlattenedRedactedPage[];
  visualMode: RedactionVisualMode;
  totalMaskedTextItems: number;
  totalVisualRedactions: number;
  countsByCategory: Partial<Record<RedactionCategory, number>>;
  extraSensitiveTerms: string[];
  fileName: string;
  modoExecucao: 'IA_ANONIMIZADA' | 'LOCAL_ESTRITO';
  restoreText: (output: string) => string;
  redactedPdf: { blob: Blob; base64: string; fileName: string };
}

interface LgpdVisualRedactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentData: LocalDocumentLoadResult;
  initialExtraTerms?: string[];
  onConfirmAndProceed: (payload: LgpdVisualConfirmPayload) => void;
  driveDossiesConfigurado?: boolean;
  onArchiveRedactedPdfToDrive?: (params: {
    serverName: string;
    serverMatricula: string;
    pdfBase64: string;
    fileName: string;
    protocolo?: string;
  }) => Promise<{
    success: boolean;
    fileUrl?: string;
    folderUrl?: string;
    zipFileName?: string;
    savingsPercent?: number;
    error?: string;
  }>;
}

type ActiveTool = 'select' | 'rect' | 'brush';
type BrushSizeKey = 'P' | 'M' | 'G';
type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

const BRUSH_SIZES: Record<BrushSizeKey, number> = {
  P: 18,
  M: 34,
  G: 56,
};

interface HistorySnapshot {
  boxes: RedactionBox[];
  strokes: BrushStroke[];
}

function isSafeGoogleDriveUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'drive.google.com' || parsed.hostname === 'docs.google.com')
    );
  } catch {
    return false;
  }
}

export const LgpdVisualRedactionModal: React.FC<LgpdVisualRedactionModalProps> = ({
  isOpen,
  onClose,
  documentData,
  initialExtraTerms = [],
  onConfirmAndProceed,
  driveDossiesConfigurado = false,
  onArchiveRedactedPdfToDrive,
}) => {
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [brushSizeKey, setBrushSizeKey] = useState<BrushSizeKey>('M');
  const [visualMode, setVisualMode] = useState<RedactionVisualMode>('tarja');
  const [autoMarginPx, setAutoMarginPx] = useState<number>(3);
  const [maskSeiProcessos, setMaskSeiProcessos] = useState<boolean>(false);

  const [boxes, setBoxes] = useState<RedactionBox[]>(() =>
    documentData.pages.flatMap(p => p.autoBoxes)
  );
  const [strokes, setStrokes] = useState<BrushStroke[]>([]);
  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);

  const [extraTerms, setExtraTerms] = useState<string[]>(initialExtraTerms);
  const [termInput, setTermInput] = useState('');
  const [showTextPanel, setShowTextPanel] = useState(false);
  const [lgpdConfirmed, setLgpdConfirmed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
    driveUrl?: string;
  } | null>(null);

  // Mini-formulário inline para salvar PDF tarjado no Google Drive (padrão SGEP/Docs PMRC)
  const [showDriveForm, setShowDriveForm] = useState(false);
  const [driveServerName, setDriveServerName] = useState('');
  const [driveServerMatricula, setDriveServerMatricula] = useState('');
  const [isArchivingDrive, setIsArchivingDrive] = useState(false);

  // Refs de desenho em <canvas>
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draftRectRef = useRef<{ startX: number; startY: number; currX: number; currY: number } | null>(null);
  const activeStrokeRef = useRef<BrushStroke | null>(null);
  const dragBoxRef = useRef<{
    boxId: string;
    mode: 'move' | ResizeHandle;
    startX: number;
    startY: number;
    origBox: RedactionBox;
    didMutate: boolean;
  } | null>(null);

  const currentPage = documentData.pages[currentPageIdx] || documentData.pages[0];

  // Sincroniza quando um novo documento é carregado
  useEffect(() => {
    setCurrentPageIdx(0);
    setBoxes(documentData.pages.flatMap(p => p.autoBoxes));
    setStrokes([]);
    setHistory([]);
    setSelectedBoxId(null);
    setLgpdConfirmed(false);
    setStatusFeedback(null);
  }, [documentData]);

  // Recalcula caixas automáticas quando termos extras ou toggle de SEI mudam (preservando caixas manuais!)
  const recomputeAutoBoxes = useCallback(
    (terms: string[], maskSei: boolean) => {
      const recalculatedAuto = documentData.pages.flatMap(p =>
        detectRedactionBoxesFromWords(p.words, p.width, p.height, p.pageIndex, {
          extraSensitiveTerms: terms,
          maskSeiProcessos: maskSei,
        })
      );
      setBoxes(prev => {
        const manuals = prev.filter(b => b.source === 'manual');
        return [...recalculatedAuto, ...manuals];
      });
    },
    [documentData]
  );

  // Texto estruturado sanitizado em tempo real
  const sanitizedResult = useMemo(
    () =>
      sanitizeTextLgpd(documentData.combinedRawText, {
        extraSensitiveTerms: extraTerms,
        maskSeiProcessos,
      }),
    [documentData.combinedRawText, extraTerms, maskSeiProcessos]
  );

  const pageBoxes = useMemo(
    () => boxes.filter(b => b.pageIndex === currentPageIdx),
    [boxes, currentPageIdx]
  );
  const pageStrokes = useMemo(
    () => strokes.filter(s => s.pageIndex === currentPageIdx),
    [strokes, currentPageIdx]
  );

  const pushHistory = useCallback(
    (currBoxes: RedactionBox[], currStrokes: BrushStroke[]) => {
      setHistory(prev => [...prev.slice(-39), { boxes: currBoxes, strokes: currStrokes }]);
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory(prev => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setBoxes(last.boxes);
      setStrokes(last.strokes);
      setSelectedBoxId(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedBoxId) return;
    pushHistory(boxes, strokes);
    setBoxes(prev => prev.filter(b => b.id !== selectedBoxId));
    setSelectedBoxId(null);
  }, [selectedBoxId, boxes, strokes, pushHistory]);

  // Atalhos de teclado: Ctrl+Z (Desfazer) e Delete/Backspace (Excluir tarja selecionada)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedBoxId) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleUndo, handleDeleteSelected, selectedBoxId]);

  // Renderização interativa no <canvas> da página ativa
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentPage) return;
    if (canvas.width !== currentPage.width || canvas.height !== currentPage.height) {
      canvas.width = currentPage.width;
      canvas.height = currentPage.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(currentPage.canvas, 0, 0);

    // Desenha traços de pincel (ativos + salvos)
    const allStrokes = activeStrokeRef.current
      ? [...pageStrokes, activeStrokeRef.current]
      : pageStrokes;

    for (const stroke of allStrokes) {
      if (stroke.points.length === 0) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = stroke.size;
      ctx.strokeStyle = visualMode === 'tarja' ? '#0A0E17' : 'rgba(100, 116, 139, 0.92)';
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      if (stroke.points.length === 1) {
        ctx.lineTo(stroke.points[0].x + 0.5, stroke.points[0].y + 0.5);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Desenha caixas de ocultação (automáticas e manuais)
    for (const box of pageBoxes) {
      const pad = box.source === 'auto' ? autoMarginPx : 0;
      const bx = Math.max(0, box.x - pad);
      const by = Math.max(0, box.y - pad);
      const bw = Math.min(canvas.width - bx, box.width + pad * 2);
      const bh = Math.min(canvas.height - by, box.height + pad * 2);
      const isSelected = box.id === selectedBoxId;

      ctx.save();
      if (visualMode === 'tarja') {
        ctx.fillStyle = '#0A0E17';
        ctx.fillRect(bx, by, bw, bh);
        if (bw >= 34 && bh >= 14) {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
          const fs = Math.max(9, Math.min(13, Math.floor(bh * 0.5)));
          ctx.font = `700 ${fs}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('LGPD', bx + bw / 2, by + bh / 2);
        }
      } else {
        // Prévia de mosaico quadriculado
        const step = Math.max(8, Math.min(16, Math.round(Math.min(bw, bh) / 2.2) || 10));
        for (let py = by; py < by + bh; py += step) {
          for (let px = bx; px < bx + bw; px += step) {
            const shade = ((Math.floor(px / step) + Math.floor(py / step)) % 3) * 28 + 110;
            ctx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 14})`;
            ctx.fillRect(px, py, Math.min(step, bx + bw - px), Math.min(step, by + bh - py));
          }
        }
      }

      // Contorno de identificação: âmbar para automática, azul para selecionada
      ctx.lineWidth = isSelected ? 3 : 1.5;
      ctx.strokeStyle = isSelected
        ? '#0284C7'
        : box.source === 'auto'
        ? 'rgba(245, 158, 11, 0.85)'
        : 'rgba(14, 165, 233, 0.75)';
      ctx.strokeRect(bx, by, bw, bh);

      // 4 alças de redimensionamento quando selecionada
      if (isSelected) {
        const hs = 10;
        const corners = [
          [bx, by],
          [bx + bw, by],
          [bx, by + bh],
          [bx + bw, by + bh],
        ];
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 2;
        for (const [cx, cy] of corners) {
          ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
          ctx.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
        }
      }
      ctx.restore();
    }

    // Retângulo sendo desenhado agora
    if (draftRectRef.current) {
      const dr = draftRectRef.current;
      const rx = Math.min(dr.startX, dr.currX);
      const ry = Math.min(dr.startY, dr.currY);
      const rw = Math.abs(dr.currX - dr.startX);
      const rh = Math.abs(dr.currY - dr.startY);
      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 23, 0.55)';
      ctx.strokeStyle = '#0EA5E9';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
  }, [currentPage, pageBoxes, pageStrokes, visualMode, autoMarginPx, selectedBoxId]);

  useEffect(() => {
    if (isOpen) {
      redrawCanvas();
    }
  }, [isOpen, redrawCanvas]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const hitTestBox = (
    px: number,
    py: number
  ): { box: RedactionBox; mode: 'move' | ResizeHandle } | null => {
    // Prioriza a caixa selecionada para as 4 alças de redimensionamento
    const ordered = selectedBoxId
      ? [
          ...pageBoxes.filter(b => b.id === selectedBoxId),
          ...pageBoxes.filter(b => b.id !== selectedBoxId).reverse(),
        ]
      : [...pageBoxes].reverse();

    const handleRadius = 16;

    for (const box of ordered) {
      const pad = box.source === 'auto' ? autoMarginPx : 0;
      const bx = box.x - pad;
      const by = box.y - pad;
      const bw = box.width + pad * 2;
      const bh = box.height + pad * 2;

      if (box.id === selectedBoxId) {
        if (Math.hypot(px - bx, py - by) <= handleRadius) return { box, mode: 'nw' };
        if (Math.hypot(px - (bx + bw), py - by) <= handleRadius) return { box, mode: 'ne' };
        if (Math.hypot(px - bx, py - (by + bh)) <= handleRadius) return { box, mode: 'sw' };
        if (Math.hypot(px - (bx + bw), py - (by + bh)) <= handleRadius) return { box, mode: 'se' };
      }

      if (px >= bx && px <= bx + bw && py >= by && py <= by + bh) {
        return { box, mode: 'move' };
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);

    if (activeTool === 'brush') {
      setSelectedBoxId(null);
      activeStrokeRef.current = {
        id: `stroke_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        points: [pt],
        size: BRUSH_SIZES[brushSizeKey],
        pageIndex: currentPageIdx,
      };
      redrawCanvas();
      return;
    }

    if (activeTool === 'rect') {
      setSelectedBoxId(null);
      draftRectRef.current = { startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y };
      redrawCanvas();
      return;
    }

    // Ferramenta 'select' (Ajustar)
    const hit = hitTestBox(pt.x, pt.y);
    if (hit) {
      setSelectedBoxId(hit.box.id);
      dragBoxRef.current = {
        boxId: hit.box.id,
        mode: hit.mode,
        startX: pt.x,
        startY: pt.y,
        origBox: { ...hit.box },
        didMutate: false,
      };
    } else {
      setSelectedBoxId(null);
      dragBoxRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);

    if (activeStrokeRef.current) {
      activeStrokeRef.current.points.push(pt);
      redrawCanvas();
      return;
    }

    if (draftRectRef.current) {
      draftRectRef.current.currX = pt.x;
      draftRectRef.current.currY = pt.y;
      redrawCanvas();
      return;
    }

    if (dragBoxRef.current && currentPage) {
      const drag = dragBoxRef.current;
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      if (!drag.didMutate && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushHistory(boxes, strokes);
        drag.didMutate = true;
      }
      if (!drag.didMutate) return;

      const orig = drag.origBox;
      const minSize = 14;
      let nextX = orig.x;
      let nextY = orig.y;
      let nextW = orig.width;
      let nextH = orig.height;

      if (drag.mode === 'move') {
        nextX = Math.max(0, Math.min(currentPage.width - orig.width, orig.x + dx));
        nextY = Math.max(0, Math.min(currentPage.height - orig.height, orig.y + dy));
      } else if (drag.mode === 'se') {
        nextW = Math.max(minSize, Math.min(currentPage.width - orig.x, orig.width + dx));
        nextH = Math.max(minSize, Math.min(currentPage.height - orig.y, orig.height + dy));
      } else if (drag.mode === 'sw') {
        const clampedDx = Math.min(dx, orig.width - minSize);
        nextX = Math.max(0, orig.x + clampedDx);
        nextW = orig.width - (nextX - orig.x);
        nextH = Math.max(minSize, Math.min(currentPage.height - orig.y, orig.height + dy));
      } else if (drag.mode === 'ne') {
        nextW = Math.max(minSize, Math.min(currentPage.width - orig.x, orig.width + dx));
        const clampedDy = Math.min(dy, orig.height - minSize);
        nextY = Math.max(0, orig.y + clampedDy);
        nextH = orig.height - (nextY - orig.y);
      } else if (drag.mode === 'nw') {
        const clampedDx = Math.min(dx, orig.width - minSize);
        const clampedDy = Math.min(dy, orig.height - minSize);
        nextX = Math.max(0, orig.x + clampedDx);
        nextY = Math.max(0, orig.y + clampedDy);
        nextW = orig.width - (nextX - orig.x);
        nextH = orig.height - (nextY - orig.y);
      }

      setBoxes(prev =>
        prev.map(b =>
          b.id === drag.boxId ? { ...b, x: nextX, y: nextY, width: nextW, height: nextH } : b
        )
      );
    }
  };

  const handlePointerUp = () => {
    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      pushHistory(boxes, strokes);
      setStrokes(prev => [...prev, finished]);
      return;
    }

    if (draftRectRef.current) {
      const dr = draftRectRef.current;
      draftRectRef.current = null;
      const rx = Math.min(dr.startX, dr.currX);
      const ry = Math.min(dr.startY, dr.currY);
      const rw = Math.abs(dr.currX - dr.startX);
      const rh = Math.abs(dr.currY - dr.startY);
      if (rw >= 10 && rh >= 8) {
        const newBox: RedactionBox = {
          id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          category: 'MANUAL',
          label: 'Ocultação Manual',
          source: 'manual',
          pageIndex: currentPageIdx,
        };
        pushHistory(boxes, strokes);
        setBoxes(prev => [...prev, newBox]);
        setSelectedBoxId(newBox.id);
      }
      redrawCanvas();
      return;
    }

    dragBoxRef.current = null;
  };

  const handleAddTerm = () => {
    const clean = termInput.trim();
    if (clean.length < 2) return;
    if (!extraTerms.some(t => t.toLowerCase() === clean.toLowerCase())) {
      const next = [...extraTerms, clean];
      setExtraTerms(next);
      recomputeAutoBoxes(next, maskSeiProcessos);
    }
    setTermInput('');
  };

  const handleRemoveTerm = (term: string) => {
    const next = extraTerms.filter(t => t !== term);
    setExtraTerms(next);
    recomputeAutoBoxes(next, maskSeiProcessos);
  };

  const handleToggleMaskSei = (checked: boolean) => {
    setMaskSeiProcessos(checked);
    recomputeAutoBoxes(extraTerms, checked);
  };

  /** Executa o achatamento IRREVERSÍVEL de todas as páginas no navegador e monta o PDF tarjado. */
  const generateAllIrreversibleOutputs = useCallback(() => {
    const flattenedPages: FlattenedRedactedPage[] = documentData.pages.map(page => {
      const pBoxes = boxes.filter(b => b.pageIndex === page.pageIndex);
      const pStrokes = strokes.filter(s => s.pageIndex === page.pageIndex);
      const flat = flattenPageWithIrreversibleRedactions({
        sourceCanvas: page.canvas,
        boxes: pBoxes,
        strokes: pStrokes,
        mode: visualMode,
        autoMarginPx,
        jpegQuality: 0.84,
      });
      return {
        pageNumber: page.pageNumber,
        width: page.width,
        height: page.height,
        dataUrl: flat.dataUrl,
        base64: flat.base64,
      };
    });

    const redactedPdf = buildRedactedPdfFromFlattenedPages(
      flattenedPages,
      documentData.fileName
    );
    return { flattenedPages, redactedPdf };
  }, [documentData, boxes, strokes, visualMode, autoMarginPx]);

  const handleDownloadRedactedPdf = () => {
    setIsExporting(true);
    setStatusFeedback(null);
    try {
      const { redactedPdf } = generateAllIrreversibleOutputs();
      triggerSafeBlobDownload(redactedPdf.blob, redactedPdf.fileName);
      setStatusFeedback({
        type: 'ok',
        text: `PDF tarjado baixado (${redactedPdf.fileName}) com destruição irreversível de pixels e sem EXIF.`,
      });
    } catch (err: any) {
      setStatusFeedback({
        type: 'err',
        text: err?.message || 'Não foi possível gerar o PDF tarjado.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleArchivePdfDriveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onArchiveRedactedPdfToDrive) return;
    if (!driveServerName.trim() || !driveServerMatricula.trim()) {
      setStatusFeedback({
        type: 'err',
        text: 'Informe o nome da pasta/servidor e a matrícula ou referência para arquivar no Google Drive.',
      });
      return;
    }
    setIsArchivingDrive(true);
    setStatusFeedback(null);
    try {
      const { redactedPdf } = generateAllIrreversibleOutputs();
      const res = await onArchiveRedactedPdfToDrive({
        serverName: driveServerName.trim(),
        serverMatricula: driveServerMatricula.trim(),
        pdfBase64: redactedPdf.base64,
        fileName: redactedPdf.fileName,
      });
      if (res.success) {
        const candidateUrl = res.folderUrl || res.fileUrl;
        setShowDriveForm(false);
        setStatusFeedback({
          type: 'ok',
          text: `PDF tarjado compactado (${res.zipFileName || 'ZIP'}${
            typeof res.savingsPercent === 'number' ? `, economia de ${res.savingsPercent}%` : ''
          }) arquivado no Google Drive.`,
          driveUrl: isSafeGoogleDriveUrl(candidateUrl) ? candidateUrl : undefined,
        });
      } else {
        setStatusFeedback({
          type: 'err',
          text: res.error || 'Falha ao arquivar no Google Drive.',
        });
      }
    } catch (err: any) {
      setStatusFeedback({
        type: 'err',
        text: err?.message || 'Erro ao enviar PDF tarjado ao Drive.',
      });
    } finally {
      setIsArchivingDrive(false);
    }
  };

  const handleConfirmSend = (modo: 'IA_ANONIMIZADA' | 'LOCAL_ESTRITO') => {
    if (!lgpdConfirmed) return;
    setIsExporting(true);
    setStatusFeedback(null);
    try {
      const { flattenedPages, redactedPdf } = generateAllIrreversibleOutputs();
      onConfirmAndProceed({
        sanitizedText: sanitizedResult.sanitizedText,
        flattenedPages,
        visualMode,
        totalMaskedTextItems: sanitizedResult.totalMasked,
        totalVisualRedactions: boxes.length + strokes.length,
        countsByCategory: sanitizedResult.countsByCategory,
        extraSensitiveTerms: extraTerms,
        fileName: documentData.fileName,
        modoExecucao: modo,
        restoreText: sanitizedResult.restore,
        redactedPdf,
      });
    } catch (err: any) {
      setStatusFeedback({
        type: 'err',
        text: err?.message || 'Erro ao preparar páginas tarjadas para envio.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  if (!isOpen || !currentPage) return null;

  const protectedCategoryEntries = Object.entries(sanitizedResult.countsByCategory) as Array<
    [RedactionCategory, number]
  >;

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/88 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Editor Visual de Revisão LGPD"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-[1340px] h-[95dvh] shadow-2xl flex flex-col overflow-hidden">
        {/* Cabeçalho limpo de 1 linha */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-emerald-950 text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Revisão Visual LGPD · {documentData.fileName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                {documentData.totalPages} pág. · {boxes.length} tarja(s) · {strokes.length} traço(s) ·{' '}
                {sanitizedResult.totalMasked} dado(s) mascarado(s) no texto · Processamento 100% local
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            title="Fechar editor visual LGPD"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Ferramentas Interativas */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          {/* Grupo 1: Ferramentas de Edição */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveTool('select')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTool === 'select'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
                title="Selecionar, mover, redimensionar ou excluir tarjas"
              >
                <MousePointer2 className="w-3.5 h-3.5" />
                Ajustar
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('rect')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTool === 'rect'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
                title="Desenhar retângulo de ocultação sobre blocos ou tabelas"
              >
                <Square className="w-3.5 h-3.5" />
                Retângulo
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('brush')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTool === 'brush'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
                title="Riscar rapidamente nomes ou assinaturas"
              >
                <Paintbrush className="w-3.5 h-3.5" />
                Pincel
              </button>
            </div>

            {activeTool === 'brush' && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['P', 'M', 'G'] as BrushSizeKey[]).map(sz => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setBrushSizeKey(sz)}
                    className={`w-7 h-7 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      brushSizeKey === sz
                        ? 'bg-slate-900 dark:bg-sky-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                    title={`Espessura ${sz} (${BRUSH_SIZES[sz]}px)`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            )}

            {/* Modo Visual: Tarja Preta vs Mosaico */}
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setVisualMode('tarja')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  visualMode === 'tarja'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Tarja Preta (LGPD)
              </button>
              <button
                type="button"
                onClick={() => setVisualMode('mosaico')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  visualMode === 'mosaico'
                    ? 'bg-slate-900 dark:bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Mosaico Pixels
              </button>
            </div>

            {/* Ajuste fino de margem das tarjas OCR */}
            <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              <span className="whitespace-nowrap">Margem</span>
              <input
                type="range"
                min={0}
                max={12}
                value={autoMarginPx}
                onChange={e => setAutoMarginPx(Number(e.target.value))}
                className="w-16 accent-slate-900 dark:accent-sky-500 cursor-pointer"
              />
              <span className="font-mono tabular-nums w-7 text-right">{autoMarginPx}px</span>
            </label>
          </div>

          {/* Grupo 2: Desfazer, Excluir, Texto Higienizado */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              title="Desfazer última ação (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Desfazer
            </button>

            <button
              type="button"
              onClick={handleDeleteSelected}
              disabled={!selectedBoxId}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-35 whitespace-nowrap cursor-pointer"
              title="Excluir tarja selecionada (Delete)"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>

            <button
              type="button"
              onClick={() => setShowTextPanel(v => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                showTextPanel
                  ? 'bg-slate-900 dark:bg-sky-600 text-white border-transparent'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {showTextPanel ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              Texto Higienizado
            </button>
          </div>
        </div>

        {/* Área Principal: Canvas + Painel Lateral de Texto Higienizado e Termos */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-slate-100 dark:bg-slate-950">
          {/* Viewport do Canvas */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* Navegação Multipáginas */}
            <div className="px-4 py-2 bg-slate-200/70 dark:bg-slate-900 border-b border-slate-300/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 min-w-0">
                <span className="font-semibold font-mono tabular-nums whitespace-nowrap">
                  Página {currentPage.pageNumber} / {documentData.totalPages}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate text-slate-600 dark:text-slate-400">
                  {currentPage.extractionMethod === 'TEXTO_NATIVO'
                    ? 'Camada de texto nativa (PDF digital)'
                    : currentPage.extractionMethod === 'OCR_LOCAL'
                    ? 'OCR 100% local (Tesseract WebAssembly)'
                    : 'Modo visual manual (OCR pulado)'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-400">
                  {pageBoxes.length} tarja(s) nesta pág.
                </span>
              </div>

              {documentData.totalPages > 1 && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={currentPageIdx === 0}
                    onClick={() => {
                      setCurrentPageIdx(i => Math.max(0, i - 1));
                      setSelectedBoxId(null);
                    }}
                    className="p-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={currentPageIdx >= documentData.totalPages - 1}
                    onClick={() => {
                      setCurrentPageIdx(i => Math.min(documentData.totalPages - 1, i + 1));
                      setSelectedBoxId(null);
                    }}
                    className="p-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                    aria-label="Próxima página"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Canvas centralizado com scroll suave */}
            <div className="flex-1 overflow-auto p-3 sm:p-5 flex items-start justify-center">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{ touchAction: 'none' }}
                className={`max-w-full h-auto bg-white shadow-lg border border-slate-300 dark:border-slate-700 select-none ${
                  activeTool === 'brush'
                    ? 'cursor-crosshair'
                    : activeTool === 'rect'
                    ? 'cursor-crosshair'
                    : 'cursor-default'
                }`}
              />
            </div>
          </div>

          {/* Painel Lateral Retrátil: Texto Higienizado + Contadores + Termos Manuais */}
          {showTextPanel && (
            <aside className="w-full lg:w-96 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col max-h-[40vh] lg:max-h-none shrink-0">
              <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Prévia do Texto Higienizado
                  </span>
                  <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                    {sanitizedResult.totalMasked} ocultado(s)
                  </span>
                </div>

                {protectedCategoryEntries.length > 0 && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed font-mono tabular-nums">
                    {protectedCategoryEntries
                      .map(([cat, count]) => `${REDACTION_CATEGORY_META[cat].label}: ${count}`)
                      .join(' · ')}
                  </p>
                )}

                {sanitizedResult.preservedNormatives.length > 0 && (
                  <p className="text-[11px] text-sky-700 dark:text-sky-300">
                    Normas públicas preservadas: {sanitizedResult.preservedNormatives.slice(0, 5).join(', ')}
                  </p>
                )}

                {/* Adicionar termo sigiloso extra (oculta no texto E nas coordenadas da imagem) */}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={termInput}
                    onChange={e => setTermInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTerm();
                      }
                    }}
                    placeholder="Ocultar nome ou termo específico..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddTerm}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ocultar
                  </button>
                </div>

                {extraTerms.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {extraTerms.map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleRemoveTerm(t)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer"
                        title="Remover termo manual"
                      >
                        <span>{t}</span>
                        <X className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}

                <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={maskSeiProcessos}
                    onChange={e => handleToggleMaskSei(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Ocultar também números de Processo SEI-RJ</span>
                </label>
              </div>

              <div className="flex-1 overflow-auto p-3.5">
                <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                  {sanitizedResult.sanitizedText}
                </pre>
              </div>
            </aside>
          )}
        </div>

        {/* Feedback de Exportação / Arquivamento Drive */}
        {statusFeedback && (
          <div
            className={`px-4 sm:px-5 py-2 border-t text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 ${
              statusFeedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusFeedback.text}</span>
            </div>
            {statusFeedback.driveUrl && isSafeGoogleDriveUrl(statusFeedback.driveUrl) && (
              <a
                href={statusFeedback.driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline whitespace-nowrap"
              >
                Abrir pasta no Google Drive
              </a>
            )}
          </div>
        )}

        {/* Mini-formulário Inline para Arquivar PDF Tarjado no Google Drive (Apps Script) */}
        {showDriveForm && onArchiveRedactedPdfToDrive && (
          <form
            onSubmit={handleArchivePdfDriveSubmit}
            className="px-4 sm:px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-sky-50/70 dark:bg-sky-950/30 flex flex-wrap items-center gap-2 text-xs shrink-0"
          >
            <span className="font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
              Arquivar PDF Tarjado (.zip) no Drive:
            </span>
            <input
              type="text"
              required
              value={driveServerName}
              onChange={e => setDriveServerName(e.target.value)}
              placeholder="Nome do Servidor ou Pasta"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white flex-1 min-w-[170px]"
            />
            <input
              type="text"
              required
              value={driveServerMatricula}
              onChange={e => setDriveServerMatricula(e.target.value)}
              placeholder="Matrícula ou Nº Processo"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white w-44"
            />
            <button
              type="submit"
              disabled={isArchivingDrive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {isArchivingDrive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              {isArchivingDrive ? 'Compactando...' : 'Enviar ao Drive'}
            </button>
            <button
              type="button"
              onClick={() => setShowDriveForm(false)}
              className="px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancelar
            </button>
          </form>
        )}

        {/* Rodapé de Confirmação LGPD + Exportação PDF + Envio à IA */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex flex-col xl:flex-row xl:items-center justify-between gap-3 shrink-0">
          <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none max-w-xl">
            <input
              type="checkbox"
              checked={lgpdConfirmed}
              onChange={e => setLgpdConfirmed(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-400 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
            />
            <span>
              <strong>Confirmo que os dados pessoais sensíveis foram ocultados conforme a LGPD</strong>{' '}
              (os pixels sob todas as tarjas e pincéis serão destruídos irreversivelmente antes de qualquer exportação ou envio).
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadRedactedPdf}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold whitespace-nowrap cursor-pointer"
              title="Baixar PDF multipáginas já tarjado com destruição irreversível de pixels"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar PDF Tarjado
            </button>

            {onArchiveRedactedPdfToDrive && (
              <button
                type="button"
                onClick={() => setShowDriveForm(v => !v)}
                disabled={isExporting || isArchivingDrive}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-sky-800 dark:text-sky-300 text-xs font-semibold whitespace-nowrap cursor-pointer"
                title={
                  driveDossiesConfigurado
                    ? 'Compactar e salvar o PDF tarjado no dossiê do servidor no Google Drive'
                    : 'Salvar PDF tarjado no Google Drive via Apps Script (requer pasta configurada)'
                }
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Salvar no Drive
              </button>
            )}

            <button
              type="button"
              onClick={() => handleConfirmSend('LOCAL_ESTRITO')}
              disabled={!lgpdConfirmed || isExporting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-40 text-emerald-900 dark:text-emerald-200 text-xs font-semibold whitespace-nowrap cursor-pointer"
              title="Analisar 100% localmente sem enviar imagens nem texto para IA externa"
            >
              <Lock className="w-3.5 h-3.5" />
              100% Local
            </button>

            <button
              type="button"
              onClick={() => handleConfirmSend('IA_ANONIMIZADA')}
              disabled={!lgpdConfirmed || isExporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Confirmar e Analisar com IA
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
