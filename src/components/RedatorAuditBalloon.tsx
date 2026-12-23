import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  MapPin,
  X,
} from 'lucide-react';
import {
  AUDITORIA_CATEGORIA_LABELS,
  AUDITORIA_SECAO_LABELS,
  AUDITORIA_SEVERIDADE_LABELS,
  type ApontamentoAuditoria,
} from '../utils/documentAudit';

interface RedatorAuditBalloonProps {
  apontamento: ApontamentoAuditoria;
  numero: number;
  totalAtivos: number;
  posicaoAtual: number; // 1-based among active items
  canApply: boolean;
  onAplicar: (item: ApontamentoAuditoria) => void;
  onIgnorar: (id: string) => void;
  onIrAoCampo: (item: ApontamentoAuditoria) => void;
  onAnterior: () => void;
  onProximo: () => void;
  onFechar: () => void;
}

/**
 * Balão interativo de revisão ancorado dentro da Prévia do Documento A4.
 * Aponta exatamente para o erro, falha ou melhoria mapeada pela Etapa 05 — Conferência da IA.
 */
export const RedatorAuditBalloon: React.FC<RedatorAuditBalloonProps> = ({
  apontamento,
  numero,
  totalAtivos,
  posicaoAtual,
  canApply,
  onAplicar,
  onIgnorar,
  onIrAoCampo,
  onAnterior,
  onProximo,
  onFechar,
}) => {
  const sevIcon =
    apontamento.severidade === 'erro' ? (
      <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
    ) : apontamento.severidade === 'atencao' ? (
      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
    ) : (
      <Lightbulb className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
    );

  const sevTextClass =
    apontamento.severidade === 'erro'
      ? 'text-rose-700 dark:text-rose-300'
      : apontamento.severidade === 'atencao'
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-sky-700 dark:text-sky-300';

  const borderClass =
    apontamento.severidade === 'erro'
      ? 'border-rose-300 dark:border-rose-700'
      : apontamento.severidade === 'atencao'
      ? 'border-amber-300 dark:border-amber-700'
      : 'border-sky-300 dark:border-sky-700';

  const numberCircleClass =
    apontamento.severidade === 'erro'
      ? 'bg-rose-600 text-white'
      : apontamento.severidade === 'atencao'
      ? 'bg-amber-600 text-white'
      : 'bg-sky-600 text-white';

  return (
    <div
      role="dialog"
      aria-label={`Apontamento ${numero}: ${apontamento.titulo}`}
      className={`rounded-xl bg-white dark:bg-slate-900 border ${borderClass} shadow-lg p-3 space-y-2.5 text-left font-sans animate-in fade-in zoom-in-95 duration-150`}
    >
      {/* Cabeçalho do Balão */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <span
            className={`w-5 h-5 rounded-full text-[10px] font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${numberCircleClass}`}
          >
            {numero}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
              {sevIcon}
              <span className={sevTextClass}>
                {AUDITORIA_SEVERIDADE_LABELS[apontamento.severidade]}
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-600 dark:text-slate-300">
                {AUDITORIA_SECAO_LABELS[apontamento.secao]}
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                {AUDITORIA_CATEGORIA_LABELS[apontamento.categoria]}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5 leading-snug">
              {apontamento.titulo}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onFechar}
          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          title="Fechar balão"
          aria-label="Fechar balão"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Explicação */}
      <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
        {apontamento.explicacao}
      </p>

      {/* Comparativo Antes -> Depois */}
      {(apontamento.trechoOriginal || apontamento.sugestaoCorrecao) && (
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2 space-y-1 text-[11px]">
          {apontamento.trechoOriginal && (
            <div className="flex items-start gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 shrink-0 w-12">Atual:</span>
              <span className="text-rose-700 dark:text-rose-300 line-through break-words">
                “{apontamento.trechoOriginal}”
              </span>
            </div>
          )}
          {apontamento.sugestaoCorrecao && (
            <div className="flex items-start gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 shrink-0 w-12">Sugestão:</span>
              <span className="text-emerald-700 dark:text-emerald-300 font-semibold break-words">
                “{apontamento.sugestaoCorrecao}”
              </span>
            </div>
          )}
        </div>
      )}

      {/* Rodapé de Ações + Navegação entre Balões */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {canApply && (
            <button
              type="button"
              onClick={() => onAplicar(apontamento)}
              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Check className="w-3 h-3" />
              <span>Aplicar correção</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onIrAoCampo(apontamento)}
            className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
          >
            <MapPin className="w-3 h-3" />
            <span>Ir ao campo</span>
          </button>
          <button
            type="button"
            onClick={() => onIgnorar(apontamento.id)}
            className="px-2 py-1 rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium cursor-pointer whitespace-nowrap transition-colors"
          >
            Ignorar
          </button>
        </div>

        {totalAtivos > 1 && (
          <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            <button
              type="button"
              onClick={onAnterior}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="Apontamento anterior"
              aria-label="Apontamento anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-semibold">
              {posicaoAtual}/{totalAtivos}
            </span>
            <button
              type="button"
              onClick={onProximo}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="Próximo apontamento"
              aria-label="Próximo apontamento"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

interface SectionAuditTagProps {
  items: Array<{ item: ApontamentoAuditoria; numero: number }>;
  activeAuditId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Marcador discreto ancorado diretamente em seções estruturais da Prévia A4
 * (Cabeçalho, Destinatário, Assunto, Vocativo, Fecho, Assinatura) quando há apontamentos.
 * Nunca aparece na impressão/PDF/Word.
 */
export const SectionAuditMarkers: React.FC<SectionAuditTagProps> = ({
  items,
  activeAuditId,
  onSelect,
}) => {
  const ativos = items.filter(({ item }) => !item.resolvido && !item.ignorado);
  if (ativos.length === 0) return null;

  return (
    <span className="inline-flex items-center gap-1 ml-1.5 align-middle font-sans">
      {ativos.map(({ item, numero }) => {
        const isActive = activeAuditId === item.id;
        const tone =
          item.severidade === 'erro'
            ? isActive
              ? 'bg-rose-600 text-white ring-2 ring-rose-300'
              : 'bg-rose-600/90 hover:bg-rose-700 text-white'
            : item.severidade === 'atencao'
            ? isActive
              ? 'bg-amber-600 text-white ring-2 ring-amber-300'
              : 'bg-amber-600/90 hover:bg-amber-700 text-white'
            : isActive
            ? 'bg-sky-600 text-white ring-2 ring-sky-300'
            : 'bg-sky-600/90 hover:bg-sky-700 text-white';

        return (
          <button
            key={item.id}
            type="button"
            data-audit-id={item.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(item.id);
            }}
            title={`#${numero} ${item.titulo} — Clique para abrir balão`}
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold tabular-nums leading-none cursor-pointer transition-transform hover:scale-105 ${tone}`}
          >
            <span>{numero}</span>
            <ArrowRight className="w-2.5 h-2.5 opacity-80" />
          </button>
        );
      })}
    </span>
  );
};
