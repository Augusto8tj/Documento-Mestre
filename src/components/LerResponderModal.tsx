import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Upload,
  FileText,
  ArrowRight,
  ArrowLeft,
  Lock,
  Eye,
  EyeOff,
  Plus,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  FilePen,
  Building2,
  Scale,
  Download,
  CloudUpload,
  Image as ImageIcon,
  MessageSquare,
  Send,
  Calendar,
  Banknote,
  BookOpen,
  AlertCircle,
  ScanEye,
  SlidersHorizontal,
  StopCircle,
  Loader2,
} from 'lucide-react';
import { analyzeAndMaskLGPD } from '../lib/piiMasking';
import { extractLocalTextForTriage } from '../utils/documentUpload';
import type { RedatorTipoDocumento } from '../documentTypes';
import { formatProcessoSeiInput } from '../utils/seiIntegration';
import {
  REDACTION_CATEGORY_META,
  RedactionCategory,
  sanitizeTextLgpd,
} from '../utils/lgpdSanitizer';
import {
  LocalDocumentLoadResult,
  LocalProcessingProgress,
  processVisualDocumentLocally,
  triggerSafeBlobDownload,
} from '../utils/localDocumentOcr';
import {
  LgpdVisualConfirmPayload,
  LgpdVisualRedactionModal,
} from './LgpdVisualRedactionModal';

export interface RespostaGeradaPayload {
  tipoDocumento: RedatorTipoDocumento;
  destinatario: string;
  assunto: string;
  referencia: string;
  processoSei: string;
  estiloSetorSugerido?: string;
  texto: string;
  pontosRevisao: string[];
  modoExecutado: string;
  fonte: string;
}

interface AcaoSugerida {
  id: string;
  titulo: string;
  descricao: string;
  tipoDocumentoResposta: string;
  destinatarioSugerido: string;
  assuntoSugerido: string;
  estiloSetorSugerido: string;
  prioridade: 'PRINCIPAL' | 'COMPLEMENTAR';
}

interface TriagemResultado {
  tipoRecebido: string;
  remetenteIdentificado: string;
  destinatarioIdentificado?: string;
  assuntoPrincipal: string;
  resumoExecutivo: string;
  urgencia: 'ALTA' | 'MEDIA' | 'NORMAL';
  prazos: string[];
  datasImportantes?: string[];
  valoresPublicos?: string[];
  baseLegalCitada?: string[];
  pendenciasOuInconsistencias?: string[];
  elementosVisuaisDetectados?: string[];
  processoCnj: string;
  processoSei: string;
  referenciaOriginal: string;
  acoesSugeridas: AcaoSugerida[];
}

interface FollowUpMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  fonte?: string;
}

export interface DriveArchiveRedactedPdfParams {
  serverName: string;
  serverMatricula: string;
  pdfBase64: string;
  fileName: string;
  protocolo?: string;
}

export interface DriveArchiveRedactedPdfResult {
  success: boolean;
  fileUrl?: string;
  folderUrl?: string;
  zipFileName?: string;
  savingsPercent?: number;
  error?: string;
}

interface LerResponderModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSecretaria: string;
  userName: string;
  userCargo: string;
  onAbrirRespostaNoRedator: (payload: RespostaGeradaPayload) => void;
  driveDossiesConfigurado?: boolean;
  onArchiveRedactedPdfToDrive?: (
    params: DriveArchiveRedactedPdfParams
  ) => Promise<DriveArchiveRedactedPdfResult>;
}

const TIPOS_RESPOSTA_OPCOES: Array<{ value: RedatorTipoDocumento; label: string }> = [
  { value: 'MEMORANDO', label: 'Memorando (Interno)' },
  { value: 'OFICIO', label: 'Ofício (Externo / Autoridades)' },
  { value: 'DESPACHO', label: 'Despacho Administrativo / Decisório' },
  { value: 'CHECKLIST', label: 'Checklist / Lista de Verificação' },
  { value: 'PARECER', label: 'Parecer Jurídico (PGM)' },
  { value: 'NOTA_TECNICA', label: 'Nota Técnica / Cota' },
  { value: 'PETICAO', label: 'Petição Judicial (PGM)' },
  { value: 'NOTIFICACAO', label: 'Notificação Extrajudicial / Administrativa' },
  { value: 'RECOMENDACAO', label: 'Recomendação (PGM / CGM)' },
  { value: 'DECISAO', label: 'Decisão Administrativa' },
  { value: 'PORTARIA', label: 'Portaria' },
  { value: 'DECRETO', label: 'Decreto Municipal' },
  { value: 'CERTIDAO', label: 'Certidão (CDO / Funcional)' },
  { value: 'DECLARACAO', label: 'Declaração (LRF / Oficial)' },
  { value: 'RELATORIO', label: 'Relatório Técnico' },
  { value: 'EMAIL', label: 'E-mail Institucional' },
];

const QUICK_FOLLOWUP_PROMPTS = [
  'Quais são os prazos críticos e riscos de descumprimento?',
  'Resuma as pendências e o que falta para dar andamento',
  'Há divergências de valores, datas ou fundamentação legal?',
  'Liste os documentos e providências necessários para resposta',
];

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

function isVisualSupportedFile(file: File): boolean {
  const lower = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    lower.endsWith('.pdf') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp')
  );
}

function formatModelBadge(fonte?: string): string {
  if (!fonte) return 'IA Híbrida';
  const low = fonte.toLowerCase();
  if (low.includes('local_lgpd')) return '100% Local (Sem Nuvem)';
  if (low.includes('regras_municipais')) return 'Motor Local Municipal';
  if (low.includes('nemotron-3.5-bolt')) return 'NVIDIA Nemotron 3.5 Bolt';
  if (low.startsWith('nvidia/')) return `NVIDIA ${fonte.slice(7)}`;
  if (low.includes('gemini-4-hydrogen-multimodal')) return 'Gemini 4 Hydrogen (Multimodal)';
  if (low.includes('gemini-4-hydrogen')) return 'Gemini 4 Hydrogen';
  return fonte;
}

