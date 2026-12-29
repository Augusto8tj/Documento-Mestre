import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  Lock,
  MapPin,
  Maximize2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import {
  AUDITORIA_CATEGORIA_LABELS,
  AUDITORIA_SECAO_LABELS,
  AUDITORIA_SEVERIDADE_LABELS,
  type ApontamentoAuditoria,
  type AuditoriaProfundidade,
  type AuditoriaSeveridade,
  type DocumentoAuditoriaResultado,
} from '../utils/documentAudit';

interface RedatorConferenciaIAPanelProps {
  resultado: DocumentoAuditoriaResultado | null;
  isAuditing: boolean;
  auditElapsedSec?: number;
  profundidade: AuditoriaProfundidade;
  isResultStale?: boolean;
  errorMsg: string;
  activeAuditId: string | null;
  showBalloonsInPreview: boolean;
  canApplyItem: (item: ApontamentoAuditoria) => boolean;
  onChangeProfundidade: (profundidade: AuditoriaProfundidade) => void;
  onExecutarAuditoria: (somenteLocal: boolean, opts?: { forcarNova?: boolean; profundidadeOverride?: AuditoriaProfundidade }) => void;
  onCancelarAuditoria: () => void;
  onToggleBalloonsInPreview: (show: boolean) => void;
  onSelecionarApontamento: (item: ApontamentoAuditoria) => void;
  onAplicarApontamento: (item: ApontamentoAuditoria) => void;
  onAplicarTodasCorrecoes: () => void;
  onIgnorarApontamento: (id: string) => void;
  onIrAoCampo: (item: ApontamentoAuditoria) => void;
  onLimparAuditoria: () => void;
  onAbrirTelaCheiaComBaloes?: () => void;
}

type FiltroSev = 'TODOS' | AuditoriaSeveridade | 'RESOLVIDOS';

