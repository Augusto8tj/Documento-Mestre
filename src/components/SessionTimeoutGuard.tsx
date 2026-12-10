import React, { useEffect, useRef, useState } from 'react';
import { Clock, Lock, Unlock, LogOut, ShieldCheck, AlertTriangle } from 'lucide-react';

const TIMEOUT_PREF_KEY = 'pmrc_session_timeout_minutes_v1';
const LAST_ACTIVITY_KEY = 'pmrc_last_activity_ts_v1';
const ALLOWED_MINUTES = [10, 15, 20, 30] as const;

export function getSavedSessionTimeoutMinutes(): number {
  try {
    const raw = Number(localStorage.getItem(TIMEOUT_PREF_KEY));
    if ((ALLOWED_MINUTES as readonly number[]).includes(raw)) return raw;
  } catch {}
  return 20;
}

export function formatCountdownMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface SessionClockProps {
  remainingSeconds: number;
  timeoutMinutes: number;
  onChangeTimeoutMinutes: (mins: number) => void;
  onRenewNow: () => void;
  onLockNow: () => void;
}

export const SessionCountdownClock: React.FC<SessionClockProps> = ({
  remainingSeconds,
  timeoutMinutes,
  onChangeTimeoutMinutes,
  onRenewNow,
  onLockNow,
}) => {
  const [openMenu, setOpenMenu] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenu]);

  const isCritical = remainingSeconds <= 60;
  const isWarning = !isCritical && remainingSeconds <= 180;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpenMenu(v => !v)}
        className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          isCritical
            ? 'bg-rose-950/90 border-rose-500 text-rose-100 hover:bg-rose-900'
            : isWarning
            ? 'bg-amber-950/80 border-amber-500/80 text-amber-100 hover:bg-amber-900/80'
            : 'bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-700'
        }`}
        title={`Tempo restante da sessão por inatividade (${timeoutMinutes} min). Clique para ajustar ou bloquear a tela agora.`}
        aria-label="Contador de tempo de sessão segura"
        aria-expanded={openMenu}
      >
        <Clock className={`w-3.5 h-3.5 shrink-0 ${isCritical ? 'text-rose-300' : isWarning ? 'text-amber-300' : 'text-sky-300'}`} />
        <span className="font-semibold tracking-tight">{formatCountdownMmSs(remainingSeconds)}</span>
      </button>

      {openMenu && (
        <div className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-3.5 z-50 text-slate-800 dark:text-slate-100 space-y-3">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Sessão Segura (PC Compartilhado)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Bloqueia automaticamente após inatividade sem perder seus rascunhos abertos.
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Tempo limite de inatividade
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {ALLOWED_MINUTES.map(min => (
                <button
                  key={min}
                  type="button"
                  onClick={() => {
                    onChangeTimeoutMinutes(min);
                    setOpenMenu(false);
                  }}
                  className={`py-1 text-xs font-mono tabular-nums font-semibold rounded-md transition-colors cursor-pointer ${
                    timeoutMinutes === min
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  {min}m
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                onRenewNow();
                setOpenMenu(false);
              }}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors cursor-pointer"
            >
              Renovar
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenu(false);
                onLockNow();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Bloquear
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface SessionLockScreenProps {
  isLocked: boolean;
  userName: string;
  userMatricula: string;
  userSecretaria?: string;
  isVerifying: boolean;
  unlockError: string;
  onUnlock: (password: string) => Promise<void>;
  onSwitchUserLogout: () => void;
}

export const SessionLockScreen: React.FC<SessionLockScreenProps> = ({
  isLocked,
  userName,
  userMatricula,
  userSecretaria,
  isVerifying,
  unlockError,
  onUnlock,
  onSwitchUserLogout,
}) => {
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (isLocked) setPassword('');
  }, [isLocked]);

  if (!isLocked) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || isVerifying) return;
    await onUnlock(password);
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/92 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sessão Bloqueada por Inatividade"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-slate-900 dark:bg-sky-950 text-sky-400 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Sessão Bloqueada por Segurança
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              Tela protegida após inatividade em computador compartilhado. Seus documentos e rascunhos abertos estão preservados.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-0.5">
          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{userName}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Matrícula {userMatricula}
            {userSecretaria ? ` · ${userSecretaria}` : ''}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="session-unlock-pass" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Confirme sua senha para retomar o trabalho
            </label>
            <input
              id="session-unlock-pass"
              type="password"
              autoFocus
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Digite sua senha de acesso"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {unlockError && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{unlockError}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="submit"
              disabled={isVerifying || !password.trim()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              {isVerifying ? 'Verificando...' : 'Desbloquear Sessão'}
            </button>
            <button
              type="button"
              onClick={onSwitchUserLogout}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Trocar Servidor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface SessionInactivityWarningBannerProps {
  remainingSeconds: number;
  onRenew: () => void;
}

export const SessionInactivityWarningBanner: React.FC<SessionInactivityWarningBannerProps> = ({
  remainingSeconds,
  onRenew,
}) => {
  if (remainingSeconds <= 0 || remainingSeconds > 60) return null;
  return (
    <div
      className="fixed bottom-4 right-4 z-[95] max-w-sm bg-slate-900 text-white border border-amber-500/70 rounded-xl shadow-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            Bloqueio por inatividade em <span className="font-mono tabular-nums text-amber-300">{formatCountdownMmSs(remainingSeconds)}</span>
          </p>
          <p className="text-[11px] text-slate-300">
            Mova o mouse ou clique para manter a sessão ativa.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRenew}
        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
      >
        Continuar
      </button>
    </div>
  );
};

export function touchSessionActivityTimestamp(): number {
  const now = Date.now();
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
  } catch {}
  return now;
}

export function readSessionActivityTimestamp(): number {
  try {
    const val = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
    if (Number.isFinite(val) && val > 0) return val;
  } catch {}
  return Date.now();
}

export function saveSessionTimeoutMinutes(mins: number): void {
  try {
    localStorage.setItem(TIMEOUT_PREF_KEY, String(mins));
  } catch {}
}
