import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  CloudUpload,
  Download,
  FileCheck2,
  FilePen,
  FileText,
  FolderOpen,
  Loader2,
  Lock,
  ScanEye,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StopCircle,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DossieProcesso,
  EtapaRitoTemplate,
  ModoTriagemAutos,
  TriagemAutosArquivoDrive,
  TriagemAutosSalva,
  getTrilhaRitoPorTipo,
  mesclarTriagemNoDossie,
} from '../utils/dossiesProcessos';
import {
  LocalProcessingProgress,
  processVisualDocumentLocally,
  triggerSafeBlobDownload,
} from '../utils/localDocumentOcr';

export interface MinutaTriagemRedatorPayload {
  tipoDocumento: string;
  destinatario: string;
  assunto: string;
  referencia: string;
  corpo: string;
  processoSei?: string;
}

export interface ArchiveAutosPdfParams {
  file: File;
  pdfBase64: string;
  fileName: string;
  dossie?: DossieProcesso | null;
}

export interface ArchiveAutosPdfResult {
  success: boolean;
  fileUrl?: string;
  folderUrl?: string;
  zipFileName?: string;
  savingsPercent?: number;
  error?: string;
}

interface LoadedBatchFile {
  id: string;
  file: File;
  nomeArquivo: string;
  tamanhoKb: number;
  totalPaginas: number;
  paginasViaOcr: number;
  paginasTextoNativo: number;
  paginas: Array<{ numero: number; texto: string; metodo: string }>;
  arquivadoDrive?: TriagemAutosArquivoDrive;
}

export interface TriagemAutosPanelProps {
  /** Dossiê vinculado (quando aberto dentro de Sindicância, PAD, CAC/TAC ou Processo Adm.) */
  dossie?: DossieProcesso | null;
  /** Modo inicial da triagem */
  initialModo?: ModoTriagemAutos;
  /** Permite alternar entre os 4 modos de triagem */
  allowSwitchModo?: boolean;
  /** Callback para salvar a triagem aplicada no Dossiê */
  onSaveDossie?: (dossieAtualizado: DossieProcesso) => void;
  /** Callback para gerar diretamente uma etapa da trilha do Dossiê no Redator */
  onGerarEtapaNoRedator?: (dossie: DossieProcesso, etapa: EtapaRitoTemplate) => void;
  /** Callback para abrir a minuta sugerida (ofício/despacho/cobrança RH) direto no Redator Oficial */
  onAbrirMinutaNoRedator?: (payload: MinutaTriagemRedatorPayload) => void;
  /** Callback opcional para compactar e arquivar PDFs originais no Google Drive do Dossiê */
  onArchivePdfToDrive?: (params: ArchiveAutosPdfParams) => Promise<ArchiveAutosPdfResult>;
  driveConfigurado?: boolean;
  onShowToast?: (msg: string, title?: string, isError?: boolean) => void;
}

const MODO_TABS: Array<{
  id: ModoTriagemAutos;
  label: string;
  hint: string;
}> = [
  {
    id: 'SINDICANCIA_PAD',
    label: 'Sindicância / PAD',
    hint: 'Classifica peças do rito disciplinar, portarias, prorrogações, riscos de nulidade e próxima peça obrigatória.',
  },
  {
    id: 'PROCESSO_ADM',
    label: 'Processo Adm. & Contratos',
    hint: 'Audita checklist (DFD/TR, cotações, dotação, CNDs vencidas, parecer jurídico e vigência contratual).',
  },
  {
    id: 'REQUERIMENTO_RH',
    label: 'Requerimento RH (SGEP/SGRH)',
    hint: 'Confere comprovantes de férias, licenças, progressão ou averbação e lista exatamente o que falta cobrar.',
  },
  {
    id: 'OFICIO_DEMANDA',
    label: 'Ofício / Demanda Externa',
    hint: 'Lê demandas de MP, TCE, Judiciário ou Secretarias, detecta prazos expressos e prepara a resposta.',
  },
];

function inferModoFromDossie(dossie?: DossieProcesso | null): ModoTriagemAutos {
  if (!dossie) return 'SINDICANCIA_PAD';
  if (dossie.tipo === 'PROCESSO_ADM') return 'PROCESSO_ADM';
  return 'SINDICANCIA_PAD';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo para envio ao Drive.'));
    reader.readAsDataURL(file);
  });
}

