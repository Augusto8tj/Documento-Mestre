import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ClipboardPaste,
  CloudUpload,
  Download,
  ExternalLink,
  EyeOff,
  FileCheck2,
  FilePen,
  FileText,
  FolderOpen,
  FolderPlus,
  Loader2,
  Lock,
  MessageSquare,
  ScanEye,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  StopCircle,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DossieMatchCandidato,
  DossieProcesso,
  EtapaRitoTemplate,
  ModoTriagemAutos,
  STATUS_PROCESSO_LABELS,
  TIPO_PROCESSO_META,
  TipoProcessoDossie,
  TriagemAutosArquivoDrive,
  TriagemAutosSalva,
  calcularSituacaoPrazoDossie,
  construirNovoDossieDaTriagem,
  getTrilhaRitoPorTipo,
  localizarDossiesCorrespondentes,
  mesclarTriagemNoDossie,
} from '../utils/dossiesProcessos';
import {
  LocalDocumentLoadResult,
  LocalProcessingProgress,
  processVisualDocumentLocally,
  triggerSafeBlobDownload,
} from '../utils/localDocumentOcr';
import { extractLocalTextForTriage } from '../utils/documentUpload';
import { LgpdVisualConfirmPayload, LgpdVisualRedactionModal } from './LgpdVisualRedactionModal';

export type ModoTriagemEntrada = 'AUTO' | ModoTriagemAutos;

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
  file?: File;
  nomeArquivo: string;
  tamanhoKb: number;
  totalPaginas: number;
  paginasViaOcr: number;
  paginasTextoNativo: number;
  paginas: Array<{ numero: number; texto: string; metodo: string }>;
  localDocResult?: LocalDocumentLoadResult;
  tarjadoLgpd?: boolean;
  arquivadoDrive?: TriagemAutosArquivoDrive;
}

interface QaMensagem {
  id: string;
  pergunta: string;
  resposta: string;
  modeloUtilizado?: string;
  latenciaMs?: number;
}

export interface TriagemAutosPanelProps {
  /** Dossiê vinculado (quando aberto dentro de Sindicância, PAD, CAC/TAC ou Processo Adm.) */
  dossie?: DossieProcesso | null;
  /** Lista de dossiês visíveis no escopo para cruzamento automático no modo avulso */
  dossiesExistentes?: DossieProcesso[];
  /** Secretaria ativa do usuário para pré-preenchimento ao lançar novo dossiê */
  activeSecretaria?: string;
  /** Secretarias disponíveis no escopo do usuário */
  secretariasDisponiveis?: string[];
  /** Nome do servidor logado (criadoPor ao lançar novo dossiê) */
  currentUserNome?: string;
  /** Modo inicial da triagem ('AUTO' por padrão no modo avulso) */
  initialModo?: ModoTriagemEntrada;
  /** Permite alternar entre os modos de triagem */
  allowSwitchModo?: boolean;
  /** Callback para salvar a triagem aplicada no Dossiê atual */
  onSaveDossie?: (dossieAtualizado: DossieProcesso) => void;
  /** Callback para criar e abrir um novo Dossiê lançado a partir da triagem */
  onCreateAndOpenDossie?: (novoDossie: DossieProcesso, gerarEtapa?: EtapaRitoTemplate) => void;
  /** Callback para atualizar um Dossiê existente encontrado no radar e abri-lo */
  onUpdateAndOpenDossie?: (dossieAtualizado: DossieProcesso, gerarEtapa?: EtapaRitoTemplate) => void;
  /** Callback para abrir diretamente um Dossiê existente pelo ID */
  onAbrirDossieExistente?: (dossieId: string) => void;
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
  id: ModoTriagemEntrada;
  label: string;
  hint: string;
}> = [
  {
    id: 'AUTO',
    label: 'Automático',
    hint: 'Identifica sozinho se é Sindicância, PAD, CAC/TAC, Processo Adm., Requerimento RH ou Ofício e aponta o próximo passo.',
  },
  {
    id: 'SINDICANCIA_PAD',
    label: 'Sindicância / PAD',
    hint: 'Classifica peças do rito disciplinar, portarias, prorrogações, riscos de nulidade e próxima peça obrigatória.',
  },
  {
    id: 'PROCESSO_ADM',
    label: 'Processo Adm.',
    hint: 'Audita checklist (DFD/TR, cotações, dotação, CNDs vencidas, parecer jurídico e vigência contratual).',
  },
  {
    id: 'REQUERIMENTO_RH',
    label: 'Requerimento RH',
    hint: 'Confere comprovantes de férias, licenças, progressão ou averbação e lista exatamente o que falta cobrar.',
  },
  {
    id: 'OFICIO_DEMANDA',
    label: 'Ofício / Demanda',
    hint: 'Lê demandas de MP, TCE, Judiciário ou Secretarias, detecta prazos expressos e prepara a resposta.',
  },
];

const MODO_RESULTADO_LABEL: Record<ModoTriagemAutos, string> = {
  SINDICANCIA_PAD: 'Sindicância / PAD / Disciplinar',
  PROCESSO_ADM: 'Processo Administrativo & Contratos',
  REQUERIMENTO_RH: 'Requerimento Funcional (RH)',
  OFICIO_DEMANDA: 'Ofício / Demanda Externa',
};

