import React from 'react';
import {
  Cloud,
  Upload,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  X,
  FileText,
  Clock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { RegistroNumeracao } from '../mockData';
import type { CloudIntegrityDiagnostic } from '../utils/provisionalVersions';

export type PendenciaNuvemMotivo =
  | 'AUSENTE_NA_PLANILHA'
  | 'SEM_CONTEUDO_NA_PLANILHA'
  | 'SEM_METADADOS_NA_PLANILHA'
  | 'EDICAO_LOCAL_MAIS_RECENTE'
  | 'MINUTA_LOCAL';

export type ItemSyncStatus = 'PENDENTE' | 'SALVANDO' | 'SALVO' | 'ERRO';

export interface PendenciaNuvemItem {
  id: string;
  motivo: PendenciaNuvemMotivo;
  doc: RegistroNumeracao;
  cloudDoc?: RegistroNumeracao;
  podeSalvar: boolean;
  motivoBloqueio?: string;
}

interface SincronizarNuvemModalProps {
  isOpen: boolean;
  onClose: () => void;
  isScanning: boolean;
  isSyncing: boolean;
  scanError: string | null;
  lastCheckedAt: string | null;
  totalLocaisVerificados: number;
  totalJaNaPlanilha: number;
  pendentes: PendenciaNuvemItem[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  itemStatusMap: Record<string, { status: ItemSyncStatus; message?: string }>;
  progress: { current: number; total: number } | null;
  onReverificar: () => void;
  onSalvarSelecionados: () => void;
  integrityAudit?: CloudIntegrityDiagnostic | null;
  gasBackendVersion?: string | null;
}

const MOTIVO_META: Record<
  PendenciaNuvemMotivo,
  { label: string; desc: string; badgeClass: string }
> = {
  AUSENTE_NA_PLANILHA: {
    label: 'Não está na planilha',
    desc: 'Existe apenas neste navegador e ainda não foi gravado na aba Numeração.',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
  },
  SEM_CONTEUDO_NA_PLANILHA: {
    label: 'Sem texto integral na planilha',
    desc: 'O número consta na planilha, mas o corpo completo do documento está salvo apenas neste navegador.',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  },
  SEM_METADADOS_NA_PLANILHA: {
    label: 'Sem metadados na planilha',
    desc: 'Faltam dados de formatação, vocativo, assinatura ou comissão na coluna MetadadosJSON.',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
  },
  EDICAO_LOCAL_MAIS_RECENTE: {
    label: 'Edição mais recente no navegador',
    desc: 'Há uma revisão mais recente salva neste navegador que ainda não chegou à planilha.',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800',
  },
  MINUTA_LOCAL: {
    label: 'Minuta da Chefia local',
    desc: 'Minuta aguardando assinatura/devolução gravada apenas neste navegador.',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800',
  },
};

export const SincronizarNuvemModal: React.FC<SincronizarNuvemModalProps> = ({
  isOpen,
  onClose,
  isScanning,
  isSyncing,
  scanError,
  lastCheckedAt,
  totalLocaisVerificados,
  totalJaNaPlanilha,
  pendentes,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  itemStatusMap,
  progress,
  onReverificar,
  onSalvarSelecionados,
  integrityAudit,
  gasBackendVersion,
}) => {
  if (!isOpen) return null;

  const elegiveis = pendentes.filter(
    item => item.podeSalvar && itemStatusMap[item.id]?.status !== 'SALVO'
  );
  const selectedEligibleCount = elegiveis.filter(item => selectedIds.includes(item.id)).length;
  const allSelected = elegiveis.length > 0 && selectedEligibleCount === elegiveis.length;
  const salvosCount = pendentes.filter(item => itemStatusMap[item.id]?.status === 'SALVO').length;
  const errosCount = pendentes.filter(item => itemStatusMap[item.id]?.status === 'ERRO').length;

  return (
    <div
      className="no-print fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4"
      onClick={e => {
        if (e.target === e.currentTarget && !isSyncing) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 w-full max-w-3xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-blue-50 via-white to-emerald-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Salvar na Nuvem — Auditoria do Livro</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Compara os documentos salvos neste navegador com a planilha oficial Google Sheets e envia definitivamente qualquer pendência.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSyncing}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Resumo Numérico */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Verificados no navegador
              </div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                {isScanning ? '...' : totalLocaisVerificados}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                100% salvos na planilha
              </div>
              <div className="text-xl font-extrabold text-emerald-800 dark:text-emerald-200 mt-0.5">
                {isScanning ? '...' : totalJaNaPlanilha + salvosCount}
              </div>
            </div>
            <div
              className={`rounded-xl border px-3.5 py-2.5 ${
                pendentes.length - salvosCount > 0
                  ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60'
              }`}
            >
              <div
                className={`text-[11px] font-semibold ${
                  pendentes.length - salvosCount > 0
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Pendentes de envio
              </div>
              <div
                className={`text-xl font-extrabold mt-0.5 ${
                  pendentes.length - salvosCount > 0
                    ? 'text-amber-900 dark:text-amber-200'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {isScanning ? '...' : Math.max(0, pendentes.length - salvosCount)}
              </div>
            </div>
          </div>

          {/* Painel de Auditoria de Integridade da Nuvem */}
          {!isScanning && !scanError && integrityAudit && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/40 p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Auditoria de Integridade da Nuvem</span>
                </div>
                {gasBackendVersion && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      integrityAudit.isGasOutdatedForIdempotency
                        ? 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800'
                    }`}
                  >
                    Planilha Apps Script v{gasBackendVersion}
                    {integrityAudit.isGasOutdatedForIdempotency ? ' (Atualize p/ v5.0)' : ' ✓ Blindado'}
                  </span>
                )}
              </div>

              {integrityAudit.isGasOutdatedForIdempotency && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/80 text-[11px] text-amber-900 dark:text-amber-200">
                  <strong>Recomendação crítica:</strong> atualize o script do Google Apps Script para a <strong>v5.0</strong> (disponível no Hub Técnico) para ativar a chave anti-duplicidade (idempotência), gravação imediata (<code>flush</code>), leitura sem bloqueio e proteção contra fórmulas quebradas no texto.
                </div>
              )}

              {integrityAudit.duplicateNumbers.length > 0 && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/80 space-y-1 text-[11px] text-rose-900 dark:text-rose-200">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>
                      {integrityAudit.duplicateNumbers.length} número(s) duplicado(s) detectado(s) na planilha:
                    </span>
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {integrityAudit.duplicateNumbers.slice(0, 5).map((dup, idx) => (
                      <li key={idx}>
                        <strong>{dup.tipoDocumento} {dup.numero}</strong> ({dup.secretaria}) — {dup.count} registros ({dup.autores.join(', ')})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                <span>
                  Registros na nuvem sem corpo integral: <strong className={integrityAudit.cloudMissingContentCount > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}>{integrityAudit.cloudMissingContentCount}</strong>
                </span>
                {integrityAudit.foreignLocalSnapshotsCount > 0 && (
                  <span className="text-blue-700 dark:text-blue-300">
                    • {integrityAudit.foreignLocalSnapshotsCount} cache(s) de outro(s) servidor(es) neste PC isolado(s) automaticamente
                  </span>
                )}
                {integrityAudit.duplicateNumbers.length === 0 && !integrityAudit.isGasOutdatedForIdempotency && (
                  <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                    ✓ Nenhuma colisão de numeração detectada
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Barra de Progresso */}
          {isSyncing && progress && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-blue-800 dark:text-blue-200">
                <span className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Gravando definitivamente na planilha Google...
                </span>
                <span>
                  {progress.current} de {progress.total}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-blue-200 dark:bg-blue-900 overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-400 transition-all duration-300"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Erro de Verificação */}
          {scanError && !isScanning && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-bold">Não foi possível consultar a planilha oficial agora</p>
                <p className="mt-0.5 opacity-90">{scanError}</p>
              </div>
            </div>
          )}

          {/* Carregando Verificação */}
          {isScanning ? (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <RefreshCw className="w-6 h-6 animate-spin" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Verificando documentos do navegador contra a planilha oficial...
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Conferindo numeração, corpo integral, metadados visuais e minutas da chefia.
                </p>
              </div>
            </div>
          ) : !scanError && pendentes.length === 0 ? (
            <div className="py-10 px-6 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 flex flex-col items-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                  Tudo sincronizado na nuvem!
                </h4>
                <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90 mt-1 max-w-md">
                  Todos os documentos salvos neste navegador já estão gravados com teor integral e metadados completos na planilha oficial e acessíveis de qualquer outro computador.
                </p>
                {lastCheckedAt && (
                  <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-2 flex items-center justify-center gap-1">
                    <Clock className="w-3 h-3" />
                    Última verificação: {lastCheckedAt}
                  </p>
                )}
              </div>
            </div>
          ) : !scanError && pendentes.length > 0 ? (
            <div className="space-y-3">
              {/* Barra de Seleção */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none font-bold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    disabled={isSyncing || elegiveis.length === 0}
                    onChange={onToggleSelectAll}
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span>
                    {elegiveis.length > 0
                      ? `Selecionar todos os pendentes (${selectedEligibleCount}/${elegiveis.length})`
                      : 'Todos os documentos selecionados foram processados'}
                  </span>
                </label>
                {errosCount > 0 && (
                  <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                    {errosCount} falha(s) — verifique se o GAS v5.0 está implantado
                  </span>
                )}
              </div>

              {/* Lista de Pendências */}
              <div className="space-y-2">
                {pendentes.map(item => {
                  const meta = MOTIVO_META[item.motivo];
                  const st = itemStatusMap[item.id]?.status || 'PENDENTE';
                  const stMsg = itemStatusMap[item.id]?.message;
                  const isChecked = selectedIds.includes(item.id);
                  const charsCount = (item.doc.conteudo || '').trim().length;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3 transition-all ${
                        st === 'SALVO'
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20'
                          : st === 'ERRO'
                          ? 'border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20'
                          : isChecked
                          ? 'border-blue-300 dark:border-blue-700 bg-blue-50/30 dark:bg-blue-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={st === 'SALVO' ? true : isChecked}
                          disabled={isSyncing || !item.podeSalvar || st === 'SALVO'}
                          onChange={() => onToggleSelect(item.id)}
                          className="mt-1 w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-mono text-[11px] font-bold">
                              <FileText className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                              {item.doc.tipoDocumento} {item.doc.numero || item.doc.minutaId}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}
                              title={meta.desc}
                            >
                              {meta.label}
                            </span>
                            {charsCount > 0 && (
                              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                {charsCount.toLocaleString('pt-BR')} caracteres
                              </span>
                            )}
                          </div>

                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 mt-1 truncate">
                            {item.doc.assunto || 'Sem assunto'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.doc.secretaria}
                            {item.doc.departamento ? ` • ${item.doc.departamento}` : ''}
                            {item.doc.servidor ? ` • ${item.doc.servidor}` : ''}
                          </p>

                          {!item.podeSalvar && item.motivoBloqueio && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1 font-medium">
                              {item.motivoBloqueio}
                            </p>
                          )}

                          {st === 'ERRO' && stMsg && (
                            <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-1 font-semibold">
                              Erro ao gravar: {stMsg}
                            </p>
                          )}
                        </div>

                        {/* Status individual */}
                        <div className="shrink-0">
                          {st === 'SALVANDO' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              Salvando
                            </span>
                          )}
                          {st === 'SALVO' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Salvo
                            </span>
                          )}
                          {st === 'ERRO' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[11px] font-bold">
                              <XCircle className="w-3.5 h-3.5" />
                              Falhou
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Rodapé */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90">
          <button
            type="button"
            disabled={isScanning || isSyncing}
            onClick={onReverificar}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>Verificar novamente</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer transition-colors"
            >
              Fechar
            </button>

            {elegiveis.length > 0 && (
              <button
                type="button"
                disabled={isScanning || isSyncing || selectedEligibleCount === 0}
                onClick={onSalvarSelecionados}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {isSyncing
                    ? 'Salvando na planilha...'
                    : `Salvar definitivamente na planilha (${selectedEligibleCount})`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
