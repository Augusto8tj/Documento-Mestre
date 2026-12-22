import React, { useMemo, useState } from 'react';
import {
  FilePen,
  FileCheck2,
  ListOrdered,
  BookOpen,
  Upload,
  ShieldCheck,
  HelpCircle,
  ArrowRight,
  Building2,
  RotateCcw,
  Trash2,
  Files,
  Send,
  Key,
  AlertCircle,
  Scale,
  Star,
  Sparkles,
  Briefcase,
  UserCheck,
  Gavel,
  ArrowLeftRight,
  ScanEye,
} from 'lucide-react';
import { RegistroNumeracao, UsuarioSistema, isUsuarioCriadorDocumento } from '../mockData';
import type { RedatorTipoDocumento } from '../documentTypes';
import {
  DossieProcesso,
  RadarPrazoDossieItem,
  TIPO_PROCESSO_META,
} from '../utils/dossiesProcessos';
import type { ModoTriagemEntrada } from './TriagemAutosPanel';
import type { PastaChefiaTab } from './PastaChefiaModal';
import { AjudaAssistenteIA } from './AjudaAssistenteIA';

export interface SavedRedatorDraftSummary {
  tipo: string;
  assunto: string;
  destinatario: string;
  savedAt?: string;
}

interface CentralInicioViewProps {
  currentUser: UsuarioSistema;
  activeSecretaria: string;
  activeSecretariaSigla: string;
  canSwitchSecretaria: boolean;
  listaSecretariasDoUsuario: string[];
  onChangeSecretaria: (novaPasta: string) => void;
  totalModelos: number;
  totalDespachosModelos: number;
  totalFavoritos: number;
  categoriaComissoes: string | null;
  totalComissoesModelos: number;
  numeracoesFiltradas: RegistroNumeracao[];
  totalAdminPendencias: number;
  totalUsuarios: number;
  savedDraft: SavedRedatorDraftSummary | null;
  skipHomeHub: boolean;
  onToggleSkipHomeHub: (skip: boolean) => void;
  onContinuarRascunho: () => void;
  onDescartarRascunho: () => void;
  onAbrirRedator: (tipoInicial?: RedatorTipoDocumento) => void;
  onAbrirLivro: () => void;
  onIrParaModelos: (opts?: { tipo?: string; categoria?: string | null }) => void;
  onAbrirImportacao: () => void;
  onAbrirAdmin: () => void;
  onAbrirGuia: () => void;
  onAbrirLerResponder: () => void;
  onAbrirPerfilSenha: () => void;
  onResponderDocumento: (doc: RegistroNumeracao) => void;
  onUsarDocumentoComoBase: (doc: RegistroNumeracao) => void;
  onEditarDocumentoSalvo?: (doc: RegistroNumeracao) => void;
  totalMinutasAguardandoChefia?: number;
  totalMinutasDevolvidas?: number;
  totalDelegadosEnviados?: number;
  onAbrirPastaChefia?: (tab?: PastaChefiaTab) => void;
  totalDossiesAtivos?: number;
  totalDossiesAlertaPrazo?: number;
  dossiesRadarAlertas?: RadarPrazoDossieItem[];
  onAbrirDossies?: () => void;
  onAbrirDossieEspecifico?: (dossieId: string) => void;
  onGerarProrrogacaoDossie?: (dossie: DossieProcesso) => void;
  onAbrirTriagemAutos?: (modo?: ModoTriagemEntrada) => void;
  totalIntegracaoRecebidos?: number;
  onAbrirIntegracoes?: () => void;
  homeViewMode?: 'completo' | 'simples';
  onChangeHomeViewMode?: (mode: 'completo' | 'simples') => void;
  onAbrirBuscaRapida?: () => void;
  formatDataHoraExibicao: (val: string, withTime?: boolean) => string;
}

function getSaudacaoPeriodo(): string {
  const hora = new Date().getHours();
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
}

