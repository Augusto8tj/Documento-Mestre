import React, { useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  RotateCcw,
  FilePen,
  Printer,
  Send,
  Clock,
  AlertTriangle,
  UserCheck,
  Briefcase,
  Eye,
  EyeOff,
  Trash2,
  FileText,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import {
  RegistroNumeracao,
  UsuarioSistema,
  isUsuarioElaboradorDocumento,
  isUsuarioSignatarioDocumento,
  isMinutaPendenteOuDevolvida,
} from '../mockData';

export type PastaChefiaTab = 'conferencia' | 'devolvidos' | 'enviados';

interface PastaChefiaModalProps {
  isOpen: boolean;
  initialTab?: PastaChefiaTab;
  onClose: () => void;
  currentUser: UsuarioSistema;
  numeracoes: RegistroNumeracao[];
  isProcessingApproval: boolean;
  formatDataHoraExibicao: (val: string, withTime?: boolean) => string;
  onAprovarENumerar: (doc: RegistroNumeracao) => Promise<void>;
  onDevolverParaAjuste: (doc: RegistroNumeracao, observacao: string) => void;
  onAbrirNoRedator: (doc: RegistroNumeracao) => void;
  onVisualizarTimbrado: (doc: RegistroNumeracao) => void;
  onExcluirMinuta: (doc: RegistroNumeracao) => void;
  onNovaRedacaoParaChefe: () => void;
}

export const PastaChefiaModal: React.FC<PastaChefiaModalProps> = ({
  isOpen,
  initialTab,
  onClose,
  currentUser,
  numeracoes,
  isProcessingApproval,
  formatDataHoraExibicao,
  onAprovarENumerar,
  onDevolverParaAjuste,
  onAbrirNoRedator,
  onVisualizarTimbrado,
  onExcluirMinuta,
  onNovaRedacaoParaChefe,
}) => {
  const isAdmin = currentUser.nivel === 'ADMIN';

  const aguardandoParaMim = useMemo(() => {
    return numeracoes.filter(doc => {
      if (doc.statusFluxo !== 'AGUARDANDO_APROVACAO') return false;
      if (isAdmin) return true;
      return isUsuarioSignatarioDocumento(currentUser, doc);
    });
  }, [numeracoes, currentUser, isAdmin]);

  const devolvidosParaMim = useMemo(() => {
    return numeracoes.filter(doc => {
      if (doc.statusFluxo !== 'DEVOLVIDO') return false;
      if (isAdmin) return true;
      return isUsuarioElaboradorDocumento(currentUser, doc);
    });
  }, [numeracoes, currentUser, isAdmin]);

  const enviadosPorMim = useMemo(() => {
    return numeracoes.filter(doc => {
      const isDelegated = Boolean(doc.redigidoEmNomeDe || doc.statusFluxo === 'AGUARDANDO_APROVACAO' || doc.statusFluxo === 'DEVOLVIDO');
      if (!isDelegated) return false;
      if (isAdmin) return true;
      return isUsuarioElaboradorDocumento(currentUser, doc);
    });
  }, [numeracoes, currentUser, isAdmin]);

  const defaultTab: PastaChefiaTab =
    initialTab ||
    (aguardandoParaMim.length > 0
      ? 'conferencia'
      : devolvidosParaMim.length > 0
      ? 'devolvidos'
      : 'enviados');

  const [activeTab, setActiveTab] = useState<PastaChefiaTab>(defaultTab);
  const [expandedDocKey, setExpandedDocKey] = useState<string | null>(null);
  const [returningDocKey, setReturningDocKey] = useState<string | null>(null);
  const [observacaoDevolucao, setObservacaoDevolucao] = useState<string>('');
  const [approvingKey, setApprovingKey] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setActiveTab(initialTab);
      } else if (aguardandoParaMim.length > 0) {
        setActiveTab('conferencia');
      } else if (devolvidosParaMim.length > 0) {
        setActiveTab('devolvidos');
      } else {
        setActiveTab('enviados');
      }
      setReturningDocKey(null);
      setObservacaoDevolucao('');
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const getKey = (doc: RegistroNumeracao, idx: number) =>
    doc.minutaId || `${doc.tipoDocumento}|${doc.numero}|${doc.dataHora}|${idx}`;

  const handleConfirmarAprovacao = async (doc: RegistroNumeracao, key: string) => {
    setApprovingKey(key);
    try {
      await onAprovarENumerar(doc);
    } finally {
      setApprovingKey(null);
    }
  };

  const handleConfirmarDevolucao = (doc: RegistroNumeracao) => {
    const obs = observacaoDevolucao.trim();
    if (!obs) return;
    onDevolverParaAjuste(doc, obs);
    setReturningDocKey(null);
    setObservacaoDevolucao('');
  };

  const renderStatusBadge = (doc: RegistroNumeracao) => {
    if (doc.statusFluxo === 'AGUARDANDO_APROVACAO') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
          <Clock className="w-3 h-3" />
          Aguardando Chefia (Minuta)
        </span>
      );
    }
    if (doc.statusFluxo === 'DEVOLVIDO') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-900 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-300 dark:border-rose-700">
          <RotateCcw className="w-3 h-3" />
          Devolvido p/ Ajuste
        </span>
      );
    }
    if (doc.aprovadoPor) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
          <CheckCircle2 className="w-3 h-3" />
          Aprovado e Numerado
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-900 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700">
        <Briefcase className="w-3 h-3" />
        Emitido por Assessoria
      </span>
    );
  };

  const activeList =
    activeTab === 'conferencia'
      ? aguardandoParaMim
      : activeTab === 'devolvidos'
      ? devolvidosParaMim
      : enviadosPorMim;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Pasta da Chefia e Fluxo de Assessoria"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-900 via-slate-900 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold leading-tight truncate">
                Pasta da Chefia &amp; Assessoria Documental
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Conferência de minutas sem queimar numeração, aprovação pela chefia e acompanhamento de atos redigidos por assessoria
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNovaRedacaoParaChefe();
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold shadow-xs cursor-pointer transition-colors"
            >
              <FilePen className="w-3.5 h-3.5" />
              <span>Redigir p/ Chefia</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
              aria-label="Fechar Pasta da Chefia"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Abas */}
        <div className="px-4 sm:px-5 pt-3 pb-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('conferencia')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border ${
              activeTab === 'conferencia'
                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/30'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Para Conferência / Assinatura</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
              activeTab === 'conferencia'
                ? 'bg-slate-950/15 text-slate-950'
                : aguardandoParaMim.length > 0
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}>
              {aguardandoParaMim.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('devolvidos')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border ${
              activeTab === 'devolvidos'
                ? 'bg-rose-600 text-white border-rose-500 shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/30'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Devolvidos p/ Ajuste</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
              activeTab === 'devolvidos'
                ? 'bg-white/20 text-white'
                : devolvidosParaMim.length > 0
                ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}>
              {devolvidosParaMim.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('enviados')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer border ${
              activeTab === 'enviados'
                ? 'bg-indigo-600 text-white border-indigo-500 shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/30'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isAdmin ? 'Todos por Assessoria' : 'Enviados por Mim'}</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
              activeTab === 'enviados'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {enviadosPorMim.length}
            </span>
          </button>
        </div>

        {/* Lista de Documentos */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/40 dark:bg-slate-950/20">
          {activeList.length === 0 ? (
            <div className="py-12 px-4 text-center bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl space-y-2.5">
              <FileText className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {activeTab === 'conferencia'
                  ? 'Nenhuma minuta aguardando sua conferência no momento.'
                  : activeTab === 'devolvidos'
                  ? 'Nenhum documento devolvido para ajuste.'
                  : 'Nenhum documento preparado por assessoria registrado ainda.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                No <strong>Redator Oficial</strong>, selecione a autoridade em <strong>“Elaborando para”</strong> para redigir em nome do Prefeito, Secretário ou Diretor — escolhendo entre emissão direta ou envio de minuta para conferência.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNovaRedacaoParaChefe();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Abrir Redator em Nome da Chefia</span>
                </button>
              </div>
            </div>
          ) : (
            activeList.map((doc, idx) => {
              const key = getKey(doc, idx);
              const isExpanded = expandedDocKey === key;
              const isReturning = returningDocKey === key;
              const isMinuta = isMinutaPendenteOuDevolvida(doc);
              const canApprove =
                doc.statusFluxo === 'AGUARDANDO_APROVACAO' &&
                (isAdmin || isUsuarioSignatarioDocumento(currentUser, doc));
              const canEdit =
                isAdmin ||
                isUsuarioElaboradorDocumento(currentUser, doc) ||
                isUsuarioSignatarioDocumento(currentUser, doc);

              return (
                <div
                  key={key}
                  className={`p-4 rounded-xl border bg-white dark:bg-slate-900 shadow-xs space-y-3 transition-all ${
                    doc.statusFluxo === 'AGUARDANDO_APROVACAO'
                      ? 'border-amber-300 dark:border-amber-800'
                      : doc.statusFluxo === 'DEVOLVIDO'
                      ? 'border-rose-300 dark:border-rose-800'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {/* Topo do Card */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                        {doc.tipoDocumento}
                      </span>
                      <span className={`font-mono text-xs font-bold ${isMinuta ? 'text-amber-700 dark:text-amber-400' : 'text-blue-600 dark:text-blue-400'}`}>
                        {isMinuta ? (doc.minutaId || 'MINUTA S/ Nº') : doc.numero}
                      </span>
                      {renderStatusBadge(doc)}
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      {formatDataHoraExibicao(doc.dataHora, true)}
                    </span>
                  </div>

                  {/* Assunto e Partes */}
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {doc.assunto}
                    </h4>
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] bg-slate-50 dark:bg-slate-950/60 p-2.5 rounded-lg border border-slate-200/70 dark:border-slate-800">
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Assinado por (Signatário)</span>
                        <span className="font-bold text-indigo-800 dark:text-indigo-300 block truncate">
                          {doc.assinadoPor || 'Autoridade não informada'}
                        </span>
                        {doc.assinadoPorCargo && (
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                            {doc.assinadoPorCargo}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Elaborado por (Assessoria)</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 block truncate">
                          {doc.elaboradoPor || doc.servidor || doc.usuario}
                        </span>
                        {doc.secretaria && (
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
                            {doc.secretaria}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase font-bold">Destinatário</span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 block truncate">
                          {doc.destinatario || 'Não informado'}
                        </span>
                        {doc.processoSei && (
                          <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 block truncate">
                            {doc.processoSei}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Recado da Assessoria (ao enviar) */}
                  {doc.notaAssessoria && (
                    <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-[11px]">Nota da Assessoria:</strong>{' '}
                        <span>{doc.notaAssessoria}</span>
                      </div>
                    </div>
                  )}

                  {/* Observação da Chefia (quando devolvido) */}
                  {doc.statusFluxo === 'DEVOLVIDO' && doc.observacaoChefia && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-[11px] block">
                          Devolvido por {doc.devolvidoPor || 'Chefia'}
                          {doc.devolvidoEm ? ` em ${formatDataHoraExibicao(doc.devolvidoEm, true)}` : ''}:
                        </strong>
                        <p className="mt-0.5">{doc.observacaoChefia}</p>
                      </div>
                    </div>
                  )}

                  {/* Informação de aprovação quando já numerado */}
                  {doc.aprovadoPor && !isMinuta && (
                    <div className="p-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        Aprovado e numerado como <strong>{doc.numero}</strong> por <strong>{doc.aprovadoPor}</strong>
                        {doc.aprovadoEm ? ` em ${formatDataHoraExibicao(doc.aprovadoEm, true)}` : ''}.
                      </span>
                    </div>
                  )}

                  {/* Prévia expansível do texto */}
                  {isExpanded && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap max-h-56 overflow-y-auto font-serif leading-relaxed">
                      {doc.conteudo?.trim() || '[Sem texto preenchido]'}
                    </div>
                  )}

                  {/* Caixa inline para devolução com motivo */}
                  {isReturning && (
                    <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 space-y-2">
                      <label className="block text-xs font-bold text-rose-900 dark:text-rose-200">
                        Orientação para a secretária / assessor corrigir:
                      </label>
                      <textarea
                        rows={2}
                        value={observacaoDevolucao}
                        onChange={e => setObservacaoDevolucao(e.target.value)}
                        placeholder="Ex.: Ajustar o prazo para 15 dias úteis e incluir referência ao processo administrativo."
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 text-slate-800 dark:text-slate-100"
                        autoFocus
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReturningDocKey(null);
                            setObservacaoDevolucao('');
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={!observacaoDevolucao.trim()}
                          onClick={() => handleConfirmarDevolucao(doc)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white cursor-pointer"
                        >
                          Confirmar Devolução
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Botões de Ação */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedDocKey(isExpanded ? null : key)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                      >
                        {isExpanded ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{isExpanded ? 'Ocultar texto' : 'Ler minuta'}</span>
                      </button>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onAbrirNoRedator(doc);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 flex items-center gap-1 cursor-pointer"
                        >
                          <FilePen className="w-3.5 h-3.5" />
                          <span>
                            {doc.statusFluxo === 'DEVOLVIDO'
                              ? 'Corrigir e Reenviar'
                              : isMinuta
                              ? 'Abrir / Ajustar no Redator'
                              : 'Editar (Auditoria)'}
                          </span>
                        </button>
                      )}

                      {!isMinuta && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onVisualizarTimbrado(doc);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Timbrado / Imprimir</span>
                        </button>
                      )}

                      {isMinuta && (isAdmin || isUsuarioElaboradorDocumento(currentUser, doc)) && (
                        <button
                          type="button"
                          onClick={() => onExcluirMinuta(doc)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 cursor-pointer"
                          title="Cancelar e descartar esta minuta (nenhum número oficial foi consumido)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Descartar Minuta</span>
                        </button>
                      )}
                    </div>

                    {canApprove && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReturningDocKey(isReturning ? null : key);
                            setObservacaoDevolucao('');
                          }}
                          className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Devolver p/ Ajuste</span>
                        </button>
                        <button
                          type="button"
                          disabled={isProcessingApproval || approvingKey === key}
                          onClick={() => handleConfirmarAprovacao(doc, key)}
                          className="px-3.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {approvingKey === key ? 'Aprovando e Numerando...' : 'Aprovar e Numerar Oficialmente'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
