import React, { useMemo, useState } from 'react';
import {
  X,
  History,
  RotateCcw,
  RefreshCw,
  Columns2,
  FileText,
  User,
  Clock,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

export interface DocumentoVersaoHistorico {
  id: string;
  dataSnapshot: string;
  tipoDocumento: string;
  numero: string;
  secretaria: string;
  departamento?: string;
  revisaoAnterior: number;
  autorOriginal: string;
  editadoPor: string;
  motivoEdicao: string;
  assuntoAnterior: string;
  destinatarioAnterior: string;
  processoSeiAnterior: string;
  conteudoAnterior: string;
  metadadosAnterior?: string;
  origem?: 'NUVEM' | 'LOCAL';
}

export interface DocumentoAtualComparacao {
  tipoDocumento: string;
  numero: string;
  secretaria: string;
  assunto: string;
  destinatario: string;
  processoSei: string;
  conteudo: string;
  totalEdicoes: number;
  autorOriginal: string;
  ultimaEdicaoPor?: string;
  ultimaEdicaoEm?: string;
}

interface HistoricoVersoesModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentoAtual: DocumentoAtualComparacao | null;
  versoes: DocumentoVersaoHistorico[];
  isLoading: boolean;
  errorMsg?: string | null;
  onRecarregar: () => void;
  onRestaurarVersao: (versao: DocumentoVersaoHistorico) => void;
}

function htmlToPlainLines(raw: string): string[] {
  if (!raw) return [];
  const text = raw
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r\n/g, '\n');

  return text
    .split('\n')
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0));
}

interface DiffLinePair {
  leftText: string;
  rightText: string;
  type: 'equal' | 'removed' | 'added' | 'changed';
}

