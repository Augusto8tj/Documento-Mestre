import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ArrowLeftRight,
  Inbox,
  Upload,
  FileText,
  Terminal,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  PenTool,
  Database,
  Download,
  Copy,
  Check,
  Trash2,
  Eye,
  FileCode2,
  Sparkles,
  FolderKanban,
  Send,
  KeyRound,
  Layers,
} from 'lucide-react';
import { UsuarioSistema } from '../mockData';
import { DossieProcesso } from '../utils/dossiesProcessos';
import { parseUploadedDocumentFile } from '../utils/documentUpload';
import {
  DocumentoIntegracaoRecebido,
  PERFIS_SISTEMAS_INTEGRADOS,
  SistemaIntegradoOrigem,
  StatusRecepcaoIntegracao,
  extrairCaracteristicasPdfSistema,
  gerarMemorandoIntegracaoEditores,
  gerarPromptTecnicoParaAiStudio,
  montarRecriacaoParaRedator,
  parsePacotePmrcJson,
} from '../utils/integracaoSistemas';

interface IntegracaoSistemasModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UsuarioSistema | null;
  activeSecretaria: string;
  secretariasDisponiveis: string[];
  dossiesDisponiveis: DossieProcesso[];
  cloudInboxExtra?: DocumentoIntegracaoRecebido[];
  driveDossiesConfigurado?: boolean;
  onMirrorToGasCloud?: (doc: DocumentoIntegracaoRecebido) => Promise<void>;
  onArchivePdfToDriveDossier?: (params: {
    doc: DocumentoIntegracaoRecebido;
    serverName: string;
    serverMatricula: string;
    pdfBase64: string;
    fileName: string;
  }) => Promise<{
    success: boolean;
    fileId?: string;
    fileUrl?: string;
    folderId?: string;
    folderUrl?: string;
    zipFileName?: string;
    savingsPercent?: number;
    error?: string;
  }>;
  onSaveDriveDossiersFolderId?: (folderId: string) => Promise<{ success: boolean; folderName?: string; error?: string }>;
  onRecriarNoRedator: (doc: DocumentoIntegracaoRecebido, payload: ReturnType<typeof montarRecriacaoParaRedator>) => void;
  onCatalogarNoLivro: (doc: DocumentoIntegracaoRecebido) => Promise<string | null>;
  onEmitirMemorandoNoRedator: (memo: ReturnType<typeof gerarMemorandoIntegracaoEditores>) => void;
  onVincularAoDossie?: (doc: DocumentoIntegracaoRecebido, dossieId: string) => void;
  onShowToast: (msg: string, title?: string, isError?: boolean) => void;
}

const DEFAULT_SHARED_URL = 'https://ais-pre-75pjyrmuyewkptu4x35jsi-54606900009.us-east1.run.app';

const STATUS_BADGE: Record<StatusRecepcaoIntegracao, { label: string; cls: string }> = {
  RECEBIDO: {
    label: 'Aguardando Ação',
    cls: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
  },
  CATALOGADO: {
    label: 'Catalogado no Livro',
    cls: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700',
  },
  RECRIADO: {
    label: 'Recriado no Redator',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
  },
  ARQUIVADO: {
    label: 'Arquivado',
    cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo em Base64.'));
    reader.readAsDataURL(file);
  });
}