function isRegistroNoMesAtual(dataHora: string): boolean {
  if (!dataHora) return false;
  const now = new Date();
  const mesAtual = now.getMonth();
  const anoAtual = now.getFullYear();

  const isoDate = new Date(dataHora);
  if (!Number.isNaN(isoDate.getTime())) {
    return isoDate.getMonth() === mesAtual && isoDate.getFullYear() === anoAtual;
  }

  const brMatch = String(dataHora).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    const mes = parseInt(brMatch[2], 10) - 1;
    const ano = parseInt(brMatch[3], 10);
    return mes === mesAtual && ano === anoAtual;
  }
  return false;
}

export const CentralInicioView: React.FC<CentralInicioViewProps> = ({
  currentUser,
  activeSecretaria,
  activeSecretariaSigla,
  canSwitchSecretaria,
  listaSecretariasDoUsuario,
  onChangeSecretaria,
  totalModelos,
  totalDespachosModelos,
  totalFavoritos,
  categoriaComissoes,
  totalComissoesModelos,
  numeracoesFiltradas,
  totalAdminPendencias,
  totalUsuarios,
  savedDraft,
  skipHomeHub,
  onToggleSkipHomeHub,
  onContinuarRascunho,
  onDescartarRascunho,
  onAbrirRedator,
  onAbrirLivro,
  onIrParaModelos,
  onAbrirImportacao,
  onAbrirAdmin,
  onAbrirGuia,
  onAbrirLerResponder,
  onAbrirPerfilSenha,
  onResponderDocumento,
  onUsarDocumentoComoBase,
  onEditarDocumentoSalvo,
  totalMinutasAguardandoChefia = 0,
  totalMinutasDevolvidas = 0,
  totalDelegadosEnviados = 0,
  onAbrirPastaChefia,
  totalDossiesAtivos = 0,
  totalDossiesAlertaPrazo = 0,
  dossiesRadarAlertas = [],
  onAbrirDossies,
  onAbrirDossieEspecifico,
  onGerarProrrogacaoDossie,
  onAbrirTriagemAutos,
  totalIntegracaoRecebidos = 0,
  onAbrirIntegracoes,
  homeViewMode: controlledHomeViewMode,
  onChangeHomeViewMode,
  onAbrirBuscaRapida,
  formatDataHoraExibicao,
}) => {
  const isAdmin = currentUser.nivel === 'ADMIN';
  const saudacao = getSaudacaoPeriodo();
  const primeiroNome = (currentUser.nome || 'Servidor').trim().split(/\s+/)[0];

  const [internalHomeMode, setInternalHomeMode] = useState<'completo' | 'simples'>(() => {
    try {
      const saved = localStorage.getItem('pmrc_home_view_mode_v1');
      if (saved === 'simples' || saved === 'completo') return saved;
    } catch {}
    return 'completo';
  });

  const homeMode = controlledHomeViewMode ?? internalHomeMode;
  const setHomeMode = (next: 'completo' | 'simples') => {
    setInternalHomeMode(next);
    try {
      localStorage.setItem('pmrc_home_view_mode_v1', next);
    } catch {}
    onChangeHomeViewMode?.(next);
  };
  const isSimpleMode = homeMode === 'simples';

  const emitidosNoMes = useMemo(
    () => numeracoesFiltradas.filter(n => isRegistroNoMesAtual(n.dataHora)).length,
    [numeracoesFiltradas]
  );

  const atosRecentes = useMemo(
    () => numeracoesFiltradas.slice(0, 3),
    [numeracoesFiltradas]
  );

  return (
    <div className="flex-1 overflow-y-auto sgep-themed-page">
      <div className="max-w-[1440px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-8 pb-24 md:pb-8 space-y-5 sm:space-y-6">
        {/* Faixa 1: Boas-vindas, Contexto Institucional e Resumo Real (Acompanha a Paleta Ativa) */}
        <section className="sgep-themed-hero text-white border rounded-2xl shadow-md p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
            <div className="space-y-2 min-w-0">
              <p className="text-xs font-semibold text-white/75">
                Central de Início · Docs PMRC — Gerador de Documentos
              </p>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white text-balance">
                {saudacao}, {primeiroNome}. O que você deseja fazer agora?
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/80">
                <span className="font-semibold text-white">
                  {currentUser.nome}
                </span>
                {currentUser.cargo && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{currentUser.cargo}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">Mat. {currentUser.matricula}</span>
                {currentUser.departamento && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{currentUser.departamento}</span>
                  </>
                )}
              </div>
            </div>

            {/* Seletor / Confirmação de Secretaria Ativa */}
            <div className="lg:w-80 shrink-0 space-y-1.5">
              <label
                htmlFor="hub-secretaria-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-white/85"
              >
                <Building2 className="w-3.5 h-3.5 text-white/85" />
                <span>Secretaria ativa para emissão</span>
              </label>
              {canSwitchSecretaria ? (
                <select
                  id="hub-secretaria-select"
                  value={activeSecretaria}
                  onChange={e => onChangeSecretaria(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white/15 hover:bg-white/20 border border-white/25 rounded-lg text-xs font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 cursor-pointer"
                >
                  {isAdmin && (
                    <option value="TODAS" className="bg-slate-900 text-white">Todas as Secretarias (Auditoria Geral)</option>
                  )}
                  {listaSecretariasDoUsuario.map(sec => (
                    <option key={sec} value={sec} className="bg-slate-900 text-white">
                      {sec}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="px-3 py-2.5 bg-white/15 border border-white/25 rounded-lg text-xs font-semibold text-white truncate">
                  {activeSecretaria}
                </div>
              )}
            </div>
          </div>

          {/* Resumo numérico limpo integrado ao banner temático */}
          <div className="mt-5 pt-5 border-t border-white/20 grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-0 sm:divide-x sm:divide-white/20">
            <div className="sm:pr-5">
              <p className="text-xs text-white/75">
                Livro ({activeSecretaria === 'TODAS' ? 'Geral' : activeSecretariaSigla})
              </p>
              <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
                {numeracoesFiltradas.length}
              </p>
            </div>
            <div className="sm:px-5">
              <p className="text-xs text-white/75">Emitidos neste mês</p>
              <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
                {emitidosNoMes}
              </p>
            </div>
            <div className="sm:px-5">
              <p className="text-xs text-white/75">Modelos disponíveis</p>
              <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
                {totalModelos}
              </p>
            </div>
            <div className="sm:pl-5">
              <p className="text-xs text-white/75">Seus favoritos</p>
              <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
                {totalFavoritos}
              </p>
            </div>
          </div>

          {/* Bloco de Respostas da IA para Dúvidas do Sistema */}
          <AjudaAssistenteIA
            variant="hero"
            userRole={currentUser.nivel}
            activeSecretaria={activeSecretaria}
            userName={currentUser.nome}
            onAbrirGuiaCompleto={onAbrirGuia}
          />
        </section>

        {/* Faixa Condicional: Radar de Prazos Disciplinares, Pasta da Chefia, Rascunho e Pendências */}
        {(dossiesRadarAlertas.length > 0 || savedDraft || (isAdmin && totalAdminPendencias > 0) || totalMinutasAguardandoChefia > 0 || totalMinutasDevolvidas > 0) && (
          <section className="space-y-3" aria-label="Avisos prioritários">
            {dossiesRadarAlertas.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Scale className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        Radar de Prazos &amp; Rito ({dossiesRadarAlertas.length}{' '}
                        {dossiesRadarAlertas.length === 1 ? 'processo exige atenção' : 'processos exigem atenção'})
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Monitoramento 100% local de prazos disciplinares, vencimentos próximos e pendências críticas de triagem.
                      </p>
                    </div>
                  </div>
                  {onAbrirDossies && (
                    <button
                      type="button"
                      onClick={onAbrirDossies}
                      className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                    >
                      Ver todos os dossiês
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {dossiesRadarAlertas.slice(0, 3).map((item) => (
                    <div
                      key={item.dossie.id}
                      className="px-3.5 py-2.5 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {TIPO_PROCESSO_META[item.dossie.tipo].sigla} · {item.dossie.titulo}
                        </p>
                        <p className="text-[11px] tabular-nums mt-0.5">
                          <span
                            className={
                              item.severidade === 'CRITICO'
                                ? 'font-semibold text-rose-700 dark:text-rose-300'
                                : 'font-semibold text-amber-700 dark:text-amber-300'
                            }
                          >
                            {item.motivoPrincipal}
                          </span>
                          {item.dossie.numeroProcesso && (
                            <span className="text-slate-500 dark:text-slate-400">
                              {' · '}
                              {item.dossie.numeroProcesso}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.podeProrrogar && onGerarProrrogacaoDossie && (
                          <button
                            type="button"
                            onClick={() => onGerarProrrogacaoDossie(item.dossie)}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Pedir Prorrogação (MOD-104)
                          </button>
                        )}
                        {onAbrirDossieEspecifico && (
                          <button
                            type="button"
                            onClick={() => onAbrirDossieEspecifico(item.dossie.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Abrir Dossiê
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {totalMinutasAguardandoChefia > 0 && onAbrirPastaChefia && (
              <div className="bg-amber-50/90 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700 rounded-xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <UserCheck className="w-5 h-5 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                      <span className="tabular-nums">{totalMinutasAguardandoChefia}</span>{' '}
                      {totalMinutasAguardandoChefia === 1
                        ? 'minuta preparada por assessoria aguardando conferência e assinatura'
                        : 'minutas preparadas por assessoria aguardando conferência e assinatura'}
                    </p>
                    <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                      Revise, ajuste se desejar, devolva com observação ou aprove para gerar o número oficial sem desperdício de sequência.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onAbrirPastaChefia('conferencia')}
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Abrir Pasta da Chefia</span>
                </button>
              </div>
            )}

            {totalMinutasDevolvidas > 0 && onAbrirPastaChefia && (
              <div className="bg-rose-50/90 dark:bg-rose-950/35 border border-rose-300 dark:border-rose-800 rounded-xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <RotateCcw className="w-5 h-5 text-rose-700 dark:text-rose-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-rose-950 dark:text-rose-100">
                      <span className="tabular-nums">{totalMinutasDevolvidas}</span>{' '}
                      {totalMinutasDevolvidas === 1
                        ? 'minuta devolvida pela chefia para ajuste'
                        : 'minutas devolvidas pela chefia para ajuste'}
                    </p>
                    <p className="text-xs text-rose-800 dark:text-rose-300 mt-0.5">
                      Consulte o recado deixado pela autoridade, faça a correção no Redator Oficial e reenvie para conferência.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onAbrirPastaChefia('devolvidos')}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ver observações e corrigir
                </button>
              </div>
            )}

            {savedDraft && (
              <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 rounded-xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <RotateCcw className="w-4 h-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                      Você tem um rascunho não finalizado no Redator
                    </p>
                    <p className="text-xs text-amber-800 dark:text-amber-300 truncate mt-0.5">
                      <span>{savedDraft.tipo || 'Documento'}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{savedDraft.assunto || 'Sem assunto definido'}</span>
                      {savedDraft.savedAt && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="tabular-nums">Salvo às {savedDraft.savedAt}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onContinuarRascunho}
                    className="px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                  >
                    Continuar rascunho
                  </button>
                  <button
                    type="button"
                    onClick={onDescartarRascunho}
                    className="px-3 py-2 rounded-lg text-xs font-medium text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1"
                    title="Descartar rascunho salvo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Descartar</span>
                  </button>
                </div>
              </div>
            )}

            {isAdmin && totalAdminPendencias > 0 && (
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 rounded-xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <AlertCircle className="w-4 h-4 text-indigo-700 dark:text-indigo-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-indigo-950 dark:text-indigo-100">
                      <span className="tabular-nums">{totalAdminPendencias}</span>{' '}
                      {totalAdminPendencias === 1
                        ? 'solicitação de servidor aguardando autorização'
                        : 'solicitações de servidores aguardando autorização'}
                    </p>
                    <p className="text-xs text-indigo-800 dark:text-indigo-300 mt-0.5">
                      Novos cadastros de primeiro acesso ou pedidos de redefinição de senha pendentes na fila administrativa.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onAbrirAdmin}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  Analisar autorizações
                </button>
              </div>
            )}
          </section>
        )}

        {/* Faixa Principal: 2 Pontos de Entrada em Destaque (Redigir + Central Inteligente) */}
        <section aria-label="Ações principais" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Entrada 1: Redigir Documento Oficial */}
          <article className="sgep-themed-surface border rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl sgep-accent-soft border flex items-center justify-center shrink-0">
                  <FilePen className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold sgep-accent-text">
                  Timbrado A4 · Modo SEI-RJ · Word &amp; PDF
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Redigir Documento Oficial
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Crie Memorandos, Ofícios, Despachos, Portarias ou Circulares com numeração sequencial automática e envio seguro à Pasta da Chefia.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onAbrirRedator('MEMORANDO')}
                className="sgep-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer"
              >
                <span>Novo documento</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => onAbrirRedator('OFICIO')}
                  className="font-semibold sgep-accent-text hover:underline cursor-pointer"
                >
                  Ofício
                </button>
                <button
                  type="button"
                  onClick={() => onAbrirRedator('DESPACHO')}
                  className="font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  Despacho
                </button>
                <button
                  type="button"
                  onClick={() => onAbrirRedator('PORTARIA')}
                  className="font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  Portaria
                </button>
              </div>
            </div>
          </article>

          {/* Entrada 2: Central Inteligente — Ler, Triar & Encaminhar */}
          <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <ScanEye className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  OCR 100% local · Escudo LGPD · Automático
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Central Inteligente — Ler, Triar &amp; Encaminhar
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Envie PDFs, fotos/prints (Ctrl+V), Word/ODT ou cole um texto. Detecta o tipo do expediente, cruza com <b>Processos &amp; Dossiês</b> e aponta o próximo passo.
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              {onAbrirTriagemAutos && (
                <button
                  id="btn-triagem-autos-inicio"
                  data-tip="triagemautos"
                  type="button"
                  onClick={() => onAbrirTriagemAutos('AUTO')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Abrir Central Inteligente</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                id="btn-ler-responder-inicio"
                data-tip="lerresponder"
                type="button"
                onClick={onAbrirLerResponder}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                title="Abrir fluxo direto para revisão visual LGPD (tarja/mosaico) de documento único"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Editor Visual LGPD</span>
              </button>
            </div>
          </article>
        </section>

        {/* Faixa 2: Grade Uniforme de Módulos + Alternância Modo Simples vs. Completo */}
        <section aria-labelledby="heading-acesso-rapido" className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3
                id="heading-acesso-rapido"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Módulos do sistema
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isSimpleMode
                  ? 'Exibindo apenas os módulos essenciais do dia a dia.'
                  : 'Exibindo todos os módulos institucionais.'}
                {onAbrirBuscaRapida && (
                  <>
                    {' '}
                    <button
                      type="button"
                      onClick={onAbrirBuscaRapida}
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                    >
                      Pressione Ctrl+K para ações rápidas
                    </button>
                  </>
                )}
              </p>
            </div>
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 self-start sm:self-auto"
              role="group"
              aria-label="Densidade da Central de Início"
            >
              <button
                type="button"
                onClick={() => setHomeMode('simples')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  isSimpleMode
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Modo Simples
              </button>
              <button
                type="button"
                onClick={() => setHomeMode('completo')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  !isSimpleMode
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Modo Completo
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {/* Livro de Numeração */}
            <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <ListOrdered className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {numeracoesFiltradas.length} registros · {emitidosNoMes} no mês
                  </span>
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Livro de Numeração
                </h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Consulte, edite, responda ou reaproveite documentos oficiais emitidos pela secretaria.
                </p>
              </div>
              <button
                type="button"
                onClick={onAbrirLivro}
                className="self-start inline-flex items-center gap-1 text-xs font-semibold sgep-accent-text hover:underline cursor-pointer"
              >
                <span>Abrir Livro</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </article>

            {/* Banco de Modelos */}
            <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {totalModelos} minutas · {totalFavoritos} fav.
                  </span>
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Banco de Modelos
                </h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Minutas padronizadas por tema, pareceres, checklists e atos de Comissões PAD/CAC.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => onIrParaModelos({ tipo: 'TODOS', categoria: null })}
                  className="inline-flex items-center gap-1 font-semibold sgep-accent-text hover:underline cursor-pointer"
                >
                  <span>Explorar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onIrParaModelos({ tipo: 'FAVORITOS', categoria: null })}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  <Star className="w-3 h-3 text-amber-500" />
                  <span>Favoritos</span>
                </button>
                {!isSimpleMode && categoriaComissoes && (
                  <button
                    type="button"
                    onClick={() => onIrParaModelos({ tipo: 'TODOS', categoria: categoriaComissoes })}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                    title={`${totalComissoesModelos} modelos de Comissões`}
                  >
                    <Scale className="w-3 h-3" />
                    <span>PAD/CAC</span>
                  </button>
                )}
              </div>
            </article>

            {/* Pasta da Chefia */}
            {onAbrirPastaChefia && (
              <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Briefcase className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {totalMinutasAguardandoChefia > 0
                        ? `${totalMinutasAguardandoChefia} p/ conferir`
                        : `${totalDelegadosEnviados} enviada(s)`}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Pasta da Chefia &amp; Assessoria
                  </h4>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Envie minutas para revisão da autoridade ou aprove documentos sem queimar numeração.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAbrirPastaChefia(totalMinutasAguardandoChefia > 0 ? 'conferencia' : 'enviados')}
                  className="self-start inline-flex items-center gap-1 text-xs font-semibold sgep-accent-text hover:underline cursor-pointer"
                >
                  <span>Abrir Pasta da Chefia</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </article>
            )}

            {/* Processos & Dossiês (Modo Completo ou se houver alerta de prazo!) */}
            {onAbrirDossies && (!isSimpleMode || totalDossiesAlertaPrazo > 0) && (
              <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Gavel className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {totalDossiesAtivos} ativo(s)
                      {totalDossiesAlertaPrazo > 0 && (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {' · '}
                          {totalDossiesAlertaPrazo} em alerta
                        </span>
                      )}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Processos &amp; Dossiês (Sindicância / PAD)
                  </h4>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Trilha guiada em 4 fases (22 modelos), prazos, prevenção de nulidades e exportação completa.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAbrirDossies}
                  className="self-start inline-flex items-center gap-1 text-xs font-semibold sgep-accent-text hover:underline cursor-pointer"
                >
                  <span>Abrir Processos &amp; Dossiês</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </article>
            )}

            {/* Central de Integrações SGEP & SGRH (Modo Completo) */}
            {onAbrirIntegracoes && !isSimpleMode && (
              <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <ArrowLeftRight className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      PMRC-BRIDGE v1
                      {totalIntegracaoRecebidos > 0 ? ` · ${totalIntegracaoRecebidos} na caixa` : ''}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Integrações SGEP &amp; SGRH
                  </h4>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Recepcione PDFs do SGEP e SGRH, catalogue com SHA-256 ou recrie no Redator Oficial.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAbrirIntegracoes}
                  data-tip="integracoes"
                  className="self-start inline-flex items-center gap-1 text-xs font-semibold sgep-accent-text hover:underline cursor-pointer"
                >
                  <span>Abrir Integrações</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </article>
            )}

            {/* Importar & OCR (Modo Completo) */}
            {!isSimpleMode && (
              <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      PDF · ODT · DOCX · CSV
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Importar &amp; Catalogar (OCR)
                  </h4>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Importe arquivos antigos ou em lote com preservação de assinatura digital SHA-256.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAbrirImportacao}
                  className="self-start inline-flex items-center gap-1 text-xs font-semibold sgep-accent-text hover:underline cursor-pointer"
                >
                  <span>Importar arquivos</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </article>
            )}

            {/* Gestão Administrativa (ADMIN) ou Guia & Manual A4 (Servidor) */}
            {isAdmin ? (
              <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {totalUsuarios} servidores
                      {totalAdminPendencias > 0 ? ` · ${totalAdminPendencias} pendente(s)` : ''}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Gestão Administrativa &amp; Guia
                  </h4>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Aprove cadastros, configure vínculos de chefia, Marco Zero e acesse o Manual A4 de treinamento.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={onAbrirAdmin}
                    className="inline-flex items-center gap-1 font-semibold sgep-accent-text hover:underline cursor-pointer"
                  >
                    <span>Abrir Gestão</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onAbrirGuia}
                    className="font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    Manual (A4)
                  </button>
                </div>
              </article>
            ) : (
              <article className="sgep-themed-surface border rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <HelpCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Curso &amp; Passo a passo
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Guia &amp; Manual Oficial (A4)
                  </h4>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Manual completo imprimível para capacitação, FAQ e suporte institucional (DRH · Ramal 407).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAbrirGuia}
                  className="self-start inline-flex items-center gap-1 text-xs font-semibold sgep-accent-text hover:underline cursor-pointer"
                >
                  <span>Abrir Guia e Manual A4</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </article>
            )}
          </div>
        </section>

        {/* Faixa 3: Atos Recentes da Secretaria */}
        <section
          aria-labelledby="heading-atos-recentes"
          className="sgep-themed-surface border rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 sgep-themed-subtle border-b flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                id="heading-atos-recentes"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Atos recentes no seu escopo
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Responda ou reaproveite um documento recente como base em 1 clique
              </p>
            </div>
            <button
              type="button"
              onClick={onAbrirLivro}
              className="text-xs font-semibold sgep-accent-text hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver livro completo
            </button>
          </div>

          {atosRecentes.length === 0 ? (
            <div className="px-5 py-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Ainda não há atos registrados no Livro para o escopo atual.
              </p>
              <button
                type="button"
                onClick={() => onAbrirRedator('MEMORANDO')}
                className="sgep-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Emitir primeiro documento</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {atosRecentes.map((doc, idx) => (
                <div
                  key={`${doc.numero}-${idx}`}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {doc.tipoDocumento} {doc.numero}
                      </span>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDataHoraExibicao(doc.dataHora, false)}
                      </span>
                      {doc.destinatario && (
                        <>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="text-slate-600 dark:text-slate-400 truncate max-w-[260px]">
                            Dest.: {doc.destinatario}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                      {doc.assunto || 'Sem assunto registrado'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                    {onEditarDocumentoSalvo && isUsuarioCriadorDocumento(currentUser, doc) && (
                      <button
                        type="button"
                        onClick={() => onEditarDocumentoSalvo(doc)}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                        title="Editar este documento salvo mantendo o número oficial (alteração registrada na Auditoria)"
                      >
                        <FilePen className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onUsarDocumentoComoBase(doc)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                      title="Copiar tipo, destinatário e assunto para um novo documento com nova numeração"
                    >
                      <Files className="w-3.5 h-3.5" />
                      <span>Usar como base</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onResponderDocumento(doc)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 rounded-lg sgep-accent-soft border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      title="Responder este documento no Redator com referência automática"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Responder</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Faixa 4: Preferência de Abertura e Links Utilitários */}
        <footer className="pt-2 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={skipHomeHub}
              onChange={e => onToggleSkipHomeHub(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-600 cursor-pointer"
            />
            <span>Abrir direto no Banco de Modelos nos próximos acessos</span>
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onAbrirGuia}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-200 hover:underline cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Guia de Orientações</span>
            </button>
            <button
              type="button"
              onClick={onAbrirPerfilSenha}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-200 hover:underline cursor-pointer"
            >
              <Key className="w-3.5 h-3.5" />
              <span>Perfil e senha</span>
            </button>
            <span className="hidden md:inline text-slate-400 dark:text-slate-500">
              Suporte: Ramal 407 · DRH/SMA
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
};
