import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Cpu,
  Gauge,
  HardDrive,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';

type AiProviderId = 'ollama' | 'nvidia' | 'openrouter' | 'gemini';
type AiRoutingPolicy = 'CUSTO_ZERO_AUTO' | 'LOCAL_PRIMEIRO' | 'NVIDIA_PRIMEIRO' | 'APENAS_GRATIS';
type AiModelStatus = 'untested' | 'testing' | 'online' | 'cooldown' | 'offline' | 'unconfigured';

interface AiModelEntry {
  id: string;
  provider: AiProviderId;
  modelId: string;
  resolvedModelId: string;
  displayName: string;
  creator: string;
  inputs: string[];
  bestUse: string;
  custoZero: boolean;
  enabled: boolean;
  priority: number;
  recommended?: boolean;
  discovered?: boolean;
  sizeGb?: number | null;
  parameterSize?: string | null;
  quantization?: string | null;
  family?: string | null;
  modifiedAt?: string | null;
  status: AiModelStatus;
  latencyMs: number | null;
  loadDurationMs?: number | null;
  warmLatencyMs?: number | null;
  ttftMs: number | null;
  tokensPerSec: number | null;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  cooldownUntil: number | null;
  successCount: number;
  failureCount: number;
}

interface AiProviderHealthSummary {
  provider: AiProviderId;
  label: string;
  configured: boolean;
  custoZero: boolean;
  envHint: string;
  endpointLabel: string;
  modelsCount: number;
  onlineCount: number;
  lastDiscoveryAt: string | null;
  discoveryError: string | null;
}

interface AiRouteHistoryItem {
  id: string;
  timestamp: string;
  task: string;
  provider: AiProviderId;
  modelId: string;
  custoZero: boolean;
  latencyMs: number;
  failoverUsed: boolean;
  attemptedCount: number;
  success: boolean;
  error?: string;
}

interface AiRouterSnapshot {
  config: {
    policy: AiRoutingPolicy;
    allowGoogleFallback: boolean;
    autoSortByRanking: boolean;
    cooldownSeconds: number;
    requestTimeoutMs: number;
    preferredModelKey: string | null;
    supportAiEnabled: boolean;
  };
  rankingInProgress: boolean;
  lastFullRankingAt: string | null;
  bootRankingDone: boolean;
  championModelId: string | null;
  providers: AiProviderHealthSummary[];
  models: AiModelEntry[];
  recentHistory: AiRouteHistoryItem[];
  stats: {
    totalRouted: number;
    zeroCostRouted: number;
    failoversRecovered: number;
    failedRequests: number;
    supportCacheHits: number;
  };
}

interface OllamaVramItem {
  name: string;
  sizeVramGb: number;
  sizeTotalGb: number;
  expiresAt?: string;
}

interface AiRouterTechnicalPanelProps {
  onShowToast?: (msg: string, title?: string, isError?: boolean) => void;
}

const POLICY_CARDS: Array<{
  id: AiRoutingPolicy;
  title: string;
  subtitle: string;
  badge: string;
}> = [
  {
    id: 'CUSTO_ZERO_AUTO',
    title: 'Custo Zero Automático',
    subtitle: 'Compete Ollama Local + NVIDIA NIM + OpenRouter por velocidade; Google só se todos caírem.',
    badge: 'Recomendado',
  },
  {
    id: 'LOCAL_PRIMEIRO',
    title: 'Servidor Local Primeiro',
    subtitle: 'Prioriza sempre o seu servidor Ollama local (privacidade total); cai para NVIDIA NIM se offline.',
    badge: 'Privacidade Max',
  },
  {
    id: 'NVIDIA_PRIMEIRO',
    title: 'NVIDIA NIM Primeiro',
    subtitle: 'Usa o ranking NVIDIA NIM gratuito no topo sem gastar GPU local; failover automático para Ollama.',
    badge: 'Nuvem Grátis',
  },
  {
    id: 'APENAS_GRATIS',
    title: '100% Gratuito (Sem Google)',
    subtitle: 'Bloqueia totalmente a API do Google Gemini; roda exclusivamente em Ollama, NVIDIA NIM e OpenRouter Free.',
    badge: 'Custo R$ 0,00',
  },
];