function inferModoFromDossie(dossie?: DossieProcesso | null): ModoTriagemEntrada {
  if (!dossie) return 'AUTO';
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

function exportRelatorioTriagemHtml(triagem: TriagemAutosSalva, dossie?: DossieProcesso | null) {
  const titulo = dossie?.titulo || triagem.tituloSugerido || 'Triagem Inteligente de Autos';
  const subtitulo = dossie
    ? `${dossie.numeroProcesso || 'Sem nº SEI'} · ${dossie.portariaInstauracao || 'Sem portaria'} · ${dossie.secretaria}`
    : `Modo: ${MODO_RESULTADO_LABEL[triagem.modo] || triagem.modo}`;

  const pecasRows = (triagem.pecasIdentificadas || [])
    .map(
      (p, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(p.tipoPeca)}</strong><br/><span class="muted">${escapeHtml(p.arquivo)} (${escapeHtml(p.folhas)})</span></td>
        <td>${escapeHtml(p.numeroDocumento || '—')}</td>
        <td>${escapeHtml(p.dataDocumento || '—')}</td>
        <td>${escapeHtml(p.situacao)}</td>
        <td>${escapeHtml(p.resumo)}</td>
      </tr>`
    )
    .join('');

  const pendenciasHtml =
    (triagem.pendencias || []).length > 0
      ? (triagem.pendencias || [])
          .map(
            (p) => `
          <div class="card">
            <div class="card-title">[${escapeHtml(p.severidade)} · ${escapeHtml(p.categoria)}] ${escapeHtml(p.titulo)}</div>
            <p>${escapeHtml(p.descricao)}</p>
            ${p.acaoRecomendada ? `<p class="muted"><strong>Ação recomendada:</strong> ${escapeHtml(p.acaoRecomendada)}</p>` : ''}
          </div>`
          )
          .join('')
      : '<p class="muted">Nenhuma pendência crítica registrada nesta triagem.</p>';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Relatório de Triagem — ${escapeHtml(titulo)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; max-width: 960px; margin: 32px auto; padding: 0 24px; line-height: 1.5; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; margin: 24px 0 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
  .muted { color: #64748b; font-size: 12px; }
  .summary { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin-top: 14px; }
  .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 8px; }
  .card-title { font-weight: 700; font-size: 13px; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #e2e8f0; padding: 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 600; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <h1>Relatório de Triagem de Autos &amp; Documentos</h1>
  <div class="muted">${escapeHtml(titulo)} · ${escapeHtml(subtitulo)}</div>
  <div class="muted">Gerado em ${escapeHtml(formatDateTimeBr(triagem.ultimaTriagemEm))} · Motor: ${escapeHtml(triagem.modeloUtilizado)} · ${triagem.totalArquivosLidos} arquivo(s), ${triagem.totalPaginasLidas} pág. (${triagem.paginasViaOcr} via OCR local)</div>

  <div class="summary">
    <div><strong>Estado Atual:</strong> ${escapeHtml(triagem.faseAtualResumo)}</div>
    <p>${escapeHtml(triagem.resumoSituacao)}</p>
    <div><strong>Análise de Prazos:</strong> ${escapeHtml(triagem.analisePrazos)}</div>
    <div style="margin-top:6px;"><strong>Próxima Ação Sugerida:</strong> ${escapeHtml(triagem.proximaAcaoSugerida)}</div>
  </div>

  <h2>Pendências e Riscos Identificados (${(triagem.pendencias || []).length})</h2>
  ${pendenciasHtml}

  <h2>Inventário das Peças Localizadas (${(triagem.pecasIdentificadas || []).length})</h2>
  <table>
    <thead>
      <tr><th>#</th><th>Peça / Arquivo</th><th>Número</th><th>Data</th><th>Situação</th><th>Resumo</th></tr>
    </thead>
    <tbody>${pecasRows || '<tr><td colspan="6">Nenhuma peça listada.</td></tr>'}</tbody>
  </table>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const slug = titulo
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  triggerSafeBlobDownload(blob, `relatorio_triagem_${slug || 'autos'}.html`);
}

function isVisualOcrFile(file: File): boolean {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  return (
    ext === 'pdf' ||
    file.type === 'application/pdf' ||
    ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ||
    file.type.startsWith('image/')
  );
}

export const TriagemAutosPanel: React.FC<TriagemAutosPanelProps> = ({
  dossie,
  dossiesExistentes = [],
  activeSecretaria = '',
  secretariasDisponiveis = [],
  currentUserNome = 'Servidor',
  initialModo,
  allowSwitchModo = true,
  onSaveDossie,
  onCreateAndOpenDossie,
  onUpdateAndOpenDossie,
  onAbrirDossieExistente,
  onGerarEtapaNoRedator,
  onAbrirMinutaNoRedator,
  onArchivePdfToDrive,
  driveConfigurado = false,
  onShowToast,
}) => {
  const [modo, setModo] = useState<ModoTriagemEntrada>(
    initialModo || (dossie ? inferModoFromDossie(dossie) : 'AUTO')
  );
  const [batchFiles, setBatchFiles] = useState<LoadedBatchFile[]>([]);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  const [isReadingOcr, setIsReadingOcr] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<LocalProcessingProgress | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [archivingFileId, setArchivingFileId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [avisoMsg, setAvisoMsg] = useState('');

  // Preferências LGPD / privacidade
  const [mascararLgpd, setMascararLgpd] = useState(true);
  const [priorizarOllamaLocal, setPriorizarOllamaLocal] = useState(Boolean(dossie?.sigiloso));
  const [somenteLocal, setSomenteLocal] = useState(false);

  // Modal de Revisão Visual LGPD (tarja/mosaico irreversível)
  const [visualRedactionTargetId, setVisualRedactionTargetId] = useState<string | null>(null);

  // Resultado da triagem (inicializa com a última salva no dossiê, se houver)
  const [triagem, setTriagem] = useState<TriagemAutosSalva | null>(dossie?.triagemAutos || null);
  const [activeResultTab, setActiveResultTab] = useState<
    'pendencias' | 'pecas' | 'checklist' | 'dados' | 'minuta' | 'perguntar'
  >('pendencias');
  const [appliedSummary, setAppliedSummary] = useState<string>('');

  // Radar de Processos & Dossiês (modo avulso)
  const [forceCreateNewDossie, setForceCreateNewDossie] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');
  const [draftTipo, setDraftTipo] = useState<TipoProcessoDossie>('SINDICANCIA');
  const [draftTitulo, setDraftTitulo] = useState('');
  const [draftNumeroProc, setDraftNumeroProc] = useState('');
  const [draftPortaria, setDraftPortaria] = useState('');
  const [draftDataInst, setDraftDataInst] = useState('');
  const [draftPrazoDias, setDraftPrazoDias] = useState(30);
  const [draftSecretaria, setDraftSecretaria] = useState(activeSecretaria || secretariasDisponiveis[0] || '');
  const [draftSigiloso, setDraftSigiloso] = useState(true);
  const [dossieLaunchedMsg, setDossieLaunchedMsg] = useState('');

  // Perguntas sob demanda (Q&A sobre os documentos)
  const [qaInput, setQaInput] = useState('');
  const [isAskingQa, setIsAskingQa] = useState(false);
  const [qaMensagens, setQaMensagens] = useState<QaMensagem[]>([]);
  const [qaError, setQaError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ocrAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (dossie) {
      setTriagem(dossie.triagemAutos || null);
      setPriorizarOllamaLocal(Boolean(dossie.sigiloso));
      if (!initialModo) {
        setModo(inferModoFromDossie(dossie));
      }
      setAppliedSummary('');
    }
  }, [dossie?.id]);

  // Calcula correspondências com Dossiês existentes no modo avulso
  const dossieMatches: DossieMatchCandidato[] = useMemo(() => {
    if (dossie || !triagem) return [];
    return localizarDossiesCorrespondentes(triagem, dossiesExistentes);
  }, [dossie, triagem, dossiesExistentes]);

  // Sincroniza formulário rápido de lançamento sempre que chegar nova triagem
  useEffect(() => {
    if (!triagem || dossie) return;
    const ex = triagem.dadosExtraidos || {};
    const tipoDef: TipoProcessoDossie =
      triagem.tipoDossieSugerido ||
      (triagem.modo === 'SINDICANCIA_PAD' ? 'SINDICANCIA' : 'PROCESSO_ADM');
    const meta = TIPO_PROCESSO_META[tipoDef];
    setDraftTipo(tipoDef);
    setDraftTitulo(
      triagem.tituloSugerido ||
        [meta.sigla, ex.portariaInstauracao || ex.numeroProcesso, ex.investigadoNome ? `— ${ex.investigadoNome}` : '']
          .filter(Boolean)
          .join(' ') ||
        `${meta.label} (${new Date().toLocaleDateString('pt-BR')})`
    );
    setDraftNumeroProc(ex.numeroProcesso || triagem.minutaSugerida?.referencia || '');
    setDraftPortaria(ex.portariaInstauracao || '');
    setDraftDataInst(ex.dataInstauracao || new Date().toISOString().slice(0, 10));
    setDraftPrazoDias(triagem.prazoDiasSugerido || meta.prazoPadraoDias);
    setDraftSecretaria(activeSecretaria || secretariasDisponiveis[0] || '');
    setDraftSigiloso(
      triagem.sigilosoSugerido ?? (tipoDef === 'SINDICANCIA' || tipoDef === 'PAD' || tipoDef === 'CAC_TAC')
    );
    setForceCreateNewDossie(false);
    setDossieLaunchedMsg('');
    if (dossieMatches.length > 0) {
      setSelectedMatchId(dossieMatches[0].dossie.id);
    } else {
      setSelectedMatchId('');
    }
  }, [triagem, dossie]);

  const trilhaAtiva = useMemo(() => {
    if (dossie) return getTrilhaRitoPorTipo(dossie.tipo);
    const tipoRef = triagem?.tipoDossieSugerido || draftTipo;
    return tipoRef ? getTrilhaRitoPorTipo(tipoRef) : [];
  }, [dossie, triagem?.tipoDossieSugerido, draftTipo]);

  const proximaEtapaObj = useMemo(() => {
    if (!triagem?.proximaEtapaId) return undefined;
    return trilhaAtiva.find((e) => e.id === triagem.proximaEtapaId);
  }, [triagem?.proximaEtapaId, trilhaAtiva]);

  const visualRedactionTarget = useMemo(
    () => batchFiles.find((b) => b.id === visualRedactionTargetId) || null,
    [batchFiles, visualRedactionTargetId]
  );

  const shouldShowDossieRadar = useMemo(() => {
    if (dossie || !triagem) return false;
    if (!onCreateAndOpenDossie && !onUpdateAndOpenDossie) return false;
    return (
      triagem.modo === 'SINDICANCIA_PAD' ||
      triagem.modo === 'PROCESSO_ADM' ||
      Boolean(triagem.tipoDossieSugerido) ||
      dossieMatches.length > 0
    );
  }, [dossie, triagem, onCreateAndOpenDossie, onUpdateAndOpenDossie, dossieMatches.length]);

  const totalPaginasLote = useMemo(
    () => batchFiles.reduce((acc, f) => acc + f.totalPaginas, 0),
    [batchFiles]
  );

  const totalOcrLote = useMemo(
    () => batchFiles.reduce((acc, f) => acc + f.paginasViaOcr, 0),
    [batchFiles]
  );

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []).filter((f) => f && f.size > 0);
    if (files.length === 0) return;

    const espacoRestante = Math.max(0, 25 - batchFiles.length);
    if (espacoRestante === 0) {
      setErrorMsg('Limite máximo de 25 arquivos por lote atingido.');
      return;
    }

    const selecionados = files.slice(0, espacoRestante);
    setErrorMsg('');
    setAvisoMsg('');
    setIsReadingOcr(true);

    const controller = new AbortController();
    ocrAbortRef.current = controller;

    const novosItens: LoadedBatchFile[] = [];

    try {
      for (let i = 0; i < selecionados.length; i++) {
        if (controller.signal.aborted) break;
        const file = selecionados[i];

        if (isVisualOcrFile(file)) {
          const result = await processVisualDocumentLocally(file, {
            maxPages: 30,
            signal: controller.signal,
            onProgress: (p) => {
              setOcrProgress({
                ...p,
                message: `[${i + 1}/${selecionados.length}] ${file.name} — ${p.message}`,
              });
            },
          });

          const paginasViaOcr = result.pages.filter((p) => p.extractionMethod === 'OCR_LOCAL').length;
          const paginasTextoNativo = result.pages.length - paginasViaOcr;

          novosItens.push({
            id: `file-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            file,
            nomeArquivo: file.name,
            tamanhoKb: Math.max(1, Math.round(file.size / 1024)),
            totalPaginas: result.pages.length,
            paginasViaOcr,
            paginasTextoNativo,
            paginas: result.pages.map((p) => ({
              numero: p.pageNumber,
              texto: p.rawText || '',
              metodo: p.extractionMethod,
            })),
            localDocResult: result,
          });
        } else {
          // DOCX, ODT, DOC, RTF, TXT, HTML, CSV — leitura 100% local via documentUpload
          setOcrProgress({
            phase: 'LOADING',
            currentPage: i + 1,
            totalPages: selecionados.length,
            percent: Math.round(((i + 0.5) / selecionados.length) * 100),
            message: `[${i + 1}/${selecionados.length}] Lendo ${file.name} localmente...`,
          });

          const extRes = await extractLocalTextForTriage(file);
          novosItens.push({
            id: `file-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            file,
            nomeArquivo: file.name,
            tamanhoKb: Math.max(1, Math.round(file.size / 1024)),
            totalPaginas: extRes.paginas || 1,
            paginasViaOcr: 0,
            paginasTextoNativo: extRes.paginas || 1,
            paginas: [
              {
                numero: 1,
                texto: extRes.texto || '',
                metodo: 'texto_nativo',
              },
            ],
          });
        }
      }

      if (novosItens.length > 0) {
        setBatchFiles((prev) => [...prev, ...novosItens]);
        onShowToast?.(
          `${novosItens.length} documento(s) lido(s) localmente. Clique em "Analisar e Encaminhar" para iniciar.`,
          'Leitura local concluída'
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('cancelad')) {
        setAvisoMsg('Leitura local interrompida pelo usuário. Os arquivos já concluídos foram mantidos na fila.');
      } else {
        setErrorMsg(err?.message || 'Erro ao ler um dos arquivos enviados.');
      }
    } finally {
      setIsReadingOcr(false);
      setOcrProgress(null);
      ocrAbortRef.current = null;
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Suporte a Ctrl+V de imagem/print diretamente na Central Unificada
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          const f = items[i].getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        handleFilesSelected(pastedFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleCancelOcr = () => {
    ocrAbortRef.current?.abort();
  };

  const handleRemoveFile = (id: string) => {
    setBatchFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleClearBatch = () => {
    setBatchFiles([]);
    setPastedText('');
    setPastedTitle('');
    setErrorMsg('');
    setAvisoMsg('');
  };

  const handleConfirmVisualRedaction = (payload: LgpdVisualConfirmPayload) => {
    if (!visualRedactionTargetId) return;
    setBatchFiles((prev) =>
      prev.map((item) => {
        if (item.id !== visualRedactionTargetId) return item;
        return {
          ...item,
          tarjadoLgpd: true,
          paginas: [
            {
              numero: 1,
              texto: payload.sanitizedText || item.paginas.map((p) => p.texto).join('\n'),
              metodo: 'sanitizado_visual_lgpd',
            },
          ],
        };
      })
    );
    setVisualRedactionTargetId(null);
    onShowToast?.(
      `Proteção visual aplicada (${payload.totalVisualRedactions} tarja(s) + ${payload.totalMaskedTextItems} mascaramento(s) LGPD).`,
      'Documento tarjado'
    );
  };

  const handleExecutarTriagem = async () => {
    const temTextoColado = pastedText.trim().length >= 15;
    if (batchFiles.length === 0 && !temTextoColado) {
      setErrorMsg('Adicione ao menos um arquivo (PDF, imagem, Word/ODT) ou cole um texto antes de analisar.');
      return;
    }

    setErrorMsg('');
    setAvisoMsg('');
    setAppliedSummary('');
    setDossieLaunchedMsg('');
    setQaMensagens([]);
    setIsAnalyzing(true);

    try {
      const docsPayload = batchFiles.map((f) => ({
        nomeArquivo: f.nomeArquivo,
        totalPaginas: f.totalPaginas,
        paginasViaOcr: f.paginasViaOcr,
        paginas: f.paginas.map((p) => ({
          numero: p.numero,
          texto: p.texto,
          metodo: p.metodo,
        })),
      }));

      if (temTextoColado) {
        docsPayload.push({
          nomeArquivo: pastedTitle.trim() ? `${pastedTitle.trim()}.txt` : 'Texto_Colado_Manual.txt',
          totalPaginas: 1,
          paginasViaOcr: 0,
          paginas: [{ numero: 1, texto: pastedText.trim(), metodo: 'texto_colado' }],
        });
      }

      const payload: Record<string, any> = {
        modo,
        documentos: docsPayload,
        preferenciasPrivacidade: {
          mascararLgpd,
          priorizarOllamaLocal,
          somenteLocal,
        },
      };

      if (dossie) {
        payload.contextoDossie = {
          tipo: dossie.tipo,
          titulo: dossie.titulo,
          numeroProcesso: dossie.numeroProcesso,
          portariaInstauracao: dossie.portariaInstauracao,
          dataInstauracao: dossie.dataInstauracao,
          prazoDias: dossie.prazoDias,
          sigiloso: dossie.sigiloso,
          etapasTrilha: getTrilhaRitoPorTipo(dossie.tipo).map((e) => ({
            id: e.id,
            fase: e.fase,
            titulo: e.titulo,
            obrigatoria: e.obrigatoria,
            palavrasChaveMatch: e.palavrasChaveMatch,
          })),
        };
      }

      const resp = await fetch('/api/ai/triagem-autos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success || !data?.triagem) {
        throw new Error(data?.error || 'Não foi possível concluir a análise dos documentos.');
      }

      const arquivosDriveBatch = batchFiles
        .map((f) => f.arquivadoDrive)
        .filter((x): x is TriagemAutosArquivoDrive => Boolean(x));

      const resultadoFinal: TriagemAutosSalva = {
        ...data.triagem,
        arquivosDrive: arquivosDriveBatch.length > 0 ? arquivosDriveBatch : data.triagem.arquivosDrive,
      };

      setTriagem(resultadoFinal);
      setActiveResultTab(
        (resultadoFinal.pendencias || []).length > 0 ? 'pendencias' : 'pecas'
      );
      if (data.aviso) setAvisoMsg(data.aviso);

      onShowToast?.(
        `Análise concluída (${resultadoFinal.totalArquivosLidos} doc., ${resultadoFinal.totalPaginasLidas} pág.) via ${resultadoFinal.modeloUtilizado}.`,
        'Triagem concluída'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro de comunicação ao analisar os documentos.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAplicarNoDossieAtual = () => {
    if (!dossie || !triagem || !onSaveDossie) return;
    const { dossieAtualizado, etapasMarcadas, prorrogacoesAdicionadas, variaveisPreenchidas } =
      mesclarTriagemNoDossie(dossie, triagem);
    onSaveDossie(dossieAtualizado);
    const resumo = `Dossiê atualizado: ${etapasMarcadas} etapa(s) marcada(s), ${prorrogacoesAdicionadas} prorrogação(ões) e ${variaveisPreenchidas} campo(s) preenchido(s).`;
    setAppliedSummary(resumo);
    onShowToast?.(resumo, 'Dossiê sincronizado');
  };

  const handleAtualizarDossieMatch = (gerarProximaPeca = false) => {
    if (!triagem || !onUpdateAndOpenDossie) return;
    const candidato =
      dossieMatches.find((m) => m.dossie.id === selectedMatchId) || dossieMatches[0];
    if (!candidato) return;
    const { dossieAtualizado, etapasMarcadas, prorrogacoesAdicionadas, variaveisPreenchidas } =
      mesclarTriagemNoDossie(candidato.dossie, triagem);
    const trilha = getTrilhaRitoPorTipo(dossieAtualizado.tipo);
    const etapaAlvo = gerarProximaPeca && triagem.proximaEtapaId
      ? trilha.find((e) => e.id === triagem.proximaEtapaId)
      : undefined;
    setDossieLaunchedMsg(
      `Dossiê "${dossieAtualizado.titulo}" atualizado (${etapasMarcadas} etapa(s), ${prorrogacoesAdicionadas} prorrogação(ões), ${variaveisPreenchidas} dado(s)).`
    );
    onUpdateAndOpenDossie(dossieAtualizado, etapaAlvo);
  };

  const handleCriarNovoDossieELancar = (gerarProximaPeca = false) => {
    if (!triagem || !onCreateAndOpenDossie) return;
    const novoDossie = construirNovoDossieDaTriagem(triagem, {
      secretaria: draftSecretaria || activeSecretaria || 'Administração',
      criadoPor: currentUserNome || 'Servidor',
      overrides: {
        tipo: draftTipo,
        titulo: draftTitulo.trim(),
        numeroProcesso: draftNumeroProc.trim(),
        portariaInstauracao: draftPortaria.trim(),
        dataInstauracao: draftDataInst,
        prazoDias: draftPrazoDias,
        secretaria: draftSecretaria || activeSecretaria || 'Administração',
        sigiloso: draftSigiloso,
      },
    });
    const trilha = getTrilhaRitoPorTipo(novoDossie.tipo);
    const etapaAlvo = gerarProximaPeca && triagem.proximaEtapaId
      ? trilha.find((e) => e.id === triagem.proximaEtapaId)
      : undefined;
    setDossieLaunchedMsg(`Dossiê "${novoDossie.titulo}" criado e lançado em Processos & Dossiês.`);
    onCreateAndOpenDossie(novoDossie, etapaAlvo);
  };

  const handleAbrirMinutaSugerida = () => {
    if (!triagem?.minutaSugerida || !onAbrirMinutaNoRedator) return;
    onAbrirMinutaNoRedator({
      tipoDocumento: triagem.minutaSugerida.tipoDocumento || 'OFICIO',
      destinatario: triagem.minutaSugerida.destinatario || '',
      assunto: triagem.minutaSugerida.assunto || '',
      referencia: triagem.minutaSugerida.referencia || dossie?.numeroProcesso || '',
      corpo: triagem.minutaSugerida.corpoSugerido || '',
      processoSei: dossie?.numeroProcesso || triagem.dadosExtraidos?.numeroProcesso || '',
    });
  };

  const handleArquivarNoDrive = async (item: LoadedBatchFile) => {
    if (!onArchivePdfToDrive || !item.file) return;
    setArchivingFileId(item.id);
    setErrorMsg('');
    try {
      const pdfBase64 = await fileToBase64(item.file);
      const res = await onArchivePdfToDrive({
        file: item.file,
        pdfBase64,
        fileName: item.nomeArquivo,
        dossie,
      });
      if (!res.success) {
        throw new Error(res.error || 'Falha ao arquivar documento no Google Drive.');
      }
      const registroDrive: TriagemAutosArquivoDrive = {
        nomeArquivo: res.zipFileName || item.nomeArquivo,
        fileUrl: res.fileUrl,
        folderUrl: res.folderUrl,
        arquivadoEm: new Date().toISOString(),
      };
      setBatchFiles((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, arquivadoDrive: registroDrive } : f))
      );
      setTriagem((prev) =>
        prev
          ? {
              ...prev,
              arquivosDrive: [...(prev.arquivosDrive || []), registroDrive],
            }
          : prev
      );
      onShowToast?.(
        `"${item.nomeArquivo}" arquivado no Google Drive${res.savingsPercent ? ` (-${res.savingsPercent}% ZIP)` : ''}.`,
        'Arquivado no Drive'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao arquivar no Google Drive.');
    } finally {
      setArchivingFileId(null);
    }
  };

  const handleEnviarPerguntaQa = async (perguntaDireta?: string) => {
    const q = (perguntaDireta ?? qaInput).trim();
    if (!q || isAskingQa) return;

    setQaError('');
    setIsAskingQa(true);
    try {
      const contextoDocs = [
        ...batchFiles.map(
          (f) => `[${f.nomeArquivo}]\n${f.paginas.map((p) => p.texto).join('\n').slice(0, 4500)}`
        ),
        pastedText.trim() ? `[Texto Colado]\n${pastedText.trim().slice(0, 4500)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 16000);

      const resumoTri = triagem
        ? `Estado: ${triagem.faseAtualResumo}\nResumo: ${triagem.resumoSituacao}\nPrazos: ${triagem.analisePrazos}\nPendências: ${(triagem.pendencias || []).map((p) => p.titulo).join('; ')}`
        : '';

      const resp = await fetch('/api/ai/triagem-autos/perguntar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pergunta: q,
          contextoDocumentos: contextoDocs,
          resumoTriagem: resumoTri,
          preferenciasPrivacidade: {
            mascararLgpd,
            priorizarOllamaLocal,
            somenteLocal,
          },
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'Não foi possível responder à pergunta.');
      }

      setQaMensagens((prev) => [
        ...prev,
        {
          id: `qa-${Date.now()}`,
          pergunta: q,
          resposta: data.resposta,
          modeloUtilizado: data.modeloUtilizado,
          latenciaMs: data.latenciaMs,
        },
      ]);
      if (!perguntaDireta) setQaInput('');
    } catch (err: any) {
      setQaError(err?.message || 'Erro ao consultar IA sobre os documentos.');
    } finally {
      setIsAskingQa(false);
    }
  };

  const riscoTone =
    triagem?.nivelRiscoGeral === 'CRITICO'
      ? 'text-rose-700 dark:text-rose-300'
      : triagem?.nivelRiscoGeral === 'ATENCAO'
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-emerald-700 dark:text-emerald-300';

  const riscoLabel =
    triagem?.nivelRiscoGeral === 'CRITICO'
      ? 'Atenção Crítica'
      : triagem?.nivelRiscoGeral === 'ATENCAO'
      ? 'Pendências em Aberto'
      : 'Regular';

  const activeModoMeta = MODO_TABS.find((m) => m.id === modo) || MODO_TABS[0];

  return (
    <div className="space-y-5">
      {/* Seletor de Modo (5 opções com Automático em destaque) */}
      {allowSwitchModo && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
            {MODO_TABS.map((tab) => {
              const active = modo === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setModo(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{activeModoMeta.hint}</p>
        </div>
      )}

      {/* Área Unificada de Entrada (Arquivos múltiplos + Texto Colado + Controles LGPD) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ScanEye className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Documentos dos Autos ou Expediente
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Aceita PDFs (nativos ou escaneados), fotos/prints (Ctrl+V), Word/ODT/TXT ou texto colado. Leitura e OCR 100% locais.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                showPasteBox || pastedText.trim()
                  ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              {showPasteBox ? 'Ocultar texto colado' : 'Colar texto direto'}
            </button>
            {(batchFiles.length > 0 || pastedText.trim()) && (
              <button
                type="button"
                onClick={handleClearBatch}
                disabled={isReadingOcr || isAnalyzing}
                className="text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 font-medium cursor-pointer disabled:opacity-40"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              handleFilesSelected(e.dataTransfer.files);
            }
          }}
          onClick={() => !isReadingOcr && fileInputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
              : 'border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500 bg-slate-50/60 dark:bg-slate-950/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.odt,.doc,.rtf,.txt,.html,.csv"
            className="hidden"
            onChange={(e) => e.target.files && handleFilesSelected(e.target.files)}
          />
          <Upload className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mx-auto mb-1.5" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Arraste os documentos aqui ou clique para selecionar
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Portarias, atas, oitivas, certidões, requerimentos, ofícios · PDF, JPG/PNG, DOCX, ODT, TXT (até 25 arquivos · 30 págs./PDF)
          </p>
        </div>

        {/* Entrada opcional de texto colado direto */}
        {showPasteBox && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={pastedTitle}
                onChange={(e) => setPastedTitle(e.target.value)}
                placeholder="Identificação opcional (ex.: Ofício MP nº 124/2026 ou Portaria 045/2026)"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
            </div>
            <textarea
              rows={4}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Cole aqui o teor completo do ofício, portaria, despacho, decisão judicial ou requerimento..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        )}

        {/* Progresso de OCR local */}
        {isReadingOcr && ocrProgress && (
          <div className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-2 min-w-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{ocrProgress.message}</span>
              </span>
              <button
                type="button"
                onClick={handleCancelOcr}
                className="text-rose-600 dark:text-rose-400 hover:underline font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5" />
                Interromper
              </button>
            </div>
            <div className="w-full h-1.5 bg-indigo-200/70 dark:bg-indigo-900/60 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-200"
                style={{ width: `${Math.max(6, Math.min(100, ocrProgress.percent || 10))}%` }}
              />
            </div>
          </div>
        )}

        {/* Fila de arquivos lidos */}
        {batchFiles.length > 0 && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            {batchFiles.map((item) => (
              <div
                key={item.id}
                className="px-3 py-2.5 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {item.nomeArquivo}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {item.totalPaginas} pág. · {item.tamanhoKb} KB
                      {item.paginasViaOcr > 0 ? ` · ${item.paginasViaOcr} via OCR local` : ' · texto nativo'}
                      {item.tarjadoLgpd ? ' · tarjado visualmente (LGPD)' : ''}
                      {item.arquivadoDrive ? ' · arquivado no Drive' : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.localDocResult && (
                    <button
                      type="button"
                      onClick={() => setVisualRedactionTargetId(item.id)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium inline-flex items-center gap-1 cursor-pointer"
                      title="Abrir editor visual LGPD com tarja preta ou mosaico irreversível"
                    >
                      <EyeOff className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      Tarjar LGPD
                    </button>
                  )}
                  {onArchivePdfToDrive && driveConfigurado && item.file && !item.arquivadoDrive && (
                    <button
                      type="button"
                      onClick={() => handleArquivarNoDrive(item)}
                      disabled={archivingFileId === item.id}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {archivingFileId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      )}
                      Arquivar Drive
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveFile(item.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    title="Remover arquivo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Barra de privacidade + Botão principal */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={mascararLgpd}
                onChange={(e) => setMascararLgpd(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Mascarar dados LGPD
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={priorizarOllamaLocal}
                onChange={(e) => setPriorizarOllamaLocal(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <Lock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              Priorizar Ollama Local
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={somenteLocal}
                onChange={(e) => {
                  setSomenteLocal(e.target.checked);
                  if (e.target.checked) setPriorizarOllamaLocal(true);
                }}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Somente local (zero nuvem)
            </label>
          </div>

          <button
            type="button"
            onClick={handleExecutarTriagem}
            disabled={isReadingOcr || isAnalyzing || (batchFiles.length === 0 && pastedText.trim().length < 15)}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analisando documentos...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {batchFiles.length > 0
                  ? `Analisar ${batchFiles.length} arq. (${totalPaginasLote} pág.)`
                  : 'Analisar e Encaminhar'}
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        {avisoMsg && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
            {avisoMsg}
          </div>
        )}
      </div>

      {/* Resultado Estruturado da Triagem */}
      {triagem ? (
        <div className="space-y-4">
          {/* Cartão Focal: Diagnóstico + Próximo Passo Obrigatório */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className={riscoTone}>{riscoLabel}</span>
                  {' · '}
                  {MODO_RESULTADO_LABEL[triagem.modo] || triagem.modo}
                  {triagem.modoDetectadoAutomaticamente ? ' (detectado automaticamente)' : ''}
                  {' · '}
                  {triagem.totalArquivosLidos} arq. · {triagem.totalPaginasLidas} pág.
                  {triagem.paginasViaOcr > 0 ? ` (${triagem.paginasViaOcr} OCR)` : ''}
                </p>
                <h4 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {triagem.faseAtualResumo}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                  {triagem.resumoSituacao}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                  {formatDateTimeBr(triagem.ultimaTriagemEm)} · {triagem.modeloUtilizado} ·{' '}
                  {triagem.modoPrivacidade === 'OLLAMA_LOCAL'
                    ? 'Processado 100% local (Ollama)'
                    : triagem.modoPrivacidade === 'HEURISTICO_LOCAL'
                    ? 'Análise estrutural local'
                    : 'LGPD mascarado reversível'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {dossie && onSaveDossie && (
                  <button
                    type="button"
                    onClick={handleAplicarNoDossieAtual}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Aplicar no Dossiê
                  </button>
                )}
                {dossie && proximaEtapaObj && onGerarEtapaNoRedator && (
                  <button
                    type="button"
                    onClick={() => onGerarEtapaNoRedator(dossie, proximaEtapaObj)}
                    className="px-3 py-2 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FilePen className="w-3.5 h-3.5" />
                    Gerar {proximaEtapaObj.modeloId || 'Próxima Peça'}
                  </button>
                )}
                {!shouldShowDossieRadar && triagem.minutaSugerida && onAbrirMinutaNoRedator && (
                  <button
                    type="button"
                    onClick={handleAbrirMinutaSugerida}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FilePen className="w-3.5 h-3.5" />
                    Abrir Minuta no Redator
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => exportRelatorioTriagemHtml(triagem, dossie)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Relatório
                </button>
              </div>
            </div>

            {appliedSummary && (
              <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{appliedSummary}</span>
              </div>
            )}

            {/* Análise de prazos + Próxima ação imediata */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Prazos e Validades
                </p>
                <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{triagem.analisePrazos}</p>
              </div>
              <div className="rounded-lg bg-indigo-50/50 dark:bg-indigo-950/25 border border-indigo-200/70 dark:border-indigo-900/60 p-3 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                  Próximo Passo Recomendado
                </p>
                <p className="text-slate-900 dark:text-slate-100 font-medium leading-relaxed">
                  {triagem.proximaAcaoSugerida}
                </p>
              </div>
            </div>

            {/* Passos ordenados de encaminhamento */}
            {Array.isArray(triagem.proximosPassosOrdenados) && triagem.proximosPassosOrdenados.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                  Sequência Sugerida de Encaminhamento
                </p>
                <ol className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {triagem.proximosPassosOrdenados.map((step) => (
                    <li
                      key={`${step.ordem}-${step.titulo}`}
                      className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 px-3 py-2 bg-slate-50/40 dark:bg-slate-950/30"
                    >
                      <span className="w-5 h-5 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                        {step.ordem}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">{step.titulo}</p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                          {step.descricao}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          {/* Radar Automático de "Processos & Dossiês — Sindicância, PAD e Coleções" */}
          {shouldShowDossieRadar && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/70 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <FolderPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Processos &amp; Dossiês — Sindicância, PAD e Coleções
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {dossieMatches.length > 0 && !forceCreateNewDossie
                      ? 'Localizamos um dossiê compatível já cadastrado no sistema. Atualize os dados com 1 clique ou cadastre como novo.'
                      : 'Nenhum dossiê correspondente encontrado ainda. Revise os dados extraídos abaixo para lançar no sistema.'}
                  </p>
                </div>
                {dossieMatches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setForceCreateNewDossie((v) => !v)}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                  >
                    {forceCreateNewDossie
                      ? 'Voltar para dossiê existente encontrado'
                      : 'Não é este — criar novo dossiê'}
                  </button>
                )}
              </div>

              {dossieLaunchedMsg && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{dossieLaunchedMsg}</span>
                </div>
              )}

              {dossieMatches.length > 0 && !forceCreateNewDossie ? (
                <div className="space-y-3">
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                    {dossieMatches.map((cand) => {
                      const prazo = calcularSituacaoPrazoDossie(cand.dossie);
                      const isSel = (selectedMatchId || dossieMatches[0].dossie.id) === cand.dossie.id;
                      return (
                        <label
                          key={cand.dossie.id}
                          className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-3.5 py-3 cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                              : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="radio"
                              name="dossie-match-select"
                              checked={isSel}
                              onChange={() => setSelectedMatchId(cand.dossie.id)}
                              className="mt-1 text-indigo-600 focus:ring-indigo-500"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {cand.dossie.titulo}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {TIPO_PROCESSO_META[cand.dossie.tipo].sigla} ·{' '}
                                {STATUS_PROCESSO_LABELS[cand.dossie.status]} ·{' '}
                                {prazo.diasRestantes < 0
                                  ? `Vencido há ${Math.abs(prazo.diasRestantes)} dia(s)`
                                  : `${prazo.diasRestantes} dia(s) restantes`}
                                {' · '}
                                {cand.motivos.join(' · ')}
                              </p>
                            </div>
                          </div>
                          {onAbrirDossieExistente && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                onAbrirDossieExistente(cand.dossie.id);
                              }}
                              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              Abrir sem alterar
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </label>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onUpdateAndOpenDossie && (
                      <button
                        type="button"
                        onClick={() => handleAtualizarDossieMatch(false)}
                        className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Atualizar Dossiê &amp; Abrir
                      </button>
                    )}
                    {onUpdateAndOpenDossie && proximaEtapaObj && (
                      <button
                        type="button"
                        onClick={() => handleAtualizarDossieMatch(true)}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FilePen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Atualizar &amp; Gerar {proximaEtapaObj.modeloId || 'Próxima Peça'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Tipo de Procedimento
                      </label>
                      <select
                        value={draftTipo}
                        onChange={(e) => {
                          const nextTipo = e.target.value as TipoProcessoDossie;
                          setDraftTipo(nextTipo);
                          setDraftPrazoDias(TIPO_PROCESSO_META[nextTipo].prazoPadraoDias);
                          setDraftSigiloso(nextTipo !== 'PROCESSO_ADM');
                        }}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                      >
                        <option value="SINDICANCIA">Sindicância Administrativa (30d)</option>
                        <option value="PAD">PAD — Processo Disciplinar (60d)</option>
                        <option value="CAC_TAC">CAC / TAC — Ajustamento (30d)</option>
                        <option value="PROCESSO_ADM">Processo Adm. / Dossiê (30d)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Título do Dossiê
                      </label>
                      <input
                        type="text"
                        value={draftTitulo}
                        onChange={(e) => setDraftTitulo(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Nº Processo / SEI
                      </label>
                      <input
                        type="text"
                        value={draftNumeroProc}
                        onChange={(e) => setDraftNumeroProc(e.target.value)}
                        placeholder="Ex.: SEI-200010/000123/2026"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Portaria de Instauração
                      </label>
                      <input
                        type="text"
                        value={draftPortaria}
                        onChange={(e) => setDraftPortaria(e.target.value)}
                        placeholder="Ex.: Portaria nº 045/2026"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Data de Instauração
                      </label>
                      <input
                        type="date"
                        value={draftDataInst}
                        onChange={(e) => setDraftDataInst(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Prazo Inicial (dias)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={365}
                        value={draftPrazoDias}
                        onChange={(e) => setDraftPrazoDias(Math.max(5, Number(e.target.value) || 30))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Secretaria
                      </label>
                      {secretariasDisponiveis.length > 0 ? (
                        <select
                          value={draftSecretaria}
                          onChange={(e) => setDraftSecretaria(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                        >
                          {secretariasDisponiveis.map((sec) => (
                            <option key={sec} value={sec}>
                              {sec}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={draftSecretaria}
                          onChange={(e) => setDraftSecretaria(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-slate-100"
                        />
                      )}
                    </div>
                  </div>

                  {/* Prévia dos itens preenchidos automaticamente */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftSigiloso}
                          onChange={(e) => setDraftSigiloso(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        Sigiloso (LGPD)
                      </label>
                      {triagem.dadosExtraidos?.investigadoNome && (
                        <span>Investigado: {triagem.dadosExtraidos.investigadoNome}</span>
                      )}
                      {(triagem.dadosExtraidos?.comissaoMembros?.length || 0) > 0 && (
                        <span className="tabular-nums">
                          {triagem.dadosExtraidos?.comissaoMembros?.length} membro(s) de comissão extraídos
                        </span>
                      )}
                      {(triagem.prorrogacoesDetectadas?.length || 0) > 0 && (
                        <span className="tabular-nums">
                          {triagem.prorrogacoesDetectadas?.length} prorrogação(ões) detectada(s)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onCreateAndOpenDossie && (
                      <button
                        type="button"
                        onClick={() => handleCriarNovoDossieELancar(false)}
                        className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                        Criar Dossiê e Lançar no Sistema
                      </button>
                    )}
                    {onCreateAndOpenDossie && proximaEtapaObj && (
                      <button
                        type="button"
                        onClick={() => handleCriarNovoDossieELancar(true)}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Criar &amp; Gerar {proximaEtapaObj.modeloId || 'Próxima Peça'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Abas de Detalhamento (incluindo Perguntar aos Autos) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="flex flex-wrap items-center gap-1 px-3 pt-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
              {[
                { id: 'pendencias', label: `Pendências (${(triagem.pendencias || []).length})` },
                { id: 'pecas', label: `Peças (${(triagem.pecasIdentificadas || []).length})` },
                { id: 'checklist', label: `Checklist (${(triagem.checklistDocumentos || []).length})` },
                { id: 'dados', label: 'Dados Extraídos' },
                { id: 'minuta', label: 'Minuta Sugerida' },
                { id: 'perguntar', label: `Perguntar aos Autos${qaMensagens.length ? ` (${qaMensagens.length})` : ''}` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveResultTab(t.id as any)}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer tabular-nums ${
                    activeResultTab === t.id
                      ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-4">
              {activeResultTab === 'pendencias' && (
                <div className="space-y-2.5">
                  {(triagem.pendencias || []).length === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      Nenhuma pendência crítica ou risco de nulidade identificado nesta leitura.
                    </p>
                  ) : (
                    (triagem.pendencias || []).map((p) => {
                      const etapaRef = p.etapaSugeridaId
                        ? trilhaAtiva.find((e) => e.id === p.etapaSugeridaId)
                        : undefined;
                      const sevColor =
                        p.severidade === 'ALTA'
                          ? 'text-rose-700 dark:text-rose-300'
                          : p.severidade === 'MEDIA'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-slate-600 dark:text-slate-400';
                      return (
                        <div
                          key={p.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <p className="text-[11px] font-semibold">
                              <span className={sevColor}>{p.severidade}</span>
                              <span className="text-slate-400"> · </span>
                              <span className="text-slate-500 dark:text-slate-400">{p.categoria}</span>
                            </p>
                            <p className="text-xs font-bold text-slate-900 dark:text-white">{p.titulo}</p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {p.descricao}
                            </p>
                            {p.acaoRecomendada && (
                              <p className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                                Recomendação: {p.acaoRecomendada}
                              </p>
                            )}
                          </div>
                          {dossie && etapaRef && onGerarEtapaNoRedator && (
                            <button
                              type="button"
                              onClick={() => onGerarEtapaNoRedator(dossie, etapaRef)}
                              className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-xs font-semibold shrink-0 cursor-pointer"
                            >
                              Gerar {etapaRef.modeloId || 'Peça'}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {activeResultTab === 'pecas' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                        <th className="py-2 pr-3 font-semibold">Peça / Arquivo</th>
                        <th className="py-2 px-3 font-semibold">Folhas</th>
                        <th className="py-2 px-3 font-semibold">Número / Data</th>
                        <th className="py-2 px-3 font-semibold">Situação</th>
                        <th className="py-2 pl-3 font-semibold">Resumo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {(triagem.pecasIdentificadas || []).map((peca) => (
                        <tr key={peca.id}>
                          <td className="py-2.5 pr-3 align-top">
                            <p className="font-semibold text-slate-900 dark:text-white">{peca.tipoPeca}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{peca.arquivo}</p>
                          </td>
                          <td className="py-2.5 px-3 align-top text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                            {peca.folhas}
                          </td>
                          <td className="py-2.5 px-3 align-top text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                            {peca.numeroDocumento || '—'}
                            {peca.dataDocumento ? ` · ${peca.dataDocumento}` : ''}
                          </td>
                          <td className="py-2.5 px-3 align-top whitespace-nowrap font-semibold">
                            <span
                              className={
                                peca.situacao === 'VENCIDO'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : peca.situacao === 'ATENCAO' || peca.situacao === 'PENDENTE'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }
                            >
                              {peca.situacao}
                            </span>
                          </td>
                          <td className="py-2.5 pl-3 align-top text-slate-600 dark:text-slate-300 max-w-md">
                            {peca.resumo}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {activeResultTab === 'checklist' && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {(triagem.checklistDocumentos || []).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Nenhum item de checklist disponível para este modo.
                    </p>
                  ) : (
                    (triagem.checklistDocumentos || []).map((c, idx) => (
                      <div key={idx} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {c.presente ? (
                            <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <p className="font-semibold text-slate-800 dark:text-slate-100">{c.item}</p>
                            {c.observacao && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{c.observacao}</p>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            c.presente
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {c.presente ? 'Presente' : 'Ausente'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeResultTab === 'dados' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  {[
                    ['Nº Processo / SEI', triagem.dadosExtraidos?.numeroProcesso],
                    ['Portaria de Instauração', triagem.dadosExtraidos?.portariaInstauracao],
                    ['Data de Instauração', triagem.dadosExtraidos?.dataInstauracao],
                    ['Remetente / Órgão', triagem.remetenteIdentificado],
                    ['Servidor / Investigado', triagem.dadosExtraidos?.investigadoNome],
                    ['Matrícula', triagem.dadosExtraidos?.investigadoMatricula],
                    ['Cargo / Lotação', [triagem.dadosExtraidos?.investigadoCargo, triagem.dadosExtraidos?.investigadoLotacao].filter(Boolean).join(' · ')],
                    ['Autoridade Instauradora', [triagem.dadosExtraidos?.autoridadeNome, triagem.dadosExtraidos?.autoridadeCargo].filter(Boolean).join(' — ')],
                    ['Enquadramento Legal', triagem.dadosExtraidos?.enquadramentoLegal],
                  ].map(([label, val]) => (
                    <div
                      key={String(label)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50/50 dark:bg-slate-950/40"
                    >
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{label}</p>
                      <p className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5 break-words">
                        {val || '—'}
                      </p>
                    </div>
                  ))}
                  {triagem.dadosExtraidos?.resumoFatos && (
                    <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-950/40">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Resumo dos Fatos</p>
                      <p className="text-slate-800 dark:text-slate-200 mt-1 leading-relaxed">
                        {triagem.dadosExtraidos.resumoFatos}
                      </p>
                    </div>
                  )}
                  {(triagem.dadosExtraidos?.comissaoMembros?.length || 0) > 0 && (
                    <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-950/40">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mb-1.5">
                        Comissão Identificada
                      </p>
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-800 dark:text-slate-200">
                        {triagem.dadosExtraidos?.comissaoMembros?.map((m, idx) => (
                          <span key={idx}>
                            <strong>{m.funcao}:</strong> {m.nome}
                            {m.matricula ? ` (Mat. ${m.matricula})` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeResultTab === 'minuta' && (
                <div className="space-y-3 text-xs">
                  {triagem.minutaSugerida ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                          <span className="text-[11px] text-slate-500 block">Tipo</span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {triagem.minutaSugerida.tipoDocumento}
                          </span>
                        </div>
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                          <span className="text-[11px] text-slate-500 block">Destinatário</span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {triagem.minutaSugerida.destinatario || '—'}
                          </span>
                        </div>
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                          <span className="text-[11px] text-slate-500 block">Assunto</span>
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {triagem.minutaSugerida.assunto || '—'}
                          </span>
                        </div>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 text-slate-800 dark:text-slate-200 leading-relaxed">
                        {triagem.minutaSugerida.corpoSugerido}
                      </pre>
                      {onAbrirMinutaNoRedator && (
                        <button
                          type="button"
                          onClick={handleAbrirMinutaSugerida}
                          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FilePen className="w-3.5 h-3.5" />
                          Abrir Minuta no Redator Oficial
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="text-slate-500">Nenhuma minuta sugerida nesta triagem.</p>
                  )}
                </div>
              )}

              {activeResultTab === 'perguntar' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Quais datas e prazos exatos aparecem nos documentos?',
                      'Há algum risco de nulidade ou vício formal neste processo?',
                      'Resuma em tópicos objetivos para despacho da chefia.',
                    ].map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        disabled={isAskingQa}
                        onClick={() => handleEnviarPerguntaQa(sug)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>

                  {qaMensagens.length > 0 && (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {qaMensagens.map((msg) => (
                        <div
                          key={msg.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 text-xs"
                        >
                          <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            {msg.pergunta}
                          </p>
                          <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                            {msg.resposta}
                          </p>
                          {msg.modeloUtilizado && (
                            <p className="text-[10px] text-slate-400 tabular-nums">
                              {msg.modeloUtilizado}
                              {msg.latenciaMs ? ` · ${(msg.latenciaMs / 1000).toFixed(1)}s` : ''}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {qaError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{qaError}</p>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleEnviarPerguntaQa();
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={qaInput}
                      onChange={(e) => setQaInput(e.target.value)}
                      placeholder="Faça uma pergunta específica sobre os autos (sob demanda, com proteção LGPD)..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    />
                    <button
                      type="submit"
                      disabled={isAskingQa || qaInput.trim().length < 3}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isAskingQa ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Perguntar
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-2">
          <FolderOpen className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Pronto para ler, triar e encaminhar seus documentos
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto leading-relaxed">
            Suba um ou vários arquivos (PDF, imagem, Word/ODT) ou cole o texto de um ofício. O sistema detecta automaticamente o tipo do caso, confere se já existe Dossiê de Sindicância/PAD/Processo e indica exatamente o próximo passo.
          </p>
        </div>
      )}

      {/* Modal de Revisão Visual LGPD (Tarja Preta / Mosaico Irreversível) */}
      {visualRedactionTarget?.localDocResult && (
        <LgpdVisualRedactionModal
          isOpen={Boolean(visualRedactionTarget)}
          onClose={() => setVisualRedactionTargetId(null)}
          documentData={visualRedactionTarget.localDocResult}
          onConfirmAndProceed={handleConfirmVisualRedaction}
        />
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
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Central Inteligente — Leitura, Triagem &amp; Encaminhamento
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                OCR 100% local · Tarja LGPD · Detecção automática de Sindicância, PAD, Processos, RH e Ofícios
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            title="Fechar Central Inteligente"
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
