import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  FolderKanban,
  Plus,
  ShieldAlert,
  Lock,
  Calendar,
  Clock,
  CheckCircle2,
  Circle,
  FileText,
  Sparkles,
  Printer,
  FileDown,
  Globe,
  Users,
  AlertTriangle,
  Link2,
  Unlink,
  Trash2,
  Search,
  Upload,
  Download,
  PenTool,
  Eye,
  CloudCheck,
  ChevronRight,
  Gavel,
  Scale,
  ClipboardCheck,
  FolderOpen,
  Loader2,
  Wand2,
  UserCheck,
  Briefcase,
  ChevronDown,
  ChevronUp,
  ScanEye,
} from 'lucide-react';
import { MembroComissao, RegistroNumeracao, UsuarioSistema } from '../mockData';
import {
  ArchiveAutosPdfParams,
  ArchiveAutosPdfResult,
  MinutaTriagemRedatorPayload,
  TriagemAutosPanel,
} from './TriagemAutosPanel';
import {
  DEFAULT_DOSSIE_VARIAVEIS,
  DossieBackupPayload,
  DossieProcesso,
  DossieVariaveisDocumentos,
  EtapaRitoTemplate,
  FASES_RITO_TITULOS,
  FaseRitoNumero,
  STATUS_PROCESSO_LABELS,
  StatusProcessoDossie,
  TIPO_PROCESSO_META,
  TipoProcessoDossie,
  analisarAlertasRitoDossie,
  calcularSituacaoPrazoDossie,
  contarVariaveisPreenchidasDossie,
  exportarDossieHtmlPortatil,
  exportarDossieJsonBackup,
  exportarDossieWord,
  gerarMinutaTermoRemessaDossie,
  getDocumentosDaEtapa,
  getRegistroChaveUnica,
  getTrilhaRitoPorTipo,
  imprimirDossieCompleto,
  isEtapaConcluidaNoDossie,
  matchDocumentosDoDossie,
  parseDossieJsonBackup,
} from '../utils/dossiesProcessos';

export interface ComissaoSalvaRef {
  nomeComissao: string;
  membros: MembroComissao[];
}

interface ProcessosDossieModalProps {
  isOpen: boolean;
  onClose: () => void;
  dossies: DossieProcesso[];
  selectedDossieId: string | null;
  onSelectDossieId: (id: string | null) => void;
  onSaveDossie: (dossie: DossieProcesso) => void;
  onDeleteDossie: (id: string) => void;
  onImportBackup: (payload: DossieBackupPayload) => void;
  numeracoes: RegistroNumeracao[];
  comissoesSalvas: ComissaoSalvaRef[];
  secretariasDisponiveis: string[];
  activeSecretaria: string;
  currentUser: UsuarioSistema | null;
  isSyncingCloud?: boolean;
  syncErrorMsg?: string | null;
  onForceSyncCloud?: () => void;
  onGerarPecaNoRedator: (
    dossie: DossieProcesso,
    etapa: EtapaRitoTemplate,
    options?: { usarIA?: boolean }
  ) => Promise<void> | void;
  onAbrirDocumentoNoRedator: (doc: RegistroNumeracao) => void;
  onVisualizarDocumento: (doc: RegistroNumeracao) => void;
  onAbrirImportadorExterno: (dossie: DossieProcesso) => void;
  onAbrirMinutaDaTriagem?: (payload: MinutaTriagemRedatorPayload) => void;
  onArchivePdfToDrive?: (params: ArchiveAutosPdfParams) => Promise<ArchiveAutosPdfResult>;
  driveConfigurado?: boolean;
  onShowToast: (msg: string) => void;
}

const DEFAULT_COMISSAO: MembroComissao[] = [
  { id: 'm1', funcao: 'Presidente', nome: '', cargoEfetivo: '', matricula: '' },
  { id: 'm2', funcao: 'Secretário(a)', nome: '', cargoEfetivo: '', matricula: '' },
  { id: 'm3', funcao: 'Vogal / Membro', nome: '', cargoEfetivo: '', matricula: '' },
];

function hojeISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ProcessosDossieModal: React.FC<ProcessosDossieModalProps> = ({
  isOpen,
  onClose,
  dossies,
  selectedDossieId,
  onSelectDossieId,
  onSaveDossie,
  onDeleteDossie,
  onImportBackup,
  numeracoes,
  comissoesSalvas,
  secretariasDisponiveis,
  activeSecretaria,
  currentUser,
  isSyncingCloud = false,
  syncErrorMsg = null,
  onForceSyncCloud,
  onGerarPecaNoRedator,
  onAbrirDocumentoNoRedator,
  onVisualizarDocumento,
  onAbrirImportadorExterno,
  onAbrirMinutaDaTriagem,
  onArchivePdfToDrive,
  driveConfigurado = false,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<'TRILHA' | 'TRIAGEM' | 'DOCUMENTOS' | 'COMISSAO'>('TRILHA');
  const [searchList, setSearchList] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<'TODOS' | TipoProcessoDossie>('TODOS');
  const [isCreatingNew, setIsCreatingNew] = useState(false);

  const secretariasEfetivas = useMemo(() => {
    const cleaned = (secretariasDisponiveis || []).map(s => String(s || '').trim()).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
    const fallback = (activeSecretaria && activeSecretaria !== 'TODAS' ? activeSecretaria : '')
      || currentUser?.secretaria
      || 'Secretaria Municipal de Administração';
    return [fallback];
  }, [secretariasDisponiveis, activeSecretaria, currentUser?.secretaria]);

  // Form Novo Dossiê
  const [novoTipo, setNovoTipo] = useState<TipoProcessoDossie>('SINDICANCIA');
  const [novoTitulo, setNovoTitulo] = useState('');
  const [novoNumeroProc, setNovoNumeroProc] = useState('');
  const [novaPortaria, setNovaPortaria] = useState('');
  const [novaSecretaria, setNovaSecretaria] = useState(secretariasEfetivas[0] || 'Secretaria Municipal de Administração');
  const [novaDataInicio, setNovaDataInicio] = useState(hojeISO());
  const [novoPrazoDias, setNovoPrazoDias] = useState(30);
  const [novoSigiloso, setNovoSigiloso] = useState(true);
  const [novaComissao, setNovaComissao] = useState<MembroComissao[]>(DEFAULT_COMISSAO.map(m => ({ ...m })));
  const [novasVariaveis, setNovasVariaveis] = useState<DossieVariaveisDocumentos>({ ...DEFAULT_DOSSIE_VARIAVEIS });
  const [mostrarVarsNovo, setMostrarVarsNovo] = useState(false);
  const [formNovoErro, setFormNovoErro] = useState<string>('');
  const novoTituloInputRef = useRef<HTMLInputElement>(null);

  // Preenchimento inteligente com IA na Trilha Guiada
  const [usarIAPreenchimento, setUsarIAPreenchimento] = useState(true);
  const [gerandoEtapaId, setGerandoEtapaId] = useState<string | null>(null);

  // Modal/painel vincular documento existente do Livro
  const [showVincularPicker, setShowVincularPicker] = useState(false);
  const [buscaVincular, setBuscaVincular] = useState('');

  // Form prorrogação rápida
  const [showProrrogarForm, setShowProrrogarForm] = useState(false);
  const [prorrogarDias, setProrrogarDias] = useState(30);
  const [prorrogarPortaria, setProrrogarPortaria] = useState('');
  const [prorrogarMotivo, setProrrogarMotivo] = useState('');

  // Confirmação inline de exclusão (sem window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const dossiesFiltrados = useMemo(() => {
    const q = searchList.trim().toLowerCase();
    return dossies
      .filter(d => {
        if (filtroTipo !== 'TODOS' && d.tipo !== filtroTipo) return false;
        if (!q) return true;
        return (
          d.titulo.toLowerCase().includes(q) ||
          (d.numeroProcesso || '').toLowerCase().includes(q) ||
          (d.portariaInstauracao || '').toLowerCase().includes(q) ||
          (d.secretaria || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.atualizadoEm || b.criadoEm).getTime() - new Date(a.atualizadoEm || a.criadoEm).getTime());
  }, [dossies, filtroTipo, searchList]);

  const selectedDossie = useMemo(
    () => dossies.find(d => d.id === selectedDossieId) || dossiesFiltrados[0] || null,
    [dossies, dossiesFiltrados, selectedDossieId]
  );

  const docsDoDossie = useMemo(
    () => (selectedDossie ? matchDocumentosDoDossie(selectedDossie, numeracoes) : []),
    [selectedDossie, numeracoes]
  );

  const trilha = useMemo(
    () => (selectedDossie ? getTrilhaRitoPorTipo(selectedDossie.tipo) : []),
    [selectedDossie]
  );

  const prazoInfo = useMemo(
    () => (selectedDossie ? calcularSituacaoPrazoDossie(selectedDossie) : null),
    [selectedDossie]
  );

  const alertasRito = useMemo(
    () => (selectedDossie ? analisarAlertasRitoDossie(selectedDossie, docsDoDossie) : []),
    [selectedDossie, docsDoDossie]
  );

  const resumoProgresso = useMemo(() => {
    if (!selectedDossie || trilha.length === 0) return { obrigatoriasOk: 0, obrigatoriasTotal: 0, totalOk: 0, total: 0, pct: 0 };
    const obrigatorias = trilha.filter(e => e.obrigatoria);
    const obrigatoriasOk = obrigatorias.filter(e => isEtapaConcluidaNoDossie(selectedDossie, e, docsDoDossie)).length;
    const totalOk = trilha.filter(e => isEtapaConcluidaNoDossie(selectedDossie, e, docsDoDossie)).length;
    const pct = obrigatorias.length > 0 ? Math.round((obrigatoriasOk / obrigatorias.length) * 100) : Math.round((totalOk / trilha.length) * 100);
    return { obrigatoriasOk, obrigatoriasTotal: obrigatorias.length, totalOk, total: trilha.length, pct };
  }, [selectedDossie, trilha, docsDoDossie]);

  const varsStats = useMemo(
    () => (selectedDossie ? contarVariaveisPreenchidasDossie(selectedDossie) : { preenchidas: 0, total: 25, percentual: 0 }),
    [selectedDossie]
  );

  const docsDisponiveisParaVincular = useMemo(() => {
    if (!selectedDossie || !showVincularPicker) return [];
    const jaVinculados = new Set(docsDoDossie.map(d => getRegistroChaveUnica(d)));
    const q = buscaVincular.trim().toLowerCase();
    return numeracoes
      .filter(n => {
        if ((n.assunto || '').trim().toUpperCase().startsWith('[ANULADO')) return false;
        if (jaVinculados.has(getRegistroChaveUnica(n))) return false;
        if (!q) return true;
        return (
          (n.assunto || '').toLowerCase().includes(q) ||
          (n.numero || '').toLowerCase().includes(q) ||
          (n.tipoDocumento || '').toLowerCase().includes(q) ||
          (n.processoSei || '').toLowerCase().includes(q) ||
          (n.servidor || n.usuario || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [selectedDossie, showVincularPicker, docsDoDossie, numeracoes, buscaVincular]);

  if (!isOpen) return null;

  const updateSelectedVariavel = (field: keyof DossieVariaveisDocumentos, value: string) => {
    if (!selectedDossie) return;
    onSaveDossie({
      ...selectedDossie,
      variaveisDocumentos: {
        ...DEFAULT_DOSSIE_VARIAVEIS,
        ...(selectedDossie.variaveisDocumentos || {}),
        [field]: value,
      },
      atualizadoEm: new Date().toISOString(),
    });
  };

  const handleDispararGeracaoPeca = async (
    dossie: DossieProcesso,
    etapa: EtapaRitoTemplate,
    usarIA: boolean
  ) => {
    if (gerandoEtapaId) return;
    setGerandoEtapaId(etapa.id);
    try {
      await onGerarPecaNoRedator(dossie, etapa, { usarIA });
    } finally {
      setGerandoEtapaId(null);
    }
  };

  const abrirFormNovo = (tipoPreset: TipoProcessoDossie = 'SINDICANCIA') => {
    setNovoTipo(tipoPreset);
    setNovoPrazoDias(TIPO_PROCESSO_META[tipoPreset].prazoPadraoDias);
    setNovoSigiloso(tipoPreset === 'SINDICANCIA' || tipoPreset === 'PAD' || tipoPreset === 'CAC_TAC');
    setNovoTitulo('');
    setNovoNumeroProc('');
    setNovaPortaria('');
    const defaultSec = (activeSecretaria && activeSecretaria !== 'TODAS' && secretariasEfetivas.includes(activeSecretaria))
      ? activeSecretaria
      : secretariasEfetivas[0] || 'Secretaria Municipal de Administração';
    setNovaSecretaria(defaultSec);
    setNovaDataInicio(hojeISO());
    setNovaComissao(DEFAULT_COMISSAO.map(m => ({ ...m })));
    setNovasVariaveis({ ...DEFAULT_DOSSIE_VARIAVEIS });
    setMostrarVarsNovo(false);
    setFormNovoErro('');
    setIsCreatingNew(true);
  };

  const handleCriarDossie = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoTitulo.trim()) {
      setFormNovoErro('Informe um título ou identificação curta para o processo/dossiê antes de salvar.');
      onShowToast('Informe um título ou identificador curto para o processo/dossiê.');
      novoTituloInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      novoTituloInputRef.current?.focus();
      return;
    }
    setFormNovoErro('');
    const nowIso = new Date().toISOString();
    const variaveisSanitizadas: DossieVariaveisDocumentos = {
      ...DEFAULT_DOSSIE_VARIAVEIS,
      ...(Object.fromEntries(
        Object.entries(novasVariaveis).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])
      ) as Partial<DossieVariaveisDocumentos>),
    };
    const secretariaFinal = novaSecretaria || secretariasEfetivas[0] || currentUser?.secretaria || 'Secretaria Municipal de Administração';
    const novo: DossieProcesso = {
      id: `DOS-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      tipo: novoTipo,
      status: 'INSTAURADO',
      titulo: novoTitulo.trim(),
      numeroProcesso: novoNumeroProc.trim(),
      portariaInstauracao: novaPortaria.trim(),
      secretaria: secretariaFinal,
      dataInstauracao: novaDataInicio || hojeISO(),
      prazoDias: Math.max(1, Number(novoPrazoDias) || TIPO_PROCESSO_META[novoTipo].prazoPadraoDias),
      prorrogacoes: [],
      sigiloso: novoSigiloso,
      comissao: novaComissao.map(m => ({
        ...m,
        nome: m.nome.trim(),
        cargoEfetivo: m.cargoEfetivo.trim(),
        matricula: m.matricula.trim(),
      })),
      variaveisDocumentos: variaveisSanitizadas,
      observacoes: '',
      documentosVinculadosKeys: [],
      etapasConcluidasManuais: [],
      criadoEm: nowIso,
      criadoPor: currentUser ? `${currentUser.nome} (${currentUser.matricula})` : 'Servidor',
      atualizadoEm: nowIso,
    };
    onSaveDossie(novo);
    setFiltroTipo('TODOS');
    setSearchList('');
    onSelectDossieId(novo.id);
    setIsCreatingNew(false);
    setActiveTab('TRILHA');
    onShowToast(`Dossiê "${novo.titulo}" criado e salvo!`);
  };

  const handleAplicarComissaoSalva = (nomeComissao: string, alvo: 'NOVO' | 'ATUAL') => {
    const found = comissoesSalvas.find(c => c.nomeComissao === nomeComissao);
    if (!found) return;
    const cloned = found.membros.map((m, idx) => ({ ...m, id: m.id || `m${idx + 1}` }));
    while (cloned.length < 3) {
      cloned.push({
        id: `m${cloned.length + 1}`,
        funcao: cloned.length === 1 ? 'Secretário(a)' : 'Vogal / Membro',
        nome: '',
        cargoEfetivo: '',
        matricula: '',
      });
    }
    if (alvo === 'NOVO') {
      setNovaComissao(cloned.slice(0, 3));
    } else if (selectedDossie) {
      onSaveDossie({
        ...selectedDossie,
        comissao: cloned.slice(0, 3),
        atualizadoEm: new Date().toISOString(),
      });
      onShowToast(`Comissão "${found.nomeComissao}" aplicada ao dossiê!`);
    }
  };

  const handleToggleEtapaManual = (etapaId: string) => {
    if (!selectedDossie) return;
    const exists = (selectedDossie.etapasConcluidasManuais || []).includes(etapaId);
    const next = exists
      ? selectedDossie.etapasConcluidasManuais.filter(id => id !== etapaId)
      : [...(selectedDossie.etapasConcluidasManuais || []), etapaId];
    onSaveDossie({
      ...selectedDossie,
      etapasConcluidasManuais: next,
      atualizadoEm: new Date().toISOString(),
    });
  };

  const handleVincularDocumentoExistente = (doc: RegistroNumeracao) => {
    if (!selectedDossie) return;
    const key = getRegistroChaveUnica(doc);
    if (selectedDossie.documentosVinculadosKeys.includes(key)) return;
    onSaveDossie({
      ...selectedDossie,
      documentosVinculadosKeys: [...selectedDossie.documentosVinculadosKeys, key],
      atualizadoEm: new Date().toISOString(),
    });
    onShowToast(`${doc.tipoDocumento} nº ${doc.numero} vinculado ao dossiê!`);
  };

  const handleDesvincularDocumento = (doc: RegistroNumeracao) => {
    if (!selectedDossie) return;
    const key = getRegistroChaveUnica(doc);
    onSaveDossie({
      ...selectedDossie,
      documentosVinculadosKeys: (selectedDossie.documentosVinculadosKeys || []).filter(k => k !== key),
      atualizadoEm: new Date().toISOString(),
    });
    onShowToast('Vínculo manual removido (documentos com mesmo Nº Processo SEI continuam agrupados automaticamente).');
  };

  const handleRegistrarProrrogacao = () => {
    if (!selectedDossie) return;
    const dias = Math.max(1, Number(prorrogarDias) || 30);
    const novaProrr = {
      id: `PRR-${Date.now()}`,
      data: hojeISO(),
      diasAdicionados: dias,
      portaria: prorrogarPortaria.trim(),
      motivo: prorrogarMotivo.trim(),
    };
    onSaveDossie({
      ...selectedDossie,
      prorrogacoes: [...(selectedDossie.prorrogacoes || []), novaProrr],
      atualizadoEm: new Date().toISOString(),
    });
    setShowProrrogarForm(false);
    setProrrogarPortaria('');
    setProrrogarMotivo('');
    onShowToast(`Prazo prorrogado por +${dias} dias!`);
  };

  const handlePedirOrientacaoIA = (promptCustom?: string) => {
    if (!selectedDossie) return;
    const prompt =
      promptCustom ||
      `Estou conduzindo este processo (${TIPO_PROCESSO_META[selectedDossie.tipo].label}). Analise a fase atual, o prazo e as peças já concluídas e me oriente exatamente qual é o próximo ato que devo produzir agora e quais cuidados tomar para evitar nulidade.`;
    window.dispatchEvent(
      new CustomEvent('sgep:open-ai-with-prompt', {
        detail: { prompt },
      })
    );
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const payload = parseDossieJsonBackup(String(reader.result || ''));
      if (!payload) {
        onShowToast('Arquivo inválido. Selecione um backup .json exportado pelo Docs PMRC.');
        return;
      }
      onImportBackup(payload);
      onSelectDossieId(payload.dossie.id);
      setIsCreatingNew(false);
      onShowToast(`Dossiê "${payload.dossie.titulo}" restaurado com ${payload.documentos.length} peça(s)!`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gestão de Processos e Dossiês Disciplinares"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-7xl h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho Superior */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3.5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Gavel className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                  Processos & Dossiês — Sindicância, PAD e Coleções
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">
                  <CloudCheck className="w-3 h-3" />
                  {isSyncingCloud ? 'Sincronizando...' : 'Nuvem + Multiplataforma'}
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                Trilha guiada pelos 22 modelos disciplinares oficiais, controle de prazos, prevenção de nulidades e exportação universal.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => abrirFormNovo('SINDICANCIA')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors shadow"
            >
              <Plus className="w-4 h-4" />
              Novo Processo
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              title="Fechar Processos & Dossiês"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {syncErrorMsg && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-300 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-100 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">
                <strong>Aviso de sincronização na nuvem:</strong> {syncErrorMsg} (seus dados foram preservados neste computador).
              </span>
            </div>
            {onForceSyncCloud && (
              <button
                type="button"
                onClick={onForceSyncCloud}
                disabled={isSyncingCloud}
                className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] whitespace-nowrap cursor-pointer"
              >
                {isSyncingCloud ? 'Salvando...' : 'Tentar salvar na nuvem'}
              </button>
            )}
          </div>
        )}

        {/* Corpo Principal Split: Sidebar Esquerda + Painel Direito */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Coluna Esquerda: Lista de Dossiês */}
          <aside className="w-full lg:w-80 xl:w-96 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-col max-h-60 lg:max-h-none shrink-0">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={searchList}
                  onChange={e => setSearchList(e.target.value)}
                  placeholder="Buscar processo, SEI, portaria..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {(['TODOS', 'SINDICANCIA', 'PAD', 'CAC_TAC', 'PROCESSO_ADM'] as const).map(tp => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setFiltroTipo(tp)}
                    className={`px-2 py-1 rounded-md text-[10px] font-bold whitespace-nowrap border transition-colors ${
                      filtroTipo === tp
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tp === 'TODOS' ? `Todos (${dossies.length})` : TIPO_PROCESSO_META[tp].sigla}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {dossiesFiltrados.length === 0 ? (
                <div className="text-center py-8 px-4 space-y-3">
                  <FolderKanban className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nenhum processo/dossiê cadastrado ainda.
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Crie sua Sindicância ou PAD para agrupar todas as peças e receber orientação passo a passo da Ajuda IA.
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => abrirFormNovo('SINDICANCIA')}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                    >
                      + Sindicância
                    </button>
                    <button
                      type="button"
                      onClick={() => abrirFormNovo('PAD')}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      + PAD
                    </button>
                  </div>
                </div>
              ) : (
                dossiesFiltrados.map(dos => {
                  const isSel = !isCreatingNew && selectedDossie?.id === dos.id;
                  const meta = TIPO_PROCESSO_META[dos.tipo];
                  const prazo = calcularSituacaoPrazoDossie(dos);
                  const docsCount = matchDocumentosDoDossie(dos, numeracoes).length;
                  return (
                    <button
                      key={dos.id}
                      type="button"
                      onClick={() => {
                        setIsCreatingNew(false);
                        onSelectDossieId(dos.id);
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-all ${
                        isSel
                          ? 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-500 shadow-sm ring-1 ring-indigo-300 dark:ring-indigo-700'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${meta.corBadge}`}>
                          {meta.sigla}
                        </span>
                        <div className="flex items-center gap-1">
                          {dos.sigiloso && (
                            <span title="Sigilo Disciplinar (LGPD)" className="text-rose-600 dark:text-rose-400">
                              <Lock className="w-3 h-3" />
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              prazo.nivelAlerta === 'VENCIDO'
                                ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                                : prazo.nivelAlerta === 'CRITICO'
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                                : prazo.nivelAlerta === 'ENCERRADO'
                                ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            }`}
                          >
                            {prazo.nivelAlerta === 'ENCERRADO'
                              ? STATUS_PROCESSO_LABELS[dos.status]
                              : prazo.diasRestantes < 0
                              ? `Vencido ${Math.abs(prazo.diasRestantes)}d`
                              : `${prazo.diasRestantes}d rest.`}
                          </span>
                        </div>
                      </div>
                      <div className="font-bold text-xs text-slate-900 dark:text-slate-100 line-clamp-2">
                        {dos.titulo}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 gap-2">
                        <span className="truncate">{dos.numeroProcesso || 'Sem nº SEI'}</span>
                        <span className="shrink-0 font-semibold text-indigo-700 dark:text-indigo-300">
                          {docsCount} peça{docsCount === 1 ? '' : 's'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Rodapé da Sidebar: Importar Backup JSON */}
            <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportJsonFile}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Restaurar dossiê salvo em outro computador ou celular"
              >
                <Upload className="w-3.5 h-3.5" />
                Importar Backup (.json)
              </button>
            </div>
          </aside>

          {/* Painel Principal Direito */}
          <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-white dark:bg-slate-900">
            {isCreatingNew ? (
              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <form onSubmit={handleCriarDossie} noValidate className="max-w-3xl mx-auto space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                        Abrir Novo Processo / Dossiê
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Escolha o rito para carregar automaticamente a trilha de modelos oficiais e o contador de prazos.
                      </p>
                    </div>
                    {dossies.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsCreatingNew(false)}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>

                  {/* Seleção do Tipo */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(['SINDICANCIA', 'PAD', 'CAC_TAC', 'PROCESSO_ADM'] as TipoProcessoDossie[]).map(tp => {
                      const m = TIPO_PROCESSO_META[tp];
                      const active = novoTipo === tp;
                      return (
                        <button
                          key={tp}
                          type="button"
                          onClick={() => {
                            setNovoTipo(tp);
                            setNovoPrazoDias(m.prazoPadraoDias);
                            setNovoSigiloso(tp !== 'PROCESSO_ADM');
                          }}
                          className={`text-left p-3 rounded-xl border-2 transition-all ${
                            active
                              ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                              : 'border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-slate-900 dark:text-white">{m.label}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${m.corBadge}`}>
                              {m.prazoPadraoDias}d
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{m.descricao}</p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Título / Identificação Curta do Processo *
                      </label>
                      <input
                        ref={novoTituloInputRef}
                        type="text"
                        value={novoTitulo}
                        onChange={e => {
                          setNovoTitulo(e.target.value);
                          if (formNovoErro) setFormNovoErro('');
                        }}
                        placeholder="Ex: Sindicância 001/2026 — Apuração de Faltas / Unidade Saúde"
                        className={`w-full px-3 py-2 text-xs rounded-lg border bg-white dark:bg-slate-800 text-slate-900 dark:text-white ${
                          formNovoErro
                            ? 'border-rose-500 ring-2 ring-rose-500/30'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Nº do Processo / SEI-RJ (agrupa peças automaticamente)
                      </label>
                      <input
                        type="text"
                        value={novoNumeroProc}
                        onChange={e => setNovoNumeroProc(e.target.value)}
                        placeholder="Ex: SEI-200010/000145/2026 ou Proc. 012/2026"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Portaria de Instauração
                      </label>
                      <input
                        type="text"
                        value={novaPortaria}
                        onChange={e => setNovaPortaria(e.target.value)}
                        placeholder="Ex: Portaria nº 042/2026"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                        Secretaria / Órgão Responsável
                      </label>
                      <select
                        value={novaSecretaria}
                        onChange={e => setNovaSecretaria(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        {secretariasEfetivas.map(sec => (
                          <option key={sec} value={sec}>
                            {sec}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                          Data de Início
                        </label>
                        <input
                          type="date"
                          value={novaDataInicio}
                          onChange={e => setNovaDataInicio(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                          Prazo (dias)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={novoPrazoDias}
                          onChange={e => setNovoPrazoDias(Number(e.target.value) || 30)}
                          className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Comissão opcional já na criação */}
                  {(novoTipo === 'SINDICANCIA' || novoTipo === 'PAD') && (
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-indigo-600" />
                          Comissão (Presidente, Secretário e Vogal)
                        </span>
                        {comissoesSalvas.length > 0 && (
                          <select
                            defaultValue=""
                            onChange={e => {
                              if (e.target.value) handleAplicarComissaoSalva(e.target.value, 'NOVO');
                            }}
                            className="text-[11px] px-2 py-1 rounded-md border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 font-semibold"
                          >
                            <option value="">Carregar Comissão Salva...</option>
                            {comissoesSalvas.map(c => (
                              <option key={c.nomeComissao} value={c.nomeComissao}>
                                {c.nomeComissao}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="space-y-2">
                        {novaComissao.map((m, idx) => (
                          <div key={m.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <span className="sm:col-span-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 self-center">
                              {m.funcao}
                            </span>
                            <input
                              type="text"
                              placeholder="Nome completo"
                              value={m.nome}
                              onChange={e => {
                                const cp = [...novaComissao];
                                cp[idx] = { ...cp[idx], nome: e.target.value };
                                setNovaComissao(cp);
                              }}
                              className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              placeholder="Cargo efetivo"
                              value={m.cargoEfetivo}
                              onChange={e => {
                                const cp = [...novaComissao];
                                cp[idx] = { ...cp[idx], cargoEfetivo: e.target.value };
                                setNovaComissao(cp);
                              }}
                              className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <input
                              type="text"
                              placeholder="Matrícula"
                              value={m.matricula}
                              onChange={e => {
                                const cp = [...novaComissao];
                                cp[idx] = { ...cp[idx], matricula: e.target.value };
                                setNovaComissao(cp);
                              }}
                              className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Variáveis iniciais opcionais para autopreenchimento IA */}
                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/40 dark:bg-indigo-950/20 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setMostrarVarsNovo(v => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-indigo-100/50 dark:hover:bg-indigo-950/40 transition-colors"
                    >
                      <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                        <Wand2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        Variáveis dos Documentos p/ Preenchimento Automático IA (opcional — pode completar depois)
                      </span>
                      {mostrarVarsNovo ? (
                        <ChevronUp className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-indigo-600" />
                      )}
                    </button>
                    {mostrarVarsNovo && (
                      <div className="p-3.5 pt-1 border-t border-indigo-200/70 dark:border-indigo-800/60 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Servidor Investigado / Indiciado / Compromissário
                          </label>
                          <input
                            type="text"
                            value={novasVariaveis.investigadoNome}
                            onChange={e => setNovasVariaveis(v => ({ ...v, investigadoNome: e.target.value }))}
                            placeholder="Nome completo do servidor"
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Matrícula
                            </label>
                            <input
                              type="text"
                              value={novasVariaveis.investigadoMatricula}
                              onChange={e => setNovasVariaveis(v => ({ ...v, investigadoMatricula: e.target.value }))}
                              placeholder="Ex: 1234-5"
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Cargo Efetivo
                            </label>
                            <input
                              type="text"
                              value={novasVariaveis.investigadoCargo}
                              onChange={e => setNovasVariaveis(v => ({ ...v, investigadoCargo: e.target.value }))}
                              placeholder="Ex: Auxiliar Adm."
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Autoridade Instauradora
                          </label>
                          <input
                            type="text"
                            value={novasVariaveis.autoridadeNome}
                            onChange={e => setNovasVariaveis(v => ({ ...v, autoridadeNome: e.target.value }))}
                            placeholder="Nome do Prefeito / Secretário"
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Cargo da Autoridade
                          </label>
                          <input
                            type="text"
                            value={novasVariaveis.autoridadeCargo}
                            onChange={e => setNovasVariaveis(v => ({ ...v, autoridadeCargo: e.target.value }))}
                            placeholder="Ex: Secretário Municipal de Administração"
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            Resumo Objetivo dos Fatos / Objeto da Apuração (usado pela IA ao preencher as peças)
                          </label>
                          <textarea
                            rows={2}
                            value={novasVariaveis.resumoFatos}
                            onChange={e => setNovasVariaveis(v => ({ ...v, resumoFatos: e.target.value }))}
                            placeholder="Descreva brevemente os fatos comunicados na denúncia/ofício de origem..."
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={novoSigiloso}
                      onChange={e => setNovoSigiloso(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <Lock className="w-3.5 h-3.5 text-rose-600" />
                    <span>
                      <strong>Processo Sigiloso (LGPD):</strong> exibe selo de Acesso Restrito nos autos e garante envio 100% anonimizado à Ajuda IA.
                    </span>
                  </label>

                  {formNovoErro && (
                    <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{formNovoErro}</span>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {dossies.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsCreatingNew(false)}
                        className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
                      >
                        Cancelar
                      </button>
                    )}
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow cursor-pointer"
                    >
                      Criar Processo / Dossiê
                    </button>
                  </div>
                </form>
              </div>
            ) : !selectedDossie ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center">
                  <Scale className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div className="max-w-md space-y-1.5">
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Central de Sindicâncias, PADs e Processos
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Organize todas as peças de uma Sindicância ou Processo Administrativo Disciplinar em um único dossiê, siga o rito legal em 4 fases com os 22 modelos oficiais e exporte os autos completos em PDF, Word ou HTML portátil.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => abrirFormNovo('SINDICANCIA')}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow"
                  >
                    + Nova Sindicância (30 dias)
                  </button>
                  <button
                    type="button"
                    onClick={() => abrirFormNovo('PAD')}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow"
                  >
                    + Novo PAD (60 dias)
                  </button>
                  <button
                    type="button"
                    onClick={() => abrirFormNovo('CAC_TAC')}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow"
                  >
                    + Novo CAC / TAC
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Cabeçalho do Dossiê Selecionado */}
                <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 space-y-3 shrink-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${TIPO_PROCESSO_META[selectedDossie.tipo].corBadge}`}>
                          {TIPO_PROCESSO_META[selectedDossie.tipo].label}
                        </span>
                        {selectedDossie.sigiloso && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 border border-rose-300 dark:border-rose-800 text-[10px] font-bold">
                            <Lock className="w-3 h-3" />
                            Sigilo Disciplinar (LGPD)
                          </span>
                        )}
                        <select
                          value={selectedDossie.status}
                          onChange={e =>
                            onSaveDossie({
                              ...selectedDossie,
                              status: e.target.value as StatusProcessoDossie,
                              atualizadoEm: new Date().toISOString(),
                            })
                          }
                          className="text-[10px] font-bold px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                        >
                          {(Object.keys(STATUS_PROCESSO_LABELS) as StatusProcessoDossie[]).map(st => (
                            <option key={st} value={st}>
                              Status: {STATUS_PROCESSO_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                        {selectedDossie.titulo}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                        <span>
                          <strong>Processo/SEI:</strong> {selectedDossie.numeroProcesso || 'Não informado'}
                        </span>
                        <span>
                          <strong>Portaria:</strong> {selectedDossie.portariaInstauracao || 'Não informada'}
                        </span>
                        <span>
                          <strong>Pasta:</strong> {selectedDossie.secretaria}
                        </span>
                      </div>
                    </div>

                    {/* Barra de Ações Multiplataforma + Ajuda IA */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        id="btn-dossie-triagem-pdf"
                        data-tip="dossie_triagem"
                        type="button"
                        onClick={() => setActiveTab('TRIAGEM')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm cursor-pointer whitespace-nowrap"
                        title="Subir PDFs e folhas dos autos para triagem automática com OCR local, prazos e pendências"
                      >
                        <ScanEye className="w-3.5 h-3.5" />
                        Triagem PDF/OCR
                      </button>
                      {onAbrirMinutaDaTriagem && (
                        <button
                          type="button"
                          onClick={() => {
                            const minuta = gerarMinutaTermoRemessaDossie(selectedDossie, docsDoDossie);
                            onAbrirMinutaDaTriagem(minuta);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-semibold cursor-pointer whitespace-nowrap"
                          title="Gerar Despacho de Remessa com índice cronológico automático de todas as peças dos autos no Redator Oficial"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Termo de Remessa
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handlePedirOrientacaoIA()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 text-white text-xs font-extrabold shadow-sm"
                        title="Abrir Ajuda IA como Coordenadora de Rito (dados sensíveis blindados por LGPD)"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Orientação IA
                      </button>
                      <button
                        type="button"
                        onClick={() => imprimirDossieCompleto(selectedDossie, docsDoDossie)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold"
                        title="Imprimir ou Salvar Dossiê Completo em PDF A4"
                      >
                        <Printer className="w-3.5 h-3.5 text-rose-600" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportarDossieWord(selectedDossie, docsDoDossie);
                          onShowToast('Dossiê exportado em Word (.doc) — abre no MS Word, LibreOffice e Google Docs.');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold"
                        title="Baixar Dossiê Completo em Word (.doc)"
                      >
                        <FileDown className="w-3.5 h-3.5 text-blue-600" />
                        Word
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportarDossieHtmlPortatil(selectedDossie, docsDoDossie);
                          onShowToast('Dossiê HTML Portátil baixado — abre offline em qualquer PC, Mac, Linux, Android ou iOS.');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold"
                        title="Baixar Dossiê HTML Portátil (abre offline em qualquer celular ou computador)"
                      >
                        <Globe className="w-3.5 h-3.5 text-emerald-600" />
                        HTML
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportarDossieJsonBackup(selectedDossie, docsDoDossie);
                          onShowToast('Backup .json do dossiê exportado.');
                        }}
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        title="Exportar Backup Portátil (.json)"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Barra de Prazo + Progresso do Rito */}
                  {prazoInfo && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-indigo-600" />
                            Prazo Legal ({prazoInfo.diasDecorridos} de {prazoInfo.prazoTotalDias} dias)
                          </span>
                          <span
                            className={`font-extrabold ${
                              prazoInfo.nivelAlerta === 'VENCIDO'
                                ? 'text-red-600 dark:text-red-400'
                                : prazoInfo.nivelAlerta === 'CRITICO'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {prazoInfo.nivelAlerta === 'ENCERRADO'
                              ? 'Encerrado'
                              : prazoInfo.diasRestantes < 0
                              ? `Excedido há ${Math.abs(prazoInfo.diasRestantes)}d`
                              : `Limite: ${prazoInfo.dataLimiteFormatada} (${prazoInfo.diasRestantes}d)`}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              prazoInfo.nivelAlerta === 'VENCIDO'
                                ? 'bg-red-600'
                                : prazoInfo.nivelAlerta === 'CRITICO'
                                ? 'bg-amber-500'
                                : prazoInfo.nivelAlerta === 'ATENCAO'
                                ? 'bg-yellow-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${prazoInfo.percentualConsumido}%` }}
                          />
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                            <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
                            Rito Obrigatório ({resumoProgresso.obrigatoriasOk}/{resumoProgresso.obrigatoriasTotal} essenciais)
                          </span>
                          <span className="font-extrabold text-indigo-700 dark:text-indigo-300">
                            {resumoProgresso.pct}% • {docsDoDossie.length} peça(s)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-indigo-600 transition-all"
                            style={{ width: `${resumoProgresso.pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Linha do Tempo Visual das 4 Fases */}
                  {trilha.length > 0 && (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                      {([1, 2, 3, 4] as FaseRitoNumero[]).map((faseNum) => {
                        const etapasFase = trilha.filter((e) => e.fase === faseNum);
                        const okCount = etapasFase.filter((e) =>
                          isEtapaConcluidaNoDossie(selectedDossie, e, docsDoDossie)
                        ).length;
                        const totalFase = etapasFase.length;
                        const completa = totalFase > 0 && okCount === totalFase;
                        const emAndamento = okCount > 0 && okCount < totalFase;
                        const labelCurto = FASES_RITO_TITULOS[faseNum].replace(/^\d+\.\s*/, '');
                        return (
                          <button
                            key={faseNum}
                            type="button"
                            onClick={() => setActiveTab('TRILHA')}
                            className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                              completa
                                ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/60 dark:bg-emerald-950/30'
                                : emAndamento
                                ? 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/50 dark:bg-indigo-950/25'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                              <span
                                className={
                                  completa
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : emAndamento
                                    ? 'text-indigo-700 dark:text-indigo-300'
                                    : 'text-slate-500 dark:text-slate-400'
                                }
                              >
                                Fase {faseNum}
                              </span>
                              <span className="tabular-nums text-slate-600 dark:text-slate-300">
                                {okCount}/{totalFase}
                              </span>
                            </div>
                            <p className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                              {labelCurto}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Abas Internas */}
                  <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 -mb-3.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('TRILHA')}
                      className={`px-3 py-2 text-xs font-extrabold border-b-2 transition-colors whitespace-nowrap ${
                        activeTab === 'TRILHA'
                          ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Trilha Guiada (4 Fases)
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('TRIAGEM')}
                      className={`px-3 py-2 text-xs font-extrabold border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                        activeTab === 'TRIAGEM'
                          ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <span>Triagem de Autos (PDF/OCR)</span>
                      {selectedDossie.triagemAutos && (
                        <span className="text-[10px] font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                          · {selectedDossie.triagemAutos.pecasIdentificadas.length}p / {selectedDossie.triagemAutos.pendencias.length} pend.
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('DOCUMENTOS')}
                      className={`px-3 py-2 text-xs font-extrabold border-b-2 transition-colors whitespace-nowrap ${
                        activeTab === 'DOCUMENTOS'
                          ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      Documentos dos Autos ({docsDoDossie.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('COMISSAO')}
                      className={`px-3 py-2 text-xs font-extrabold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                        activeTab === 'COMISSAO'
                          ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                          : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <span>Comissão, Variáveis & Prazos</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                          varsStats.preenchidas >= 6
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                        title="Variáveis documentais preenchidas para autopreenchimento com IA"
                      >
                        {varsStats.preenchidas}/{varsStats.total}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Conteúdo Rolável das Abas */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                  {/* Banner de Alertas Processuais / Prevenção de Nulidades */}
                  {alertasRito.length > 0 && (
                    <div className="space-y-2">
                      {alertasRito.map(alerta => {
                        const etapaSug = alerta.etapaSugeridaId
                          ? trilha.find(t => t.id === alerta.etapaSugeridaId)
                          : undefined;
                        return (
                          <div
                            key={alerta.id}
                            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${
                              alerta.severidade === 'ALTA'
                                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                                : alerta.severidade === 'MEDIA'
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                                : 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 flex-1 min-w-[220px]">
                              {alerta.severidade === 'ALTA' ? (
                                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                              ) : (
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                              )}
                              <div>
                                <div className="text-xs font-extrabold">{alerta.titulo}</div>
                                <div className="text-[11px] opacity-90 mt-0.5">{alerta.descricao}</div>
                              </div>
                            </div>
                            {etapaSug && alerta.acaoLabel && (
                              <button
                                type="button"
                                disabled={gerandoEtapaId !== null}
                                onClick={() => handleDispararGeracaoPeca(selectedDossie, etapaSug, usarIAPreenchimento)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-extrabold hover:opacity-90 disabled:opacity-50 shrink-0"
                              >
                                {gerandoEtapaId === etapaSug.id ? 'Preenchendo...' : alerta.acaoLabel}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* ABA 1: TRILHA GUIADA EM 4 FASES */}
                  {activeTab === 'TRILHA' && (
                    <div className="space-y-5">
                      {/* Barra de Prontidão de Variáveis + Preenchimento Automático IA */}
                      <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-gradient-to-r from-indigo-50/90 via-white to-violet-50/70 dark:from-indigo-950/40 dark:via-slate-900 dark:to-violet-950/30 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-[220px] flex-1">
                          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                            <Wand2 className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                Preenchimento Inteligente da Trilha
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                                  varsStats.preenchidas >= 6
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                }`}
                              >
                                {varsStats.preenchidas}/{varsStats.total} variáveis prontas ({varsStats.percentual}%)
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                              {varsStats.preenchidas > 0
                                ? 'Ao clicar em gerar, os dados da Comissão e Variáveis são injetados no modelo oficial e refinados com proteção LGPD.'
                                : 'Preencha as variáveis do investigado, autoridade e fatos na aba Comissão & Variáveis para a IA completar as peças automaticamente.'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-[11px] font-bold text-indigo-900 dark:text-indigo-200 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={usarIAPreenchimento}
                              onChange={e => setUsarIAPreenchimento(e.target.checked)}
                              className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>Preencher com IA</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setActiveTab('COMISSAO')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-colors"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {varsStats.preenchidas > 0 ? 'Editar Variáveis' : 'Completar Variáveis'}
                          </button>
                        </div>
                      </div>

                      {([1, 2, 3, 4] as FaseRitoNumero[]).map(faseNum => {
                        const etapasFase = trilha.filter(e => e.fase === faseNum);
                        if (etapasFase.length === 0) return null;
                        const concluidasFase = etapasFase.filter(e =>
                          isEtapaConcluidaNoDossie(selectedDossie, e, docsDoDossie)
                        ).length;

                        return (
                          <section
                            key={faseNum}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                          >
                            <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-800 dark:text-slate-100">
                                {FASES_RITO_TITULOS[faseNum]}
                              </h4>
                              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {concluidasFase}/{etapasFase.length} etapa(s)
                              </span>
                            </div>
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {etapasFase.map((etapa, idx) => {
                                const docsEtapa = getDocumentosDaEtapa(selectedDossie, etapa, docsDoDossie);
                                const concluida = isEtapaConcluidaNoDossie(selectedDossie, etapa, docsDoDossie);
                                const isFirstAction = faseNum === 1 && idx === 0;
                                return (
                                  <div
                                    key={etapa.id}
                                    className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                                      concluida
                                        ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleEtapaManual(etapa.id)}
                                        className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-600 transition-colors"
                                        title={concluida ? 'Desmarcar etapa manual' : 'Marcar etapa como concluída manualmente'}
                                      >
                                        {concluida ? (
                                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                                        ) : (
                                          <Circle className="w-5 h-5" />
                                        )}
                                      </button>
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span
                                            className={`text-xs font-extrabold ${
                                              concluida
                                                ? 'text-emerald-900 dark:text-emerald-200'
                                                : 'text-slate-900 dark:text-slate-100'
                                            }`}
                                          >
                                            {etapa.titulo}
                                          </span>
                                          {etapa.modeloId && (
                                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 font-mono text-[10px] font-bold">
                                              {etapa.modeloId}
                                            </span>
                                          )}
                                          {etapa.obrigatoria && (
                                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 text-[9px] font-bold uppercase">
                                              Essencial
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                          {etapa.descricao}
                                        </p>
                                        {etapa.baseLegal && (
                                          <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold mt-0.5">
                                            Base: {etapa.baseLegal}
                                          </div>
                                        )}
                                        {docsEtapa.length > 0 && (
                                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                                            {docsEtapa.map((d, dIdx) => (
                                              <button
                                                key={`${d.numero}-${dIdx}`}
                                                type="button"
                                                onClick={() => onVisualizarDocumento(d)}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-200 text-[10px] font-bold hover:underline"
                                              >
                                                <FileText className="w-3 h-3" />
                                                {d.tipoDocumento} nº {d.numero}
                                              </button>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                                      {usarIAPreenchimento && (
                                        <button
                                          type="button"
                                          disabled={gerandoEtapaId !== null}
                                          onClick={() => handleDispararGeracaoPeca(selectedDossie, etapa, false)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
                                          title="Abrir instantaneamente com substituição local das variáveis (sem acionar IA)"
                                        >
                                          <PenTool className="w-3 h-3 text-slate-500" />
                                          Direto
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        data-tip={isFirstAction ? 'dossie_nova_peca' : undefined}
                                        disabled={gerandoEtapaId !== null}
                                        onClick={() => handleDispararGeracaoPeca(selectedDossie, etapa, usarIAPreenchimento)}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-[11px] font-bold shadow-sm disabled:opacity-60 transition-colors ${
                                          usarIAPreenchimento
                                            ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700'
                                            : 'bg-indigo-600 hover:bg-indigo-700'
                                        }`}
                                      >
                                        {gerandoEtapaId === etapa.id ? (
                                          <>
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            Preenchendo...
                                          </>
                                        ) : usarIAPreenchimento ? (
                                          <>
                                            <Sparkles className="w-3.5 h-3.5" />
                                            {concluida ? 'Nova Via IA' : 'Gerar com IA'}
                                            <ChevronRight className="w-3.5 h-3.5" />
                                          </>
                                        ) : (
                                          <>
                                            <PenTool className="w-3.5 h-3.5" />
                                            {concluida ? 'Gerar Nova Via' : 'Gerar Peça'}
                                            <ChevronRight className="w-3.5 h-3.5" />
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </section>
                        );
                      })}
                    </div>
                  )}

                  {/* ABA 2: DOCUMENTOS DOS AUTOS */}
                  {activeTab === 'DOCUMENTOS' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            Peças Autuadas em Ordem Cronológica ({docsDoDossie.length})
                          </h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Documentos com o mesmo Nº Processo SEI ({selectedDossie.numeroProcesso || 'não definido'}) são agrupados automaticamente e sincronizados na nuvem.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowVincularPicker(v => !v)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Vincular do Livro
                          </button>
                          <button
                            type="button"
                            onClick={() => onAbrirImportadorExterno(selectedDossie)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                            Importar PDF / Word
                          </button>
                        </div>
                      </div>

                      {/* Painel Vincular do Livro */}
                      {showVincularPicker && (
                        <div className="p-3.5 rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
                              Selecione documentos já emitidos no Livro de Numeração para anexar aos autos:
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowVincularPicker(false)}
                              className="text-xs font-bold text-slate-500 hover:text-slate-800"
                            >
                              Fechar
                            </button>
                          </div>
                          <input
                            type="text"
                            value={buscaVincular}
                            onChange={e => setBuscaVincular(e.target.value)}
                            placeholder="Filtrar por número, assunto, espécie ou responsável..."
                            className="w-full px-3 py-1.5 text-xs rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900"
                          />
                          <div className="max-h-52 overflow-y-auto divide-y divide-indigo-100 dark:divide-indigo-900/50 bg-white dark:bg-slate-900 rounded-lg border border-indigo-200 dark:border-indigo-800">
                            {docsDisponiveisParaVincular.length === 0 ? (
                              <div className="p-4 text-center text-xs text-slate-500">
                                Nenhum documento disponível encontrado com esse filtro.
                              </div>
                            ) : (
                              docsDisponiveisParaVincular.map((doc, idx) => (
                                <div
                                  key={`${doc.tipoDocumento}-${doc.numero}-${idx}`}
                                  className="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                      {doc.tipoDocumento} nº {doc.numero} — {doc.assunto}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {doc.secretaria} • {doc.servidor || doc.usuario} •{' '}
                                      {doc.dataHora ? new Date(doc.dataHora).toLocaleDateString('pt-BR') : '—'}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleVincularDocumentoExistente(doc)}
                                    className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shrink-0"
                                  >
                                    + Vincular
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      {docsDoDossie.length === 0 ? (
                        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                          <FileText className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                            Ainda não há documentos vinculados a este processo.
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Use a aba <strong>Trilha Guiada</strong> para gerar a próxima peça no Redator ou clique em <strong>Vincular do Livro</strong> para trazer atos já expedidos.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {docsDoDossie.map((doc, idx) => (
                            <div
                              key={`${doc.tipoDocumento}-${doc.numero}-${idx}`}
                              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-indigo-950 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                                  {String(idx + 1).padStart(2, '0')}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                      {doc.tipoDocumento} nº {doc.numero}
                                    </span>
                                    {doc.processoSei && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                                        {doc.processoSei}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 line-clamp-2">
                                    {doc.assunto}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    {doc.dataHora ? new Date(doc.dataHora).toLocaleString('pt-BR') : '—'} • {doc.servidor || doc.usuario}
                                    {doc.destinatario ? ` → ${doc.destinatario}` : ''}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 pl-11 sm:pl-0">
                                <button
                                  type="button"
                                  onClick={() => onVisualizarDocumento(doc)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="Visualizar / Imprimir Folha Timbrada"
                                >
                                  <Eye className="w-3.5 h-3.5 text-indigo-600" />
                                  Ver
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAbrirDocumentoNoRedator(doc)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="Abrir no Redator para editar ou gerar via"
                                >
                                  <PenTool className="w-3.5 h-3.5 text-emerald-600" />
                                  Redator
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDesvincularDocumento(doc)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                  title="Remover vínculo manual deste dossiê"
                                >
                                  <Unlink className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ABA 3: COMISSÃO, PRAZOS & NOTAS */}
                  {activeTab === 'COMISSAO' && (
                    <div className="space-y-5 max-w-4xl">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs">
                        <span className="text-slate-600 dark:text-slate-300">
                          {isSyncingCloud
                            ? 'Salvando alterações na nuvem...'
                            : syncErrorMsg
                            ? 'Salvo localmente (pendente de sincronia na nuvem).'
                            : 'Alterações gravadas automaticamente com sincronização em nuvem.'}
                        </span>
                        {onForceSyncCloud && (
                          <button
                            type="button"
                            onClick={onForceSyncCloud}
                            disabled={isSyncingCloud}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                          >
                            <CloudCheck className="w-3.5 h-3.5" />
                            {isSyncingCloud ? 'Salvando...' : 'Salvar agora na Nuvem'}
                          </button>
                        )}
                      </div>
                      {/* Metadados editáveis */}
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
                        <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                          Dados Principais do Processo
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Título do Dossiê
                            </label>
                            <input
                              type="text"
                              value={selectedDossie.titulo}
                              onChange={e =>
                                onSaveDossie({
                                  ...selectedDossie,
                                  titulo: e.target.value,
                                  atualizadoEm: new Date().toISOString(),
                                })
                              }
                              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Nº do Processo / SEI-RJ
                            </label>
                            <input
                              type="text"
                              value={selectedDossie.numeroProcesso}
                              onChange={e =>
                                onSaveDossie({
                                  ...selectedDossie,
                                  numeroProcesso: e.target.value,
                                  atualizadoEm: new Date().toISOString(),
                                })
                              }
                              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Portaria de Instauração
                            </label>
                            <input
                              type="text"
                              value={selectedDossie.portariaInstauracao}
                              onChange={e =>
                                onSaveDossie({
                                  ...selectedDossie,
                                  portariaInstauracao: e.target.value,
                                  atualizadoEm: new Date().toISOString(),
                                })
                              }
                              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Data de Instauração
                            </label>
                            <input
                              type="date"
                              value={selectedDossie.dataInstauracao}
                              onChange={e =>
                                onSaveDossie({
                                  ...selectedDossie,
                                  dataInstauracao: e.target.value,
                                  atualizadoEm: new Date().toISOString(),
                                })
                              }
                              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Prazo Inicial (dias)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={365}
                              value={selectedDossie.prazoDias}
                              onChange={e =>
                                onSaveDossie({
                                  ...selectedDossie,
                                  prazoDias: Math.max(1, Number(e.target.value) || 30),
                                  atualizadoEm: new Date().toISOString(),
                                })
                              }
                              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          </div>
                        </div>

                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
                          <input
                            type="checkbox"
                            checked={selectedDossie.sigiloso}
                            onChange={e =>
                              onSaveDossie({
                                ...selectedDossie,
                                sigiloso: e.target.checked,
                                atualizadoEm: new Date().toISOString(),
                              })
                            }
                            className="rounded border-slate-300"
                          />
                          <span>Manter selo de Sigilo Disciplinar (LGPD)</span>
                        </label>
                      </div>

                      {/* Comissão */}
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                            <Users className="w-4 h-4 text-indigo-600" />
                            Comissão Processante / Sindicante (preenchida automaticamente nas peças)
                          </h4>
                          {comissoesSalvas.length > 0 && (
                            <select
                              defaultValue=""
                              onChange={e => {
                                if (e.target.value) handleAplicarComissaoSalva(e.target.value, 'ATUAL');
                                e.target.value = '';
                              }}
                              className="text-[11px] px-2.5 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 font-bold"
                            >
                              <option value="">Carregar Comissão Salva...</option>
                              {comissoesSalvas.map(c => (
                                <option key={c.nomeComissao} value={c.nomeComissao}>
                                  {c.nomeComissao}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <div className="space-y-2">
                          {(selectedDossie.comissao?.length >= 3
                            ? selectedDossie.comissao
                            : DEFAULT_COMISSAO
                          ).map((m, idx) => (
                            <div key={m.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <span className="sm:col-span-2 text-[11px] font-extrabold text-slate-600 dark:text-slate-300 self-center">
                                {m.funcao}
                              </span>
                              <input
                                type="text"
                                placeholder="Nome completo"
                                value={m.nome}
                                onChange={e => {
                                  const base =
                                    selectedDossie.comissao?.length >= 3
                                      ? [...selectedDossie.comissao]
                                      : DEFAULT_COMISSAO.map(x => ({ ...x }));
                                  base[idx] = { ...base[idx], nome: e.target.value };
                                  onSaveDossie({ ...selectedDossie, comissao: base, atualizadoEm: new Date().toISOString() });
                                }}
                                className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                type="text"
                                placeholder="Cargo efetivo"
                                value={m.cargoEfetivo}
                                onChange={e => {
                                  const base =
                                    selectedDossie.comissao?.length >= 3
                                      ? [...selectedDossie.comissao]
                                      : DEFAULT_COMISSAO.map(x => ({ ...x }));
                                  base[idx] = { ...base[idx], cargoEfetivo: e.target.value };
                                  onSaveDossie({ ...selectedDossie, comissao: base, atualizadoEm: new Date().toISOString() });
                                }}
                                className="sm:col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                              <input
                                type="text"
                                placeholder="Matrícula"
                                value={m.matricula}
                                onChange={e => {
                                  const base =
                                    selectedDossie.comissao?.length >= 3
                                      ? [...selectedDossie.comissao]
                                      : DEFAULT_COMISSAO.map(x => ({ ...x }));
                                  base[idx] = { ...base[idx], matricula: e.target.value };
                                  onSaveDossie({ ...selectedDossie, comissao: base, atualizadoEm: new Date().toISOString() });
                                }}
                                className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Variáveis dos Documentos para Preenchimento Automático & IA */}
                      {(() => {
                        const vars: DossieVariaveisDocumentos = {
                          ...DEFAULT_DOSSIE_VARIAVEIS,
                          ...(selectedDossie.variaveisDocumentos || {}),
                        };
                        return (
                          <div className="p-4 rounded-xl border-2 border-indigo-200 dark:border-indigo-800/70 bg-gradient-to-b from-indigo-50/40 to-white dark:from-indigo-950/20 dark:to-slate-900/80 space-y-4">
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-indigo-100 dark:border-indigo-900/60 pb-3">
                              <div>
                                <h4 className="text-xs font-extrabold uppercase tracking-wide text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                                  <Wand2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                                  Variáveis dos Documentos da Trilha (Preenchimento Automático + IA)
                                </h4>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                  Preencha uma única vez aqui — ao gerar qualquer peça da trilha, os marcadores oficiais são preenchidos automaticamente e dados sensíveis (CPF/e-mail) são mascarados via LGPD antes da IA.
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right">
                                  <div className="text-[11px] font-extrabold text-indigo-800 dark:text-indigo-300">
                                    {varsStats.preenchidas}/{varsStats.total} campos ({varsStats.percentual}%)
                                  </div>
                                  <div className="w-28 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mt-1">
                                    <div
                                      className="h-full rounded-full bg-indigo-600 transition-all"
                                      style={{ width: `${varsStats.percentual}%` }}
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Grupo 1: Servidor Investigado / Indiciado / Compromissário */}
                            <div className="space-y-2.5">
                              <h5 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                                1. Servidor Investigado / Indiciado / Compromissário
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div className="sm:col-span-2">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Nome Completo
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoNome}
                                    onChange={e => updateSelectedVariavel('investigadoNome', e.target.value)}
                                    placeholder="Nome completo do servidor apurado"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Matrícula Funcional
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoMatricula}
                                    onChange={e => updateSelectedVariavel('investigadoMatricula', e.target.value)}
                                    placeholder="Ex: 1234-5"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Cargo Efetivo / Função
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoCargo}
                                    onChange={e => updateSelectedVariavel('investigadoCargo', e.target.value)}
                                    placeholder="Ex: Auxiliar Administrativo"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Lotação / Unidade
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoLotacao}
                                    onChange={e => updateSelectedVariavel('investigadoLotacao', e.target.value)}
                                    placeholder="Ex: Secretaria de Saúde / UBS Centro"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Estado Civil
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoEstadoCivil}
                                    onChange={e => updateSelectedVariavel('investigadoEstadoCivil', e.target.value)}
                                    placeholder="Ex: casado(a), solteiro(a)"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    RG (Identidade)
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoRg}
                                    onChange={e => updateSelectedVariavel('investigadoRg', e.target.value)}
                                    placeholder="Ex: 12.345.678-9 DETRAN/RJ"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    CPF (protegido via LGPD)
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoCpf}
                                    onChange={e => updateSelectedVariavel('investigadoCpf', e.target.value)}
                                    placeholder="000.000.000-00"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Telefone / E-mail Funcional
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoContato}
                                    onChange={e => updateSelectedVariavel('investigadoContato', e.target.value)}
                                    placeholder="(24) 99999-0000 / email"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Endereço Residencial Completo (para mandados de citação/notificação)
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.investigadoEndereco}
                                    onChange={e => updateSelectedVariavel('investigadoEndereco', e.target.value)}
                                    placeholder="Rua, nº, bairro, Rio Claro – RJ, CEP"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Grupo 2: Autoridade Instauradora, Local & Origem */}
                            <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                              <h5 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                                2. Autoridade Instauradora, Local de Trabalhos & Suplentes
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Nome da Autoridade Instauradora
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.autoridadeNome}
                                    onChange={e => updateSelectedVariavel('autoridadeNome', e.target.value)}
                                    placeholder="Prefeito ou Secretário Municipal"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Cargo da Autoridade
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.autoridadeCargo}
                                    onChange={e => updateSelectedVariavel('autoridadeCargo', e.target.value)}
                                    placeholder="Ex: Secretário Municipal de Administração"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Data da Ata de Instalação
                                  </label>
                                  <input
                                    type="date"
                                    value={vars.dataInstalacao}
                                    onChange={e => updateSelectedVariavel('dataInstalacao', e.target.value)}
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Local / Sala da Comissão
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.localReuniao}
                                    onChange={e => updateSelectedVariavel('localReuniao', e.target.value)}
                                    placeholder="Sala de Reuniões da Sede Administrativa da PMRC"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Documento de Origem / Denúncia
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.documentoOrigem}
                                    onChange={e => updateSelectedVariavel('documentoOrigem', e.target.value)}
                                    placeholder="Ex: Ofício nº 015/2026-SMS"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Suplente 1 (se designado)
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.suplente1Nome}
                                    onChange={e => updateSelectedVariavel('suplente1Nome', e.target.value)}
                                    placeholder="Nome / Matrícula"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Suplente 2 (se designado)
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.suplente2Nome}
                                    onChange={e => updateSelectedVariavel('suplente2Nome', e.target.value)}
                                    placeholder="Nome / Matrícula"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Grupo 3: Defesa Técnica / Procurador */}
                            <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                              <h5 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <Scale className="w-3.5 h-3.5 text-emerald-600" />
                                3. Defesa Técnica / Advogado Constituído ou Dativo (se houver)
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                                <div className="sm:col-span-6">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Nome do(a) Advogado(a) / Defensor(a)
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.advogadoNome}
                                    onChange={e => updateSelectedVariavel('advogadoNome', e.target.value)}
                                    placeholder="Dr(a). Nome Completo"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-4">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Número OAB
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.advogadoOab}
                                    onChange={e => updateSelectedVariavel('advogadoOab', e.target.value)}
                                    placeholder="Ex: 123.456"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-2">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    UF
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={2}
                                    value={vars.advogadoUf}
                                    onChange={e => updateSelectedVariavel('advogadoUf', e.target.value.toUpperCase())}
                                    placeholder="RJ"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 uppercase"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Grupo 4: Fatos, Enquadramento & Testemunhas (Base para Redação IA) */}
                            <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                              <h5 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                                4. Fatos, Enquadramento Legal & Testemunhas (Base p/ Preenchimento IA)
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Data / Período do Fato
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.dataFato}
                                    onChange={e => updateSelectedVariavel('dataFato', e.target.value)}
                                    placeholder="Ex: 14/03/2026 ou março/2026"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Local do Ocorrido
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.localFato}
                                    onChange={e => updateSelectedVariavel('localFato', e.target.value)}
                                    placeholder="Ex: Almoxarifado Central / Escola Municipal..."
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Valor Estimado do Prejuízo (se houver)
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.valorPrejuizo}
                                    onChange={e => updateSelectedVariavel('valorPrejuizo', e.target.value)}
                                    placeholder="Ex: R$ 1.250,00 ou Não há dano"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Enquadramento Legal / Dispositivos em Apuração
                                  </label>
                                  <input
                                    type="text"
                                    value={vars.enquadramentoLegal}
                                    onChange={e => updateSelectedVariavel('enquadramentoLegal', e.target.value)}
                                    placeholder="Ex: Art. 116, incisos I e III, do Estatuto dos Servidores Municipais (dever de assiduidade e zelo)"
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Resumo Objetivo dos Fatos Apurados
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={vars.resumoFatos}
                                    onChange={e => updateSelectedVariavel('resumoFatos', e.target.value)}
                                    placeholder="Descreva os fatos em apuração (conduta, circunstâncias, documentos já constantes nos autos) para a IA redigir automaticamente Portarias, Termos de Indiciação, Atas e Relatório Final..."
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                    Rol de Testemunhas / Servidores a Ouvir (opcional)
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={vars.testemunhasResumo}
                                    onChange={e => updateSelectedVariavel('testemunhasResumo', e.target.value)}
                                    placeholder="Ex: 1) Fulano de Tal (Chefe de Setor, Mat. 000); 2) Beltrano de Souza (Servidor, Mat. 111)..."
                                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Prorrogações */}
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                            <Calendar className="w-4 h-4 text-amber-600" />
                            Prorrogações de Prazo ({(selectedDossie.prorrogacoes || []).length})
                          </h4>
                          <button
                            type="button"
                            onClick={() => setShowProrrogarForm(v => !v)}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
                          >
                            + Registrar Prorrogação
                          </button>
                        </div>

                        {showProrrogarForm && (
                          <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="number"
                              min={1}
                              max={180}
                              value={prorrogarDias}
                              onChange={e => setProrrogarDias(Number(e.target.value) || 30)}
                              placeholder="Dias adicionais"
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                            />
                            <input
                              type="text"
                              value={prorrogarPortaria}
                              onChange={e => setProrrogarPortaria(e.target.value)}
                              placeholder="Portaria (ex: Portaria nº 088/2026)"
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                            />
                            <input
                              type="text"
                              value={prorrogarMotivo}
                              onChange={e => setProrrogarMotivo(e.target.value)}
                              placeholder="Justificativa resumida"
                              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                            />
                            <div className="sm:col-span-3 flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setShowProrrogarForm(false)}
                                className="px-3 py-1 rounded text-xs font-semibold text-slate-500"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={handleRegistrarProrrogacao}
                                className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-bold"
                              >
                                Salvar Prorrogação
                              </button>
                            </div>
                          </div>
                        )}

                        {(selectedDossie.prorrogacoes || []).length === 0 ? (
                          <p className="text-[11px] text-slate-500">Nenhuma prorrogação registrada.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {selectedDossie.prorrogacoes.map(p => (
                              <div
                                key={p.id}
                                className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between"
                              >
                                <span>
                                  <strong>+{p.diasAdicionados} dias</strong> em {p.data}{' '}
                                  {p.portaria ? `• ${p.portaria}` : ''} {p.motivo ? `— ${p.motivo}` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Anotações internas */}
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2">
                        <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                          Anotações Internas da Comissão (nunca enviadas à IA)
                        </h4>
                        <textarea
                          rows={3}
                          value={selectedDossie.observacoes}
                          onChange={e =>
                            onSaveDossie({
                              ...selectedDossie,
                              observacoes: e.target.value,
                              atualizadoEm: new Date().toISOString(),
                            })
                          }
                          placeholder="Lembretes de datas de oitivas, pendências de entrega de mandado, provas aguardadas..."
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>

                      {/* Zona de Exclusão com confirmação inline */}
                      <div className="pt-2 flex items-center justify-between border-t border-slate-200 dark:border-slate-800">
                        <span className="text-[11px] text-slate-500">
                          Excluir o dossiê remove apenas o agrupador — os documentos do Livro de Numeração permanecem intactos.
                        </span>
                        {confirmDeleteId === selectedDossie.id ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded text-xs font-bold text-slate-600"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteDossie(selectedDossie.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                            >
                              Confirmar Exclusão
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(selectedDossie.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Excluir Dossiê
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ABA EXTRA: TRIAGEM INTELIGENTE DE AUTOS (PDF + OCR 100% LOCAL + PRAZOS/PENDÊNCIAS) */}
                  {activeTab === 'TRIAGEM' && (
                    <TriagemAutosPanel
                      dossie={selectedDossie}
                      allowSwitchModo={true}
                      onSaveDossie={onSaveDossie}
                      onGerarEtapaNoRedator={(d, etapa) =>
                        handleDispararGeracaoPeca(d, etapa, usarIAPreenchimento)
                      }
                      onAbrirMinutaNoRedator={onAbrirMinutaDaTriagem}
                      onArchivePdfToDrive={onArchivePdfToDrive}
                      driveConfigurado={driveConfigurado}
                      onShowToast={(msg) => onShowToast(msg)}
                    />
                  )}
                </div>
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