function computeSideBySideDiff(oldText: string, currentText: string): {
  rows: DiffLinePair[];
  addedCount: number;
  removedCount: number;
  changedCount: number;
} {
  const a = htmlToPlainLines(oldText);
  const b = htmlToPlainLines(currentText);

  // LCS matrix bounded safely for very long documents
  const maxLines = 400;
  const aSlice = a.slice(0, maxLines);
  const bSlice = b.slice(0, maxLines);
  const n = aSlice.length;
  const m = bSlice.length;

  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (aSlice[i] === bSlice[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const rawOps: Array<{ kind: 'eq' | 'del' | 'add'; text: string }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (aSlice[i] === bSlice[j]) {
      rawOps.push({ kind: 'eq', text: aSlice[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ kind: 'del', text: aSlice[i] });
      i++;
    } else {
      rawOps.push({ kind: 'add', text: bSlice[j] });
      j++;
    }
  }
  while (i < n) rawOps.push({ kind: 'del', text: aSlice[i++] });
  while (j < m) rawOps.push({ kind: 'add', text: bSlice[j++] });

  const rows: DiffLinePair[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let changedCount = 0;

  let k = 0;
  while (k < rawOps.length) {
    if (rawOps[k].kind === 'eq') {
      rows.push({ leftText: rawOps[k].text, rightText: rawOps[k].text, type: 'equal' });
      k++;
      continue;
    }
    const dels: string[] = [];
    const adds: string[] = [];
    while (k < rawOps.length && rawOps[k].kind !== 'eq') {
      if (rawOps[k].kind === 'del') dels.push(rawOps[k].text);
      else adds.push(rawOps[k].text);
      k++;
    }
    const maxLen = Math.max(dels.length, adds.length);
    for (let p = 0; p < maxLen; p++) {
      const l = dels[p] ?? '';
      const r = adds[p] ?? '';
      if (l && r) {
        rows.push({ leftText: l, rightText: r, type: 'changed' });
        changedCount++;
      } else if (l) {
        rows.push({ leftText: l, rightText: '', type: 'removed' });
        removedCount++;
      } else {
        rows.push({ leftText: '', rightText: r, type: 'added' });
        addedCount++;
      }
    }
  }

  return { rows, addedCount, removedCount, changedCount };
}

function formatDataHoraBr(raw?: string): string {
  if (!raw) return 'Data não informada';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const HistoricoVersoesModal: React.FC<HistoricoVersoesModalProps> = ({
  isOpen,
  onClose,
  documentoAtual,
  versoes,
  isLoading,
  errorMsg,
  onRecarregar,
  onRestaurarVersao,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'DIFF' | 'TEXTO'>('DIFF');

  const selectedVersao = useMemo(() => {
    if (versoes.length === 0) return null;
    return versoes.find(v => v.id === selectedId) || versoes[0];
  }, [versoes, selectedId]);

  const diffResult = useMemo(() => {
    if (!selectedVersao || !documentoAtual) return null;
    return computeSideBySideDiff(selectedVersao.conteudoAnterior, documentoAtual.conteudo);
  }, [selectedVersao, documentoAtual]);

  if (!isOpen || !documentoAtual) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Histórico de Versões do Documento"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 bg-slate-900 text-white border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <History className="w-5 h-5 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">
                Histórico de Versões — {documentoAtual.tipoDocumento} Nº {documentoAtual.numero}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Autor original: {documentoAtual.autorOriginal || 'Servidor Municipal'} · Revisão atual #{documentoAtual.totalEdicoes}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRecarregar}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium border border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Fechar Histórico de Versões"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Corpo Split */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Coluna Esquerda: Linha do Tempo */}
          <aside className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col max-h-56 lg:max-h-none shrink-0">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">Revisões Arquivadas</span>
              <span className="font-mono tabular-nums">{versoes.length} versão(ões)</span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200/80 dark:divide-slate-800">
              {/* Versão Atual em Edição */}
              <div className="px-4 py-3 bg-white/80 dark:bg-slate-900/60">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Versão Atual (no Redator)
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                    Rev. #{documentoAtual.totalEdicoes}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {documentoAtual.ultimaEdicaoPor
                    ? `Última edição: ${documentoAtual.ultimaEdicaoPor}`
                    : `Criado por ${documentoAtual.autorOriginal}`}
                </p>
              </div>

              {isLoading ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <RefreshCw className="w-5 h-5 mx-auto animate-spin text-sky-600" />
                  <p>Carregando versões da nuvem...</p>
                </div>
              ) : errorMsg ? (
                <div className="p-4 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                </div>
              ) : versoes.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                  <History className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="font-medium text-slate-700 dark:text-slate-300">
                    Nenhuma revisão anterior encontrada.
                  </p>
                  <p className="text-[11px]">
                    A cada salvamento em modo de edição, a versão anterior integral é gravada automaticamente em Historico_Versoes.
                  </p>
                </div>
              ) : (
                versoes.map(v => {
                  const active = selectedVersao?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedId(v.id)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-50 dark:bg-sky-950/50 text-slate-900 dark:text-white'
                          : 'hover:bg-slate-100/80 dark:hover:bg-slate-900/70 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold font-mono tabular-nums">
                          Versão #{v.revisaoAnterior}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDataHoraBr(v.dataSnapshot)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        <User className="w-3 h-3 shrink-0" />
                        <span className="truncate">Editado por {v.editadoPor || v.autorOriginal}</span>
                      </div>
                      {v.motivoEdicao && (
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                          Motivo: {v.motivoEdicao}
                        </p>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Coluna Direita: Comparador Visual Lado a Lado */}
          <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-white dark:bg-slate-900">
            {!selectedVersao ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500 dark:text-slate-400 space-y-2">
                <Columns2 className="w-8 h-8 text-slate-300 dark:text-slate-700" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Selecione uma versão arquivada à esquerda para comparar lado a lado.
                </p>
                <p className="text-xs max-w-md">
                  Você pode inspecionar exatamente o que mudou em assunto, destinatário e texto e restaurar qualquer revisão anterior com um clique.
                </p>
              </div>
            ) : (
              <>
                {/* Barra de Controle da Versão Selecionada */}
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                      <span className="font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                        Versão #{selectedVersao.revisaoAnterior}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="w-3 h-3" />
                        {formatDataHoraBr(selectedVersao.dataSnapshot)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Substituída por {selectedVersao.editadoPor || 'Servidor'}</span>
                    </div>
                    {diffResult && (
                      <div className="mt-1 flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span className="text-amber-700 dark:text-amber-400">
                          ~ {diffResult.changedCount} alterada(s)
                        </span>
                        <span className="text-rose-700 dark:text-rose-400">
                          - {diffResult.removedCount} removida(s)
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          + {diffResult.addedCount} adicionada(s)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setViewMode('DIFF')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          viewMode === 'DIFF'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        <Columns2 className="w-3.5 h-3.5" />
                        Lado a Lado
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('TEXTO')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          viewMode === 'TEXTO'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Texto Integral
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRestaurarVersao(selectedVersao)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restaurar esta Versão
                    </button>
                  </div>
                </div>

                {/* Comparação de Metadados */}
                <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs shrink-0">
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Assunto na Versão #{selectedVersao.revisaoAnterior}</span>
                    <span className={`font-medium block truncate ${selectedVersao.assuntoAnterior !== documentoAtual.assunto ? 'text-amber-800 dark:text-amber-300' : 'text-slate-800 dark:text-slate-200'}`}>
                      {selectedVersao.assuntoAnterior || '—'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Destinatário</span>
                    <span className={`font-medium block truncate ${selectedVersao.destinatarioAnterior !== documentoAtual.destinatario ? 'text-amber-800 dark:text-amber-300' : 'text-slate-800 dark:text-slate-200'}`}>
                      {selectedVersao.destinatarioAnterior || '—'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Processo SEI</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200 block truncate">
                      {selectedVersao.processoSeiAnterior || '—'}
                    </span>
                  </div>
                </div>

                {/* Área de Conteúdo */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                  {viewMode === 'TEXTO' ? (
                    <div className="max-w-3xl mx-auto space-y-3 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap font-serif bg-slate-50/60 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
                      {htmlToPlainLines(selectedVersao.conteudoAnterior).join('\n\n') || 'Sem conteúdo textual registrado nesta revisão.'}
                    </div>
                  ) : diffResult && diffResult.rows.length > 0 ? (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <div className="grid grid-cols-2 bg-slate-100 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        <div className="px-3.5 py-2 border-r border-slate-200 dark:border-slate-700">
                          Versão Arquivada #{selectedVersao.revisaoAnterior} ({formatDataHoraBr(selectedVersao.dataSnapshot)})
                        </div>
                        <div className="px-3.5 py-2">
                          Versão Atual no Redator (Rev. #{documentoAtual.totalEdicoes})
                        </div>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs leading-relaxed">
                        {diffResult.rows.map((row, idx) => (
                          <div key={idx} className="grid grid-cols-2">
                            <div
                              className={`px-3.5 py-2 border-r border-slate-200 dark:border-slate-800 break-words ${
                                row.type === 'removed' || row.type === 'changed'
                                  ? 'bg-rose-50/85 dark:bg-rose-950/35 text-rose-950 dark:text-rose-200'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {row.leftText ? (
                                <span className="flex items-start gap-1.5">
                                  {(row.type === 'removed' || row.type === 'changed') && (
                                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0" aria-label="Removido ou alterado">−</span>
                                  )}
                                  <span>{row.leftText}</span>
                                </span>
                              ) : (
                                <span className="text-slate-300 dark:text-slate-700 select-none">—</span>
                              )}
                            </div>
                            <div
                              className={`px-3.5 py-2 break-words ${
                                row.type === 'added' || row.type === 'changed'
                                  ? 'bg-emerald-50/85 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-200'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {row.rightText ? (
                                <span className="flex items-start gap-1.5">
                                  {(row.type === 'added' || row.type === 'changed') && (
                                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0" aria-label="Adicionado ou atual">+</span>
                                  )}
                                  <span>{row.rightText}</span>
                                </span>
                              ) : (
                                <span className="text-slate-300 dark:text-slate-700 select-none">—</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                      <span>O texto desta revisão é idêntico ao conteúdo atual no Redator.</span>
                    </div>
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