const PROVIDER_BADGE: Record<AiProviderId, { label: string; cls: string }> = {
  ollama: {
    label: 'Ollama Local',
    cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  },
  nvidia: {
    label: 'NVIDIA NIM',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  openrouter: {
    label: 'OpenRouter Free',
    cls: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
  },
  gemini: {
    label: 'Google Gemini',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
};

function formatTimeShort(iso: string | null): string {
  if (!iso) return '—';
  try {
    const dt = new Date(iso);
    return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '—';
  }
}

export const AiRouterTechnicalPanel: React.FC<AiRouterTechnicalPanelProps> = ({ onShowToast }) => {
  const [snapshot, setSnapshot] = useState<AiRouterSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningRanking, setRunningRanking] = useState(false);
  const [testingModelKey, setTestingModelKey] = useState<string | null>(null);
  const [updatingConfig, setUpdatingConfig] = useState(false);

  // Monitor VRAM & Gestão de Modelos do Servidor Ollama Local
  const [vramModels, setVramModels] = useState<OllamaVramItem[]>([]);
  const [vramAvailable, setVramAvailable] = useState(false);
  const [loadingVram, setLoadingVram] = useState(false);
  const [refreshingOllama, setRefreshingOllama] = useState(false);
  const [testingOllamaBatch, setTestingOllamaBatch] = useState(false);
  const [unloadingModelName, setUnloadingModelName] = useState<string | null>(null);

  // Adicionar modelo personalizado ao catálogo
  const [showAddForm, setShowAddForm] = useState(false);
  const [newProvider, setNewProvider] = useState<'nvidia' | 'ollama' | 'openrouter'>('nvidia');
  const [newModelId, setNewModelId] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newBestUse, setNewBestUse] = useState('');
  const [addingModel, setAddingModel] = useState(false);

  // Teste rápido de roteamento / failover
  const [testPrompt, setTestPrompt] = useState(
    'Encaminho para ciência e posterior envio ao Departamento Pessoal a lista de presença da Comissão de Avaliação Permanente referente a novembro, conforme Portaria 695/2024.'
  );
  const [testTargetModel, setTestTargetModel] = useState<string>('AUTO');
  const [runningPromptTest, setRunningPromptTest] = useState(false);
  const [promptTestResult, setPromptTestResult] = useState<{
    success: boolean;
    texto?: string;
    displayName?: string;
    modelId?: string;
    provider?: AiProviderId;
    custoZero?: boolean;
    latencyMs?: number;
    tokensPerSec?: number | null;
    failoverUsed?: boolean;
    attempts?: Array<{ modelKey: string; ok: boolean; latencyMs: number; error?: string }>;
    error?: string;
  } | null>(null);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const resp = await fetch('/api/ai/roteador/status');
      const data = await resp.json();
      if (data?.success && data?.router) {
        setSnapshot(data.router);
      }
    } catch {
      if (!silent) {
        onShowToast?.('Não foi possível consultar o status do roteador de IA.', 'Erro de Conexão', true);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [onShowToast]);

  const loadVram = useCallback(async () => {
    setLoadingVram(true);
    try {
      const resp = await fetch('/api/ai/roteador/vram');
      const data = await resp.json();
      if (data?.success) {
        setVramAvailable(Boolean(data.available));
        setVramModels(Array.isArray(data.models) ? data.models : []);
      }
    } catch {
      setVramAvailable(false);
    } finally {
      setLoadingVram(false);
    }
  }, []);

  useEffect(() => {
    loadStatus(false);
    loadVram();
  }, [loadStatus, loadVram]);

  // Se o ranking de abertura ainda estiver rodando, atualiza automaticamente a cada 4s até finalizar
  useEffect(() => {
    if (!snapshot?.rankingInProgress) return;
    const timer = window.setInterval(() => {
      loadStatus(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [snapshot?.rankingInProgress, loadStatus]);

  const handleRunFullRanking = async () => {
    setRunningRanking(true);
    try {
      const resp = await fetch('/api/ai/roteador/ranking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await resp.json();
      if (data?.success && data?.router) {
        setSnapshot(data.router);
        loadVram();
        const onlineCount = data.router.models.filter((m: AiModelEntry) => m.status === 'online').length;
        onShowToast?.(
          `Ranking concluído: ${onlineCount} modelo(s) online e ordenados por velocidade e custo zero!`,
          'Ranking Atualizado'
        );
      } else {
        throw new Error(data?.error || 'Erro ao executar ranking');
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Falha ao rodar ranking dos modelos.', 'Erro no Ranking', true);
    } finally {
      setRunningRanking(false);
    }
  };

  const handleUpdateConfig = async (patch: Partial<AiRouterSnapshot['config']>) => {
    setUpdatingConfig(true);
    try {
      const resp = await fetch('/api/ai/roteador/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.success && data?.router) {
        setSnapshot(data.router);
        onShowToast?.('Política do Roteador de IA atualizada em tempo real.');
      } else {
        throw new Error(data?.error || `Erro HTTP ${resp.status} ao salvar configuração.`);
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Não foi possível salvar a configuração do roteador.', 'Erro', true);
    } finally {
      setUpdatingConfig(false);
    }
  };

  const handleRefreshOllamaList = async () => {
    setRefreshingOllama(true);
    try {
      const resp = await fetch('/api/ai/roteador/ollama/modelos');
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.success && data?.router) {
        setSnapshot(data.router);
        if (data.vram) {
          setVramAvailable(Boolean(data.vram.available));
          setVramModels(Array.isArray(data.vram.models) ? data.vram.models : []);
        }
        const totalOllama = Array.isArray(data.models) ? data.models.length : 0;
        const ollamaErr = data.router.providers?.find((p: AiProviderHealthSummary) => p.provider === 'ollama')?.discoveryError;
        if (!data.configured) {
          onShowToast?.(
            'Configure OLLAMA_BASE_URL nos Secrets do servidor para listar os modelos locais.',
            'Ollama Não Configurado',
            true
          );
        } else if (ollamaErr) {
          onShowToast?.(ollamaErr, 'Ollama Local Inacessível', true);
        } else {
          onShowToast?.(
            totalOllama > 0
              ? `${totalOllama} modelo(s) listado(s) do seu servidor Ollama local.`
              : 'Servidor Ollama consultado, mas nenhum modelo de texto/visão foi encontrado.',
            'Ollama Local Sincronizado'
          );
        }
      } else {
        throw new Error(data?.error || `Falha HTTP ${resp.status} ao consultar Ollama local.`);
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Não foi possível listar os modelos do Ollama local.', 'Erro Ollama', true);
    } finally {
      setRefreshingOllama(false);
    }
  };

  const handleSelectPreferredModel = async (preferredModelKey: string | null) => {
    setUpdatingConfig(true);
    try {
      const resp = await fetch('/api/ai/roteador/ollama/selecionar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredModelKey: preferredModelKey || 'AUTO' }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success || !data?.router) {
        throw new Error(data?.error || `Erro HTTP ${resp.status} ao definir o modelo principal.`);
      }
      setSnapshot(data.router);
      const activeKey = data.router.config?.preferredModelKey || null;
      setTestTargetModel(activeKey || 'AUTO');
      const chosen = activeKey
        ? data.router.models.find((m: AiModelEntry) => m.id === activeKey)
        : null;
      onShowToast?.(
        chosen
          ? `Modelo principal fixado em "${chosen.displayName || chosen.modelId}" (#1 na fila). Se ficar offline, o failover automático entra em ação.`
          : 'Modo automático restaurado (campeão do ranking por velocidade e custo zero).',
        'Modelo Principal Atualizado'
      );
    } catch (err: any) {
      onShowToast?.(err?.message || 'Não foi possível definir o modelo principal.', 'Erro ao Fixar Principal', true);
    } finally {
      setUpdatingConfig(false);
    }
  };

  const handleSetAllOllamaEnabled = async (enableAll: boolean) => {
    if (!snapshot) return;
    const ollamaModels = snapshot.models.filter((m) => m.provider === 'ollama');
    const enabledModelKeys = enableAll ? ollamaModels.map((m) => m.id) : [];
    try {
      const resp = await fetch('/api/ai/roteador/ollama/selecionar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabledModelKeys }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.success && data?.router) {
        setSnapshot(data.router);
        onShowToast?.(
          enableAll
            ? `Todos os ${ollamaModels.length} modelos do Ollama local foram ativados no roteador.`
            : 'Modelos do Ollama local pausados na fila automática.'
        );
      } else {
        throw new Error(data?.error || `Erro HTTP ${resp.status} ao atualizar modelos Ollama.`);
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Falha ao atualizar seleção dos modelos Ollama.', 'Erro', true);
    }
  };

  const handleTestSelectedOllama = async () => {
    if (!snapshot) return;
    const enabledOllamaKeys = snapshot.models
      .filter((m) => m.provider === 'ollama' && m.enabled)
      .map((m) => m.id);
    if (enabledOllamaKeys.length === 0) {
      onShowToast?.('Marque ao menos um modelo Ollama local antes de testar.', 'Nenhum Selecionado', true);
      return;
    }
    setTestingOllamaBatch(true);
    try {
      const resp = await fetch('/api/ai/roteador/ollama/testar-selecionados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelKeys: enabledOllamaKeys }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.success && data?.router) {
        setSnapshot(data.router);
        if (data.vram) {
          setVramAvailable(Boolean(data.vram.available));
          setVramModels(Array.isArray(data.vram.models) ? data.vram.models : []);
        }
        const onlineLocal = data.router.models.filter(
          (m: AiModelEntry) => m.provider === 'ollama' && m.status === 'online'
        ).length;
        onShowToast?.(
          `Teste sequencial concluído: ${onlineLocal} de ${enabledOllamaKeys.length} modelo(s) Ollama online.`,
          'Benchmark Ollama Concluído'
        );
      } else {
        throw new Error(data?.error || `Falha HTTP ${resp.status} no teste sequencial do Ollama.`);
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Erro ao testar modelos Ollama.', 'Erro', true);
    } finally {
      setTestingOllamaBatch(false);
    }
  };

  const handleUnloadOllamaVram = async (modelName: string) => {
    setUnloadingModelName(modelName);
    try {
      const resp = await fetch('/api/ai/roteador/ollama/descarregar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelName }),
      });
      const data = await resp.json().catch(() => ({}));
      if (data?.vram) {
        setVramAvailable(Boolean(data.vram.available));
        setVramModels(Array.isArray(data.vram.models) ? data.vram.models : []);
      }
      if (resp.ok && data?.success) {
        onShowToast?.(`Modelo "${modelName}" descarregado da VRAM local com sucesso.`);
      } else {
        throw new Error(data?.error || `Não foi possível descarregar da VRAM (HTTP ${resp.status}).`);
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Erro ao descarregar modelo da VRAM.', 'Erro VRAM', true);
    } finally {
      setUnloadingModelName(null);
    }
  };

  const handleUpdateModel = async (
    modelKey: string,
    patch: { enabled?: boolean; priority?: number; resetCooldown?: boolean }
  ) => {
    try {
      const resp = await fetch('/api/ai/roteador/modelo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelKey, ...patch }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.success && data?.router) {
        setSnapshot(data.router);
      } else {
        throw new Error(data?.error || `Falha HTTP ${resp.status} ao atualizar modelo.`);
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Falha ao atualizar modelo.', 'Erro', true);
    }
  };

  const handleTestSingleModel = async (modelKey: string) => {
    setTestingModelKey(modelKey);
    try {
      const resp = await fetch('/api/ai/roteador/testar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelKey }),
      });
      const data = await resp.json().catch(() => ({}));
      if (data?.router) setSnapshot(data.router);
      if (data?.vram) {
        setVramAvailable(Boolean(data.vram.available));
        setVramModels(Array.isArray(data.vram.models) ? data.vram.models : []);
      }
      if (!resp.ok) {
        onShowToast?.(
          data?.error || data?.model?.lastError || `Erro HTTP ${resp.status} ao testar o modelo.`,
          'Falha no Teste',
          true
        );
        return;
      }
      if (data?.model?.status === 'online') {
        onShowToast?.(
          `${data.model.displayName} respondeu em ${data.model.latencyMs} ms (${data.model.tokensPerSec ?? '—'} tok/s).`,
          'Modelo Online'
        );
      } else {
        onShowToast?.(
          data?.model?.lastError || data?.error || 'O modelo não respondeu ao teste de saúde.',
          'Falha no Teste',
          true
        );
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Erro de rede ao testar o modelo.', 'Erro', true);
    } finally {
      setTestingModelKey(null);
    }
  };

  const handleAddCustomModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModelId.trim()) return;
    setAddingModel(true);
    try {
      const resp = await fetch('/api/ai/roteador/adicionar-modelo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: newProvider,
          modelId: newModelId.trim(),
          displayName: newDisplayName.trim() || undefined,
          bestUse: newBestUse.trim() || undefined,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.success && data?.router) {
        setSnapshot(data.router);
        setNewModelId('');
        setNewDisplayName('');
        setNewBestUse('');
        setShowAddForm(false);
        onShowToast?.(`Modelo "${data.model.displayName}" adicionado ao ranking! Clique em Testar para medir a velocidade.`);
      } else {
        throw new Error(data?.error || 'Não foi possível adicionar o modelo.');
      }
    } catch (err: any) {
      onShowToast?.(err?.message || 'Erro ao adicionar modelo.', 'Erro', true);
    } finally {
      setAddingModel(false);
    }
  };

  const handleRunPromptTest = async () => {
    if (!testPrompt.trim()) return;
    setRunningPromptTest(true);
    setPromptTestResult(null);
    try {
      const resp = await fetch('/api/ai/roteador/testar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: testPrompt.trim(),
          modelKey: testTargetModel === 'AUTO' ? undefined : testTargetModel,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (data?.router) setSnapshot(data.router);
      if (data?.vram) {
        setVramAvailable(Boolean(data.vram.available));
        setVramModels(Array.isArray(data.vram.models) ? data.vram.models : []);
      }
      setPromptTestResult({
        success: Boolean(resp.ok && data?.success),
        texto: data?.texto,
        displayName: data?.displayName,
        modelId: data?.modelId,
        provider: data?.provider,
        custoZero: data?.custoZero,
        latencyMs: data?.latencyMs,
        tokensPerSec: data?.tokensPerSec,
        failoverUsed: data?.failoverUsed,
        attempts: data?.attempts,
        error: data?.error || (!resp.ok ? `Erro HTTP ${resp.status} ao executar teste.` : undefined),
      });
    } catch (err: any) {
      setPromptTestResult({
        success: false,
        error: err?.message || 'Erro ao executar teste de roteamento.',
      });
    } finally {
      setRunningPromptTest(false);
    }
  };

  const champion = snapshot?.models.find((m) => m.id === snapshot.championModelId) || null;
  const ollamaModels = snapshot?.models.filter((m) => m.provider === 'ollama') || [];
  const ollamaProvider = snapshot?.providers.find((p) => p.provider === 'ollama') || null;
  const vramLoadedNames = new Set(vramModels.map((v) => v.name.toLowerCase()));
  const totalOnline = snapshot?.models.filter((m) => m.status === 'online').length || 0;
  const freeOnline = snapshot?.models.filter((m) => m.status === 'online' && m.custoZero).length || 0;
  const zeroCostPct =
    snapshot && snapshot.stats.totalRouted > 0
      ? Math.round((snapshot.stats.zeroCostRouted / snapshot.stats.totalRouted) * 100)
      : 100;

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Cabeçalho Principal */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Roteador de IA Custo Zero & Modo Econômico Sob Demanda
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Zero requisições automáticas em segundo plano: a IA só é chamada quando um servidor clica. Prioriza Ollama local, NVIDIA NIM gratuito e cache compartilhado no Suporte IA.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                loadStatus(false);
                loadVram();
              }}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
            <button
              type="button"
              onClick={handleRunFullRanking}
              disabled={runningRanking || snapshot?.rankingInProgress}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <Gauge className={`w-4 h-4 ${runningRanking || snapshot?.rankingInProgress ? 'animate-spin' : ''}`} />
              <span>
                {runningRanking || snapshot?.rankingInProgress
                  ? 'Testando e Ranqueando...'
                  : 'Rodar Ranking Agora'}
              </span>
            </button>
          </div>
        </div>

        {/* Cards de Indicadores */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[10px]">#1 Campeão Ativo</span>
              <Trophy className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate" title={champion?.resolvedModelId || ''}>
              {champion ? champion.displayName : 'Nenhum modelo ativo'}
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              {champion ? (
                <>
                  <span className={champion.custoZero ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-amber-600 dark:text-amber-400 font-bold'}>
                    {champion.custoZero ? 'Custo Zero' : 'Fallback Google'}
                  </span>
                  <span>•</span>
                  <span>{champion.latencyMs !== null ? `${champion.latencyMs} ms` : 'Aguardando teste'}</span>
                </>
              ) : (
                <span>Configure OLLAMA_BASE_URL ou NVIDIA_API_KEY</span>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[10px]">Modelos Online</span>
              <Activity className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {totalOnline}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 ml-1.5">
                ({freeOnline} custo zero)
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Último ranking: {formatTimeShort(snapshot?.lastFullRankingAt || null)}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[10px]">Economia Custo Zero</span>
              <ShieldCheck className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
              {zeroCostPct}%
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {snapshot?.stats.zeroCostRouted || 0} de {snapshot?.stats.totalRouted || 0} sem custo •{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {snapshot?.stats.supportCacheHits || 0} evitada(s) via cache
              </strong>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
              <span className="font-semibold uppercase tracking-wider text-[10px]">Failovers Recuperados</span>
              <Zap className="w-4 h-4 text-violet-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {snapshot?.stats.failoversRecovered || 0}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Circuit breaker: pausa de {snapshot?.config.cooldownSeconds || 120}s ao cair
            </div>
          </div>
        </div>

        {/* Política de Roteamento e Economia */}
        {snapshot && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Política de Roteamento e Prioridade de Custo
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Define a ordem automática em que Redação com IA e Ajuda Inteligente escolhem o motor.
                </p>
              </div>
              <div className="flex items-center gap-4 flex-wrap text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={snapshot.config.supportAiEnabled}
                    disabled={updatingConfig}
                    onChange={(e) => handleUpdateConfig({ supportAiEnabled: e.target.checked })}
                    className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span>IA de Suporte ativa (sob demanda + cache)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={snapshot.config.autoSortByRanking}
                    disabled={updatingConfig}
                    onChange={(e) => handleUpdateConfig({ autoSortByRanking: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Ordenar por velocidade (ms)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={snapshot.config.allowGoogleFallback}
                    disabled={updatingConfig || snapshot.config.policy === 'APENAS_GRATIS'}
                    onChange={(e) => handleUpdateConfig({ allowGoogleFallback: e.target.checked })}
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Permitir fallback Google em emergência</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {POLICY_CARDS.map((card) => {
                const active = snapshot.config.policy === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={updatingConfig}
                    onClick={() => handleUpdateConfig({ policy: card.id })}
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500/40'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{card.title}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {card.badge}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                      {card.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Fontes Configuradas no Servidor + Monitor de VRAM Local */}
        {snapshot && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Server className="w-4 h-4 text-emerald-600" />
                  <span>Fontes Conectadas no Servidor (Secrets Seguros)</span>
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Chaves nunca ficam expostas no navegador
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {snapshot.providers.map((p) => (
                  <div
                    key={p.provider}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 bg-slate-50/60 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                            p.configured
                              ? p.onlineCount > 0
                                ? 'bg-emerald-500'
                                : 'bg-amber-400'
                              : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                        />
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {p.label}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          p.configured
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {p.configured ? `${p.onlineCount}/${p.modelsCount} online` : 'Não configurado'}
                      </span>
                    </div>
                    <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                      <div className="font-mono text-[10px] text-slate-600 dark:text-slate-300 truncate">
                        Secret: {p.envHint}
                      </div>
                      <div className="truncate">Endpoint: {p.endpointLabel}</div>
                      {p.discoveryError && (
                        <div className="text-rose-600 dark:text-rose-400 font-medium truncate" title={p.discoveryError}>
                          {p.discoveryError}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Monitor VRAM Ollama Local */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-indigo-500" />
                    <span>VRAM do Servidor Local</span>
                  </h3>
                  <button
                    type="button"
                    onClick={loadVram}
                    disabled={loadingVram}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Atualizar uso de VRAM do Ollama"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingVram ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {!vramAvailable ? (
                  <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-3.5 space-y-1.5">
                    <p className="font-semibold text-slate-700 dark:text-slate-200">
                      Como conectar seu servidor Ollama local:
                    </p>
                    <p>
                      Adicione <code className="font-mono text-[11px] bg-slate-200/80 dark:bg-slate-700 px-1 rounded">OLLAMA_BASE_URL</code> (ex.: seu túnel HTTPS/ngrok) e opcionalmente <code className="font-mono text-[11px] bg-slate-200/80 dark:bg-slate-700 px-1 rounded">OLLAMA_API_KEY</code> nos <strong>Secrets</strong> do servidor.
                    </p>
                    <p className="text-[11px]">
                      Os modelos instalados lá serão descobertos automaticamente e testados em sequência sem disputar a GPU.
                    </p>
                  </div>
                ) : vramModels.length === 0 ? (
                  <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                    Servidor Ollama online. Nenhum modelo carregado na VRAM neste instante (carrega sob demanda).
                  </div>
                ) : (
                  <div className="space-y-2">
                    {vramModels.map((vm) => (
                      <div
                        key={vm.name}
                        className="flex items-center justify-between gap-2 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 rounded-xl px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {vm.name}
                          </div>
                          <div className="font-mono text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                            {vm.sizeVramGb} GB VRAM
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUnloadOllamaVram(vm.name)}
                          disabled={unloadingModelName === vm.name}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-300 text-[10px] font-semibold text-indigo-700 dark:text-indigo-200 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          title="Descarregar modelo da memória da GPU (keep_alive: 0)"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{unloadingModelName === vm.name ? 'Liberando...' : 'Descarregar'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                Dica: no servidor Ollama local, os dados permanecem 100% na sua máquina com custo zero.
              </div>
            </div>
          </div>
        )}

        {/* Seletor Dedicado dos Modelos Instalados no Seu Ollama Local */}
        {snapshot && (
          <div className="bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-900/60 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  <Server className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Modelos do Seu Ollama Local (Escolher & Fixar Principal)</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                    {ollamaModels.length} instalado(s)
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Escolha qual modelo local entra na fila de roteamento ou fixe um modelo preferido como titular do sistema (com failover automático para NVIDIA NIM se o PC local desligar).
                </p>
              </div>
              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRefreshOllamaList}
                  disabled={refreshingOllama}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingOllama ? 'animate-spin' : ''}`} />
                  <span>{refreshingOllama ? 'Listando Ollama...' : 'Listar Modelos do Ollama'}</span>
                </button>
                {ollamaModels.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleSetAllOllamaEnabled(true)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Marcar todos
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAllOllamaEnabled(false)}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Desmarcar todos
                    </button>
                    <button
                      type="button"
                      onClick={handleTestSelectedOllama}
                      disabled={testingOllamaBatch}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-xs font-bold text-indigo-700 dark:text-indigo-200 cursor-pointer disabled:opacity-50"
                    >
                      <Play className="w-3 h-3" />
                      <span>{testingOllamaBatch ? 'Testando na GPU...' : 'Testar Marcados (1 por vez)'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Seletor rápido do Modelo Principal do Sistema */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="flex-1 min-w-0">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                  Modelo Principal Escolhido para o Redator e IA do Sistema
                </label>
                <select
                  value={snapshot.config.preferredModelKey || 'AUTO'}
                  disabled={updatingConfig}
                  onChange={(e) =>
                    handleSelectPreferredModel(e.target.value === 'AUTO' ? null : e.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-white"
                >
                  <option value="AUTO">
                    Automático — Melhor do Ranking (Custo Zero + Velocidade)
                  </option>
                  {ollamaModels.length > 0 && (
                    <optgroup label="Seu Servidor Ollama Local (100% Privado)">
                      {ollamaModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          Ollama · {m.modelId}
                          {m.sizeGb ? ` (${m.sizeGb} GB` : ''}
                          {m.parameterSize ? ` · ${m.parameterSize}` : ''}
                          {m.sizeGb ? ')' : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Nuvem Gratuita (NVIDIA NIM / OpenRouter)">
                    {snapshot.models
                      .filter((m) => (m.provider === 'nvidia' || m.provider === 'openrouter') && m.status !== 'unconfigured')
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {PROVIDER_BADGE[m.provider].label} · {m.displayName}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </div>
              {snapshot.config.preferredModelKey && (
                <button
                  type="button"
                  onClick={() => handleSelectPreferredModel(null)}
                  className="self-start sm:self-end px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  Voltar ao Automático
                </button>
              )}
            </div>

            {ollamaProvider?.discoveryError && ollamaModels.length > 0 && (
              <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/70 rounded-xl p-3">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <span className="font-bold">Aviso de conexão com o Ollama local: </span>
                  <span>{ollamaProvider.discoveryError}</span>
                </div>
              </div>
            )}

            {!ollamaProvider?.configured ? (
              <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4">
                Servidor Ollama local ainda não conectado nos Secrets do servidor (<code className="font-mono">OLLAMA_BASE_URL</code> e opcional <code className="font-mono">OLLAMA_API_KEY</code>). Assim que configurar, clique em <strong>Listar Modelos do Ollama</strong> para exibir e escolher seus modelos aqui.
              </div>
            ) : ollamaModels.length === 0 ? (
              <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4">
                {ollamaProvider.discoveryError
                  ? `Não foi possível listar o Ollama local agora: ${ollamaProvider.discoveryError}. Verifique se o túnel/Ollama está ligado e clique em "Listar Modelos do Ollama".`
                  : 'Nenhum modelo local listado ainda. Clique em "Listar Modelos do Ollama" para buscar os modelos instalados.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {ollamaModels.map((m) => {
                  const isPreferred = snapshot.config.preferredModelKey === m.id;
                  const inVram = vramLoadedNames.has(m.modelId.toLowerCase());
                  const isTestingThis = testingModelKey === m.id || m.status === 'testing';
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-2.5 ${
                        isPreferred
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 ring-1 ring-indigo-500/40'
                          : m.enabled
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/40 opacity-65'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-center gap-2 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={m.enabled}
                              onChange={(e) => handleUpdateModel(m.id, { enabled: e.target.checked })}
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span
                              className="font-mono text-xs font-bold text-slate-900 dark:text-white truncate"
                              title={m.modelId}
                            >
                              {m.modelId}
                            </span>
                          </label>
                          {isPreferred && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white whitespace-nowrap">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              Principal
                            </span>
                          )}
                        </div>

                        <div className="flex items-center flex-wrap gap-1.5 text-[10px] font-mono">
                          {m.sizeGb !== null && m.sizeGb !== undefined && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                              {m.sizeGb} GB
                            </span>
                          )}
                          {m.parameterSize && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {m.parameterSize}
                            </span>
                          )}
                          {m.quantization && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                              {m.quantization}
                            </span>
                          )}
                          {m.inputs.includes('Imagem') && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300 font-semibold">
                              Visão
                            </span>
                          )}
                          {inVram && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                              Na VRAM
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                          {m.bestUse}
                        </p>

                        <div className="text-[11px] flex items-center gap-2">
                          {m.status === 'online' ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                              Online · {m.latencyMs} ms
                              {m.tokensPerSec ? ` · ${m.tokensPerSec.toFixed(1)} tok/s` : ''}
                              {m.loadDurationMs && m.loadDurationMs >= 1000
                                ? ` · VRAM ${(m.loadDurationMs / 1000).toFixed(1)}s`
                                : ''}
                            </span>
                          ) : m.status === 'testing' || isTestingThis ? (
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">
                              Carregando na GPU e testando...
                            </span>
                          ) : m.status === 'cooldown' || m.status === 'offline' ? (
                            <span className="text-rose-600 dark:text-rose-400 truncate" title={m.lastError || ''}>
                              {m.lastError || 'Offline'}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              Pronto para uso sob demanda
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/60">
                        <button
                          type="button"
                          onClick={() => handleSelectPreferredModel(isPreferred ? null : m.id)}
                          disabled={updatingConfig}
                          className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                            isPreferred
                              ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                              : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300'
                          }`}
                        >
                          <Star className={`w-3 h-3 ${isPreferred ? 'fill-current' : ''}`} />
                          <span>{isPreferred ? 'Fixado (#1)' : 'Usar como Principal'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTestSingleModel(m.id)}
                          disabled={isTestingThis}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                          title="Carregar este modelo na GPU local e medir velocidade"
                        >
                          <Play className="w-3 h-3" />
                          <span>Testar</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tabela de Ranking dos Modelos */}
        {snapshot && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <span>Ranking de Modelos & Saúde em Tempo Real</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ordem exata usada pelo roteador. Se o #1 falhar ou der limite de cota (429/503), a requisição salta na hora para o #2.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adicionar Modelo</span>
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={handleAddCustomModel}
                className="p-4 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Provedor Gratuito
                  </label>
                  <select
                    value={newProvider}
                    onChange={(e) => setNewProvider(e.target.value as 'nvidia' | 'ollama' | 'openrouter')}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="nvidia">NVIDIA NIM (Grátis)</option>
                    <option value="ollama">Ollama Local</option>
                    <option value="openrouter">OpenRouter (:free)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    ID do Modelo
                  </label>
                  <input
                    type="text"
                    value={newModelId}
                    onChange={(e) => setNewModelId(e.target.value)}
                    placeholder="ex: qwen/qwen3-235b-a22b"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nome Amigável (opcional)
                  </label>
                  <input
                    type="text"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="ex: Qwen 3 235B"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Melhor Uso (opcional)
                  </label>
                  <input
                    type="text"
                    value={newBestUse}
                    onChange={(e) => setNewBestUse(e.target.value)}
                    placeholder="ex: Pareceres longos e revisão"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={addingModel}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {addingModel ? 'Salvando...' : 'Salvar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3">Pos.</th>
                    <th className="py-2.5 px-3">Modelo & Provedor</th>
                    <th className="py-2.5 px-3">Entradas & Melhor Uso</th>
                    <th className="py-2.5 px-3">Latência</th>
                    <th className="py-2.5 px-3">Velocidade</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Controles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {snapshot.models.map((m, idx) => {
                    const isChamp = m.id === snapshot.championModelId;
                    const isPreferred = snapshot.config.preferredModelKey === m.id;
                    const pBadge = PROVIDER_BADGE[m.provider];
                    const isTestingThis = testingModelKey === m.id || m.status === 'testing';
                    const blockedByZeroCost =
                      m.provider === 'gemini' &&
                      (snapshot.config.policy === 'APENAS_GRATIS' || !snapshot.config.allowGoogleFallback);
                    const cannotPinPrincipal =
                      updatingConfig || m.status === 'unconfigured' || blockedByZeroCost;

                    return (
                      <tr
                        key={m.id}
                        className={`${
                          isPreferred
                            ? 'bg-indigo-50/55 dark:bg-indigo-950/25'
                            : isChamp
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        } ${!m.enabled || blockedByZeroCost ? 'opacity-55' : ''}`}
                      >
                        <td className="py-3 px-3 font-mono font-bold whitespace-nowrap">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-lg text-[11px] ${
                              isChamp
                                ? 'bg-amber-400 text-slate-950 shadow-xs'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {m.displayName}
                            </span>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${pBadge.cls}`}>
                              {pBadge.label}
                            </span>
                            {m.custoZero && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-600/10 text-emerald-700 dark:text-emerald-300">
                                Grátis
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {m.resolvedModelId}
                          </div>
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          <div className="flex flex-wrap gap-1 mb-1">
                            {m.inputs.map((inp) => (
                              <span
                                key={inp}
                                className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium"
                              >
                                {inp}
                              </span>
                            ))}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                            {m.bestUse}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono whitespace-nowrap tabular-nums">
                          {m.latencyMs !== null ? (
                            <div>
                              <span className="font-bold text-slate-800 dark:text-slate-100">
                                {m.latencyMs} ms
                              </span>
                              {m.loadDurationMs && m.loadDurationMs >= 1000 && (
                                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                  VRAM: {(m.loadDurationMs / 1000).toFixed(1)}s
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono whitespace-nowrap">
                          {m.tokensPerSec !== null ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {m.tokensPerSec.toFixed(1)} tok/s
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {blockedByZeroCost ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                              Bloqueado (Custo Zero)
                            </span>
                          ) : m.status === 'online' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Online
                            </span>
                          ) : m.status === 'testing' || isTestingThis ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              Testando...
                            </span>
                          ) : m.status === 'cooldown' ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                <Clock className="w-3.5 h-3.5" />
                                Cooldown
                              </span>
                              {m.lastError && (
                                <div className="text-[10px] text-amber-700/80 dark:text-amber-300/80 max-w-[180px] truncate" title={m.lastError}>
                                  {m.lastError}
                                </div>
                              )}
                            </div>
                          ) : m.status === 'offline' ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Offline
                              </span>
                              {m.lastError && (
                                <div className="text-[10px] text-rose-600/80 dark:text-rose-400/80 max-w-[180px] truncate" title={m.lastError}>
                                  {m.lastError}
                                </div>
                              )}
                            </div>
                          ) : m.status === 'unconfigured' ? (
                            <span className="text-[11px] text-slate-400">Sem chave no servidor</span>
                          ) : (
                            <span className="text-[11px] text-slate-500">Não testado</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!isPreferred && cannotPinPrincipal}
                              onClick={() => handleSelectPreferredModel(isPreferred ? null : m.id)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isPreferred
                                  ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-600 text-white shadow-xs'
                                  : 'bg-white dark:bg-slate-800 border-indigo-200 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:border-indigo-400'
                              }`}
                              title={
                                isPreferred
                                  ? 'Modelo fixado como Principal (#1 na fila). Clique para voltar ao ranking automático.'
                                  : blockedByZeroCost
                                  ? 'Bloqueado pela política Custo Zero (ative o fallback pago para fixar este modelo).'
                                  : m.status === 'unconfigured'
                                  ? 'Configure a chave deste provedor nos Secrets do servidor para fixá-lo.'
                                  : 'Fixar este modelo como Principal (#1 na fila de IA, mantendo failover automático).'
                              }
                            >
                              <Star className={`w-3 h-3 ${isPreferred ? 'fill-current' : ''}`} />
                              <span>{isPreferred ? 'Principal (#1)' : 'Usar Principal'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isTestingThis || m.status === 'unconfigured'}
                              onClick={() => handleTestSingleModel(m.id)}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                              title="Medir latência e disponibilidade agora"
                            >
                              <Play className="w-3 h-3 inline mr-0.5" />
                              Testar
                            </button>
                            {(m.status === 'cooldown' || m.status === 'offline') && (
                              <button
                                type="button"
                                onClick={() => handleUpdateModel(m.id, { resetCooldown: true })}
                                className="p-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                                title="Limpar pausa (cooldown) e liberar modelo"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleUpdateModel(m.id, { priority: Math.max(1, m.priority - 10) })}
                              className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              title="Subir prioridade"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateModel(m.id, { priority: m.priority + 10 })}
                              className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              title="Descer prioridade"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateModel(m.id, { enabled: !m.enabled })}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                m.enabled
                                  ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25'
                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {m.enabled ? 'Ativo' : 'Pausado'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Laboratório de Teste Rápido + Histórico Recente */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Teste ao vivo do Roteador */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                <span>Testar Roteamento & Failover ao Vivo</span>
              </h3>
              <select
                value={testTargetModel}
                onChange={(e) => setTestTargetModel(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-100 max-w-[220px]"
              >
                <option value="AUTO">Automático (Ranking + Failover)</option>
                {snapshot?.models
                  .filter((m) => m.status !== 'unconfigured')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      Forçar: {m.displayName}
                    </option>
                  ))}
              </select>
            </div>

            <textarea
              rows={3}
              value={testPrompt}
              onChange={(e) => setTestPrompt(e.target.value)}
              placeholder="Digite um pedido oficial para testar qual modelo responde..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />

            <button
              type="button"
              onClick={handleRunPromptTest}
              disabled={runningPromptTest || !testPrompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{runningPromptTest ? 'Executando teste...' : 'Executar Teste no Roteador'}</span>
            </button>

            {promptTestResult && (
              <div
                className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                  promptTestResult.success
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25'
                    : 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25'
                }`}
              >
                {promptTestResult.success ? (
                  <>
                    <div className="flex items-center justify-between flex-wrap gap-2 text-[11px]">
                      <span className="font-bold text-emerald-800 dark:text-emerald-300">
                        Respondido por: {promptTestResult.displayName || promptTestResult.modelId}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {promptTestResult.latencyMs} ms
                        {promptTestResult.tokensPerSec ? ` · ${promptTestResult.tokensPerSec} tok/s` : ''}
                        {promptTestResult.failoverUsed ? ' · Failover ativado' : ''}
                      </span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed bg-white/80 dark:bg-slate-900/70 rounded-lg p-2.5 border border-emerald-200/70 dark:border-emerald-900/60">
                      {promptTestResult.texto}
                    </p>
                  </>
                ) : (
                  <p className="text-rose-700 dark:text-rose-300 font-medium">{promptTestResult.error}</p>
                )}
                {promptTestResult.attempts && promptTestResult.attempts.length > 0 && (
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    Tentativas:{' '}
                    {promptTestResult.attempts
                      .map((a) => `${a.modelKey} (${a.ok ? 'OK' : 'FALHA'} ${a.latencyMs}ms)`)
                      .join(' → ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Histórico Recente de Roteamento */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-500" />
              <span>Últimas Decisões do Roteador</span>
            </h3>
            {!snapshot || snapshot.recentHistory.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl p-4 border border-dashed border-slate-300 dark:border-slate-700">
                Nenhuma geração roteada ainda nesta sessão. Use o Redator com IA ou execute o teste ao lado para acompanhar o failover em tempo real.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {snapshot.recentHistory.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-100 truncate">
                          {item.modelId}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                            item.custoZero
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {item.custoZero ? 'Grátis' : 'Google'}
                        </span>
                        {item.failoverUsed && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300">
                            Failover ({item.attemptedCount}x)
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {formatTimeShort(item.timestamp)} • {item.task}
                        {!item.success && item.error ? ` • ${item.error}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          item.success
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {item.success ? `${item.latencyMs} ms` : 'Falha'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
