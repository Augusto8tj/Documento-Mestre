import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AUDITORIA_CATEGORIA_LABELS,
  AUDITORIA_SECAO_LABELS,
  AUDITORIA_SEVERIDADE_LABELS,
  type ApontamentoAuditoria,
} from '../utils/documentAudit';

export interface LetterheadAuditEntry {
  item: ApontamentoAuditoria;
  numero: number;
}

interface PositionedBalloon {
  id: string;
  numero: number;
  item: ApontamentoAuditoria;
  anchorX: number;
  anchorY: number;
  balloonTop: number;
  balloonConnectY: number;
  railLeft: number;
}

interface LetterheadAuditOverlayProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  paperRef: React.RefObject<HTMLDivElement | null>;
  railRef: React.RefObject<HTMLDivElement | null>;
  entries: LetterheadAuditEntry[];
  activeAuditId: string | null;
  canApplyItem: (item: ApontamentoAuditoria) => boolean;
  onSelect: (id: string) => void;
  onAplicar: (item: ApontamentoAuditoria) => void;
  onIgnorar: (id: string) => void;
  onIrAoCampo: (item: ApontamentoAuditoria) => void;
  onAnterior: () => void;
  onProximo: () => void;
}

/**
 * Camada interativa de balões flutuantes para a "Visualização de Impressão Oficial" (fundo escuro).
 * - Calcula em tempo real as coordenadas de cada trecho grifado (<mark data-audit-id>) ou marcador de seção
 *   dentro da folha A4 branca.
 * - Posiciona os balões na margem escura ao lado da folha sem sobreposição (collision avoidance).
 * - Desenha setas/linhas SVG conectando cada balão exatamente ao ponto correspondente dentro do documento.
 * - Marcado estritamente com `no-print` para NUNCA contaminar impressão ou PDF.
 */