function formatDateTimeBr(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function exportarRelatorioTriagemHtml(triagem: TriagemAutosSalva, tituloContexto: string): void {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Relatório de Triagem dos Autos — ${escapeHtml(tituloContexto)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 960px; margin: 28px auto; padding: 0 20px; line-height: 1.5; }
  h1 { font-size: 20px; margin: 0 0 6px; }
  h2 { font-size: 15px; margin: 24px 0 10px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  .meta { font-size: 12px; color: #475569; margin-bottom: 18px; }
  .box { border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; background: #f8fafc; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
  .alta { color: #b91c1c; font-weight: bold; }
  .media { color: #b45309; font-weight: bold; }
  .ok { color: #15803d; font-weight: bold; }
</style>
</head>
<body>
  <h1>Relatório de Triagem Inteligente de Autos</h1>
  <div class="meta">
    ${escapeHtml(tituloContexto)} · Gerado em ${escapeHtml(formatDateTimeBr(triagem.ultimaTriagemEm))} ·
    ${triagem.totalArquivosLidos} arquivo(s) · ${triagem.totalPaginasLidas} página(s) (${triagem.paginasViaOcr} via OCR local) ·
    Motor: ${escapeHtml(triagem.modeloUtilizado)}
  </div>
  <div class="box">
    <strong>Fase / Estado Atual:</strong> ${escapeHtml(triagem.faseAtualResumo)}<br/>
    <strong>Nível de Risco:</strong> ${escapeHtml(triagem.nivelRiscoGeral)}<br/>
    <strong>Situação Geral:</strong> ${escapeHtml(triagem.resumoSituacao)}<br/>
    <strong>Análise de Prazos:</strong> ${escapeHtml(triagem.analisePrazos)}<br/>
    <strong>Próxima Ação Sugerida:</strong> ${escapeHtml(triagem.proximaAcaoSugerida)}
  </div>
  <h2>Pendências, Riscos e Alertas (${triagem.pendencias.length})</h2>
  ${
    triagem.pendencias.length === 0
      ? '<p class="ok">Nenhuma pendência crítica localizada nesta triagem.</p>'
      : `<table><thead><tr><th>Severidade</th><th>Categoria</th><th>Pendência</th><th>Ação Recomendada</th></tr></thead><tbody>${triagem.pendencias
          .map(
            (p) =>
              `<tr><td class="${p.severidade === 'ALTA' ? 'alta' : 'media'}">${escapeHtml(p.severidade)}</td><td>${escapeHtml(
                p.categoria
              )}</td><td><strong>${escapeHtml(p.titulo)}</strong><br/>${escapeHtml(p.descricao)}</td><td>${escapeHtml(
                p.acaoRecomendada || '—'
              )}</td></tr>`
          )
          .join('')}</tbody></table>`
  }
  <h2>Inventário das Peças Identificadas (${triagem.pecasIdentificadas.length})</h2>
  <table>
    <thead><tr><th>Arquivo / Folhas</th><th>Tipo de Peça</th><th>Nº / Data</th><th>Situação</th><th>Resumo</th></tr></thead>
    <tbody>
      ${triagem.pecasIdentificadas
        .map(
          (pc) =>
            `<tr><td>${escapeHtml(pc.arquivo)}<br/><small>${escapeHtml(pc.folhas)}</small></td><td><strong>${escapeHtml(
              pc.tipoPeca
            )}</strong></td><td>${escapeHtml(pc.numeroDocumento || '—')}<br/>${escapeHtml(
              pc.dataDocumento || ''
            )}</td><td>${escapeHtml(pc.situacao)}</td><td>${escapeHtml(pc.resumo)}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const slug = tituloContexto
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  triggerSafeBlobDownload(blob, `triagem_autos_${slug || 'pmrc'}.html`);
}

export const TriagemAutosPanel: React.FC<TriagemAutosPanelProps> = ({
  dossie = null,
  initialModo,
  allowSwitchModo = true,
  onSaveDossie,
  onGerarEtapaNoRedator,
  onAbrirMinutaNoRedator,
  onArchivePdfToDrive,
  driveConfigurado = false,
  onShowToast,
}) => {
  const [modo, setModo] = useState<ModoTriagemAutos>(initialModo || inferModoFromDossie(dossie));
  const [filesLoaded, setFilesLoaded] = useState<LoadedBatchFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [skipAutoOcr, setSkipAutoOcr] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<{
    fileIndex: number;
    fileTotal: number;
    fileName: string;
    detail: LocalProcessingProgress | null;
  } | null>(null);

  const [mascararLgpd, setMascararLgpd] = useState(true);
  const [priorizarOllamaLocal, setPriorizarOllamaLocal] = useState(Boolean(dossie?.sigiloso ?? true));
  const [somenteLocal, setSomenteLocal] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisNotice, setAnalysisNotice] = useState<string | null>(null);
  const [triagemAtual, setTriagemAtual] = useState<TriagemAutosSalva | null>(dossie?.triagemAutos || null);
  const [archivingFileId, setArchivingFileId] = useState<string | null>(null);
  const [appliedSummary, setAppliedSummary] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ocrAbortRef = useRef<AbortController | null>(null);

  // Sincroniza quando o usuário troca de Dossiê no painel lateral
  useEffect(() => {
    setTriagemAtual(dossie?.triagemAutos || null);
    setModo(initialModo || inferModoFromDossie(dossie));
    setPriorizarOllamaLocal(Boolean(dossie?.sigiloso ?? true));
    setAppliedSummary(null);
    setAnalysisError(null);
    setAnalysisNotice(null);
  }, [dossie?.id, initialModo]);

  const trilhaDossie = useMemo(
    () => (dossie ? getTrilhaRitoPorTipo(dossie.tipo) : []),
    [dossie]
  );

  const totalPaginasBatch = useMemo(
    () => filesLoaded.reduce((acc, f) => acc + f.totalPaginas, 0),
    [filesLoaded]
  );
  const totalOcrBatch = useMemo(
    () => filesLoaded.reduce((acc, f) => acc + f.paginasViaOcr, 0),
    [filesLoaded]
  );

  const processIncomingFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList || []).filter((f) => {
      const lower = (f.name || '').toLowerCase();
      return (
        f.type === 'application/pdf' ||
        f.type.startsWith('image/') ||
        /\.(pdf|png|jpe?g|webp)$/i.test(lower)
      );
    });

    if (incoming.length === 0) {
      onShowToast?.('Selecione arquivos PDF ou imagens (PNG, JPG, WebP) dos autos.', 'Formato não suportado', true);
      return;
    }

    const capped = incoming.slice(0, Math.max(1, 25 - filesLoaded.length));
    const abortCtrl = new AbortController();
    ocrAbortRef.current = abortCtrl;
    setOcrRunning(true);
    setAnalysisError(null);

    const processed: LoadedBatchFile[] = [];
    try {
      for (let i = 0; i < capped.length; i++) {
        if (abortCtrl.signal.aborted) break;
        const f = capped[i];
        setOcrProgress({
          fileIndex: i + 1,
          fileTotal: capped.length,
          fileName: f.name,
          detail: {
            phase: 'LOADING',
            currentPage: 1,
            totalPages: 1,
            percent: 5,
            message: `Lendo "${f.name}" 100% no navegador...`,
          },
        });

        try {
          const res = await processVisualDocumentLocally(f, {
            signal: abortCtrl.signal,
            skipAutoOcr,
            maxPages: 30,
            onProgress: (detail) => {
              setOcrProgress({
                fileIndex: i + 1,
                fileTotal: capped.length,
                fileName: f.name,
                detail,
              });
            },
          });

          processed.push({
            id: `batch-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            file: f,
            nomeArquivo: res.fileName,
            tamanhoKb: Math.max(1, Math.round(f.size / 1024)),
            totalPaginas: res.totalPages,
            paginasViaOcr: res.ocrPagesCount,
            paginasTextoNativo: res.nativePagesCount,
            paginas: res.pages.map((p) => ({
              numero: p.pageNumber,
              texto: p.rawText || '',
              metodo: p.extractionMethod,
            })),
          });
        } catch (err: any) {
          onShowToast?.(
            `Não foi possível ler "${f.name}": ${err?.message || 'erro no OCR local'}`,
            'Aviso na Leitura',
            true
          );
        }
      }

      if (processed.length > 0) {
        setFilesLoaded((prev) => [...prev, ...processed]);
        const pagCount = processed.reduce((a, x) => a + x.totalPaginas, 0);
        onShowToast?.(
          `${processed.length} arquivo(s) lido(s) localmente (${pagCount} página(s)). Clique em "Fazer Triagem dos Autos" para analisar.`,
          'Leitura Local Concluída'
        );
      }
    } finally {
      ocrAbortRef.current = null;
      setOcrRunning(false);
      setOcrProgress(null);
    }
  };

  // Suporte a Ctrl+V de prints/imagens dos autos
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items || ocrRunning) return;
      const files: File[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          const f = items[i].getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        processIncomingFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  });

  const handleExecutarTriagem = async () => {
    if (filesLoaded.length === 0) {
      onShowToast?.('Envie ao menos um PDF ou imagem dos autos antes de iniciar a triagem.', 'Sem Documentos', true);
      return;
    }

    setAnalyzing(true);
    setAnalysisError(null);
    setAnalysisNotice(null);
    setAppliedSummary(null);

    try {
      const payload = {
        modo,
        documentos: filesLoaded.map((f) => ({
          nomeArquivo: f.nomeArquivo,
          totalPaginas: f.totalPaginas,
          paginasViaOcr: f.paginasViaOcr,
          paginas: f.paginas,
        })),
        contextoDossie: dossie
          ? {
              tipo: dossie.tipo,
              titulo: dossie.titulo,
              numeroProcesso: dossie.numeroProcesso,
              portariaInstauracao: dossie.portariaInstauracao,
              dataInstauracao: dossie.dataInstauracao,
              prazoDias: dossie.prazoDias,
              sigiloso: dossie.sigiloso,
              etapasTrilha: trilhaDossie.map((e) => ({
                id: e.id,
                fase: e.fase,
                titulo: e.titulo,
                obrigatoria: e.obrigatoria,
                palavrasChaveMatch: e.palavrasChaveMatch,
              })),
            }
          : undefined,
        preferenciasPrivacidade: {
          mascararLgpd,
          priorizarOllamaLocal,
          somenteLocal,
        },
      };

      const resp = await fetch('/api/ai/triagem-autos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success || !data?.triagem) {
        throw new Error(data?.error || `Falha HTTP ${resp.status} ao analisar os autos.`);
      }

      // Preserva eventuais links do Drive já arquivados na sessão
      const driveLinksSessao = filesLoaded
        .map((f) => f.arquivadoDrive)
        .filter((x): x is TriagemAutosArquivoDrive => Boolean(x));

      const triagemFinal: TriagemAutosSalva = {
        ...data.triagem,
        arquivosDrive:
          driveLinksSessao.length > 0
            ? driveLinksSessao
            : dossie?.triagemAutos?.arquivosDrive,
      };

      setTriagemAtual(triagemFinal);
      if (data.aviso) setAnalysisNotice(String(data.aviso));

      onShowToast?.(
        `Triagem concluída: ${triagemFinal.pecasIdentificadas.length} peça(s) classificada(s) e ${triagemFinal.pendencias.length} pendência(s) mapeada(s).`,
        'Triagem Concluída'
      );
    } catch (err: any) {
      const msg = err?.message || 'Não foi possível concluir a triagem dos autos.';
      setAnalysisError(msg);
      onShowToast?.(msg, 'Erro na Triagem', true);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAplicarNoDossie = () => {
    if (!dossie || !triagemAtual || !onSaveDossie) return;
    const res = mesclarTriagemNoDossie(dossie, triagemAtual);
    onSaveDossie(res.dossieAtualizado);
    const resumo = `Aplicado ao dossiê: ${res.etapasMarcadas} etapa(s) marcada(s), ${res.prorrogacoesAdicionadas} prorrogação(ões) e ${res.variaveisPreenchidas} dado(s) preenchido(s).`;
    setAppliedSummary(resumo);
    onShowToast?.(resumo, 'Dossiê Atualizado');
  };

  const handleArquivarNoDrive = async (item: LoadedBatchFile) => {
    if (!onArchivePdfToDrive) return;
    setArchivingFileId(item.id);
    try {
      const base64 = await fileToBase64(item.file);
      const res = await onArchivePdfToDrive({
        file: item.file,
        pdfBase64: base64,
        fileName: item.nomeArquivo,
        dossie,
      });
      if (!res.success) {
        throw new Error(res.error || 'Falha ao arquivar no Google Drive.');
      }
      const driveRef: TriagemAutosArquivoDrive = {
        nomeArquivo: res.zipFileName || item.nomeArquivo,
        fileUrl: res.fileUrl,
        folderUrl: res.folderUrl,
        arquivadoEm: new Date().toISOString(),
      };
      setFilesLoaded((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, arquivadoDrive: driveRef } : f))
      );
      if (triagemAtual) {
        const updatedTriagem: TriagemAutosSalva = {
          ...triagemAtual,
          arquivosDrive: [...(triagemAtual.arquivosDrive || []), driveRef],
        };
        setTriagemAtual(updatedTriagem);
        if (dossie && onSaveDossie) {
          onSaveDossie({
            ...dossie,
            triagemAutos: updatedTriagem,
            atualizadoEm: new Date().toISOString(),
          });
        }
      }
      onShowToast?.(
        `Arquivo "${item.nomeArquivo}" compactado e salvo na pasta do Dossiê no Google Drive${
          res.savingsPercent ? ` (${res.savingsPercent}% menor)` : ''
        }.`,
        'Arquivado no Drive'
      );
    } catch (err: any) {
      onShowToast?.(err?.message || 'Erro ao arquivar no Google Drive.', 'Erro Drive', true);
    } finally {
      setArchivingFileId(null);
    }
  };

  const proximaEtapaObj = useMemo(() => {
    if (!dossie || !triagemAtual?.proximaEtapaId) return null;
    return trilhaDossie.find((e) => e.id === triagemAtual.proximaEtapaId) || null;
  }, [dossie, triagemAtual, trilhaDossie]);

  const currentModoMeta = MODO_TABS.find((m) => m.id === modo) || MODO_TABS[0];

  const riscoTone =
    triagemAtual?.nivelRiscoGeral === 'CRITICO'
      ? 'text-rose-700 dark:text-rose-400'
      : triagemAtual?.nivelRiscoGeral === 'ATENCAO'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-emerald-700 dark:text-emerald-400';

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Seletor de Contexto */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Triagem Inteligente de Autos, Prazos e Pendências
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
            {currentModoMeta.hint}
          </p>
        </div>

        {allowSwitchModo && (
          <div className="flex items-center flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
            {MODO_TABS.map((tab) => {
              const active = modo === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setModo(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Área de Upload em Lote + Leitura 100% Local */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!ocrRunning && e.dataTransfer?.files) {
            processIncomingFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border border-dashed p-5 transition-colors ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
            : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/35'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              processIncomingFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Envie as folhas, portarias, certidões ou o PDF completo dos autos
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Arraste vários PDFs ou imagens (PNG/JPG/WebP), cole com Ctrl+V ou selecione do computador · OCR 100% local no navegador (até 30 págs./PDF).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={ocrRunning}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Selecionar PDFs / Folhas</span>
            </button>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={skipAutoOcr}
              onChange={(e) => setSkipAutoOcr(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Pular OCR em páginas escaneadas (mais rápido para PDFs digitais do SEI)</span>
          </label>
          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            Nenhum arquivo sai do dispositivo durante a leitura OCR
          </span>
        </div>

        {/* Barra de Progresso OCR Local */}
        {ocrRunning && ocrProgress && (
          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-slate-800 dark:text-slate-200 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 shrink-0" />
                <span className="truncate">
                  Arquivo {ocrProgress.fileIndex}/{ocrProgress.fileTotal}: {ocrProgress.fileName} —{' '}
                  {ocrProgress.detail?.message || 'Processando...'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => ocrAbortRef.current?.abort()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <StopCircle className="w-3 h-3" />
                <span>Cancelar OCR</span>
              </button>
            </div>
            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${Math.min(100, ocrProgress.detail?.percent || 10)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Lista de Arquivos Carregados + Controles de Privacidade e Disparo Sob Demanda */}
      {filesLoaded.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-700 dark:text-slate-300 font-medium tabular-nums">
              <strong className="text-slate-900 dark:text-white">{filesLoaded.length} arquivo(s)</strong>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{totalPaginasBatch} página(s)</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{totalOcrBatch} via OCR local</span>
            </div>
            <button
              type="button"
              onClick={() => setFilesLoaded([])}
              disabled={analyzing || ocrRunning}
              className="text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-50"
            >
              Limpar lote
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
            {filesLoaded.map((item) => (
              <div
                key={item.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {item.nomeArquivo}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    <span>{item.totalPaginas} pág.</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{item.tamanhoKb} KB</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>
                      {item.paginasViaOcr > 0
                        ? `${item.paginasViaOcr} OCR local / ${item.paginasTextoNativo} nativo`
                        : 'Texto digital nativo'}
                    </span>
                    {item.arquivadoDrive?.fileUrl && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <a
                          href={item.arquivadoDrive.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 dark:text-emerald-400 underline font-semibold"
                        >
                          Salvo no Drive
                        </a>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onArchivePdfToDrive && item.file.name.toLowerCase().endsWith('.pdf') && !item.arquivadoDrive && (
                    <button
                      type="button"
                      disabled={archivingFileId === item.id || !driveConfigurado}
                      onClick={() => handleArquivarNoDrive(item)}
                      title={
                        driveConfigurado
                          ? 'Compactar e salvar PDF na pasta do Dossiê no Google Drive'
                          : 'Configure a pasta de Dossiês no Google Drive na Central de Integrações'
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-45"
                    >
                      {archivingFileId === item.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <CloudUpload className="w-3 h-3" />
                      )}
                      <span>Arquivar Drive</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFilesLoaded((prev) => prev.filter((x) => x.id !== item.id))}
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    title="Remover arquivo da triagem"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Barra de Privacidade + Botão Principal Sob Demanda */}
          <div className="px-4 py-3 bg-slate-50/80 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mascararLgpd}
                  onChange={(e) => setMascararLgpd(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Mascarar dados LGPD</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={priorizarOllamaLocal}
                  onChange={(e) => setPriorizarOllamaLocal(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Priorizar Ollama Local (sigilo)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={somenteLocal}
                  onChange={(e) => {
                    setSomenteLocal(e.target.checked);
                    if (e.target.checked) setPriorizarOllamaLocal(true);
                  }}
                  className="rounded border-slate-300 text-slate-700 focus:ring-slate-500"
                />
                <span>Somente Local (sem nuvem)</span>
              </label>
            </div>

            <button
              type="button"
              disabled={analyzing || ocrRunning}
              onClick={handleExecutarTriagem}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Analisando autos e prazos...</span>
                </>
              ) : (
                <>
                  <ScanEye className="w-3.5 h-3.5" />
                  <span>Fazer Triagem dos Autos</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {analysisError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
          <strong>Erro na triagem:</strong> {analysisError}
        </div>
      )}

      {analysisNotice && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {analysisNotice}
        </div>
      )}

      {appliedSummary && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{appliedSummary}</span>
        </div>
      )}

      {/* Resultado Estruturado da Triagem (Salvo ou Recém-Executado) */}
      {triagemAtual ? (
        <div className="space-y-4">
          {/* Resumo Executivo + Barra de Ações em 1 Clique */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>Última triagem: {formatDateTimeBr(triagemAtual.ultimaTriagemEm)}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{triagemAtual.totalArquivosLidos} arquivo(s)</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{triagemAtual.totalPaginasLidas} pág.</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{triagemAtual.modeloUtilizado}</span>
                </div>
                <h5 className="text-base font-bold text-slate-900 dark:text-white">
                  {triagemAtual.faseAtualResumo}
                </h5>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {triagemAtual.resumoSituacao}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {dossie && onSaveDossie && (
                  <button
                    type="button"
                    onClick={handleAplicarNoDossie}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>Aplicar ao Dossiê</span>
                  </button>
                )}

                {dossie && proximaEtapaObj && onGerarEtapaNoRedator && (
                  <button
                    type="button"
                    onClick={() => onGerarEtapaNoRedator(dossie, proximaEtapaObj)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Gerar: {proximaEtapaObj.titulo.slice(0, 28)}</span>
                  </button>
                )}

                {triagemAtual.minutaSugerida?.corpoSugerido && onAbrirMinutaNoRedator && (
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirMinutaNoRedator({
                        tipoDocumento: triagemAtual.minutaSugerida!.tipoDocumento || 'OFICIO',
                        destinatario: triagemAtual.minutaSugerida!.destinatario || '',
                        assunto: triagemAtual.minutaSugerida!.assunto || '',
                        referencia:
                          triagemAtual.minutaSugerida!.referencia ||
                          triagemAtual.dadosExtraidos?.numeroProcesso ||
                          dossie?.numeroProcesso ||
                          '',
                        corpo: triagemAtual.minutaSugerida!.corpoSugerido,
                        processoSei:
                          triagemAtual.dadosExtraidos?.numeroProcesso || dossie?.numeroProcesso,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FilePen className="w-3.5 h-3.5" />
                    <span>Abrir Minuta no Redator</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    exportarRelatorioTriagemHtml(
                      triagemAtual,
                      dossie ? `${dossie.titulo} (${dossie.numeroProcesso || dossie.tipo})` : currentModoMeta.label
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Relatório HTML</span>
                </button>
              </div>
            </div>

            {/* Faixa de Situação de Prazos, Risco e Próximo Passo */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Situação de Risco &amp; Privacidade
                </div>
                <div className={`text-sm font-bold mt-1 ${riscoTone}`}>
                  {triagemAtual.nivelRiscoGeral === 'CRITICO'
                    ? 'Atenção Crítica / Pendências Graves'
                    : triagemAtual.nivelRiscoGeral === 'ATENCAO'
                    ? 'Atenção Moderada'
                    : 'Autos Regulares'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {triagemAtual.modoPrivacidade === 'OLLAMA_LOCAL'
                    ? 'Processado 100% no Ollama Local'
                    : triagemAtual.modoPrivacidade === 'HEURISTICO_LOCAL'
                    ? 'Análise estrutural local (sem nuvem)'
                    : 'Dados sensíveis mascarados (LGPD)'}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Análise de Prazos &amp; Prorrogações
                </div>
                <p className="text-xs text-slate-800 dark:text-slate-200 mt-1 leading-relaxed">
                  {triagemAtual.analisePrazos}
                </p>
                {triagemAtual.prorrogacoesDetectadas && triagemAtual.prorrogacoesDetectadas.length > 0 && (
                  <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 mt-1 tabular-nums">
                    {triagemAtual.prorrogacoesDetectadas.length} prorrogação(ões) localizada(s) nos autos
                  </p>
                )}
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Próxima Providência Recomendada
                </div>
                <p className="text-xs text-slate-800 dark:text-slate-200 mt-1 leading-relaxed">
                  {triagemAtual.proximaAcaoSugerida}
                </p>
              </div>
            </div>
          </div>

          {/* Pendências, Riscos de Nulidade e Checklist */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Pendências */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h6 className="text-xs font-bold text-slate-900 dark:text-white">
                  Pendências, Prazos e Riscos de Nulidade ({triagemAtual.pendencias.length})
                </h6>
              </div>
              {triagemAtual.pendencias.length === 0 ? (
                <div className="p-4 text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Nenhuma pendência crítica detectada nos autos enviados.</span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {triagemAtual.pendencias.map((pend) => {
                    const etapaPend =
                      dossie && pend.etapaSugeridaId
                        ? trilhaDossie.find((e) => e.id === pend.etapaSugeridaId)
                        : null;
                    return (
                      <div key={pend.id} className="p-3.5 space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {pend.titulo}
                          </div>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              pend.severidade === 'ALTA'
                                ? 'text-rose-700 dark:text-rose-400'
                                : pend.severidade === 'MEDIA'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {pend.severidade} · {pend.categoria.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                          {pend.descricao}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          {pend.acaoRecomendada && (
                            <span className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                              Ação: {pend.acaoRecomendada}
                            </span>
                          )}
                          {dossie && etapaPend && onGerarEtapaNoRedator && (
                            <button
                              type="button"
                              onClick={() => onGerarEtapaNoRedator(dossie, etapaPend)}
                              className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                            >
                              Gerar peça no Redator →
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Checklist Documental */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h6 className="text-xs font-bold text-slate-900 dark:text-white">
                  Checklist de Documentos e Peças Exigidas
                </h6>
                {triagemAtual.checklistDocumentos && triagemAtual.checklistDocumentos.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {triagemAtual.checklistDocumentos.filter((c) => c.presente).length}/
                    {triagemAtual.checklistDocumentos.length} presentes
                  </span>
                )}
              </div>
              {!triagemAtual.checklistDocumentos || triagemAtual.checklistDocumentos.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                  Nenhum item de checklist estruturado para este tipo de documento.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                  {triagemAtual.checklistDocumentos.map((chk, idx) => (
                    <div key={`${chk.item}-${idx}`} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div className="flex items-start gap-2 min-w-0">
                        {chk.presente ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{chk.item}</div>
                          {chk.observacao && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {chk.observacao}
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          chk.presente
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {chk.presente ? 'Consta' : 'Faltante'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Tabela Densa: Inventário das Peças Identificadas */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h6 className="text-xs font-bold text-slate-900 dark:text-white">
                Inventário das Peças Identificadas nos Autos ({triagemAtual.pecasIdentificadas.length})
              </h6>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3 font-semibold">Arquivo / Folhas</th>
                    <th className="py-2.5 px-3 font-semibold">Peça Classificada</th>
                    <th className="py-2.5 px-3 font-semibold">Nº / Data</th>
                    <th className="py-2.5 px-3 font-semibold">Situação</th>
                    <th className="py-2.5 px-3 font-semibold">Síntese Factual</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {triagemAtual.pecasIdentificadas.map((pc) => (
                    <tr key={pc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-medium text-slate-900 dark:text-slate-100 max-w-[200px] truncate" title={pc.arquivo}>
                          {pc.arquivo}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {pc.folhas}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top font-semibold text-slate-800 dark:text-slate-200">
                        {pc.tipoPeca}
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <div>{pc.numeroDocumento || '—'}</div>
                        {pc.dataDocumento && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{pc.dataDocumento}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap font-semibold">
                        <span
                          className={
                            pc.situacao === 'VENCIDO'
                              ? 'text-rose-700 dark:text-rose-400'
                              : pc.situacao === 'ATENCAO' || pc.situacao === 'PENDENTE'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {pc.situacao}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top text-slate-600 dark:text-slate-300 max-w-md">
                        {pc.resumo}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Dados Extraídos Automaticamente (se houver) */}
          {triagemAtual.dadosExtraidos &&
            Object.values(triagemAtual.dadosExtraidos).some((v) =>
              Array.isArray(v) ? v.length > 0 : Boolean(v)
            ) && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h6 className="font-bold text-slate-900 dark:text-white">
                    Dados Extraídos dos Autos (prontos para preencher o Dossiê)
                  </h6>
                  {dossie && onSaveDossie && (
                    <button
                      type="button"
                      onClick={handleAplicarNoDossie}
                      className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Preencher campos vazios no Dossiê
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-[11px] text-slate-700 dark:text-slate-300">
                  {triagemAtual.dadosExtraidos.numeroProcesso && (
                    <div>
                      <span className="text-slate-500">Processo/SEI: </span>
                      <strong className="font-mono">{triagemAtual.dadosExtraidos.numeroProcesso}</strong>
                    </div>
                  )}
                  {triagemAtual.dadosExtraidos.portariaInstauracao && (
                    <div>
                      <span className="text-slate-500">Portaria: </span>
                      <strong>{triagemAtual.dadosExtraidos.portariaInstauracao}</strong>
                    </div>
                  )}
                  {triagemAtual.dadosExtraidos.dataInstauracao && (
                    <div>
                      <span className="text-slate-500">Data Instauração: </span>
                      <strong className="font-mono">{triagemAtual.dadosExtraidos.dataInstauracao}</strong>
                    </div>
                  )}
                  {triagemAtual.dadosExtraidos.investigadoNome && (
                    <div>
                      <span className="text-slate-500">Servidor/Investigado: </span>
                      <strong>{triagemAtual.dadosExtraidos.investigadoNome}</strong>
                    </div>
                  )}
                  {triagemAtual.dadosExtraidos.investigadoMatricula && (
                    <div>
                      <span className="text-slate-500">Matrícula: </span>
                      <strong className="font-mono">{triagemAtual.dadosExtraidos.investigadoMatricula}</strong>
                    </div>
                  )}
                  {triagemAtual.dadosExtraidos.enquadramentoLegal && (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <span className="text-slate-500">Base Legal / Enquadramento: </span>
                      <strong>{triagemAtual.dadosExtraidos.enquadramentoLegal}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-2">
          <FolderOpen className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Nenhuma triagem de autos realizada ainda
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            Envie os PDFs ou folhas digitalizadas acima para que o OCR local leia o conteúdo e a triagem identifique o estado atual, prazos, certidões vencidas e pendências.
          </p>
        </div>
      )}
    </div>
  );
};

interface TriagemAutosModalProps extends TriagemAutosPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TriagemAutosModal: React.FC<TriagemAutosModalProps> = ({
  isOpen,
  onClose,
  ...panelProps
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5">
      <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <ScanEye className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Central de Triagem Inteligente de Autos &amp; Documentos
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                OCR 100% local · Proteção LGPD · Sindicâncias, PAD, Processos Administrativos, Requerimentos RH e Ofícios
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            title="Fechar Triagem de Autos"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <TriagemAutosPanel {...panelProps} />
        </div>
      </div>
    </div>
  );
};