export const RedatorConferenciaIAPanel: React.FC<RedatorConferenciaIAPanelProps> = ({
  resultado,
  isAuditing,
  auditElapsedSec = 0,
  profundidade,
  isResultStale = false,
  errorMsg,
  activeAuditId,
  showBalloonsInPreview,
  canApplyItem,
  onChangeProfundidade,
  onExecutarAuditoria,
  onCancelarAuditoria,
  onToggleBalloonsInPreview,
  onSelecionarApontamento,
  onAplicarApontamento,
  onAplicarTodasCorrecoes,
  onIgnorarApontamento,
  onIrAoCampo,
  onLimparAuditoria,
  onAbrirTelaCheiaComBaloes,
}) => {
  const [filtroSev, setFiltroSev] = useState<FiltroSev>('TODOS');

  const stats = useMemo(() => {
    const lista = resultado?.apontamentos || [];
    const ativos = lista.filter(a => !a.resolvido && !a.ignorado);
    const erros = ativos.filter(a => a.severidade === 'erro').length;
    const atencoes = ativos.filter(a => a.severidade === 'atencao').length;
    const sugestoes = ativos.filter(a => a.severidade === 'sugestao').length;
    const resolvidos = lista.filter(a => a.resolvido).length;
    const aplicaveis = ativos.filter(a => canApplyItem(a)).length;
    return {
      totalAtivos: ativos.length,
      erros,
      atencoes,
      sugestoes,
      resolvidos,
      aplicaveis,
    };
  }, [resultado, canApplyItem]);

  const numeracaoMap = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    (resultado?.apontamentos || []).forEach(a => {
      if (!a.resolvido && !a.ignorado) {
        n += 1;
        map.set(a.id, n);
      }
    });
    return map;
  }, [resultado]);

  const filtrados = useMemo(() => {
    const lista = resultado?.apontamentos || [];
    if (filtroSev === 'RESOLVIDOS') {
      return lista.filter(a => a.resolvido || a.ignorado);
    }
    const ativos = lista.filter(a => !a.resolvido && !a.ignorado);
    if (filtroSev === 'TODOS') return ativos;
    return ativos.filter(a => a.severidade === filtroSev);
  }, [resultado, filtroSev]);

  const formatLatency = (ms?: number) => {
    if (!ms || ms <= 0) return '';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1).replace('.', ',')}s`;
  };

  return (
    <div className="space-y-4">
      {/* Barra de Ação Principal */}
      <div className="flex flex-col gap-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-3 sm:p-3.5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <span className="w-7 h-7 rounded-lg bg-slate-900/5 dark:bg-sky-500/15 text-slate-700 dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                Revisão editorial completa antes da emissão
              </p>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5">
                Entrega instantânea das regras locais (MRPR/LGPD) + análise contextual da IA com balões exatos na folha A4.
              </p>
            </div>
          </div>

          {/* Seletor de Profundidade: Rápida vs Aprofundada */}
          <div
            className="inline-flex items-center self-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 rounded-lg text-[11px] font-medium shrink-0"
            role="group"
            aria-label="Profundidade da auditoria de IA"
          >
            <button
              type="button"
              disabled={isAuditing}
              onClick={() => onChangeProfundidade('rapida')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60 ${
                profundidade === 'rapida'
                  ? 'bg-slate-900 dark:bg-sky-600 text-white font-semibold shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
              title="Análise cirúrgica e veloz (~5–12s): erros reais de ortografia, clareza e coerência"
            >
              <Zap className="w-3 h-3 shrink-0" />
              <span>Rápida</span>
            </button>
            <button
              type="button"
              disabled={isAuditing}
              onClick={() => onChangeProfundidade('aprofundada')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60 ${
                profundidade === 'aprofundada'
                  ? 'bg-slate-900 dark:bg-sky-600 text-white font-semibold shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
              title="Análise rigorosa (~15–30s): mérito administrativo, coesão, prazos e refinamento MRPR"
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Aprofundada</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2">
          {isAuditing ? (
            <button
              type="button"
              onClick={onCancelarAuditoria}
              className="col-span-2 sm:flex-1 sm:min-w-[195px] px-3.5 py-2.5 sm:py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors shadow-2xs tabular-nums"
              title="Interromper imediatamente a chamada de IA mantendo a conferência local"
            >
              <Square className="w-3 h-3 fill-current shrink-0" />
              <span>Cancelar IA ({auditElapsedSec}s)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                onExecutarAuditoria(false, {
                  forcarNova: Boolean(
                    resultado &&
                      !isResultStale &&
                      !resultado.somenteLocal &&
                      resultado.profundidade === profundidade
                  ),
                })
              }
              className="col-span-2 sm:flex-1 sm:min-w-[195px] px-3.5 py-2.5 sm:py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors shadow-2xs"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {resultado && !resultado.somenteLocal
                  ? resultado.profundidade !== profundidade
                    ? profundidade === 'aprofundada'
                      ? 'Executar Análise Aprofundada'
                      : 'Executar Análise Rápida'
                    : 'Reauditar com IA'
                  : 'Auditar Documento com IA'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={isAuditing}
            onClick={() => onExecutarAuditoria(true)}
            className={`${
              onAbrirTelaCheiaComBaloes ? 'col-span-1' : 'col-span-2'
            } sm:flex-none px-3 py-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50`}
            title="Verifica estrutura, redação oficial, campos, fecho e assinatura 100% no navegador em milissegundos"
          >
            <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>100% Local</span>
          </button>

          {onAbrirTelaCheiaComBaloes && (
            <button
              type="button"
              onClick={onAbrirTelaCheiaComBaloes}
              className="col-span-1 sm:flex-none px-3 py-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              title="Abrir Visualização de Impressão Oficial em destaque sobre fundo escuro com balões flutuantes apontando dentro da folha A4"
            >
              <Maximize2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="sm:hidden">Tela cheia</span>
              <span className="hidden sm:inline">Tela cheia com balões</span>
            </button>
          )}
        </div>
      </div>

      {/* Progresso em Tempo Real (Etapa 2 em paralelo, sem esconder os resultados locais da Etapa 1) */}
      {isAuditing && (
        <div
          className="px-3 py-2.5 rounded-xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/80 text-xs text-sky-900 dark:text-sky-100 flex flex-wrap items-center justify-between gap-2"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="font-medium">
              Conferência local concluída · IA analisando contexto ({profundidade === 'aprofundada' ? 'Aprofundada' : 'Rápida'})…
            </span>
          </div>
          <span className="text-[11px] font-mono font-semibold text-sky-700 dark:text-sky-300 tabular-nums shrink-0">
            {auditElapsedSec}s
          </span>
        </div>
      )}

      {/* Aviso de documento alterado após a conferência */}
      {isResultStale && !isAuditing && (
        <div className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <span>O documento foi modificado após esta conferência. Reaudite para atualizar os balões.</span>
          <button
            type="button"
            onClick={() => onExecutarAuditoria(false)}
            className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white font-semibold cursor-pointer whitespace-nowrap"
          >
            Atualizar agora
          </button>
        </div>
      )}

      {/* Erro amigável */}
      {errorMsg && (
        <div className="px-3 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Estado Inicial (antes da 1ª auditoria) */}
      {!isAuditing && !resultado && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-slate-600 dark:text-slate-400">
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-200">Ortografia e Redação Oficial</p>
            <p className="mt-0.5 leading-relaxed">
              Crase, concordância, pontuação, vícios de linguagem e clareza administrativa.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-200">Estrutura, Cabeçalho e Assinatura</p>
            <p className="mt-0.5 leading-relaxed">
              Espécie documental, destinatário, assunto, vocativo, fecho, SEI-RJ e signatário.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-200">Balões no Texto + 1 Clique</p>
            <p className="mt-0.5 leading-relaxed">
              Cada apontamento aparece destacado na prévia A4 com correção segura em 1 clique.
            </p>
          </div>
        </div>
      )}

      {/* Resultado da Auditoria (visível já na Etapa 1 local enquanto a IA enriquece!) */}
      {resultado && (
        <div className="space-y-3.5 pt-3 border-t border-slate-200/80 dark:border-slate-800">
          {/* Parecer Executivo */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {resultado.emProgressoIA ? (
                  <>
                    <RefreshCw className="w-4 h-4 text-sky-600 dark:text-sky-400 animate-spin shrink-0" />
                    <span className="text-xs font-bold text-sky-700 dark:text-sky-300">
                      Pré-conferência local pronta · aguardando parecer semântico da IA
                    </span>
                  </>
                ) : stats.totalAtivos === 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      Documento conferido e aprovado para emissão
                    </span>
                  </>
                ) : stats.erros > 0 ? (
                  <>
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      Revisão necessária antes da emissão
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                      Ajustes recomendados para aprimorar o documento
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>{resultado.somenteLocal ? 'Auditoria 100% Local' : resultado.fonte}</span>
                {!resultado.somenteLocal && resultado.profundidade && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {resultado.profundidade === 'aprofundada' ? 'Aprofundada' : 'Rápida'}
                    </span>
                  </>
                )}
                {resultado.failoverUsed && !resultado.somenteLocal && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className="text-amber-700 dark:text-amber-400 font-medium"
                      title="O modelo principal estava indisponível ou lento e o roteador assumiu automaticamente o próximo modelo da fila"
                    >
                      Failover
                    </span>
                  </>
                )}
                {resultado.cacheHit ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-sky-700 dark:text-sky-400 font-medium">Instantâneo</span>
                  </>
                ) : resultado.latencyMs ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatLatency(resultado.latencyMs)}</span>
                  </>
                ) : null}
                {resultado.piiProtegido && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                      <ShieldCheck className="w-3 h-3" />
                      LGPD ativo
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{resultado.auditadoEm}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex-1 min-w-[200px]">
                {resultado.resumoExecutivo}
              </p>
              {!isAuditing &&
                !resultado.emProgressoIA &&
                !resultado.somenteLocal &&
                resultado.profundidade === 'rapida' && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeProfundidade('aprofundada');
                      onExecutarAuditoria(false, { profundidadeOverride: 'aprofundada' });
                    }}
                    className="px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors shrink-0"
                    title="Escalar para análise rigorosa de mérito administrativo, coesão, prazos e refinamento MRPR"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Aprofundar análise</span>
                  </button>
                )}
            </div>

            {resultado.pontosFortes.length > 0 && (
              <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Pontos fortes: </span>
                <span>{resultado.pontosFortes.join(' · ')}</span>
              </div>
            )}
          </div>

          {/* Controles: Filtros + Ver Balões na Prévia + Aplicar Todas */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[11px] font-medium overflow-x-auto max-w-full">
              {(
                [
                  { id: 'TODOS' as FiltroSev, label: `Ativos (${stats.totalAtivos})` },
                  { id: 'erro' as FiltroSev, label: `Erros (${stats.erros})` },
                  { id: 'atencao' as FiltroSev, label: `Atenção (${stats.atencoes})` },
                  { id: 'sugestao' as FiltroSev, label: `Sugestões (${stats.sugestoes})` },
                  ...(stats.resolvidos > 0
                    ? [{ id: 'RESOLVIDOS' as FiltroSev, label: `Resolvidos (${stats.resolvidos})` }]
                    : []),
                ]
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiltroSev(tab.id)}
                  className={`px-2 py-1 rounded-md tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                    filtroSev === tab.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 font-semibold shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleBalloonsInPreview(!showBalloonsInPreview)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                  showBalloonsInPreview
                    ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
                title="Exibir ou ocultar destaques e balões sobre a Prévia A4"
              >
                {showBalloonsInPreview ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>{showBalloonsInPreview ? 'Balões visíveis' : 'Mostrar balões'}</span>
              </button>

              {stats.aplicaveis > 0 && (
                <button
                  type="button"
                  onClick={onAplicarTodasCorrecoes}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors tabular-nums"
                  title="Aplica todas as correções textuais seguras de uma vez (salva backup em Versões e Desfazer Ctrl+Z)"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Aplicar todas ({stats.aplicaveis})</span>
                </button>
              )}

              <button
                type="button"
                onClick={onLimparAuditoria}
                className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                Limpar
              </button>
            </div>
          </div>

          {/* Lista de Apontamentos */}
          {filtrados.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
              {resultado.emProgressoIA
                ? 'Nenhum erro estrutural local encontrado. Finalizando análise semântica da IA...'
                : stats.totalAtivos === 0
                ? 'Nenhuma pendência restante nesta auditoria. Seu documento está pronto para emissão.'
                : 'Nenhum apontamento neste filtro.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
              {filtrados.map(item => {
                const numero = numeracaoMap.get(item.id);
                const isActive = activeAuditId === item.id;
                const podeAplicar = !item.resolvido && !item.ignorado && canApplyItem(item);

                const sevColor =
                  item.severidade === 'erro'
                    ? 'text-rose-700 dark:text-rose-300'
                    : item.severidade === 'atencao'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-sky-700 dark:text-sky-300';

                const numCircle =
                  item.resolvido
                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                    : item.ignorado
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    : item.severidade === 'erro'
                    ? 'bg-rose-600 text-white'
                    : item.severidade === 'atencao'
                    ? 'bg-amber-600 text-white'
                    : 'bg-sky-600 text-white';

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (!item.resolvido && !item.ignorado) {
                        onSelecionarApontamento(item);
                      }
                    }}
                    className={`p-3 transition-colors ${
                      item.resolvido || item.ignorado
                        ? 'bg-slate-50/70 dark:bg-slate-900/40 opacity-75'
                        : isActive
                        ? 'bg-sky-50/70 dark:bg-sky-950/30 cursor-pointer'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span
                          className={`w-5 h-5 rounded-full text-[10px] font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${numCircle}`}
                        >
                          {item.resolvido ? <Check className="w-3 h-3" /> : numero || '–'}
                        </span>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                            {item.severidade === 'erro' ? (
                              <AlertCircle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                            ) : item.severidade === 'atencao' ? (
                              <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                            ) : (
                              <Lightbulb className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                            )}
                            <span className={sevColor}>
                              {AUDITORIA_SEVERIDADE_LABELS[item.severidade]}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {AUDITORIA_SECAO_LABELS[item.secao]}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {AUDITORIA_CATEGORIA_LABELS[item.categoria]}
                            </span>
                            {item.resolvido && (
                              <>
                                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                                <span className="text-emerald-700 dark:text-emerald-400">Resolvido</span>
                              </>
                            )}
                          </div>

                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {item.titulo}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                            {item.explicacao}
                          </p>

                          {(item.trechoOriginal || item.sugestaoCorrecao) && (
                            <div className="text-[11px] flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-0.5">
                              {item.trechoOriginal && (
                                <span className="text-rose-700 dark:text-rose-300 line-through">
                                  “{item.trechoOriginal}”
                                </span>
                              )}
                              {item.sugestaoCorrecao && (
                                <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                                  → “{item.sugestaoCorrecao}”
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {!item.resolvido && !item.ignorado && (
                        <div className="flex flex-wrap sm:flex-col items-end gap-1 shrink-0">
                          {podeAplicar && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAplicarApontamento(item);
                              }}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Check className="w-3 h-3" />
                              <span>Aplicar</span>
                            </button>
                          )}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onIrAoCampo(item);
                              }}
                              className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title="Saltar para o bloco correspondente para editar manualmente"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onIgnorarApontamento(item.id);
                              }}
                              className="px-1.5 py-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-[10px] font-medium cursor-pointer whitespace-nowrap"
                            >
                              Ignorar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