export const LetterheadAuditOverlay: React.FC<LetterheadAuditOverlayProps> = ({
  stageRef,
  paperRef,
  railRef,
  entries,
  activeAuditId,
  canApplyItem,
  onSelect,
  onAplicar,
  onIgnorar,
  onIrAoCampo,
  onAnterior,
  onProximo,
}) => {
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [layouts, setLayouts] = useState<PositionedBalloon[]>([]);
  const [railMinHeight, setRailMinHeight] = useState<number>(400);

  const measurePositions = () => {
    const stageEl = stageRef.current;
    const paperEl = paperRef.current;
    const railEl = railRef.current;
    if (!stageEl || !paperEl || !railEl || entries.length === 0) {
      setLayouts([]);
      return;
    }

    const stageRect = stageEl.getBoundingClientRect();
    const paperRect = paperEl.getBoundingClientRect();
    const railRect = railEl.getBoundingClientRect();

    // Se o rail lateral estiver oculto (telas < lg), não calcula SVG lateral
    if (railRect.width < 40) {
      setLayouts([]);
      return;
    }

    const railLeft = railRect.left - stageRect.left;
    const rawItems: Array<{
      entry: LetterheadAuditEntry;
      anchorX: number;
      anchorY: number;
      desiredTop: number;
      height: number;
    }> = [];

    for (const entry of entries) {
      const safeId = entry.item.id.replace(/["\\]/g, '\\$&');
      const targetEl =
        paperEl.querySelector<HTMLElement>(`[data-audit-id="${safeId}"]`) ||
        paperEl.querySelector<HTMLElement>(`[data-audit-section="${entry.item.secao}"]`);

      let anchorX = paperRect.right - stageRect.left - 18;
      let anchorY = 80;

      if (targetEl) {
        const tRect = targetEl.getBoundingClientRect();
        anchorX = Math.min(
          paperRect.right - stageRect.left - 6,
          Math.max(paperRect.left - stageRect.left + 12, tRect.right - stageRect.left)
        );
        anchorY = tRect.top + tRect.height / 2 - stageRect.top;
      }

      const measuredHeight = cardRefs.current.get(entry.item.id)?.offsetHeight;
      const isExpanded = activeAuditId === entry.item.id;
      const estimatedHeight = measuredHeight || (isExpanded ? 215 : 82);

      rawItems.push({
        entry,
        anchorX,
        anchorY,
        desiredTop: Math.max(0, anchorY - 26),
        height: estimatedHeight,
      });
    }

    // Ordena pela posição vertical real no documento para linhas conectoras limpas sem cruzamentos
    rawItems.sort((a, b) => a.anchorY - b.anchorY || a.entry.numero - b.entry.numero);

    // Passo anti-colisão (top-down)
    const GAP = 10;
    let cursorBottom = 0;
    const placed: PositionedBalloon[] = [];

    for (const item of rawItems) {
      const top = Math.max(item.desiredTop, cursorBottom);
      const connectY = top + 24;
      placed.push({
        id: item.entry.item.id,
        numero: item.entry.numero,
        item: item.entry.item,
        anchorX: item.anchorX,
        anchorY: item.anchorY,
        balloonTop: top,
        balloonConnectY: connectY,
        railLeft,
      });
      cursorBottom = top + item.height + GAP;
    }

    setLayouts(placed);
    setRailMinHeight(Math.max(paperEl.offsetHeight, cursorBottom + 24));
  };

  useLayoutEffect(() => {
    measurePositions();
    // Segunda passada após o navegador pintar a altura expandida do card ativo
    const raf = window.requestAnimationFrame(() => measurePositions());
    const timer = window.setTimeout(() => measurePositions(), 160);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, activeAuditId]);

  useEffect(() => {
    const paperEl = paperRef.current;
    const stageEl = stageRef.current;
    if (!paperEl || !stageEl) return;

    const ro = new ResizeObserver(() => measurePositions());
    ro.observe(paperEl);
    ro.observe(stageEl);
    window.addEventListener('resize', measurePositions);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measurePositions);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, activeAuditId]);

  const getSevColor = (sev: ApontamentoAuditoria['severidade']) => {
    if (sev === 'erro') return { stroke: '#f43f5e', dot: '#e11d48', badge: 'bg-rose-600 text-white' };
    if (sev === 'atencao') return { stroke: '#f59e0b', dot: '#d97706', badge: 'bg-amber-600 text-white' };
    return { stroke: '#38bdf8', dot: '#0284c7', badge: 'bg-sky-600 text-white' };
  };

  const activeIdx = entries.findIndex(e => e.item.id === activeAuditId);
  const effectiveActiveEntry =
    activeIdx !== -1 ? entries[activeIdx] : entries.length > 0 ? entries[0] : null;
  const effectivePos = activeIdx !== -1 ? activeIdx + 1 : 1;

  return (
    <>
      {/* 1) LINHAS CONECTORAS SVG APONTANDO DO DOCUMENTO A4 PARA CADA BALÃO FLUTUANTE (DESKTOP lg+) */}
      {layouts.length > 0 && (
        <svg
          aria-hidden="true"
          className="no-print hidden lg:block pointer-events-none absolute inset-0 w-full h-full z-20 overflow-visible"
        >
          {layouts.map(pos => {
            const isFocused = activeAuditId === pos.id || hoveredId === pos.id;
            const colors = getSevColor(pos.item.severidade);
            const startX = pos.anchorX;
            const startY = pos.anchorY;
            const endX = pos.railLeft - 2;
            const endY = pos.balloonConnectY;
            const midX = startX + Math.max(24, (endX - startX) * 0.55);
            const pathD = `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;

            return (
              <g key={pos.id} style={{ transition: 'opacity 150ms ease' }} opacity={isFocused ? 1 : 0.34}>
                {/* Halo discreto quando ativo */}
                {isFocused && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={colors.stroke}
                    strokeWidth={5}
                    strokeOpacity={0.22}
                    strokeLinecap="round"
                  />
                )}
                {/* Linha conectora curva */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={colors.stroke}
                  strokeWidth={isFocused ? 2.2 : 1.3}
                  strokeDasharray={isFocused ? undefined : '4 3'}
                  strokeLinecap="round"
                />
                {/* Ponto-âncora exato dentro do documento */}
                <circle
                  cx={startX}
                  cy={startY}
                  r={isFocused ? 4.5 : 3}
                  fill={colors.dot}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
                {/* Seta/ponto na chegada do balão */}
                <circle
                  cx={endX}
                  cy={endY}
                  r={isFocused ? 3.5 : 2.5}
                  fill={colors.stroke}
                />
              </g>
            );
          })}
        </svg>
      )}

      {/* 2) COLUNA LATERAL DE BALÕES FLUTUANTES SOBRE O FUNDO ESCURO (DESKTOP lg+) */}
      <div
        ref={railRef}
        className="no-print hidden lg:block relative w-[325px] xl:w-[360px] shrink-0 z-30"
        style={{ minHeight: `${railMinHeight}px` }}
      >
        {entries.length === 0 ? (
          <div className="sticky top-4 rounded-xl bg-slate-900/90 border border-emerald-500/40 p-4 text-slate-100 shadow-xl backdrop-blur-md">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Documento Conferido sem Pendências</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-1.5 leading-relaxed">
              Todos os apontamentos da Etapa 05 foram resolvidos ou validados. O documento está pronto para impressão oficial, PDF ou envio ao SEI-RJ.
            </p>
          </div>
        ) : (
          layouts.map(pos => {
            const { item, numero } = pos;
            const isActive = activeAuditId === item.id;
            const canApply = canApplyItem(item);
            const colors = getSevColor(item.severidade);

            const sevIcon =
              item.severidade === 'erro' ? (
                <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              ) : item.severidade === 'atencao' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Lightbulb className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              );

            const borderClass =
              item.severidade === 'erro'
                ? isActive
                  ? 'border-rose-400 ring-2 ring-rose-500/35'
                  : 'border-rose-500/40 hover:border-rose-400/80'
                : item.severidade === 'atencao'
                ? isActive
                  ? 'border-amber-400 ring-2 ring-amber-500/35'
                  : 'border-amber-500/40 hover:border-amber-400/80'
                : isActive
                ? 'border-sky-400 ring-2 ring-sky-500/35'
                : 'border-sky-500/40 hover:border-sky-400/80';

            return (
              <div
                key={item.id}
                ref={el => {
                  if (el) cardRefs.current.set(item.id, el);
                  else cardRefs.current.delete(item.id);
                }}
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId(prev => (prev === item.id ? null : prev))}
                onClick={() => {
                  if (!isActive) onSelect(item.id);
                }}
                style={{ top: `${pos.balloonTop}px` }}
                className={`absolute left-0 right-0 rounded-xl border transition-all duration-150 font-sans text-left backdrop-blur-md ${
                  isActive
                    ? `bg-slate-900/98 text-slate-100 shadow-2xl p-3.5 z-40 ${borderClass}`
                    : `bg-slate-900/85 hover:bg-slate-900/95 text-slate-200 shadow-lg p-2.5 cursor-pointer z-30 ${borderClass}`
                }`}
              >
                {/* Cabeçalho do Balão */}
                <div className="flex items-start gap-2">
                  <span
                    className={`w-5 h-5 rounded-full text-[10px] font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${colors.badge}`}
                  >
                    {numero}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {sevIcon}
                      <span className="font-semibold text-slate-100">
                        {AUDITORIA_SEVERIDADE_LABELS[item.severidade]}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400 truncate">
                        {AUDITORIA_SECAO_LABELS[item.secao]}
                      </span>
                      {isActive && (
                        <>
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400 truncate">
                            {AUDITORIA_CATEGORIA_LABELS[item.categoria]}
                          </span>
                        </>
                      )}
                    </div>
                    <h5 className="text-xs font-semibold text-white leading-snug mt-0.5">
                      {item.titulo}
                    </h5>
                  </div>
                </div>

                {/* Versão Compacta (quando não selecionado) */}
                {!isActive && (
                  <div className="mt-1.5 pl-7 space-y-1">
                    <p className="text-[11px] text-slate-300/90 line-clamp-2 leading-snug">
                      {item.explicacao}
                    </p>
                    {canApply && item.sugestaoCorrecao && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[10px] text-emerald-300 truncate font-medium">
                          Sugestão: {item.sugestaoCorrecao}
                        </span>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onAplicar(item);
                          }}
                          className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Check className="w-2.5 h-2.5" />
                          <span>Aplicar</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Versão Expandida (quando selecionado) */}
                {isActive && (
                  <div className="mt-2.5 space-y-2.5">
                    <p className="text-[11px] text-slate-200 leading-relaxed">
                      {item.explicacao}
                    </p>

                    {(item.trechoOriginal || item.sugestaoCorrecao) && (
                      <div className="rounded-lg bg-slate-950/80 border border-slate-700/80 p-2 space-y-1.5 text-[11px]">
                        {item.trechoOriginal && (
                          <div className="flex items-start gap-1.5">
                            <span className="text-[10px] font-semibold text-rose-400 shrink-0 w-14">
                              Atual
                            </span>
                            <span className="text-slate-300 line-through decoration-rose-400/70 break-words min-w-0 flex-1">
                              {item.trechoOriginal}
                            </span>
                          </div>
                        )}
                        {item.sugestaoCorrecao && (
                          <div className="flex items-start gap-1.5">
                            <span className="text-[10px] font-semibold text-emerald-400 shrink-0 w-14">
                              Sugestão
                            </span>
                            <span className="text-emerald-200 font-medium break-words min-w-0 flex-1">
                              {item.sugestaoCorrecao}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-800">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {canApply && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onAplicar(item);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Check className="w-3 h-3" />
                            <span>Aplicar correção</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onIrAoCampo(item);
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                          title="Voltar ao editor exatamente neste campo"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>Editar campo</span>
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onIgnorar(item.id);
                          }}
                          className="px-2 py-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 text-[11px] font-medium cursor-pointer transition-colors"
                        >
                          Ignorar
                        </button>
                      </div>

                      {entries.length > 1 && (
                        <div className="inline-flex items-center gap-1 text-[10px] text-slate-400 tabular-nums ml-auto">
                          <span>
                            {effectivePos}/{entries.length}
                          </span>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onAnterior();
                            }}
                            className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
                            title="Apontamento anterior"
                            aria-label="Apontamento anterior"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onProximo();
                            }}
                            className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
                            title="Próximo apontamento"
                            aria-label="Próximo apontamento"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 3) BALÃO FLUTUANTE COMPACTO PARA TELAS MENORES (< lg) */}
      {effectiveActiveEntry && (
        <div className="no-print lg:hidden fixed bottom-4 left-3 right-3 z-[65] max-w-xl mx-auto rounded-xl bg-slate-900/95 border border-slate-700 text-slate-100 shadow-2xl p-3 space-y-2 backdrop-blur-md font-sans">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <span
                className={`w-5 h-5 rounded-full text-[10px] font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5 ${
                  getSevColor(effectiveActiveEntry.item.severidade).badge
                }`}
              >
                {effectiveActiveEntry.numero}
              </span>
              <div className="min-w-0">
                <p className="text-[10px] text-slate-400">
                  {AUDITORIA_SEVERIDADE_LABELS[effectiveActiveEntry.item.severidade]} ·{' '}
                  {AUDITORIA_SECAO_LABELS[effectiveActiveEntry.item.secao]}
                </p>
                <h5 className="text-xs font-semibold text-white leading-snug">
                  {effectiveActiveEntry.item.titulo}
                </h5>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0 text-[10px] text-slate-400 tabular-nums">
              <span>
                {effectivePos}/{entries.length}
              </span>
              <button
                type="button"
                onClick={onAnterior}
                className="p-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
                aria-label="Anterior"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onProximo}
                className="p-1 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
                aria-label="Próximo"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-300 leading-snug">
            {effectiveActiveEntry.item.explicacao}
          </p>

          {effectiveActiveEntry.item.sugestaoCorrecao && (
            <div className="text-[11px] bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5 text-emerald-300">
              <ArrowRight className="w-3 h-3 shrink-0" />
              <span className="truncate font-medium">
                {effectiveActiveEntry.item.sugestaoCorrecao}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {canApplyItem(effectiveActiveEntry.item) && (
              <button
                type="button"
                onClick={() => onAplicar(effectiveActiveEntry.item)}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>Aplicar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onIrAoCampo(effectiveActiveEntry.item)}
              className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <MapPin className="w-3 h-3" />
              <span>Editar campo</span>
            </button>
            <button
              type="button"
              onClick={() => onIgnorar(effectiveActiveEntry.item.id)}
              className="px-2 py-1 rounded-lg text-slate-400 hover:text-slate-200 text-[11px] cursor-pointer ml-auto inline-flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              <span>Ignorar</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