export const LerResponderModal: React.FC<LerResponderModalProps> = ({
  isOpen,
  onClose,
  activeSecretaria,
  userName,
  userCargo,
  onAbrirRespostaNoRedator,
  driveDossiesConfigurado = false,
  onArchiveRedactedPdfToDrive,
}) => {
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [textoRecebido, setTextoRecebido] = useState('');
  const [arquivoInfo, setArquivoInfo] = useState<{
    nome: string;
    formato: string;
    paginas?: number;
    ocrPages?: number;
    aviso?: string;
  } | null>(null);
  const [extraindoArquivo, setExtraindoArquivo] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<LocalProcessingProgress | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Documento visual (PDF multipágina / imagem) + revisão LGPD
  const [visualDocument, setVisualDocument] = useState<LocalDocumentLoadResult | null>(null);
  const [isVisualEditorOpen, setIsVisualEditorOpen] = useState(false);
  const [confirmedVisualPayload, setConfirmedVisualPayload] = useState<LgpdVisualConfirmPayload | null>(null);

  // Escudo LGPD Interativo (modo texto)
  const [termosManuais, setTermosManuais] = useState<string[]>([]);
  const [novoTermoInput, setNovoTermoInput] = useState('');
  const [mascararSei, setMascararSei] = useState(false);
  const [mostrarPreviaAnonimizada, setMostrarPreviaAnonimizada] = useState(false);
  const [confirmacaoLgpdTexto, setConfirmacaoLgpdTexto] = useState(false);

  // Resultado da Triagem (Etapa 2)
  const [analisando, setAnalisando] = useState(false);
  const [gerandoMinuta, setGerandoMinuta] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [modoUtilizado, setModoUtilizado] = useState<'IA_ANONIMIZADA' | 'LOCAL_ESTRITO'>('IA_ANONIMIZADA');
  const [fonteTriagem, setFonteTriagem] = useState('');
  const [triagem, setTriagem] = useState<TriagemResultado | null>(null);

  // Perguntas de acompanhamento (Follow-up Q&A)
  const [qaMessages, setQaMessages] = useState<FollowUpMessage[]>([]);
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);

  // Arquivamento inline no Google Drive (Etapa 2)
  const [showDriveFormStep2, setShowDriveFormStep2] = useState(false);
  const [driveServerName, setDriveServerName] = useState('');
  const [driveServerMatricula, setDriveServerMatricula] = useState('');
  const [driveProtocolo, setDriveProtocolo] = useState('');
  const [isArchivingDrive, setIsArchivingDrive] = useState(false);
  const [driveFeedback, setDriveFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    driveUrl?: string;
  } | null>(null);

  // Ação selecionada e personalização antes de abrir no Redator
  const [acaoSelecionadaId, setAcaoSelecionadaId] = useState<string>('');
  const [tipoResposta, setTipoResposta] = useState<RedatorTipoDocumento>('MEMORANDO');
  const [destinatarioResp, setDestinatarioResp] = useState('');
  const [assuntoResp, setAssuntoResp] = useState('');
  const [referenciaResp, setReferenciaResp] = useState('');
  const [processoSeiResp, setProcessoSeiResp] = useState('');
  const [estiloSetorResp, setEstiloSetorResp] = useState('');
  const [orientacaoServidor, setOrientacaoServidor] = useState('');
  const [restaurarDadosLocalmente, setRestaurarDadosLocalmente] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ocrAbortRef = useRef<AbortController | null>(null);

  // Encerra qualquer OCR em andamento ao fechar/desmontar (evita vazamento de memória)
  useEffect(() => {
    if (!isOpen && ocrAbortRef.current) {
      ocrAbortRef.current.abort();
      ocrAbortRef.current = null;
    }
    return () => {
      if (ocrAbortRef.current) {
        ocrAbortRef.current.abort();
        ocrAbortRef.current = null;
      }
    };
  }, [isOpen]);

  // Motor LGPD cirúrgico (preserva Leis/Decretos/Portarias) + Metadados locais
  const lgpdCirurgico = useMemo(
    () =>
      sanitizeTextLgpd(textoRecebido, {
        extraSensitiveTerms: termosManuais,
        maskSeiProcessos: mascararSei,
      }),
    [textoRecebido, termosManuais, mascararSei]
  );

  const escudoLegado = useMemo(
    () => analyzeAndMaskLGPD(textoRecebido, termosManuais),
    [textoRecebido, termosManuais]
  );

  // Reset da confirmação LGPD sempre que o texto mudar manualmente
  useEffect(() => {
    setConfirmacaoLgpdTexto(false);
  }, [textoRecebido]);

  const restoreLocalText = useCallback(
    (val: string) => {
      const str = String(val || '');
      if (!restaurarDadosLocalmente) return str;
      if (confirmedVisualPayload) {
        return confirmedVisualPayload.restoreText(str);
      }
      return lgpdCirurgico.restore(str);
    },
    [restaurarDadosLocalmente, confirmedVisualPayload, lgpdCirurgico]
  );

  const selecionarAcao = useCallback(
    (acao: AcaoSugerida, triagemRef: TriagemResultado) => {
      setAcaoSelecionadaId(acao.id);
      setTipoResposta(
        (acao.tipoDocumentoResposta || 'MEMORANDO').toUpperCase() as RedatorTipoDocumento
      );
      setDestinatarioResp(acao.destinatarioSugerido || '');
      setAssuntoResp(acao.assuntoSugerido || triagemRef.assuntoPrincipal || '');
      setReferenciaResp(triagemRef.referenciaOriginal || triagemRef.processoCnj || '');
      setProcessoSeiResp(triagemRef.processoSei || escudoLegado.metadados.processoSei || '');
      setEstiloSetorResp(acao.estiloSetorSugerido || '');
    },
    [escudoLegado.metadados.processoSei]
  );

  const handleProcessarArquivo = useCallback(async (file: File) => {
    if (ocrAbortRef.current) {
      ocrAbortRef.current.abort();
    }

    setErro(null);
    setExtraindoArquivo(true);
    setOcrProgress(null);
    setArquivoInfo(null);
    setDriveFeedback(null);

    if (isVisualSupportedFile(file)) {
      const controller = new AbortController();
      ocrAbortRef.current = controller;

      try {
        const result = await processVisualDocumentLocally(file, {
          signal: controller.signal,
          extraSensitiveTerms: termosManuais,
          maskSeiProcessos: mascararSei,
          onProgress: progress => setOcrProgress(progress),
        });

        setVisualDocument(result);
        setConfirmedVisualPayload(null);
        setTextoRecebido(result.combinedRawText || '');
        setArquivoInfo({
          nome: result.fileName,
          formato: result.fileType === 'PDF' ? 'PDF (Visual + OCR Local)' : 'IMAGEM (OCR Local)',
          paginas: result.totalPages,
          ocrPages: result.ocrPagesCount,
          aviso: result.wasOcrCancelled
            ? 'OCR automático interrompido pelo usuário. Você pode aplicar tarjas visuais manualmente no editor.'
            : undefined,
        });
        setIsVisualEditorOpen(true);
      } catch (err: any) {
        setErro(err?.message || 'Não foi possível processar o PDF ou imagem localmente.');
      } finally {
        ocrAbortRef.current = null;
        setExtraindoArquivo(false);
        setOcrProgress(null);
      }
      return;
    }

    // Documentos de escritório (DOCX, ODT, DOC, RTF, TXT)
    try {
      setVisualDocument(null);
      setConfirmedVisualPayload(null);
      const extRes = await extractLocalTextForTriage(file);
      setArquivoInfo({
        nome: extRes.fileName,
        formato: extRes.formato,
        paginas: extRes.paginas,
        aviso: extRes.aviso,
      });
      if (extRes.texto) {
        setTextoRecebido(extRes.texto);
      }
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível ler o arquivo localmente.');
    } finally {
      setExtraindoArquivo(false);
    }
  }, [termosManuais, mascararSei]);

  // Suporte global a Colar (Ctrl+V) de PDF ou Imagem diretamente na Etapa 1
  useEffect(() => {
    if (!isOpen || isVisualEditorOpen || etapa !== 1) return;

    const handleWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === 'file') {
          const pastedFile = item.getAsFile();
          if (pastedFile && isVisualSupportedFile(pastedFile)) {
            e.preventDefault();
            const ext = pastedFile.type === 'application/pdf'
              ? 'pdf'
              : pastedFile.type === 'image/jpeg'
                ? 'jpg'
                : pastedFile.type === 'image/webp'
                  ? 'webp'
                  : 'png';
            const namedFile =
              pastedFile.name && pastedFile.name !== 'image.png'
                ? pastedFile
                : new File([pastedFile], `documento_colado_${Date.now()}.${ext}`, {
                    type: pastedFile.type || 'image/png',
                  });
            void handleProcessarArquivo(namedFile);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [isOpen, isVisualEditorOpen, etapa, handleProcessarArquivo]);

  if (!isOpen) return null;

  const handleUploadArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await handleProcessarArquivo(file);
  };

  const handleDropArquivo = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await handleProcessarArquivo(file);
  };

  const handleCancelarOcr = () => {
    if (ocrAbortRef.current) {
      ocrAbortRef.current.abort();
    }
  };

  const handleAdicionarTermoManual = () => {
    const clean = novoTermoInput.trim();
    if (clean.length < 2) return;
    if (!termosManuais.some(t => t.toLowerCase() === clean.toLowerCase())) {
      setTermosManuais(prev => [...prev, clean]);
    }
    setNovoTermoInput('');
  };

  const executarTriagemCore = async (
    modo: 'IA_ANONIMIZADA' | 'LOCAL_ESTRITO',
    overrideVisual?: LgpdVisualConfirmPayload | null
  ) => {
    const visualActive = overrideVisual !== undefined ? overrideVisual : confirmedVisualPayload;
    const textoSanitizadoParaEnvio = visualActive
      ? visualActive.sanitizedText
      : lgpdCirurgico.sanitizedText;
    const imagensTarjadas = visualActive
      ? visualActive.flattenedPages.slice(0, 6).map(page => ({
          pageNumber: page.pageNumber,
          mimeType: 'image/jpeg',
          base64: page.base64,
        }))
      : [];

    if (textoSanitizadoParaEnvio.trim().length < 10 && imagensTarjadas.length === 0) {
      setErro('Cole o texto ou carregue um PDF/imagem antes de iniciar a análise.');
      return;
    }

    if (modo === 'IA_ANONIMIZADA' && !visualActive && !confirmacaoLgpdTexto) {
      setErro('Confirme a revisão de privacidade LGPD antes de enviar o texto à IA.');
      return;
    }

    setAnalisando(true);
    setErro(null);
    setModoUtilizado(modo);
    setQaMessages([]);
    setDriveFeedback(null);

    try {
      const resp = await fetch('/api/ai/analisar-responder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'TRIAGEM',
          textoDocumento: textoSanitizadoParaEnvio,
          imagensTarjadas: modo === 'IA_ANONIMIZADA' ? imagensTarjadas : [],
          secretaria: activeSecretaria,
          cargo: userCargo,
          signatario: userName,
          modoExecucao: modo,
          termosSigilosos: visualActive ? visualActive.extraSensitiveTerms : termosManuais,
        }),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success || !data?.triagem) {
        throw new Error(data?.error || 'Não foi possível concluir a análise do documento.');
      }

      const triagemRes: TriagemResultado = data.triagem;
      setTriagem(triagemRes);
      setFonteTriagem(String(data.fonte || ''));
      if (triagemRes.acoesSugeridas && triagemRes.acoesSugeridas.length > 0) {
        selecionarAcao(triagemRes.acoesSugeridas[0], triagemRes);
      }
      setEtapa(2);
    } catch (err: any) {
      setErro(err?.message || 'Erro ao analisar o documento.');
    } finally {
      setAnalisando(false);
    }
  };

  const handleConfirmVisualRedaction = (payload: LgpdVisualConfirmPayload) => {
    setConfirmedVisualPayload(payload);
    setTermosManuais(payload.extraSensitiveTerms);
    setIsVisualEditorOpen(false);
    void executarTriagemCore(payload.modoExecucao, payload);
  };

  const handleEnviarPerguntaAcompanhamento = async (perguntaCustom?: string) => {
    const perguntaBruta = (perguntaCustom ?? qaInput).trim();
    if (!perguntaBruta || qaLoading || !triagem) return;

    const perguntaSanitizada = sanitizeTextLgpd(perguntaBruta, {
      extraSensitiveTerms: termosManuais,
      maskSeiProcessos: mascararSei,
    }).sanitizedText;

    const userMsg: FollowUpMessage = {
      id: `q_${Date.now()}`,
      role: 'user',
      content: perguntaBruta,
    };

    const nextHistory = [...qaMessages, userMsg];
    setQaMessages(nextHistory);
    setQaInput('');
    setQaLoading(true);
    setErro(null);

    try {
      const textoBase = confirmedVisualPayload
        ? confirmedVisualPayload.sanitizedText
        : lgpdCirurgico.sanitizedText;
      const imagensTarjadas =
        modoUtilizado === 'IA_ANONIMIZADA' && confirmedVisualPayload
          ? confirmedVisualPayload.flattenedPages.slice(0, 6).map(page => ({
              pageNumber: page.pageNumber,
              mimeType: 'image/jpeg',
              base64: page.base64,
            }))
          : [];

      const resp = await fetch('/api/ai/analisar-responder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'PERGUNTA_ACOMPANHAMENTO',
          textoDocumento: textoBase,
          imagensTarjadas,
          perguntaUsuario: perguntaSanitizada,
          historicoPerguntas: qaMessages.slice(-6).map(m => ({
            role: m.role,
            content:
              m.role === 'user'
                ? sanitizeTextLgpd(m.content, { extraSensitiveTerms: termosManuais }).sanitizedText
                : m.content,
          })),
          secretaria: activeSecretaria,
          cargo: userCargo,
          signatario: userName,
          modoExecucao: modoUtilizado,
          termosSigilosos: termosManuais,
        }),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success || !data?.resposta) {
        throw new Error(data?.error || 'Não foi possível responder à pergunta.');
      }

      setQaMessages(prev => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: restoreLocalText(String(data.resposta)),
          fonte: String(data.fonte || ''),
        },
      ]);
    } catch (err: any) {
      setQaMessages(prev => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'Não foi possível consultar a IA neste momento.',
        },
      ]);
    } finally {
      setQaLoading(false);
    }
  };

  const handleGerarEAbrirNoRedator = async () => {
    if (!triagem) return;
    setGerandoMinuta(true);
    setErro(null);

    try {
      const acaoObj =
        triagem.acoesSugeridas.find(a => a.id === acaoSelecionadaId) || triagem.acoesSugeridas[0];

      const textoBase = confirmedVisualPayload
        ? confirmedVisualPayload.sanitizedText
        : lgpdCirurgico.sanitizedText;
      const imagensTarjadas =
        modoUtilizado === 'IA_ANONIMIZADA' && confirmedVisualPayload
          ? confirmedVisualPayload.flattenedPages.slice(0, 6).map(page => ({
              pageNumber: page.pageNumber,
              mimeType: 'image/jpeg',
              base64: page.base64,
            }))
          : [];

      const resp = await fetch('/api/ai/analisar-responder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'GERAR_MINUTA',
          textoDocumento: textoBase,
          imagensTarjadas,
          secretaria: activeSecretaria,
          cargo: userCargo,
          signatario: userName,
          modoExecucao: modoUtilizado,
          termosSigilosos: termosManuais,
          orientacaoServidor,
          acaoEscolhida: {
            ...acaoObj,
            tipoDocumentoResposta: tipoResposta,
            destinatarioSugerido: destinatarioResp,
            assuntoSugerido: assuntoResp,
            referenciaOriginal: referenciaResp,
            processoSei: processoSeiResp,
            estiloSetorSugerido: estiloSetorResp,
          },
        }),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success || !data?.minuta) {
        throw new Error(data?.error || 'Não foi possível gerar a minuta de resposta.');
      }

      const minutaRaw = data.minuta;

      onAbrirRespostaNoRedator({
        tipoDocumento: (minutaRaw.tipoDocumento || tipoResposta) as RedatorTipoDocumento,
        destinatario: restoreLocalText(minutaRaw.destinatario || destinatarioResp),
        assunto: restoreLocalText(minutaRaw.assunto || assuntoResp),
        referencia: restoreLocalText(minutaRaw.referencia || referenciaResp),
        processoSei: formatProcessoSeiInput(minutaRaw.processoSei || processoSeiResp || ''),
        estiloSetorSugerido: minutaRaw.estiloSetorSugerido || estiloSetorResp || undefined,
        texto: restoreLocalText(minutaRaw.texto || ''),
        pontosRevisao: Array.isArray(minutaRaw.pontosRevisao) ? minutaRaw.pontosRevisao : [],
        modoExecutado: String(data.modoExecutado || modoUtilizado),
        fonte: String(data.fonte || fonteTriagem),
      });
      onClose();
    } catch (err: any) {
      setErro(err?.message || 'Erro ao gerar a minuta de resposta.');
    } finally {
      setGerandoMinuta(false);
    }
  };

  const handleBaixarPdfTarjadoStep2 = () => {
    if (!confirmedVisualPayload?.redactedPdf) return;
    triggerSafeBlobDownload(
      confirmedVisualPayload.redactedPdf.blob,
      confirmedVisualPayload.redactedPdf.fileName
    );
  };

  const handleArquivarDriveStep2 = async () => {
    if (!onArchiveRedactedPdfToDrive || !confirmedVisualPayload?.redactedPdf) return;
    if (!driveServerName.trim() && !driveServerMatricula.trim()) {
      setDriveFeedback({
        type: 'error',
        message: 'Informe ao menos o nome do servidor ou matrícula para o dossiê no Drive.',
      });
      return;
    }

    setIsArchivingDrive(true);
    setDriveFeedback(null);
    try {
      const res = await onArchiveRedactedPdfToDrive({
        serverName: driveServerName.trim() || 'Dossiê Geral LGPD',
        serverMatricula: driveServerMatricula.trim() || 'SEM-MAT',
        pdfBase64: confirmedVisualPayload.redactedPdf.base64,
        fileName: confirmedVisualPayload.redactedPdf.fileName,
        protocolo: driveProtocolo.trim() || triagem?.processoSei || undefined,
      });

      if (res.success) {
        const candidateUrl = res.folderUrl || res.fileUrl;
        setDriveFeedback({
          type: 'success',
          message: `PDF tarjado compactado e salvo no Google Drive${
            res.savingsPercent ? ` (${res.savingsPercent}% menor)` : ''
          }.`,
          driveUrl: isSafeGoogleDriveUrl(candidateUrl) ? candidateUrl : undefined,
        });
        setShowDriveFormStep2(false);
      } else {
        setDriveFeedback({
          type: 'error',
          message: res.error || 'Falha ao arquivar no Google Drive.',
        });
      }
    } catch (err: any) {
      setDriveFeedback({
        type: 'error',
        message: err?.message || 'Erro de comunicação ao arquivar no Drive.',
      });
    } finally {
      setIsArchivingDrive(false);
    }
  };

  const handleReset = () => {
    setEtapa(1);
    setTriagem(null);
    setErro(null);
    setOrientacaoServidor('');
    setQaMessages([]);
    setDriveFeedback(null);
  };

  const categoriasDetectadas = Object.entries(lgpdCirurgico.countsByCategory) as Array<
    [RedactionCategory, number]
  >;
  const totalMascaradosAtivo = confirmedVisualPayload
    ? confirmedVisualPayload.totalMaskedTextItems + confirmedVisualPayload.totalVisualRedactions
    : lgpdCirurgico.totalMasked;

  return (
    <>
      <div
        className="fixed inset-0 z-[90] bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={e => {
          if (e.target === e.currentTarget && !isVisualEditorOpen) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Ler, Entender e Responder Documento com IA, OCR Local e Escudo LGPD"
      >
        <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-5xl shadow-2xl overflow-hidden flex flex-col max-h-[96dvh] sm:max-h-[93dvh]">
          {/* Cabeçalho */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                    Ler, Entender &amp; Responder com IA
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <Lock className="w-3 h-3" />
                    <span>OCR Local + LGPD Cirúrgico</span>
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                  <Building2 className="w-3 h-3 shrink-0" />
                  <span>Contexto: {activeSecretaria || 'Prefeitura Municipal de Rio Claro – RJ'}</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              title="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Barra de Etapas */}
          <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEtapa(1)}
                className={`inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
                  etapa === 1
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums ${
                    etapa === 1 ? 'bg-sky-600 text-white' : 'bg-emerald-600 text-white'
                  }`}
                >
                  {etapa > 1 ? '✓' : '1'}
                </span>
                <span>Documento, OCR Local &amp; Tarjas LGPD</span>
              </button>
              <span className="text-slate-300 dark:text-slate-700">→</span>
              <div
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  etapa === 2 ? 'text-sky-700 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center tabular-nums ${
                    etapa === 2
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  2
                </span>
                <span>Leitura Estruturada, Perguntas &amp; Minuta</span>
              </div>
            </div>

            {visualDocument && (
              <button
                type="button"
                onClick={() => setIsVisualEditorOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Editor Visual LGPD ({visualDocument.totalPages} pág.)</span>
              </button>
            )}
          </div>

          {/* Corpo Rolável */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {erro && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span>{erro}</span>
              </div>
            )}

            {/* =============================================================== */}
            {/* ETAPA 1: ENTRADA HÍBRIDA + OCR LOCAL + ESCUDO LGPD              */}
            {/* =============================================================== */}
            {etapa === 1 && (
              <>
                {/* Zona de Upload Híbrida (Clique, Arrastar/Soltar ou Ctrl+V) */}
                <div
                  onDragOver={e => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDropArquivo}
                  className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
                    isDragOver
                      ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.odt,.doc,.rtf,.txt,.html,.csv"
                    onChange={handleUploadArquivo}
                    className="hidden"
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                        <ScanEye className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Carregue PDF, Imagem (PNG/JPG/WebP), Word/ODT ou cole com Ctrl+V
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                          PDFs escaneados e fotos passam por <b>OCR 100% local no navegador</b> e abrem no editor visual de tarjas LGPD antes de qualquer envio à IA.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={extraindoArquivo}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0 transition-colors"
                    >
                      {extraindoArquivo ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Processando localmente...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5" />
                          <span>Selecionar Arquivo</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Barra de Progresso do OCR 100% Local + Botão Cancelar/Pular */}
                  {extraindoArquivo && ocrProgress && (
                    <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100 font-semibold">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600 dark:text-sky-400" />
                          <span>{ocrProgress.message}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                            Pág. {ocrProgress.currentPage}/{ocrProgress.totalPages} •{' '}
                            {Math.round(ocrProgress.percent)}%
                          </span>
                          <button
                            type="button"
                            onClick={handleCancelarOcr}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 hover:bg-rose-200 dark:hover:bg-rose-900/70 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
                          >
                            <StopCircle className="w-3.5 h-3.5" />
                            <span>Cancelar / Pular OCR</span>
                          </button>
                        </div>
                      </div>

                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-sky-600 dark:bg-sky-500 transition-all duration-200"
                          style={{ width: `${Math.min(100, Math.max(4, ocrProgress.percent))}%` }}
                        />
                      </div>

                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>
                          Nenhum dado sai do seu dispositivo durante o OCR — processamento WebAssembly 100% local.
                        </span>
                      </p>
                    </div>
                  )}
                </div>

                {/* Banner de Arquivo Carregado + Acesso rápido ao Editor Visual LGPD */}
                {arquivoInfo && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      arquivoInfo.aviso
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                        : 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {visualDocument ? (
                        <ImageIcon className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <FileText className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold truncate">
                          {arquivoInfo.nome} ({arquivoInfo.formato}
                          {arquivoInfo.paginas ? ` • ${arquivoInfo.paginas} pág.` : ''}
                          {typeof arquivoInfo.ocrPages === 'number' && arquivoInfo.ocrPages > 0
                            ? ` • OCR local em ${arquivoInfo.ocrPages} pág.`
                            : ''}
                          )
                        </p>
                        {arquivoInfo.aviso && (
                          <p className="mt-0.5 leading-relaxed">{arquivoInfo.aviso}</p>
                        )}
                      </div>
                    </div>

                    {visualDocument && (
                      <div className="flex items-center gap-2 shrink-0">
                        {confirmedVisualPayload?.redactedPdf && (
                          <button
                            type="button"
                            onClick={handleBaixarPdfTarjadoStep2}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Baixar PDF Tarjado</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsVisualEditorOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Revisar Tarjas Visuais LGPD</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Área de Texto (Editável / Colagem Direta / Resultado do OCR) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      Texto extraído ou colado diretamente
                    </label>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {textoRecebido.length.toLocaleString('pt-BR')} caracteres
                    </span>
                  </div>
                  <textarea
                    value={textoRecebido}
                    onChange={e => setTextoRecebido(e.target.value)}
                    rows={6}
                    placeholder="Cole aqui o texto de despachos, memorandos, ofícios, requerimentos, contratos, notas fiscais ou decisões judiciais (SEI-RJ / PJe) — ou arraste um PDF/imagem acima..."
                    className="w-full p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 leading-relaxed"
                  />
                </div>

                {/* PAINEL INTERATIVO DO ESCUDO LGPD CIRÚRGICO */}
                <div
                  className={`rounded-xl border p-4 space-y-3 ${
                    escudoLegado.riscoSigilo === 'ALTO'
                      ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                      : escudoLegado.riscoSigilo === 'MODERADO'
                        ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
                        : 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {escudoLegado.riscoSigilo === 'ALTO' ? (
                        <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        Escudo LGPD Cirúrgico — Preserva Leis e Oculta Dados Pessoais
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] font-bold">
                      <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={mascararSei}
                          onChange={e => setMascararSei(e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        />
                        <span>Ocultar Nº SEI</span>
                      </label>

                      <span
                        className={`inline-flex items-center gap-1 uppercase tracking-wide ${
                          escudoLegado.riscoSigilo === 'ALTO'
                            ? 'text-rose-700 dark:text-rose-300'
                            : escudoLegado.riscoSigilo === 'MODERADO'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        <Lock className="w-3 h-3" />
                        <span>Sigilo {escudoLegado.riscoSigilo}</span>
                      </span>
                    </div>
                  </div>

                  {/* Alertas de Dados Sensíveis / Segredo de Justiça */}
                  {escudoLegado.alertasSigilo.length > 0 && (
                    <div className="space-y-1.5">
                      {escudoLegado.alertasSigilo.map(alerta => (
                        <div
                          key={alerta.codigo}
                          className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-rose-200 dark:border-rose-900 text-xs"
                        >
                          <p className="font-bold text-rose-800 dark:text-rose-300">{alerta.titulo}</p>
                          <p className="text-slate-600 dark:text-slate-400 mt-0.5">{alerta.descricao}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Contagem por categoria LGPD */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">
                      {lgpdCirurgico.totalMasked > 0
                        ? `${lgpdCirurgico.totalMasked} dado(s) pessoal(is) protegido(s) automaticamente:`
                        : 'Nenhum CPF, CNPJ, CNS, e-mail, telefone, RG ou dado bancário detectado.'}
                    </span>
                    {categoriasDetectadas.map(([cat, count]) => (
                      <span
                        key={cat}
                        className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums"
                      >
                        {REDACTION_CATEGORY_META[cat]?.label || cat}:{' '}
                        <strong className="text-emerald-700 dark:text-emerald-400">{count}</strong>
                      </span>
                    ))}
                  </div>

                  {(escudoLegado.metadados.processoCnj ||
                    escudoLegado.metadados.processoSei ||
                    escudoLegado.metadados.prazosDetectados.length > 0) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] pt-1.5 border-t border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        Detectado localmente:
                      </span>
                      {escudoLegado.metadados.processoCnj && (
                        <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">
                          CNJ {escudoLegado.metadados.processoCnj}
                        </span>
                      )}
                      {escudoLegado.metadados.processoSei && (
                        <span className="font-mono font-bold text-teal-700 dark:text-teal-300">
                          {escudoLegado.metadados.processoSei}
                        </span>
                      )}
                      {escudoLegado.metadados.prazosDetectados.map((p, idx) => (
                        <span
                          key={idx}
                          className="font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1"
                        >
                          <Clock className="w-3 h-3" />
                          <span>Prazo: {p}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Mascaramento Manual Adicional */}
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={novoTermoInput}
                        onChange={e => setNovoTermoInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAdicionarTermoManual();
                          }
                        }}
                        placeholder="Ocultar nome de parte, paciente, servidor ou termo sigiloso (ex.: Maria da Silva)..."
                        className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleAdicionarTermoManual}
                        disabled={novoTermoInput.trim().length < 2}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Ocultar termo</span>
                      </button>
                    </div>

                    {termosManuais.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {termosManuais.map(termo => (
                          <button
                            key={termo}
                            type="button"
                            onClick={() => setTermosManuais(prev => prev.filter(t => t !== termo))}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-slate-800 hover:bg-rose-900 text-white text-[11px] font-medium cursor-pointer"
                            title="Clique para remover ocultação"
                          >
                            <Lock className="w-2.5 h-2.5 text-emerald-400" />
                            <span>{termo}</span>
                            <span className="text-slate-400">×</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {textoRecebido.trim().length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setMostrarPreviaAnonimizada(prev => !prev)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 cursor-pointer"
                        >
                          {mostrarPreviaAnonimizada ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {mostrarPreviaAnonimizada
                              ? 'Ocultar prévia anonimizada'
                              : 'Conferir exatamente o texto anonimizado que será enviado à IA'}
                          </span>
                        </button>
                        {mostrarPreviaAnonimizada && (
                          <pre className="mt-2 p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-44 overflow-y-auto">
                            {lgpdCirurgico.sanitizedText}
                          </pre>
                        )}
                      </div>
                    )}

                    {/* Confirmação obrigatória LGPD para modo texto sem editor visual */}
                    {!confirmedVisualPayload && textoRecebido.trim().length >= 10 && (
                      <label className="flex items-start gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={confirmacaoLgpdTexto}
                          onChange={e => setConfirmacaoLgpdTexto(e.target.checked)}
                          className="w-4 h-4 mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                        />
                        <span>
                          Confirmo que revisei e ocultei os dados pessoais sensíveis conforme a <b>LGPD (Lei 13.709/2018)</b> antes de enviar à IA.
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* =============================================================== */}
            {/* ETAPA 2: LEITURA ESTRUTURADA + EXPORT/DRIVE + Q&A + MINUTA      */}
            {/* =============================================================== */}
            {etapa === 2 && triagem && (
              <div className="space-y-4">
                {/* Resumo Executivo e Diagnóstico */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 flex-wrap text-xs">
                      <span className="font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                        {triagem.tipoRecebido.replace(/_/g, ' ')}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">•</span>
                      <span
                        className={`inline-flex items-center gap-1 font-bold uppercase ${
                          triagem.urgencia === 'ALTA'
                            ? 'text-rose-700 dark:text-rose-400'
                            : triagem.urgencia === 'MEDIA'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Urgência {triagem.urgencia}</span>
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">•</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{formatModelBadge(fonteTriagem)}</span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Trocar documento</span>
                    </button>
                  </div>

                  <div>
                    <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {restoreLocalText(triagem.assuntoPrincipal)}
                    </h4>
                    <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                      {restoreLocalText(triagem.resumoExecutivo)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200/80 dark:border-slate-700">
                    {triagem.remetenteIdentificado && (
                      <span>
                        <b className="text-slate-800 dark:text-slate-200">Origem:</b>{' '}
                        {restoreLocalText(triagem.remetenteIdentificado)}
                      </span>
                    )}
                    {triagem.destinatarioIdentificado && (
                      <span>
                        <b className="text-slate-800 dark:text-slate-200">Destino:</b>{' '}
                        {restoreLocalText(triagem.destinatarioIdentificado)}
                      </span>
                    )}
                    {triagem.processoCnj && (
                      <span className="font-mono">
                        <b className="text-slate-800 dark:text-slate-200">CNJ:</b> {triagem.processoCnj}
                      </span>
                    )}
                    {triagem.processoSei && (
                      <span className="font-mono text-teal-700 dark:text-teal-300">
                        <b>SEI:</b> {triagem.processoSei}
                      </span>
                    )}
                  </div>

                  {/* Grade de Dados Estruturados Extraídos */}
                  {(triagem.prazos?.length > 0 ||
                    (triagem.datasImportantes && triagem.datasImportantes.length > 0) ||
                    (triagem.valoresPublicos && triagem.valoresPublicos.length > 0) ||
                    (triagem.baseLegalCitada && triagem.baseLegalCitada.length > 0) ||
                    (triagem.pendenciasOuInconsistencias &&
                      triagem.pendenciasOuInconsistencias.length > 0) ||
                    (triagem.elementosVisuaisDetectados &&
                      triagem.elementosVisuaisDetectados.length > 0)) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-700 text-xs">
                      {triagem.prazos?.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
                          <p className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5 mb-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Prazos Críticos</span>
                          </p>
                          <ul className="space-y-0.5 text-rose-900 dark:text-rose-200 list-disc list-inside">
                            {triagem.prazos.map((item, i) => (
                              <li key={i}>{restoreLocalText(item)}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {triagem.datasImportantes && triagem.datasImportantes.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 mb-1">
                            <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            <span>Datas Importantes</span>
                          </p>
                          <ul className="space-y-0.5 text-slate-600 dark:text-slate-300 list-disc list-inside">
                            {triagem.datasImportantes.map((item, i) => (
                              <li key={i}>{restoreLocalText(item)}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {triagem.valoresPublicos && triagem.valoresPublicos.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 mb-1">
                            <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Valores Públicos</span>
                          </p>
                          <ul className="space-y-0.5 text-slate-600 dark:text-slate-300 list-disc list-inside tabular-nums">
                            {triagem.valoresPublicos.map((item, i) => (
                              <li key={i}>{restoreLocalText(item)}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {triagem.baseLegalCitada && triagem.baseLegalCitada.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 mb-1">
                            <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>Base Legal Citada</span>
                          </p>
                          <ul className="space-y-0.5 text-slate-600 dark:text-slate-300 list-disc list-inside">
                            {triagem.baseLegalCitada.map((item, i) => (
                              <li key={i}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {triagem.pendenciasOuInconsistencias &&
                        triagem.pendenciasOuInconsistencias.length > 0 && (
                          <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                            <p className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Pendências / Inconsistências</span>
                            </p>
                            <ul className="space-y-0.5 text-amber-900 dark:text-amber-200 list-disc list-inside">
                              {triagem.pendenciasOuInconsistencias.map((item, i) => (
                                <li key={i}>{restoreLocalText(item)}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                      {triagem.elementosVisuaisDetectados &&
                        triagem.elementosVisuaisDetectados.length > 0 && (
                          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                            <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 mb-1">
                              <ScanEye className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                              <span>Elementos Visuais (Carimbos/Selos)</span>
                            </p>
                            <ul className="space-y-0.5 text-slate-600 dark:text-slate-300 list-disc list-inside">
                              {triagem.elementosVisuaisDetectados.map((item, i) => (
                                <li key={i}>{restoreLocalText(item)}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* Painel do Documento Tarjado (Miniaturas + Baixar PDF + Salvar no Drive) */}
                {confirmedVisualPayload && (
                  <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/70 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            Documento Tarjado Irreversivelmente (
                            {confirmedVisualPayload.visualMode === 'tarja'
                              ? 'Tarja Preta LGPD'
                              : 'Mosaico / Embaralhamento'}
                            )
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                          {confirmedVisualPayload.flattenedPages.length} página(s) processada(s) •{' '}
                          {confirmedVisualPayload.totalVisualRedactions} tarja(s) visual(is) •{' '}
                          {confirmedVisualPayload.totalMaskedTextItems} dado(s) mascarado(s) no texto
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsVisualEditorOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Reabrir Editor</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleBaixarPdfTarjadoStep2}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Baixar PDF Tarjado</span>
                        </button>
                        {onArchiveRedactedPdfToDrive && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowDriveFormStep2(prev => !prev);
                              setDriveFeedback(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                          >
                            <CloudUpload className="w-3.5 h-3.5" />
                            <span>
                              {driveDossiesConfigurado ? 'Arquivar no Drive' : 'Salvar no Drive'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Miniaturas das páginas tarjadas */}
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {confirmedVisualPayload.flattenedPages.map(page => (
                        <button
                          key={page.pageNumber}
                          type="button"
                          onClick={() => setIsVisualEditorOpen(true)}
                          className="shrink-0 group relative rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 cursor-pointer"
                          title={`Abrir página ${page.pageNumber} no editor de tarjas`}
                        >
                          <img
                            src={page.dataUrl}
                            alt={`Página ${page.pageNumber} tarjada`}
                            className="h-20 w-auto object-contain"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-slate-950/75 text-white text-[10px] font-bold text-center py-0.5 tabular-nums">
                            Pág. {page.pageNumber}
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* Formulário Inline para Arquivar no Google Drive */}
                    {showDriveFormStep2 && onArchiveRedactedPdfToDrive && (
                      <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                        <input
                          type="text"
                          value={driveServerName}
                          onChange={e => setDriveServerName(e.target.value)}
                          placeholder="Nome do servidor / pasta"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={driveServerMatricula}
                          onChange={e => setDriveServerMatricula(e.target.value)}
                          placeholder="Matrícula"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={driveProtocolo}
                          onChange={e => setDriveProtocolo(e.target.value)}
                          placeholder="Protocolo / SEI (opcional)"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={isArchivingDrive}
                          onClick={handleArquivarDriveStep2}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {isArchivingDrive ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Salvando...</span>
                            </>
                          ) : (
                            <>
                              <CloudUpload className="w-3.5 h-3.5" />
                              <span>Confirmar Envio</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {driveFeedback && (
                      <div
                        className={`p-2.5 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2 ${
                          driveFeedback.type === 'success'
                            ? 'bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800'
                            : 'bg-rose-100/80 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-800'
                        }`}
                      >
                        <span className="font-semibold">{driveFeedback.message}</span>
                        {driveFeedback.driveUrl && isSafeGoogleDriveUrl(driveFeedback.driveUrl) && (
                          <a
                            href={driveFeedback.driveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold underline text-emerald-800 dark:text-emerald-300"
                          >
                            Abrir pasta no Drive
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Perguntas de Acompanhamento sobre o Documento (Q&A Interativo) */}
                <div className="p-4 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Perguntar sobre este documento (com Escudo LGPD)</span>
                    </h5>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Contexto sanitizado mantido
                    </span>
                  </div>

                  {/* Sugestões clicáveis */}
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_FOLLOWUP_PROMPTS.map(prompt => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={qaLoading}
                        onClick={() => void handleEnviarPerguntaAcompanhamento(prompt)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-slate-200 dark:border-slate-700 hover:border-sky-300 dark:hover:border-sky-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>

                  {/* Histórico da conversa */}
                  {qaMessages.length > 0 && (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {qaMessages.map(msg => (
                        <div
                          key={msg.id}
                          className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                            msg.role === 'user'
                              ? 'bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-slate-900 dark:text-slate-100 ml-6'
                              : 'bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 mr-6'
                          }`}
                        >
                          <p className="font-bold text-[10px] uppercase tracking-wider mb-1 text-slate-500 dark:text-slate-400">
                            {msg.role === 'user'
                              ? userName || 'Servidor'
                              : `Assistente Documental${msg.fonte ? ` • ${formatModelBadge(msg.fonte)}` : ''}`}
                          </p>
                          <div>{msg.content}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Campo de pergunta */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={qaInput}
                      onChange={e => setQaInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleEnviarPerguntaAcompanhamento();
                        }
                      }}
                      placeholder="Faça uma pergunta específica sobre prazos, valores, cláusulas ou obrigações deste documento..."
                      className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <button
                      type="button"
                      disabled={qaLoading || !qaInput.trim()}
                      onClick={() => void handleEnviarPerguntaAcompanhamento()}
                      className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {qaLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Perguntar</span>
                    </button>
                  </div>
                </div>

                {/* Cartões de Ações Antecipadas para o Órgão */}
                <div className="space-y-2">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>
                      Providências Sugeridas para {activeSecretaria || 'seu órgão'} (escolha qual gerar)
                    </span>
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {triagem.acoesSugeridas.map(acao => {
                      const selected = acaoSelecionadaId === acao.id;
                      return (
                        <button
                          key={acao.id}
                          type="button"
                          onClick={() => selecionarAcao(acao, triagem)}
                          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                            selected
                              ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 ring-1 ring-sky-500 shadow-xs'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-sky-300 dark:hover:border-sky-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                              {acao.tipoDocumentoResposta}
                            </span>
                            {selected && (
                              <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {restoreLocalText(acao.titulo)}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-snug">
                            {restoreLocalText(acao.descricao)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ajustes da Resposta + Orientação de Mérito */}
                <div className="p-4 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Ajuste os dados e informe sua orientação de mérito (opcional)
                  </h5>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Espécie do documento de resposta
                      </label>
                      <select
                        value={tipoResposta}
                        onChange={e => setTipoResposta(e.target.value as RedatorTipoDocumento)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                      >
                        {TIPOS_RESPOSTA_OPCOES.map(op => (
                          <option key={op.value} value={op.value}>
                            {op.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Destinatário da resposta
                      </label>
                      <input
                        type="text"
                        value={destinatarioResp}
                        onChange={e => setDestinatarioResp(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Assunto / Ementa
                      </label>
                      <input
                        type="text"
                        value={assuntoResp}
                        onChange={e => setAssuntoResp(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Referência / Nº Processo SEI-RJ
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={referenciaResp}
                          onChange={e => setReferenciaResp(e.target.value)}
                          placeholder="Ref. Ofício/CNJ"
                          className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={processoSeiResp}
                          onChange={e => setProcessoSeiResp(e.target.value.toUpperCase())}
                          onBlur={() => setProcessoSeiResp(prev => formatProcessoSeiInput(prev))}
                          placeholder="SEI-XXXXXX/..."
                          className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="text-xs">
                    <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Orientação de mérito do servidor / procurador (opcional)
                    </label>
                    <input
                      type="text"
                      value={orientacaoServidor}
                      onChange={e => setOrientacaoServidor(e.target.value)}
                      placeholder="Ex.: Determinar cumprimento pela SMS em 48h / Informar ausência de dotação orçamentária..."
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  {totalMascaradosAtivo > 0 && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
                      <input
                        type="checkbox"
                        checked={restaurarDadosLocalmente}
                        onChange={e => setRestaurarDadosLocalmente(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span>
                        Restaurar localmente no meu navegador os dados de texto mascarados ao abrir a minuta no Redator Oficial
                      </span>
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Rodapé de Ações */}
          <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 shrink-0">
            {etapa === 1 ? (
              <>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Zero retenção: apenas texto sanitizado e páginas tarjadas irreversivelmente saem do navegador.
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      analisando ||
                      extraindoArquivo ||
                      (textoRecebido.trim().length < 10 && !confirmedVisualPayload)
                    }
                    onClick={() => void executarTriagemCore('LOCAL_ESTRITO')}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${
                      escudoLegado.riscoSigilo === 'ALTO'
                        ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
                        : 'bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100'
                    }`}
                    title="Executa triagem e minuta 100% localmente sem chamar nenhuma API externa"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Modo 100% Local</span>
                  </button>

                  {visualDocument && !confirmedVisualPayload ? (
                    <button
                      type="button"
                      disabled={analisando || extraindoArquivo}
                      onClick={() => setIsVisualEditorOpen(true)}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Revisar Tarjas LGPD e Analisar</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        analisando ||
                        extraindoArquivo ||
                        (textoRecebido.trim().length < 10 && !confirmedVisualPayload) ||
                        (!confirmedVisualPayload && !confirmacaoLgpdTexto)
                      }
                      onClick={() => void executarTriagemCore('IA_ANONIMIZADA')}
                      className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                    >
                      {analisando ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Analisando com Escudo LGPD...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Analisar com IA (Anonimizado)</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setEtapa(1)}
                  className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar ao Escudo LGPD</span>
                </button>
                <button
                  type="button"
                  disabled={gerandoMinuta}
                  onClick={() => void handleGerarEAbrirNoRedator()}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
                >
                  {gerandoMinuta ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Redigindo minuta revisável...</span>
                    </>
                  ) : (
                    <>
                      <FilePen className="w-4 h-4" />
                      <span>Gerar Minuta e Abrir no Redator Oficial</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Sub-modal Interativo de Revisão Visual de Tarjas LGPD (PDF multipágina + Imagens) */}
      {visualDocument && (
        <LgpdVisualRedactionModal
          isOpen={isVisualEditorOpen}
          onClose={() => setIsVisualEditorOpen(false)}
          documentData={visualDocument}
          initialExtraTerms={termosManuais}
          onConfirmAndProceed={handleConfirmVisualRedaction}
          driveDossiesConfigurado={driveDossiesConfigurado}
          onArchiveRedactedPdfToDrive={onArchiveRedactedPdfToDrive}
        />
      )}
    </>
  );
};