export const IntegracaoSistemasModal: React.FC<IntegracaoSistemasModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  activeSecretaria,
  secretariasDisponiveis,
  dossiesDisponiveis,
  cloudInboxExtra = [],
  driveDossiesConfigurado = false,
  onMirrorToGasCloud,
  onArchivePdfToDriveDossier,
  onSaveDriveDossiersFolderId,
  onRecriarNoRedator,
  onCatalogarNoLivro,
  onEmitirMemorandoNoRedator,
  onVincularAoDossie,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<'CAIXA' | 'RECEPCIONAR' | 'MEMORANDO' | 'PROMPT_DEV'>('CAIXA');
  const [serverItems, setServerItems] = useState<DocumentoIntegracaoRecebido[]>([]);
  const [chaveConfigurada, setChaveConfigurada] = useState<boolean>(false);
  const [isLoadingInbox, setIsLoadingInbox] = useState<boolean>(false);
  const [filtroSistema, setFiltroSistema] = useState<'TODOS' | SistemaIntegradoOrigem>('TODOS');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [isLoadingPdf, setIsLoadingPdf] = useState<boolean>(false);
  const [isProcessingCatalog, setIsProcessingCatalog] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedDossieVincular, setSelectedDossieVincular] = useState<string>('');
  const [driveServerNomeInput, setDriveServerNomeInput] = useState<string>('');
  const [driveServerMatInput, setDriveServerMatInput] = useState<string>('');
  const [isArchivingDrive, setIsArchivingDrive] = useState<boolean>(false);
  const [showDriveConfigBox, setShowDriveConfigBox] = useState<boolean>(false);
  const [driveFolderIdInput, setDriveFolderIdInput] = useState<string>('');
  const [isSavingDriveFolder, setIsSavingDriveFolder] = useState<boolean>(false);

  // Aba Recepção Manual (PDF ou Pacote .pmrc.json)
  const [manualSistema, setManualSistema] = useState<SistemaIntegradoOrigem>('SGEP');
  const [manualCategoria, setManualCategoria] = useState<string>('AVALIACAO_PERIODICA');
  const [manualTitulo, setManualTitulo] = useState<string>('');
  const [manualAssunto, setManualAssunto] = useState<string>('');
  const [manualNumeroExterno, setManualNumeroExterno] = useState<string>('');
  const [manualProcessoSei, setManualProcessoSei] = useState<string>('');
  const [manualSecretaria, setManualSecretaria] = useState<string>(activeSecretaria || 'Secretaria Municipal de Administração');
  const [manualServidorNome, setManualServidorNome] = useState<string>('');
  const [manualServidorMat, setManualServidorMat] = useState<string>('');
  const [manualServidorCargo, setManualServidorCargo] = useState<string>('');
  const [manualConteudo, setManualConteudo] = useState<string>('');
  const [manualCamposExtra, setManualCamposExtra] = useState<Record<string, string>>({});
  const [manualPdfBase64, setManualPdfBase64] = useState<string>('');
  const [manualPdfNome, setManualPdfNome] = useState<string>('');
  const [isParsingUpload, setIsParsingUpload] = useState<boolean>(false);
  const [isSubmittingManual, setIsSubmittingManual] = useState<boolean>(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Abas Memorando & Prompt Técnico
  const [urlDocsPmrc, setUrlDocsPmrc] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.origin.startsWith('https://')) {
      return window.location.origin;
    }
    return DEFAULT_SHARED_URL;
  });
  const [promptSistemaAlvo, setPromptSistemaAlvo] = useState<SistemaIntegradoOrigem>('SGEP');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      'X-Requested-With': 'DocsPMRC',
      'X-PMRC-User-Matricula': currentUser?.matricula || '0000',
      ...(currentUser?.token ? { 'X-PMRC-Session-Token': currentUser.token } : {}),
    }),
    [currentUser?.matricula, currentUser?.token]
  );

  const carregarCaixaEntrada = useCallback(async () => {
    if (!currentUser) return;
    setIsLoadingInbox(true);
    try {
      const resp = await fetch('/api/integracao/caixa-entrada', {
        headers: {
          'X-Requested-With': 'DocsPMRC',
          'X-PMRC-User-Matricula': currentUser.matricula || '0000',
          ...(currentUser.token ? { 'X-PMRC-Session-Token': currentUser.token } : {}),
        },
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.success) {
        setServerItems(Array.isArray(data.documentos) ? data.documentos : []);
        setChaveConfigurada(Boolean(data.chaveConfigurada));
      }
    } catch {
      // mantém itens em cache/nuvem
    } finally {
      setIsLoadingInbox(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (isOpen) {
      carregarCaixaEntrada();
    }
  }, [isOpen, carregarCaixaEntrada]);

  // Limpa Blob URL do PDF ao trocar seleção ou fechar
  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  // Mescla caixa do servidor local com eventuais registros da planilha GAS v4.9
  const todosDocumentos = useMemo(() => {
    const map = new Map<string, DocumentoIntegracaoRecebido>();
    cloudInboxExtra.forEach(item => {
      if (item?.id) map.set(item.id, item);
    });
    serverItems.forEach(item => {
      if (item?.id) map.set(item.id, item);
    });
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.recebidoEm || 0).getTime() - new Date(a.recebidoEm || 0).getTime()
    );
  }, [serverItems, cloudInboxExtra]);

  const docsFiltrados = useMemo(
    () =>
      filtroSistema === 'TODOS'
        ? todosDocumentos
        : todosDocumentos.filter(d => d.sistemaOrigem === filtroSistema),
    [todosDocumentos, filtroSistema]
  );

  const selectedDoc = useMemo(
    () => docsFiltrados.find(d => d.id === selectedDocId) || docsFiltrados[0] || null,
    [docsFiltrados, selectedDocId]
  );

  useEffect(() => {
    if (selectedDoc) {
      setDriveServerNomeInput(selectedDoc.servidorAlvoNome || '');
      setDriveServerMatInput(selectedDoc.servidorAlvoMatricula || '');
    }
  }, [selectedDoc?.id]);

  const memorandoGerado = useMemo(
    () =>
      gerarMemorandoIntegracaoEditores({
        urlBaseDocsPmrc: urlDocsPmrc,
        secretariaOrigem: activeSecretaria || 'Secretaria Municipal de Administração',
        responsavelNome: currentUser?.nome,
      }),
    [urlDocsPmrc, activeSecretaria, currentUser?.nome]
  );

  const promptDevGerado = useMemo(
    () => gerarPromptTecnicoParaAiStudio(promptSistemaAlvo, urlDocsPmrc),
    [promptSistemaAlvo, urlDocsPmrc]
  );

  if (!isOpen) return null;

  const atualizarStatusServidor = async (
    id: string,
    status: StatusRecepcaoIntegracao,
    extra?: {
      numeroDocsPmrc?: string;
      dossieId?: string;
      servidorAlvoNome?: string;
      servidorAlvoMatricula?: string;
      driveFileId?: string;
      driveFileUrl?: string;
      driveFolderId?: string;
      driveFolderUrl?: string;
      driveArquivoNome?: string;
      driveArquivadoEm?: string;
    }
  ) => {
    try {
      const resp = await fetch(`/api/integracao/caixa-entrada/${encodeURIComponent(id)}/status`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ status, ...extra }),
      });
      if (resp.ok) {
        await carregarCaixaEntrada();
      }
    } catch {}
  };

  const handleArquivarPdfNoDriveDossie = async (doc: DocumentoIntegracaoRecebido) => {
    if (!onArchivePdfToDriveDossier) {
      onShowToast('Arquivamento no Google Drive requer conexão ativa com a nuvem.', 'Nuvem Indisponível', true);
      return;
    }
    const nomeSrv = driveServerNomeInput.trim() || doc.servidorAlvoNome || '';
    const matSrv = driveServerMatInput.trim() || doc.servidorAlvoMatricula || '';
    if (!nomeSrv || !matSrv) {
      onShowToast('Informe o Nome completo e a Matrícula do servidor para salvar na pasta "Nome - Matrícula" do Google Drive.', 'Dados do Servidor', true);
      return;
    }
    setIsArchivingDrive(true);
    try {
      const resp = await fetch(`/api/integracao/caixa-entrada/${encodeURIComponent(doc.id)}/pdf-base64`, {
        headers: {
          'X-Requested-With': 'DocsPMRC',
          'X-PMRC-User-Matricula': currentUser?.matricula || '0000',
          ...(currentUser?.token ? { 'X-PMRC-Session-Token': currentUser.token } : {}),
        },
      });
      const b64Json = await resp.json().catch(() => null);
      if (!resp.ok || !b64Json?.success || !b64Json?.pdfBase64) {
        onShowToast(b64Json?.error || 'PDF original indisponível neste servidor para arquivamento no Drive.', 'Erro', true);
        return;
      }

      const driveRes = await onArchivePdfToDriveDossier({
        doc,
        serverName: nomeSrv,
        serverMatricula: matSrv,
        pdfBase64: b64Json.pdfBase64,
        fileName: b64Json.fileName || doc.pdfNomeArquivo || `${doc.protocolo}.pdf`,
      });

      if (!driveRes.success) {
        onShowToast(driveRes.error || 'Falha ao arquivar PDF compactado no Google Drive.', 'Erro no Drive', true);
        return;
      }

      await atualizarStatusServidor(doc.id, doc.status === 'RECEBIDO' ? 'ARQUIVADO' : doc.status, {
        servidorAlvoNome: nomeSrv,
        servidorAlvoMatricula: matSrv,
        driveFileId: driveRes.fileId,
        driveFileUrl: driveRes.fileUrl,
        driveFolderId: driveRes.folderId,
        driveFolderUrl: driveRes.folderUrl,
        driveArquivoNome: driveRes.zipFileName,
        driveArquivadoEm: new Date().toISOString(),
      });

      onShowToast(
        `PDF compactado (${driveRes.zipFileName}, economia de ${driveRes.savingsPercent ?? 0}%) salvo no Dossiê "${nomeSrv} - ${matSrv}" no Google Drive!`,
        'Arquivado no Drive'
      );
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao compactar e enviar PDF ao Google Drive.', 'Erro', true);
    } finally {
      setIsArchivingDrive(false);
    }
  };

  const handleSalvarPastaDriveDossies = async () => {
    if (!onSaveDriveDossiersFolderId || !driveFolderIdInput.trim()) return;
    setIsSavingDriveFolder(true);
    try {
      const res = await onSaveDriveDossiersFolderId(driveFolderIdInput.trim());
      if (res.success) {
        onShowToast(`Pasta de Dossiês vinculada com sucesso: "${res.folderName || driveFolderIdInput.trim()}" (compatível com SGEP)!`);
        setShowDriveConfigBox(false);
        setDriveFolderIdInput('');
      } else {
        onShowToast(res.error || 'Não foi possível validar o ID da pasta no Google Drive.', 'Erro', true);
      }
    } finally {
      setIsSavingDriveFolder(false);
    }
  };

  const handleAbrirPdfOriginal = async (doc: DocumentoIntegracaoRecebido) => {
    if (!doc.temPdfOriginal) return;
    setIsLoadingPdf(true);
    try {
      const resp = await fetch(`/api/integracao/caixa-entrada/${encodeURIComponent(doc.id)}/pdf`, {
        headers: {
          'X-Requested-With': 'DocsPMRC',
          'X-PMRC-User-Matricula': currentUser?.matricula || '0000',
          ...(currentUser?.token ? { 'X-PMRC-Session-Token': currentUser.token } : {}),
        },
      });
      if (!resp.ok) {
        onShowToast('PDF original indisponível neste servidor (verifique se o container foi reiniciado).', 'PDF Indisponível', true);
        return;
      }
      const blob = await resp.blob();
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
      const nextUrl = URL.createObjectURL(blob);
      setPdfPreviewUrl(nextUrl);
    } catch {
      onShowToast('Não foi possível carregar o PDF original.', 'Erro', true);
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const handleBaixarPdfOriginal = async (doc: DocumentoIntegracaoRecebido) => {
    if (!doc.temPdfOriginal) return;
    try {
      const resp = await fetch(`/api/integracao/caixa-entrada/${encodeURIComponent(doc.id)}/pdf`, {
        headers: {
          'X-Requested-With': 'DocsPMRC',
          'X-PMRC-User-Matricula': currentUser?.matricula || '0000',
          ...(currentUser?.token ? { 'X-PMRC-Session-Token': currentUser.token } : {}),
        },
      });
      if (!resp.ok) {
        onShowToast('Não foi possível baixar o PDF original.', 'Erro', true);
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.pdfNomeArquivo || `${doc.protocolo}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch {
      onShowToast('Falha no download do PDF.', 'Erro', true);
    }
  };

  const handleSimularRecepcao = async (sistema: SistemaIntegradoOrigem) => {
    setIsSubmittingManual(true);
    try {
      const payload =
        sistema === 'SGEP'
          ? {
              sistemaOrigem: 'SGEP',
              categoriaOrigem: 'PARECER_COMISSAO_EP',
              tipoDocumentoSugerido: 'PARECER',
              titulo: 'Parecer Conclusivo de Estágio Probatório — 6ª Etapa (Teste de Integração)',
              assunto: 'Homologação de Estabilidade Funcional — Avaliação Especial de Desempenho (SGEP)',
              numeroExterno: `SGEP-EP-014/${new Date().getFullYear()}`,
              secretaria: activeSecretaria || 'Secretaria Municipal de Administração',
              departamento: 'Comissão de Avaliação do Estágio Probatório',
              servidorAlvo: {
                nome: '[Nome do Servidor em Estágio Probatório]',
                matricula: '4021',
                cargo: 'Agente Administrativo',
              },
              emissorOrigem: 'SGEP (Simulação de Integração)',
              conteudoTexto:
                'A Comissão Especial de Avaliação de Estágio Probatório certifica que o(a) servidor(a) concluiu as 6 (seis) etapas semestrais previstas no Estatuto Municipal, alcançando média ponderada global de 94,2 pontos nos fatores de Assiduidade, Disciplina, Capacidade de Iniciativa, Produtividade e Responsabilidade, sendo considerado(a) APTO(A) para aquisição da estabilidade funcional.',
              dadosEstruturados: {
                etapaAvaliacao: '6ª Etapa (Conclusiva — 36 meses)',
                mediaGeral: '94,2 / 100 pontos',
                resultado: 'APTO — Recomendada Estabilidade',
                dataAdmissao: '15/03/2023',
                portariaComissao: 'Portaria nº 018/2025',
              },
            }
          : {
              sistemaOrigem: 'SGRH',
              categoriaOrigem: 'CERTIDAO_TEMPO_SERVICO',
              tipoDocumentoSugerido: 'CERTIDAO',
              titulo: 'Certidão de Tempo de Serviço Funcional — SGRH (Teste de Integração)',
              assunto: 'Certidão de Tempo de Efetivo Exercício para Fins de Triênio / Aposentadoria',
              numeroExterno: `SGRH-CTS-089/${new Date().getFullYear()}`,
              secretaria: activeSecretaria || 'Secretaria Municipal de Administração',
              departamento: 'Departamento de Recursos Humanos (DRH)',
              servidorAlvo: {
                nome: '[Nome do Servidor Efetivo]',
                matricula: '2185',
                cargo: 'Professor Docente II',
              },
              emissorOrigem: 'SGRH (Simulação de Integração)',
              conteudoTexto:
                'Conforme registros eletrônicos da folha e assentamento funcional do SGRH, o(a) servidor(a) conta com 3.652 (três mil, seiscentos e cinquenta e dois) dias de efetivo exercício municipal, sem registro de faltas injustificadas ou penalidades disciplinares no período apurado.',
              dadosEstruturados: {
                dataAdmissao: '02/05/2016',
                tempoLiquidoDias: '3.652 dias',
                tempoLiquidoExtenso: '10 anos e 2 dias',
                regimePrevidenciario: 'RPPS — IPRC Rio Claro',
                finalidade: 'Concessão de Adicional por Tempo de Serviço (Triênio)',
              },
            };

      const resp = await fetch('/api/integracao/receber-documento', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        onShowToast(data?.error || 'Falha ao simular recepção.', 'Erro', true);
        return;
      }
      await carregarCaixaEntrada();
      if (data.id) setSelectedDocId(data.id);
      setActiveTab('CAIXA');
      onShowToast(`Simulação ${sistema} recepcionada (Protocolo ${data.protocolo})!`);
    } finally {
      setIsSubmittingManual(false);
    }
  };

  const handleUploadArquivoManual = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsParsingUpload(true);
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const rawText = await file.text();
        const pkg = parsePacotePmrcJson(rawText);
        if (!pkg) {
          onShowToast('Arquivo JSON inválido. Use um pacote .pmrc.json gerado pelo SGEP ou SGRH.', 'Pacote Inválido', true);
          return;
        }
        const sis = (pkg.sistemaOrigem || 'SGEP') as SistemaIntegradoOrigem;
        setManualSistema(sis);
        setManualCategoria(pkg.categoriaOrigem || PERFIS_SISTEMAS_INTEGRADOS[sis].categorias[0].id);
        setManualTitulo(pkg.titulo || '');
        setManualAssunto(pkg.assunto || pkg.titulo || '');
        setManualNumeroExterno(pkg.numeroExterno || '');
        setManualProcessoSei(pkg.processoSei || '');
        setManualSecretaria(pkg.secretaria || activeSecretaria);
        setManualServidorNome((pkg as any).servidorAlvo?.nome || pkg.servidorAlvoNome || '');
        setManualServidorMat((pkg as any).servidorAlvo?.matricula || pkg.servidorAlvoMatricula || '');
        setManualServidorCargo((pkg as any).servidorAlvo?.cargo || pkg.servidorAlvoCargo || '');
        setManualConteudo(pkg.conteudoTexto || '');
        setManualCamposExtra(pkg.dadosEstruturados || {});
        if (pkg.pdfBase64) {
          setManualPdfBase64(pkg.pdfBase64);
          setManualPdfNome(pkg.pdfNomeArquivo || `${sis}_anexo.pdf`);
        }
        onShowToast(`Pacote ${sis} carregado! Revise os dados e clique em "Recepcionar e Armazenar".`);
      } else {
        // PDF (ou DOCX/ODT) vindo do SGEP ou SGRH
        if (file.size > 8 * 1024 * 1024) {
          onShowToast('O arquivo excede o limite de 8 MB para armazenamento integral.', 'Arquivo Grande', true);
          return;
        }
        const parsed = await parseUploadedDocumentFile(file);
        const textoExtraido = parsed.texto || '';
        const caracteristicas = extrairCaracteristicasPdfSistema(textoExtraido, undefined, file.name);
        setManualSistema(caracteristicas.sistemaDetectado);
        setManualCategoria(caracteristicas.categoriaOrigem);
        setManualTitulo(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
        setManualAssunto(
          PERFIS_SISTEMAS_INTEGRADOS[caracteristicas.sistemaDetectado].categorias.find(
            c => c.id === caracteristicas.categoriaOrigem
          )?.label || file.name
        );
        setManualNumeroExterno(caracteristicas.numeroExterno);
        setManualProcessoSei(caracteristicas.processoSei);
        setManualServidorNome(caracteristicas.servidorAlvoNome);
        setManualServidorMat(caracteristicas.servidorAlvoMatricula);
        setManualServidorCargo(caracteristicas.servidorAlvoCargo);
        setManualConteudo(textoExtraido);
        setManualCamposExtra(caracteristicas.dadosEstruturados);

        if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
          const b64 = await readFileAsBase64(file);
          setManualPdfBase64(b64);
          setManualPdfNome(file.name);
        } else {
          setManualPdfBase64('');
          setManualPdfNome('');
        }
        onShowToast(
          `PDF analisado! Sistema identificado automaticamente: ${caracteristicas.sistemaDetectado} (${Object.keys(caracteristicas.dadosEstruturados).length} atributo(s) extraído(s)).`
        );
      }
    } catch (err: any) {
      onShowToast(err?.message || 'Erro ao ler o arquivo selecionado.', 'Erro na Leitura', true);
    } finally {
      setIsParsingUpload(false);
      e.target.value = '';
    }
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitulo.trim() && !manualAssunto.trim()) {
      onShowToast('Informe o título ou assunto do documento recepcionado.', 'Campo Obrigatório', true);
      return;
    }
    setIsSubmittingManual(true);
    try {
      const cat =
        PERFIS_SISTEMAS_INTEGRADOS[manualSistema].categorias.find(c => c.id === manualCategoria) ||
        PERFIS_SISTEMAS_INTEGRADOS[manualSistema].categorias[0];
      const resp = await fetch('/api/integracao/receber-documento', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          sistemaOrigem: manualSistema,
          categoriaOrigem: cat.id,
          tipoDocumentoSugerido: cat.tipoDocsPmrc,
          titulo: manualTitulo.trim() || manualAssunto.trim(),
          assunto: manualAssunto.trim() || manualTitulo.trim(),
          numeroExterno: manualNumeroExterno.trim() || undefined,
          processoSei: manualProcessoSei.trim() || undefined,
          secretaria: manualSecretaria || activeSecretaria,
          departamento: PERFIS_SISTEMAS_INTEGRADOS[manualSistema].departamentoPadrao,
          servidorAlvo: {
            nome: manualServidorNome.trim(),
            matricula: manualServidorMat.trim(),
            cargo: manualServidorCargo.trim(),
          },
          emissorOrigem: `${manualSistema} (Upload por ${currentUser?.nome || 'Servidor'})`,
          conteudoTexto: manualConteudo,
          dadosEstruturados: manualCamposExtra,
          pdfBase64: manualPdfBase64 || undefined,
          pdfNomeArquivo: manualPdfNome || undefined,
          origemEnvio: manualPdfBase64 ? 'UPLOAD_LOCAL' : 'PACOTE_JSON',
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        onShowToast(data?.error || 'Falha ao recepcionar o documento.', 'Erro', true);
        return;
      }
      await carregarCaixaEntrada();
      if (data.id) setSelectedDocId(data.id);
      if (onMirrorToGasCloud) {
        const novoMirror: DocumentoIntegracaoRecebido = {
          id: data.id,
          protocolo: data.protocolo,
          sistemaOrigem: manualSistema,
          categoriaOrigem: cat.id,
          tipoDocumentoSugerido: cat.tipoDocsPmrc,
          titulo: manualTitulo.trim() || manualAssunto.trim(),
          assunto: manualAssunto.trim() || manualTitulo.trim(),
          numeroExterno: manualNumeroExterno.trim() || undefined,
          processoSei: manualProcessoSei.trim() || undefined,
          secretaria: manualSecretaria || activeSecretaria,
          departamento: PERFIS_SISTEMAS_INTEGRADOS[manualSistema].departamentoPadrao,
          servidorAlvoNome: manualServidorNome.trim() || undefined,
          servidorAlvoMatricula: manualServidorMat.trim() || undefined,
          servidorAlvoCargo: manualServidorCargo.trim() || undefined,
          emissorOrigem: `${manualSistema} (${currentUser?.nome || 'Servidor'})`,
          conteudoTexto: manualConteudo,
          dadosEstruturados: manualCamposExtra,
          temPdfOriginal: Boolean(data.temPdfOriginal),
          pdfNomeArquivo: manualPdfNome || undefined,
          hashSha256: data.hashSha256,
          recebidoEm: data.recebidoEm,
          status: 'RECEBIDO',
          origemEnvio: 'UPLOAD_LOCAL',
        };
        onMirrorToGasCloud(novoMirror).catch(() => {});
      }
      setManualTitulo('');
      setManualAssunto('');
      setManualConteudo('');
      setManualPdfBase64('');
      setManualPdfNome('');
      setManualCamposExtra({});
      setActiveTab('CAIXA');
      onShowToast(`Documento ${manualSistema} armazenado com protocolo ${data.protocolo}!`);
    } finally {
      setIsSubmittingManual(false);
    }
  };

  const handleRecriarClick = async (doc: DocumentoIntegracaoRecebido) => {
    const recriacao = montarRecriacaoParaRedator(doc);
    await atualizarStatusServidor(doc.id, 'RECRIADO');
    onRecriarNoRedator(doc, recriacao);
  };

  const handleCatalogarClick = async (doc: DocumentoIntegracaoRecebido) => {
    setIsProcessingCatalog(true);
    try {
      const numeroGerado = await onCatalogarNoLivro(doc);
      if (numeroGerado) {
        await atualizarStatusServidor(doc.id, 'CATALOGADO', { numeroDocsPmrc: numeroGerado });
      }
    } finally {
      setIsProcessingCatalog(false);
    }
  };

  const handleExcluirItem = async (id: string) => {
    try {
      const resp = await fetch(`/api/integracao/caixa-entrada/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (resp.ok) {
        if (pdfPreviewUrl) {
          URL.revokeObjectURL(pdfPreviewUrl);
          setPdfPreviewUrl(null);
        }
        setConfirmDeleteId(null);
        await carregarCaixaEntrada();
        onShowToast('Protocolo removido da caixa de recepção.');
      }
    } catch {}
  };

  const handleCopyText = (key: string, text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onShowToast(`${label} copiado para a área de transferência!`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleBaixarMemorandoWord = () => {
    const html = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="UTF-8"/><title>Memorando Integracao SGEP e SGRH</title><style>@page{size:A4;margin:2.5cm 2cm 2cm 3cm;}body{font-family:"Times New Roman",serif;font-size:12pt;line-height:1.5;color:#0f172a;}</style></head><body><h2 style="text-align:center;margin-bottom:4pt;">PREFEITURA MUNICIPAL DE RIO CLARO – RJ</h2><p style="text-align:center;margin-top:0;font-weight:bold;">${activeSecretaria || 'Secretaria Municipal de Administração'}</p><hr/><p><strong>MEMORANDO DE INTEGRAÇÃO TÉCNICA — PROTOCOLO PMRC-BRIDGE v1</strong></p><p><strong>Para:</strong> ${memorandoGerado.destinatario}</p><p><strong>Assunto:</strong> ${memorandoGerado.assunto}</p><p>${memorandoGerado.vocativo}</p>${memorandoGerado.texto
      .split(/\n{2,}/)
      .map(p => `<p style="text-align:justify;">${p.replace(/</g, '&lt;').replace(/\n/g, '<br/>')}</p>`)
      .join('')}</body></html>`;
    const blob = new Blob([`\ufeff${html}`], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Memorando_Integracao_SGEP_SGRH_DocsPMRC.doc';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    onShowToast('Memorando baixado em Word (.doc)!');
  };

  const perfilManualAtual = PERFIS_SISTEMAS_INTEGRADOS[manualSistema];

  return (
    <div
      className="fixed inset-0 z-[62] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Central de Integrações SGEP e SGRH"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-gradient-to-r from-slate-900 via-violet-950 to-teal-950 text-white border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-5 h-5 text-teal-300" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                  Central de Integrações — SGEP &amp; SGRH
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-500/20 border border-teal-400/40 text-teal-200">
                  Protocolo PMRC-BRIDGE v1
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    chaveConfigurada
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  }`}
                >
                  {chaveConfigurada ? <ShieldCheck className="w-3 h-3" /> : <KeyRound className="w-3 h-3" />}
                  {chaveConfigurada ? 'API Key Ativa (Server-to-Server)' : 'Configure INTEGRACAO_API_KEY p/ API Automática'}
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                Recepcione, armazene com integridade SHA-256 e recrie documentos PDF do Estágio Probatório (SGEP) e Recursos Humanos (SGRH).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title="Fechar Central de Integrações"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Abas */}
        <div className="px-4 sm:px-6 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('CAIXA')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-extrabold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'CAIXA'
                  ? 'border-violet-600 text-violet-700 dark:text-violet-300'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Inbox className="w-4 h-4" />
              Caixa de Recepção ({todosDocumentos.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('RECEPCIONAR')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-extrabold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'RECEPCIONAR'
                  ? 'border-teal-600 text-teal-700 dark:text-teal-300'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Upload className="w-4 h-4" />
              Recepcionar PDF / Pacote
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('MEMORANDO')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-extrabold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'MEMORANDO'
                  ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-4 h-4" />
              Memorando p/ Editores
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('PROMPT_DEV')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-extrabold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'PROMPT_DEV'
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-300'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-4 h-4" />
              Prompt p/ AI Studio (SGEP / SGRH)
            </button>
          </div>

          {activeTab === 'CAIXA' && (
            <div className="flex items-center gap-1.5 py-1.5">
              <button
                type="button"
                onClick={carregarCaixaEntrada}
                disabled={isLoadingInbox}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingInbox ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
              <button
                type="button"
                onClick={() => handleSimularRecepcao('SGEP')}
                disabled={isSubmittingManual}
                className="px-2.5 py-1 rounded-lg bg-violet-100 dark:bg-violet-950/70 text-violet-900 dark:text-violet-200 border border-violet-300 dark:border-violet-700 text-[11px] font-bold hover:opacity-90"
                title="Simular recebimento de documento do SGEP para testar a recriação"
              >
                + Teste SGEP
              </button>
              <button
                type="button"
                onClick={() => handleSimularRecepcao('SGRH')}
                disabled={isSubmittingManual}
                className="px-2.5 py-1 rounded-lg bg-teal-100 dark:bg-teal-950/70 text-teal-900 dark:text-teal-200 border border-teal-300 dark:border-teal-700 text-[11px] font-bold hover:opacity-90"
                title="Simular recebimento de documento do SGRH para testar a recriação"
              >
                + Teste SGRH
              </button>
            </div>
          )}
        </div>

        {/* ABA 1: CAIXA DE RECEPÇÃO */}
        {activeTab === 'CAIXA' && (
          <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
            {/* Lista Esquerda */}
            <aside className="w-full lg:w-80 xl:w-96 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col max-h-60 lg:max-h-none shrink-0">
              <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1">
                {(['TODOS', 'SGEP', 'SGRH'] as const).map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setFiltroSistema(s)}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-extrabold border transition-colors ${
                      filtroSistema === s
                        ? s === 'SGEP'
                          ? 'bg-violet-600 text-white border-violet-600'
                          : s === 'SGRH'
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {s === 'TODOS' ? `Todos (${todosDocumentos.length})` : s}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                {docsFiltrados.length === 0 ? (
                  <div className="text-center py-8 px-4 space-y-3">
                    <Inbox className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Nenhum documento recepcionado ainda.
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Envie um PDF pela aba <strong>Recepcionar PDF</strong>, clique em <strong>+ Teste SGEP / SGRH</strong> ou envie o <strong>Memorando</strong> aos editores dos sistemas para conectar a API automática.
                    </p>
                  </div>
                ) : (
                  docsFiltrados.map(doc => {
                    const isSel = selectedDoc?.id === doc.id;
                    const perfil = PERFIS_SISTEMAS_INTEGRADOS[doc.sistemaOrigem];
                    const st = STATUS_BADGE[doc.status] || STATUS_BADGE.RECEBIDO;
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => {
                          setSelectedDocId(doc.id);
                          if (pdfPreviewUrl) {
                            URL.revokeObjectURL(pdfPreviewUrl);
                            setPdfPreviewUrl(null);
                          }
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition-all ${
                          isSel
                            ? 'bg-indigo-50/90 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-500 shadow-sm'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${perfil.corBadge}`}>
                            {doc.sistemaOrigem}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${st.cls}`}>
                            {st.label}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
                          {doc.titulo}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{doc.protocolo}</span>
                          <span>{doc.temPdfOriginal ? 'PDF + Dados' : 'Dados Estruturados'}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Detalhe Direito */}
            <main className="flex-1 overflow-y-auto p-4 sm:p-6 bg-white dark:bg-slate-900">
              {!selectedDoc ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-100 to-teal-100 dark:from-violet-950 dark:to-teal-950 flex items-center justify-center">
                    <Layers className="w-8 h-8 text-indigo-600 dark:text-teal-300" />
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Pronto para Recepcionar Documentos do SGEP e SGRH
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Os documentos PDF e dados estruturados enviados pelo <strong>SGEP</strong> (Estágio Probatório) e pelo <strong>SGRH</strong> (Recursos Humanos) aparecem aqui com protocolo único e hash SHA-256, prontos para armazenar no Livro ou recriar no Redator Oficial.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('RECEPCIONAR')}
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
                    >
                      Subir PDF do SGEP / SGRH agora
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('MEMORANDO')}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      Ver Memorando p/ Editores
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5 max-w-4xl">
                  {/* Cabeçalho do Documento Recepcionado */}
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${PERFIS_SISTEMAS_INTEGRADOS[selectedDoc.sistemaOrigem].corBadge}`}>
                            {selectedDoc.sistemaOrigem} — {PERFIS_SISTEMAS_INTEGRADOS[selectedDoc.sistemaOrigem].nomeCompleto}
                          </span>
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${STATUS_BADGE[selectedDoc.status].cls}`}>
                            {STATUS_BADGE[selectedDoc.status].label}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300">
                            {selectedDoc.protocolo}
                          </span>
                        </div>
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                          {selectedDoc.titulo}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          <strong>Assunto:</strong> {selectedDoc.assunto}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRecriarClick(selectedDoc)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          Recriar no Redator Oficial
                        </button>
                        <button
                          type="button"
                          disabled={isProcessingCatalog}
                          onClick={() => handleCatalogarClick(selectedDoc)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-60"
                        >
                          <Database className="w-3.5 h-3.5" />
                          {isProcessingCatalog ? 'Gravando...' : 'Armazenar no Livro'}
                        </button>
                      </div>
                    </div>

                    {/* Metadados Rápidos */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div>
                        <span className="text-slate-500 block">Servidor Alvo</span>
                        <strong className="text-slate-900 dark:text-slate-100">
                          {selectedDoc.servidorAlvoNome || 'Não informado'}
                          {selectedDoc.servidorAlvoMatricula ? ` (Mat. ${selectedDoc.servidorAlvoMatricula})` : ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Secretaria / Origem</span>
                        <strong className="text-slate-900 dark:text-slate-100">{selectedDoc.secretaria}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Integridade SHA-256</span>
                        <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                          {selectedDoc.hashSha256.slice(0, 18)}...
                        </strong>
                      </div>
                    </div>

                    {/* Ações de PDF original e Vínculo com Dossiê */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedDoc.temPdfOriginal && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAbrirPdfOriginal(selectedDoc)}
                              disabled={isLoadingPdf}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                            >
                              <Eye className="w-3.5 h-3.5 text-rose-600" />
                              {isLoadingPdf ? 'Carregando PDF...' : 'Visualizar PDF Original'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBaixarPdfOriginal(selectedDoc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                            >
                              <Download className="w-3.5 h-3.5 text-blue-600" />
                              Baixar PDF ({selectedDoc.pdfNomeArquivo || 'original.pdf'})
                            </button>
                            {typeof selectedDoc.pdfEconomiaPct === 'number' && selectedDoc.pdfEconomiaPct > 0 && (
                              <span className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                Gzip −{selectedDoc.pdfEconomiaPct}%
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      {dossiesDisponiveis.length > 0 && onVincularAoDossie && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={selectedDossieVincular}
                            onChange={e => setSelectedDossieVincular(e.target.value)}
                            className="text-[11px] px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                          >
                            <option value="">Vincular a Processo/Dossiê...</option>
                            {dossiesDisponiveis.map(d => (
                              <option key={d.id} value={d.id}>
                                {d.titulo}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!selectedDossieVincular}
                            onClick={() => {
                              if (selectedDossieVincular) {
                                onVincularAoDossie(selectedDoc, selectedDossieVincular);
                                setSelectedDossieVincular('');
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-bold disabled:opacity-40"
                          >
                            <FolderKanban className="w-3 h-3" />
                            Anexar
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Arquivamento Compactado (.ZIP) no Dossiê do Servidor no Google Drive (compatível com SGEP v1.66.1) */}
                    {selectedDoc.temPdfOriginal && onArchivePdfToDriveDossier && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                            <FolderKanban className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                            <span>Arquivar PDF Compactado (.zip) no Dossiê do Servidor (Google Drive · padrão SGEP)</span>
                          </div>
                          {currentUser?.nivel === 'ADMIN' && onSaveDriveDossiersFolderId && (
                            <button
                              type="button"
                              onClick={() => setShowDriveConfigBox(v => !v)}
                              className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              {driveDossiesConfigurado ? 'Alterar Pasta Raiz do Drive' : 'Configurar ID da Pasta de Dossiês (SGEP)'}
                            </button>
                          )}
                        </div>

                        {showDriveConfigBox && currentUser?.nivel === 'ADMIN' && (
                          <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={driveFolderIdInput}
                              onChange={e => setDriveFolderIdInput(e.target.value)}
                              placeholder="Cole o SERVER_DOSSIERS_FOLDER_ID (mesmo ID usado no SGEP)"
                              className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                            />
                            <button
                              type="button"
                              disabled={isSavingDriveFolder || !driveFolderIdInput.trim()}
                              onClick={handleSalvarPastaDriveDossies}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              {isSavingDriveFolder ? 'Validando...' : 'Salvar Pasta Drive'}
                            </button>
                          </div>
                        )}

                        {selectedDoc.driveFileUrl ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                            <span>
                              Arquivado em <strong>{selectedDoc.driveArquivoNome || 'dossie.zip'}</strong> na pasta <strong>{selectedDoc.servidorAlvoNome} - {selectedDoc.servidorAlvoMatricula}</strong>
                            </span>
                            <div className="flex items-center gap-3">
                              <a
                                href={selectedDoc.driveFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold underline hover:text-emerald-950 dark:hover:text-emerald-100"
                              >
                                Abrir ZIP no Drive
                              </a>
                              {selectedDoc.driveFolderUrl && (
                                <a
                                  href={selectedDoc.driveFolderUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold underline hover:text-emerald-950 dark:hover:text-emerald-100"
                                >
                                  Abrir Pasta do Dossiê
                                </a>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={driveServerNomeInput}
                              onChange={e => setDriveServerNomeInput(e.target.value)}
                              placeholder="Nome completo do servidor"
                              className="sm:col-span-5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                            />
                            <input
                              type="text"
                              value={driveServerMatInput}
                              onChange={e => setDriveServerMatInput(e.target.value)}
                              placeholder="Matrícula"
                              className="sm:col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                            />
                            <button
                              type="button"
                              disabled={isArchivingDrive}
                              onClick={() => handleArquivarPdfNoDriveDossie(selectedDoc)}
                              className="sm:col-span-4 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <FolderKanban className="w-3.5 h-3.5" />
                              {isArchivingDrive ? 'Compactando...' : 'Compactar e Salvar no Drive'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Visualizador Seguro do PDF Original */}
                  {pdfPreviewUrl && (
                    <div className="rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden">
                      <div className="px-3 py-2 bg-slate-100 dark:bg-slate-800 flex items-center justify-between text-xs font-bold">
                        <span>PDF Original Armazenado ({selectedDoc.pdfNomeArquivo})</span>
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(pdfPreviewUrl);
                            setPdfPreviewUrl(null);
                          }}
                          className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        >
                          Fechar Prévia
                        </button>
                      </div>
                      <iframe
                        src={pdfPreviewUrl}
                        title="Visualização do PDF Original Recepcionado"
                        className="w-full h-[420px] bg-white"
                      />
                    </div>
                  )}

                  {/* Características Específicas Extraídas do Sistema */}
                  {Object.keys(selectedDoc.dadosEstruturados || {}).length > 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        Características Estruturadas do {selectedDoc.sistemaOrigem}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px bg-slate-200 dark:bg-slate-800">
                        {Object.entries(selectedDoc.dadosEstruturados).map(([k, v]) => (
                          <div key={k} className="p-2.5 bg-white dark:bg-slate-900 text-xs">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">
                              {k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{v}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Teor Textual Integral */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800/80 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                      Teor Integral Recepcionado (base para recriação fiel)
                    </div>
                    <pre className="p-4 text-xs whitespace-pre-wrap font-sans leading-relaxed text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 max-h-72 overflow-y-auto">
                      {selectedDoc.conteudoTexto || '[Apenas PDF binário anexado — use "Visualizar PDF Original" ou extraia o texto via Importar / OCR.]'}
                    </pre>
                  </div>

                  {/* Excluir protocolo */}
                  <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
                    {confirmDeleteId === selectedDoc.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs font-bold text-slate-500 px-2 py-1"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExcluirItem(selectedDoc.id)}
                          className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold"
                        >
                          Confirmar Remoção
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedDoc.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remover da Caixa
                      </button>
                    )}
                  </div>
                </div>
              )}
            </main>
          </div>
        )}

        {/* ABA 2: RECEPCIONAR PDF OU PACOTE .PMRC.JSON */}
        {activeTab === 'RECEPCIONAR' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <form onSubmit={handleSubmitManual} className="max-w-4xl mx-auto space-y-5">
              {/* Upload Drag Box */}
              <div className="p-5 rounded-2xl border-2 border-dashed border-teal-300 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/20 text-center space-y-3">
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept=".pdf,.json,application/pdf,application/json"
                  className="hidden"
                  onChange={handleUploadArquivoManual}
                />
                <Upload className="w-8 h-8 text-teal-600 mx-auto" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Enviar PDF gerado pelo SGEP ou SGRH (ou Pacote .pmrc.json)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    O sistema identifica automaticamente se o PDF veio do <strong>SGEP</strong> ou do <strong>SGRH</strong>, extrai os campos específicos (servidor, matrícula, etapa/nota ou tempo de serviço/lotação), guarda o PDF original com SHA-256 e deixa pronto para recriar no Redator!
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isParsingUpload}
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold shadow-sm"
                >
                  <Upload className="w-4 h-4" />
                  {isParsingUpload ? 'Extraindo características do PDF...' : 'Selecionar PDF ou Pacote .pmrc.json'}
                </button>
                {manualPdfNome && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 text-xs font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    PDF carregado: {manualPdfNome}
                  </div>
                )}
              </div>

              {/* Perfil do Sistema */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['SGEP', 'SGRH'] as SistemaIntegradoOrigem[]).map(sis => {
                  const p = PERFIS_SISTEMAS_INTEGRADOS[sis];
                  const active = manualSistema === sis;
                  return (
                    <button
                      key={sis}
                      type="button"
                      onClick={() => {
                        setManualSistema(sis);
                        setManualCategoria(p.categorias[0].id);
                      }}
                      className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                        active
                          ? sis === 'SGEP'
                            ? 'border-violet-600 bg-violet-50/70 dark:bg-violet-950/40'
                            : 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {p.sigla} — {p.nomeCompleto}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.subtitulo}</div>
                    </button>
                  );
                })}
              </div>

              {/* Campos Principais */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Tipo / Característica no {manualSistema}
                  </label>
                  <select
                    value={manualCategoria}
                    onChange={e => setManualCategoria(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {perfilManualAtual.categorias.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.tipoDocsPmrc})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Secretaria de Destino
                  </label>
                  <select
                    value={manualSecretaria}
                    onChange={e => setManualSecretaria(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {secretariasDisponiveis.map(s => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Título / Assunto do Documento *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualTitulo}
                    onChange={e => {
                      setManualTitulo(e.target.value);
                      if (!manualAssunto) setManualAssunto(e.target.value);
                    }}
                    placeholder="Ex: Boletim de Avaliação da 4ª Etapa — Estágio Probatório"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Servidor Alvo (Nome)
                  </label>
                  <input
                    type="text"
                    value={manualServidorNome}
                    onChange={e => setManualServidorNome(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Matrícula
                    </label>
                    <input
                      type="text"
                      value={manualServidorMat}
                      onChange={e => setManualServidorMat(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Nº na Origem / SEI
                    </label>
                    <input
                      type="text"
                      value={manualProcessoSei || manualNumeroExterno}
                      onChange={e => {
                        if (e.target.value.toUpperCase().startsWith('SEI-')) {
                          setManualProcessoSei(e.target.value);
                        } else {
                          setManualNumeroExterno(e.target.value);
                        }
                      }}
                      placeholder="Nº externo ou SEI"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Texto Extraído / Conteúdo do Documento
                  </label>
                  <textarea
                    rows={5}
                    value={manualConteudo}
                    onChange={e => setManualConteudo(e.target.value)}
                    placeholder="O texto do PDF aparece aqui automaticamente após o upload..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={isSubmittingManual}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold shadow"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isSubmittingManual ? 'Armazenando...' : 'Recepcionar e Armazenar na Caixa'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ABA 3: MEMORANDO OFICIAL PARA OS EDITORES DO SGEP E SGRH */}
        {activeTab === 'MEMORANDO' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="p-4 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 flex-1 min-w-[240px]">
                  <div className="text-xs font-extrabold text-indigo-950 dark:text-indigo-100">
                    URL Pública do Docs PMRC informada no Memorando
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      value={urlDocsPmrc}
                      onChange={e => setUrlDocsPmrc(e.target.value)}
                      className="flex-1 min-w-[240px] px-3 py-1.5 text-xs font-mono rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setUrlDocsPmrc(DEFAULT_SHARED_URL)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
                    >
                      Usar URL Compartilhada
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onEmitirMemorandoNoRedator(memorandoGerado)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Abrir e Numerar no Redator Oficial
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        'memo',
                        `ASSUNTO: ${memorandoGerado.assunto}\nPARA: ${memorandoGerado.destinatario}\n\n${memorandoGerado.vocativo}\n\n${memorandoGerado.texto}`,
                        'Memorando completo'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    {copiedKey === 'memo' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    Copiar
                  </button>
                  <button
                    type="button"
                    onClick={handleBaixarMemorandoWord}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600" />
                    Word (.doc)
                  </button>
                </div>
              </div>

              {/* Prévia do Memorando */}
              <div className="p-6 sm:p-8 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-sm space-y-4">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3 space-y-1 text-xs">
                  <div>
                    <strong className="text-slate-500">PARA:</strong>{' '}
                    <span className="font-bold text-slate-900 dark:text-white">{memorandoGerado.destinatario}</span>
                  </div>
                  <div>
                    <strong className="text-slate-500">ASSUNTO:</strong>{' '}
                    <span className="font-bold text-slate-900 dark:text-white">{memorandoGerado.assunto}</span>
                  </div>
                </div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{memorandoGerado.vocativo}</p>
                <div className="text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-serif">
                  {memorandoGerado.texto}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ABA 4: PROMPT TÉCNICO PRONTO PARA COLAR NO GOOGLE AI STUDIO DO SGEP / SGRH */}
        {activeTab === 'PROMPT_DEV' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                  <Sparkles className="w-4 h-4" />
                  Como conectar SGEP e SGRH em 2 minutos no Google AI Studio:
                </div>
                <ol className="text-xs text-emerald-950 dark:text-emerald-100 list-decimal pl-5 space-y-1">
                  <li>
                    Defina uma mesma senha forte no segredo <code className="px-1 rounded bg-white/70 dark:bg-slate-900 font-mono font-bold">INTEGRACAO_API_KEY</code> em <strong>Settings &rarr; Secrets</strong> aqui no <strong>Docs PMRC</strong>, no <strong>SGEP</strong> e no <strong>SGRH</strong>.
                  </li>
                  <li>
                    Escolha abaixo o sistema (<strong>SGEP</strong> ou <strong>SGRH</strong>), clique em <strong>Copiar Prompt p/ AI Studio</strong> e envie junto com o Memorando para o editor colar direto no chat do Google AI Studio daquele app!
                  </li>
                </ol>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPromptSistemaAlvo('SGEP')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border ${
                      promptSistemaAlvo === 'SGEP'
                        ? 'bg-violet-600 text-white border-violet-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    Prompt para o SGEP (Estágio Probatório)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromptSistemaAlvo('SGRH')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border ${
                      promptSistemaAlvo === 'SGRH'
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    Prompt para o SGRH (Recursos Humanos)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleCopyText('prompt', promptDevGerado, `Prompt técnico do ${promptSistemaAlvo}`)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white text-xs font-extrabold shadow"
                >
                  {copiedKey === 'prompt' ? <Check className="w-4 h-4 text-emerald-400" /> : <FileCode2 className="w-4 h-4" />}
                  Copiar Prompt p/ AI Studio ({promptSistemaAlvo})
                </button>
              </div>

              <pre className="p-4 rounded-2xl bg-slate-950 text-slate-100 border border-slate-800 text-xs font-mono whitespace-pre-wrap leading-relaxed overflow-x-auto">
                {promptDevGerado}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
