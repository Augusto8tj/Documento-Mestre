/**
 * Roteador Multi-Provedor de IA com Foco em Custo Zero, Ranking na Abertura e Failover Automático
 *
 * Provedores suportados (todos configurados exclusivamente via variáveis de ambiente server-side):
 *  1. Ollama Local / Servidor Próprio (OLLAMA_BASE_URL + opcional OLLAMA_API_KEY) — Custo Zero + Privacidade Máxima
 *  2. NVIDIA NIM Gratuito (NVIDIA_API_KEY + opcional NVIDIA_BASE_URL) — Custo Zero (múltiplos modelos com failover)
 *  3. OpenRouter Gratuito (OPENROUTER_API_KEY) — Custo Zero (modelos :free)
 *  4. Google Gemini (GEMINI_API_KEY) — Fallback opcional (pode ser desativado no modo 100% Custo Zero)
 */

import { GoogleGenAI } from '@google/genai';
import { DEFAULT_NVIDIA_BASE_URL, isNvidiaConfigured } from './nvidiaNimClient.ts';

export type AiProviderId = 'ollama' | 'nvidia' | 'openrouter' | 'gemini';

export type AiRoutingPolicy =
  | 'CUSTO_ZERO_AUTO'
  | 'LOCAL_PRIMEIRO'
  | 'NVIDIA_PRIMEIRO'
  | 'APENAS_GRATIS';

export type AiModelStatus = 'untested' | 'testing' | 'online' | 'cooldown' | 'offline' | 'unconfigured';

export interface AiModelEntry {
  /** Chave única: `${provider}:${modelId}` */
  id: string;
  provider: AiProviderId;
  modelId: string;
  /** ID efetivamente resolvido na API do provedor (ex.: `deepseek-ai/deepseek-v4.1-flash` se o catálogo tiver prefixo) */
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
  // Metadados locais (Ollama /api/tags)
  sizeGb?: number | null;
  parameterSize?: string | null;
  quantization?: string | null;
  family?: string | null;
  modifiedAt?: string | null;
  // Métricas ao vivo de saúde e velocidade
  status: AiModelStatus;
  latencyMs: number | null;
  /** Tempo de carga do modelo do disco para VRAM no Ollama (descontado do ranking aquecido) */
  loadDurationMs?: number | null;
  /** Latência real de inferência (já aquecido na VRAM) */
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

export interface AiRouteHistoryItem {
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

export interface AiRouterConfigState {
  policy: AiRoutingPolicy;
  allowGoogleFallback: boolean;
  autoSortByRanking: boolean;
  cooldownSeconds: number;
  requestTimeoutMs: number;
  /** Modelo fixado manualmente como principal (tenta ele primeiro e faz failover se cair) */
  preferredModelKey: string | null;
  /** Permite pausar a IA de Suporte globalmente (modo econômico extremo para centenas de servidores) */
  supportAiEnabled: boolean;
}

export interface AiProviderHealthSummary {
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

export interface AiRouterSnapshot {
  config: AiRouterConfigState;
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

export interface RouteCompletionOptions {
  task: string;
  prompt: string;
  systemInstruction: string;
  temperature?: number;
  maxTokens?: number;
  responseFormatJson?: boolean;
  /** Permite forçar um modelo específico (ex.: teste unitário na Central Técnica) */
  forceModelKey?: string;
  /** Override de timeout por tentativa (modelos em nuvem) */
  timeoutMs?: number;
  /** Timeout dedicado para modelos Ollama locais (absorve carregamento frio na VRAM sem derrubar o modelo Principal) */
  ollamaTimeoutMs?: number;
  /** Permite ignorar o bloqueio do Google apenas se explicitamente solicitado no teste unitário */
  bypassPolicyForTest?: boolean;
  /** Para processos sigilosos (PAD/Sindicância), prioriza modelos do Ollama Local na fila */
  preferLocalOllama?: boolean;
  /** Se true, permite apenas modelos locais (Ollama) e bloqueia envio a provedores em nuvem */
  localOnly?: boolean;
  /** Desativa raciocínio longo oculto (think/enable_thinking) em modelos como Qwen3/DeepSeek/Nemotron para respostas rápidas em JSON */
  disableThinking?: boolean;
  /** Teto global de tempo (ms) somando todas as tentativas de failover — impede travamentos de vários minutos */
  maxTotalMs?: number;
  /** Limite máximo de modelos tentados em sequência nesta requisição */
  maxAttempts?: number;
  /** Sinal de cancelamento (ex.: usuário clicou em Cancelar ou trocou de documento) */
  signal?: AbortSignal;
  /** Validador opcional de formato da resposta (ex.: JSON válido) — se retornar false, aciona failover automático para o próximo modelo */
  validateResponse?: (text: string) => boolean;
}

export interface RouteCompletionResult {
  success: boolean;
  text?: string;
  provider?: AiProviderId;
  modelId?: string;
  displayName?: string;
  custoZero?: boolean;
  latencyMs: number;
  tokensPerSec?: number | null;
  failoverUsed: boolean;
  attempts: Array<{ modelKey: string; ok: boolean; latencyMs: number; error?: string }>;
  error?: string;
  statusCode?: number;
}

export interface OllamaVramItem {
  name: string;
  sizeVramGb: number;
  sizeTotalGb: number;
  expiresAt?: string;
}

const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

// Catálogo inicial curado: inclui os 3 modelos NVIDIA NIM informados + recomendações ideais para redação pública municipal
const SEED_MODELS: Array<
  Omit<
    AiModelEntry,
    | 'id'
    | 'resolvedModelId'
    | 'status'
    | 'latencyMs'
    | 'ttftMs'
    | 'tokensPerSec'
    | 'lastCheckedAt'
    | 'lastSuccessAt'
    | 'lastError'
    | 'cooldownUntil'
    | 'successCount'
    | 'failureCount'
  >
> = [
  // --- NVIDIA NIM Gratuito (build.nvidia.com) ---
  {
    provider: 'nvidia',
    modelId: 'nvidia/nemotron-3.5-bolt-e4b',
    displayName: 'Nemotron 3.5 Bolt E4B',
    creator: 'NVIDIA',
    inputs: ['Texto'],
    bestUse: 'Ultra-rápido para redação diária, suporte e alto volume simultâneo',
    custoZero: true,
    enabled: true,
    priority: 10,
    recommended: true,
  },
  {
    provider: 'nvidia',
    modelId: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    displayName: 'Nemotron 3.5 Super VL 120B',
    creator: 'NVIDIA',
    inputs: ['Texto', 'Imagem', 'Vídeo'],
    bestUse: 'Equilíbrio entre visão, raciocínio complexo, pareceres e código',
    custoZero: true,
    enabled: true,
    priority: 15,
    recommended: true,
  },
  {
    provider: 'nvidia',
    modelId: 'qwen/qwen4-35b-a3b',
    displayName: 'Qwen 4 35B A3B',
    creator: 'Qwen',
    inputs: ['Texto', 'Imagem'],
    bestUse: 'Catalogação estruturada (JSON), prints/UI e agentes',
    custoZero: true,
    enabled: true,
    priority: 20,
    recommended: true,
  },
  {
    provider: 'nvidia',
    modelId: 'deepseek-ai/deepseek-v4.1-flash',
    displayName: 'DeepSeek v4.1 Flash',
    creator: 'DeepSeek',
    inputs: ['Texto', 'Imagem'],
    bestUse: 'Respostas rápidas e baixo custo de memória (verificar disponibilidade na conta NIM)',
    custoZero: true,
    enabled: true,
    priority: 62,
    recommended: false,
  },
  {
    provider: 'nvidia',
    modelId: 'meta/llama-3.3-70b-instruct',
    displayName: 'Llama 3.3 70B Instruct',
    creator: 'Meta',
    inputs: ['Texto'],
    bestUse: 'Redação oficial em Português (BR) no NIM',
    custoZero: true,
    enabled: true,
    priority: 65,
    recommended: false,
  },
  {
    provider: 'nvidia',
    modelId: 'mistralai/mistral-large-2-instruct',
    displayName: 'Mistral Large 2 Instruct',
    creator: 'Mistral',
    inputs: ['Texto'],
    bestUse: 'Texto jurídico/administrativo formal e análise normativa',
    custoZero: true,
    enabled: true,
    priority: 68,
    recommended: false,
  },
  // --- OpenRouter Gratuito (:free) ---
  {
    provider: 'openrouter',
    modelId: 'meta-llama/llama-3.3-70b-instruct:free',
    displayName: 'Llama 3.3 70B (OpenRouter Free)',
    creator: 'Meta / OpenRouter',
    inputs: ['Texto'],
    bestUse: 'Reforço gratuito em nuvem caso o NIM atinja limite de cota',
    custoZero: true,
    enabled: true,
    priority: 70,
    recommended: true,
  },
  {
    provider: 'openrouter',
    modelId: 'deepseek/deepseek-r1-0528:free',
    displayName: 'DeepSeek R1 (OpenRouter Free)',
    creator: 'DeepSeek / OpenRouter',
    inputs: ['Texto'],
    bestUse: 'Raciocínio jurídico/administrativo gratuito em nuvem',
    custoZero: true,
    enabled: true,
    priority: 80,
    recommended: false,
  },
  // --- Google Gemini (Fallback opcional — último recurso) ---
  {
    provider: 'gemini',
    modelId: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash-Lite (Fallback)',
    creator: 'Google',
    inputs: ['Texto', 'Imagem'],
    bestUse: 'Fallback rápido de contingência se todos os gratuitos caírem',
    custoZero: false,
    enabled: true,
    priority: 90,
    recommended: false,
  },
  {
    provider: 'gemini',
    modelId: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen (Fallback)',
    creator: 'Google',
    inputs: ['Texto', 'Imagem', 'PDF'],
    bestUse: 'Contingência avançada caso todos os modelos gratuitos fiquem offline',
    custoZero: false,
    enabled: true,
    priority: 100,
    recommended: false,
  },
];

// =============================================================================
// Helpers de ambiente e validação (sem expor chaves ou URLs sensíveis)
// =============================================================================

export function getOllamaBaseUrl(): string {
  return String(process.env.OLLAMA_BASE_URL || '').trim().replace(/\/+$/, '');
}

export function isOllamaConfigured(): boolean {
  const url = getOllamaBaseUrl();
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isOpenRouterConfigured(): boolean {
  const key = String(process.env.OPENROUTER_API_KEY || '').trim();
  return Boolean(key && key.length >= 10 && !key.startsWith('MY_'));
}

export function isGeminiConfigured(): boolean {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getNvidiaBaseUrl(): string {
  return String(process.env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL).trim().replace(/\/+$/, '');
}

function maskEndpointHost(rawUrl: string, fallback: string): string {
  if (!rawUrl) return fallback;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return fallback;
  }
}

function stripReasoningTags(raw: string): string {
  return String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function extractTextFromInteraction(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const list = Array.isArray(interaction?.outputs)
    ? interaction.outputs
    : Array.isArray(interaction?.steps)
    ? interaction.steps
    : [];
  const parts: string[] = [];
  for (const out of list) {
    if (out && out.type === 'text' && typeof out.text === 'string' && out.text.trim()) {
      parts.push(out.text.trim());
    }
  }
  return parts.join('\n\n').trim();
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout (${Math.round(ms / 1000)}s) em ${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function normalizeShortModelName(id: string): string {
  return String(id || '')
    .trim()
    .toLowerCase()
    .replace(/^[^/]+\//, '');
}

// =============================================================================
// Estado em memória do Roteador Multi-Provedor
// =============================================================================

const routerConfig: AiRouterConfigState = {
  policy: 'CUSTO_ZERO_AUTO',
  allowGoogleFallback: true,
  autoSortByRanking: true,
  cooldownSeconds: 120,
  requestTimeoutMs: 18000,
  preferredModelKey: null,
  supportAiEnabled: true,
};

let modelsRegistry: AiModelEntry[] = SEED_MODELS.map((seed) => ({
  ...seed,
  id: `${seed.provider}:${seed.modelId}`,
  resolvedModelId: seed.modelId,
  status: isProviderConfigured(seed.provider) ? 'untested' : 'unconfigured',
  latencyMs: null,
  ttftMs: null,
  tokensPerSec: null,
  lastCheckedAt: null,
  lastSuccessAt: null,
  lastError: null,
  cooldownUntil: null,
  successCount: 0,
  failureCount: 0,
}));

const providerMeta: Record<AiProviderId, { lastDiscoveryAt: string | null; discoveryError: string | null; ollamaApiMode?: 'ollama' | 'openai' }> = {
  ollama: { lastDiscoveryAt: null, discoveryError: null, ollamaApiMode: 'ollama' },
  nvidia: { lastDiscoveryAt: null, discoveryError: null },
  openrouter: { lastDiscoveryAt: null, discoveryError: null },
  gemini: { lastDiscoveryAt: null, discoveryError: null },
};

let rankingInProgress = false;
let lastFullRankingAt: string | null = null;
let bootRankingDone = false;
let discoveryInFlight: Promise<void> | null = null;
let lastDiscoveryCompletedMs = 0;
const recentHistory: AiRouteHistoryItem[] = [];
const routerStats = {
  totalRouted: 0,
  zeroCostRouted: 0,
  failoversRecovered: 0,
  failedRequests: 0,
  supportCacheHits: 0,
};

export function isSupportAiEnabled(): boolean {
  return routerConfig.supportAiEnabled;
}

export function recordSupportCacheHit(): void {
  routerStats.supportCacheHits += 1;
}

function isProviderConfigured(provider: AiProviderId): boolean {
  if (provider === 'ollama') return isOllamaConfigured();
  if (provider === 'nvidia') return isNvidiaConfigured();
  if (provider === 'openrouter') return isOpenRouterConfigured();
  return isGeminiConfigured();
}

function getOllamaHeaders(isJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'ngrok-skip-browser-warning': 'true',
  };
  const key = String(process.env.OLLAMA_API_KEY || '').trim();
  if (key) {
    headers.Authorization = key.startsWith('Bearer ') ? key : `Bearer ${key}`;
  }
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

// =============================================================================
// Descoberta automática de modelos (Ollama Local + Catálogo NVIDIA NIM)
// =============================================================================

export async function discoverProviderModels(): Promise<void> {
  if (discoveryInFlight) {
    return discoveryInFlight;
  }
  discoveryInFlight = runDiscoverProviderModelsInternal().finally(() => {
    lastDiscoveryCompletedMs = Date.now();
    discoveryInFlight = null;
  });
  return discoveryInFlight;
}

export async function ensureProvidersDiscoveredIfNeeded(forceRetryOnMissingOllama = false): Promise<void> {
  const hasOllamaModels = modelsRegistry.some((m) => m.provider === 'ollama');
  const needsInitial = lastDiscoveryCompletedMs === 0;
  const retryAgeOk = Date.now() - lastDiscoveryCompletedMs > 20_000;
  const needsOllamaRetry =
    isOllamaConfigured() &&
    !hasOllamaModels &&
    (forceRetryOnMissingOllama || retryAgeOk);

  if (needsInitial || needsOllamaRetry) {
    await discoverProviderModels().catch(() => {});
  }
}

export async function ensureModelInRegistry(modelKey: string): Promise<AiModelEntry | null> {
  const cleanKey = String(modelKey || '').trim();
  if (!cleanKey) return null;

  let existing = modelsRegistry.find((m) => m.id === cleanKey);
  if (existing) return existing;

  // Em instâncias recém-iniciadas (cold start / Cloud Run), tenta descobrir antes de falhar
  await ensureProvidersDiscoveredIfNeeded(true);
  existing = modelsRegistry.find((m) => m.id === cleanKey);
  if (existing) return existing;

  // Se o modelo ainda não constar na instância local mas tem prefixo válido (ex: ollama:phi4-mini:latest),
  // registra automaticamente para não quebrar Testar / Usar como Principal entre instâncias
  const match = /^(ollama|nvidia|openrouter):(.+)$/.exec(cleanKey);
  if (match) {
    const provider = match[1] as 'ollama' | 'nvidia' | 'openrouter';
    const rawModelId = match[2].trim();
    if (rawModelId.length >= 2) {
      try {
        return registerCustomModelInCatalog({
          provider,
          modelId: rawModelId,
          displayName: provider === 'ollama' ? `${rawModelId} (Local)` : rawModelId,
          bestUse:
            provider === 'ollama'
              ? 'Modelo local do servidor Ollama (sincronizado sob demanda)'
              : 'Modelo sincronizado sob demanda pela Central Técnica',
        });
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function runDiscoverProviderModelsInternal(): Promise<void> {
  const nowIso = new Date().toISOString();

  // 1. Ollama Local (modelos instalados no servidor do usuário via /api/tags ou /v1/models)
  if (isOllamaConfigured()) {
    const base = getOllamaBaseUrl();
    const pinnedEnv = String(process.env.OLLAMA_MODELS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    interface DiscoveredOllamaMeta {
      name: string;
      sizeGb: number | null;
      parameterSize: string | null;
      quantization: string | null;
      family: string | null;
      modifiedAt: string | null;
    }

    const discoveredMap = new Map<string, DiscoveredOllamaMeta>();
    let apiMode: 'ollama' | 'openai' = 'ollama';
    let errMsg: string | null = null;

    try {
      const resp = await withTimeout(
        fetch(`${base}/api/tags`, { headers: getOllamaHeaders(false) }),
        8000,
        'Ollama /api/tags'
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json: any = await resp.json();
      if (Array.isArray(json?.models)) {
        for (const m of json.models) {
          const name = String(m?.name || m?.model || '').trim();
          if (!name) continue;
          const rawBytes = Number(m?.size || 0);
          discoveredMap.set(name, {
            name,
            sizeGb: rawBytes > 0 ? Number((rawBytes / 1073741824).toFixed(2)) : null,
            parameterSize: m?.details?.parameter_size ? String(m.details.parameter_size) : null,
            quantization: m?.details?.quantization_level ? String(m.details.quantization_level) : null,
            family: m?.details?.family ? String(m.details.family) : null,
            modifiedAt: m?.modified_at ? String(m.modified_at) : null,
          });
        }
      }
      apiMode = 'ollama';
    } catch (eOllama: any) {
      // Tenta fallback OpenAI-compatible (/v1/models) caso o servidor local exponha vLLM/LM Studio/proxy
      try {
        const resp2 = await withTimeout(
          fetch(`${base}/v1/models`, { headers: getOllamaHeaders(false) }),
          8000,
          'Ollama /v1/models'
        );
        if (!resp2.ok) throw new Error(`HTTP ${resp2.status}`);
        const json2: any = await resp2.json();
        if (Array.isArray(json2?.data)) {
          for (const m of json2.data) {
            const name = String(m?.id || '').trim();
            if (!name) continue;
            discoveredMap.set(name, {
              name,
              sizeGb: null,
              parameterSize: null,
              quantization: null,
              family: null,
              modifiedAt: null,
            });
          }
        }
        apiMode = 'openai';
      } catch (e2: any) {
        errMsg = `Servidor local inacessível (${eOllama?.message || e2?.message || 'offline'})`;
      }
    }

    providerMeta.ollama = {
      lastDiscoveryAt: nowIso,
      discoveryError: errMsg,
      ollamaApiMode: apiMode,
    };

    const NO_CHAT_RE = /embed|rerank|bge-|nomic-embed|mxbai-embed|whisper|tts/i;
    const allOllamaIds = Array.from(new Set([...pinnedEnv, ...discoveredMap.keys()]))
      .filter((id) => !NO_CHAT_RE.test(id))
      .sort((a, b) => {
        const sa = discoveredMap.get(a)?.sizeGb ?? 999;
        const sb = discoveredMap.get(b)?.sizeGb ?? 999;
        return sa - sb;
      });

    const inferOllamaBestUse = (name: string, hasVision: boolean): string => {
      const lower = name.toLowerCase();
      if (hasVision) return 'Visão multimodal local: leitura de imagens, PDFs escaneados e texto';
      if (/coder|code|codellama/i.test(lower)) return 'Extração estruturada (JSON), revisão técnica e automações locais';
      if (/r1|qwq|reason|think/i.test(lower)) return 'Raciocínio jurídico/administrativo profundo 100% local';
      if (/mini|small|3b|4b|7b|8b/i.test(lower)) return 'Respostas ultrarrápidas com baixo uso de VRAM local';
      if (/26b|27b|32b|70b/i.test(lower)) return 'Alta qualidade de redação e pareceres longos (maior uso de VRAM)';
      return 'Redação oficial 100% local (custo zero e privacidade máxima)';
    };

    if (allOllamaIds.length > 0) {
      // Remove modelos Ollama auto-descobertos que não existem mais no servidor
      const activeSet = new Set(allOllamaIds.map((id) => `ollama:${id}`));
      modelsRegistry = modelsRegistry.filter(
        (m) => m.provider !== 'ollama' || !m.discovered || activeSet.has(m.id)
      );

      allOllamaIds.forEach((modelId, idx) => {
        const key = `ollama:${modelId}`;
        const meta = discoveredMap.get(modelId);
        const existing = modelsRegistry.find((m) => m.id === key);
        const hasVision = /vl|vision|llava|minicpm|gemma3|gemma4|qwen2\.5-vl|qwen3-vl|qwen4/i.test(modelId);
        if (!existing) {
          modelsRegistry.push({
            id: key,
            provider: 'ollama',
            modelId,
            resolvedModelId: modelId,
            displayName: `${modelId} (Local)`,
            creator: 'Servidor Local (Ollama)',
            inputs: hasVision ? ['Texto', 'Imagem'] : ['Texto'],
            bestUse: inferOllamaBestUse(modelId, hasVision),
            custoZero: true,
            enabled: true,
            priority: 30 + idx,
            recommended: idx < 3,
            discovered: true,
            sizeGb: meta?.sizeGb ?? null,
            parameterSize: meta?.parameterSize ?? null,
            quantization: meta?.quantization ?? null,
            family: meta?.family ?? null,
            modifiedAt: meta?.modifiedAt ?? null,
            status: 'untested',
            latencyMs: null,
            ttftMs: null,
            tokensPerSec: null,
            lastCheckedAt: null,
            lastSuccessAt: null,
            lastError: null,
            cooldownUntil: null,
            successCount: 0,
            failureCount: 0,
          });
        } else {
          if (meta) {
            existing.sizeGb = meta.sizeGb;
            existing.parameterSize = meta.parameterSize;
            existing.quantization = meta.quantization;
            existing.family = meta.family;
            existing.modifiedAt = meta.modifiedAt;
          }
          if (existing.status === 'unconfigured') {
            existing.status = 'untested';
          }
        }
      });
    } else if (errMsg) {
      modelsRegistry.forEach((m) => {
        if (m.provider === 'ollama') {
          m.status = 'offline';
          m.lastError = errMsg;
          m.lastCheckedAt = nowIso;
        }
      });
    }
  } else {
    providerMeta.ollama = {
      lastDiscoveryAt: nowIso,
      discoveryError: null,
      ollamaApiMode: 'ollama',
    };
  }

  // 2. NVIDIA NIM: consulta /v1/models para resolver IDs exatos (com ou sem prefixo de organização)
  if (isNvidiaConfigured()) {
    try {
      const apiKey = String(process.env.NVIDIA_API_KEY || '').trim();
      const base = getNvidiaBaseUrl();
      const resp = await withTimeout(
        fetch(`${base}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        }),
        7000,
        'NVIDIA NIM /models'
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json: any = await resp.json();
      const remoteIds: string[] = Array.isArray(json?.data)
        ? json.data.map((x: any) => String(x?.id || '').trim()).filter(Boolean)
        : [];

      if (remoteIds.length > 0) {
        const byExact = new Set(remoteIds.map((x) => x.toLowerCase()));
        const byShort = new Map<string, string>();
        remoteIds.forEach((rid) => {
          const short = normalizeShortModelName(rid);
          if (!byShort.has(short)) byShort.set(short, rid);
        });

        modelsRegistry.forEach((entry) => {
          if (entry.provider !== 'nvidia') return;
          if (byExact.has(entry.modelId.toLowerCase())) {
            const exactFound = remoteIds.find((x) => x.toLowerCase() === entry.modelId.toLowerCase());
            if (exactFound) entry.resolvedModelId = exactFound;
          } else {
            const shortFound = byShort.get(normalizeShortModelName(entry.modelId));
            if (shortFound) {
              entry.resolvedModelId = shortFound;
            }
          }
          if (entry.status === 'unconfigured') entry.status = 'untested';
        });

        // Se o admin definiu NVIDIA_MODEL no .env fora do seed, adiciona automaticamente
        const envNvModel = String(process.env.NVIDIA_MODEL || '').trim();
        if (envNvModel && !modelsRegistry.some((m) => m.provider === 'nvidia' && (m.modelId === envNvModel || m.resolvedModelId === envNvModel))) {
          const resolved = byShort.get(normalizeShortModelName(envNvModel)) || envNvModel;
          modelsRegistry.push({
            id: `nvidia:${envNvModel}`,
            provider: 'nvidia',
            modelId: envNvModel,
            resolvedModelId: resolved,
            displayName: `${envNvModel} (Configurado)`,
            creator: 'NVIDIA NIM',
            inputs: ['Texto'],
            bestUse: 'Modelo customizado definido em NVIDIA_MODEL',
            custoZero: true,
            enabled: true,
            priority: 15,
            recommended: true,
            discovered: true,
            status: 'untested',
            latencyMs: null,
            ttftMs: null,
            tokensPerSec: null,
            lastCheckedAt: null,
            lastSuccessAt: null,
            lastError: null,
            cooldownUntil: null,
            successCount: 0,
            failureCount: 0,
          });
        }
        // Auto-descobre até 3 modelos ativos extras de famílias recomendadas no catálogo live do NVIDIA NIM
        const preferredLivePatterns: Array<{
          regex: RegExp;
          creator: string;
          bestUse: string;
          priority: number;
        }> = [
          {
            regex: /^deepseek-ai\/deepseek-(v|r|chat)/i,
            creator: 'DeepSeek',
            bestUse: 'Redação ágil e raciocínio lógico (descoberto ativo no NVIDIA NIM)',
            priority: 25,
          },
          {
            regex: /^meta\/llama-4|^meta\/llama-3\.3/i,
            creator: 'Meta',
            bestUse: 'Português institucional fluente e textos longos (ativo no NVIDIA NIM)',
            priority: 45,
          },
          {
            regex: /^mistralai\/mistral-(large|medium|small)|^mistralai\/magistral/i,
            creator: 'Mistral',
            bestUse: 'Linguagem formal, ofícios, pareceres e portarias (ativo no NVIDIA NIM)',
            priority: 52,
          },
          {
            regex: /^google\/gemma-(3|4)/i,
            creator: 'Google (Open Weights)',
            bestUse: 'Baixa latência para revisão e resumos administrativos (ativo no NVIDIA NIM)',
            priority: 58,
          },
        ];

        const existingNvSet = new Set(
          modelsRegistry
            .filter((m) => m.provider === 'nvidia')
            .flatMap((m) => [m.modelId.toLowerCase(), m.resolvedModelId.toLowerCase()])
        );
        let autoAdded = 0;
        for (const pref of preferredLivePatterns) {
          if (autoAdded >= 3) break;
          const candidateId = remoteIds.find(
            (rid) =>
              pref.regex.test(rid) &&
              !/embed|rerank|guard|safety|reward|parse|ocr|audio|whisper|tts|diffusion|flux|sdxl/i.test(rid) &&
              !existingNvSet.has(rid.toLowerCase())
          );
          if (candidateId) {
            existingNvSet.add(candidateId.toLowerCase());
            const pretty = candidateId.split('/').pop() || candidateId;
            modelsRegistry.push({
              id: `nvidia:${candidateId}`,
              provider: 'nvidia',
              modelId: candidateId,
              resolvedModelId: candidateId,
              displayName: `${pretty} (NIM Live)`,
              creator: pref.creator,
              inputs: ['Texto'],
              bestUse: pref.bestUse,
              custoZero: true,
              enabled: true,
              priority: pref.priority,
              recommended: true,
              discovered: true,
              status: 'untested',
              latencyMs: null,
              ttftMs: null,
              tokensPerSec: null,
              lastCheckedAt: null,
              lastSuccessAt: null,
              lastError: null,
              cooldownUntil: null,
              successCount: 0,
              failureCount: 0,
            });
            autoAdded += 1;
          }
        }
      }
      providerMeta.nvidia = { lastDiscoveryAt: nowIso, discoveryError: null };
    } catch (err: any) {
      providerMeta.nvidia = {
        lastDiscoveryAt: nowIso,
        discoveryError: err?.message || 'Falha ao consultar catálogo NVIDIA NIM',
      };
    }
  } else {
    modelsRegistry.forEach((m) => {
      if (m.provider === 'nvidia') m.status = 'unconfigured';
    });
  }

  // 3. Atualiza flags de configuração para OpenRouter e Gemini
  modelsRegistry.forEach((m) => {
    if (m.provider === 'openrouter') {
      m.status = isOpenRouterConfigured() ? (m.status === 'unconfigured' ? 'untested' : m.status) : 'unconfigured';
    }
    if (m.provider === 'gemini') {
      m.status = isGeminiConfigured() ? (m.status === 'unconfigured' ? 'untested' : m.status) : 'unconfigured';
    }
  });
}

// =============================================================================
// Execução unitária em cada provedor
// =============================================================================

async function invokeSingleModel(
  entry: AiModelEntry,
  opts: {
    prompt: string;
    systemInstruction: string;
    temperature: number;
    maxTokens: number;
    responseFormatJson?: boolean;
    timeoutMs: number;
    disableThinking?: boolean;
    signal?: AbortSignal;
  }
): Promise<{
  text: string;
  latencyMs: number;
  ttftMs: number;
  tokensPerSec: number | null;
  loadDurationMs?: number | null;
  warmLatencyMs?: number | null;
}> {
  const t0 = Date.now();
  if (opts.signal?.aborted) {
    const abortErr: any = new Error('Requisição cancelada pelo usuário.');
    abortErr.name = 'ClientAbortError';
    throw abortErr;
  }

  const createLinkedAbort = (ms: number) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1500, ms));
    const onExternalAbort = () => controller.abort();
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const cleanup = () => {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onExternalAbort);
    };
    return { controller, cleanup };
  };

  if (entry.provider === 'ollama') {
    const base = getOllamaBaseUrl();
    if (!base) throw new Error('OLLAMA_BASE_URL não configurada no servidor.');
    const preferOpenAi = providerMeta.ollama.ollamaApiMode === 'openai';

    const runOllamaCall = async (mode: 'ollama' | 'openai', includeThinkFlag: boolean) => {
      const remaining = Math.max(2000, opts.timeoutMs - (Date.now() - t0));
      const { controller, cleanup } = createLinkedAbort(remaining);
      try {
        const endpoint = mode === 'openai' ? `${base}/v1/chat/completions` : `${base}/api/chat`;
        const payload =
          mode === 'openai'
            ? {
                model: entry.resolvedModelId,
                messages: [
                  { role: 'system', content: opts.systemInstruction },
                  { role: 'user', content: opts.prompt },
                ],
                stream: false,
                temperature: opts.temperature,
                max_tokens: opts.maxTokens,
                ...(opts.responseFormatJson ? { response_format: { type: 'json_object' } } : {}),
              }
            : {
                model: entry.resolvedModelId,
                messages: [
                  { role: 'system', content: opts.systemInstruction },
                  { role: 'user', content: opts.prompt },
                ],
                stream: false,
                keep_alive: '5m',
                ...(includeThinkFlag && opts.disableThinking ? { think: false } : {}),
                ...(opts.responseFormatJson ? { format: 'json' } : {}),
                options: {
                  temperature: opts.temperature,
                  num_predict: opts.maxTokens,
                },
              };

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: getOllamaHeaders(true),
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const body = await resp.text().catch(() => '');
          const err: any = new Error(`Ollama HTTP ${resp.status}: ${body.slice(0, 150) || resp.statusText}`);
          err.httpStatus = resp.status;
          err.body = body;
          throw err;
        }

        const data: any = await resp.json();
        const rawPrimary =
          mode === 'openai'
            ? String(data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || '')
            : String(data?.message?.content || data?.response || '');
        const rawFallback =
          mode === 'openai'
            ? String(data?.choices?.[0]?.message?.reasoning_content || '')
            : String(data?.message?.thinking || '');
        const text = stripReasoningTags(rawPrimary) || stripReasoningTags(rawFallback);

        return { data, text };
      } finally {
        cleanup();
      }
    };

    const primaryMode: 'ollama' | 'openai' = preferOpenAi ? 'openai' : 'ollama';
    let callResult: { data: any; text: string };
    try {
      callResult = await runOllamaCall(primaryMode, Boolean(opts.disableThinking));
    } catch (err: any) {
      if (opts.signal?.aborted) {
        const abortErr: any = new Error('Requisição cancelada pelo usuário.');
        abortErr.name = 'ClientAbortError';
        throw abortErr;
      }
      // Alguns modelos/versões do Ollama rejeitam "think: false" com HTTP 400 — tenta novamente sem o campo se ainda houver tempo
      const isThinkRejected =
        primaryMode === 'ollama' &&
        Boolean(opts.disableThinking) &&
        err?.httpStatus === 400 &&
        /think/i.test(String(err?.body || err?.message || ''));
      if (isThinkRejected && Date.now() - t0 < opts.timeoutMs * 0.65) {
        callResult = await runOllamaCall('ollama', false);
      } else {
        throw err;
      }
    }

    // Se /api/chat retornou vazio e ainda há folga de tempo, tenta uma única vez sem think
    if (!callResult.text && primaryMode === 'ollama' && !opts.signal?.aborted && Date.now() - t0 < opts.timeoutMs * 0.55) {
      try {
        callResult = await runOllamaCall('ollama', false);
      } catch {
        // segue
      }
      if (!callResult.text && !opts.signal?.aborted && Date.now() - t0 < opts.timeoutMs * 0.7) {
        try {
          callResult = await runOllamaCall('openai', false);
        } catch {
          // mantém erro de resposta vazia abaixo
        }
      }
    }

    const { data, text } = callResult;
    if (!text) {
      throw new Error(`Resposta vazia do Ollama para "${entry.resolvedModelId}".`);
    }

    const totalWallMs = Math.max(1, Date.now() - t0);
    const loadDurationMs =
      typeof data?.load_duration === 'number' && data.load_duration > 0
        ? Math.round(data.load_duration / 1e6)
        : null;
    const promptEvalMs =
      typeof data?.prompt_eval_duration === 'number' && data.prompt_eval_duration > 0
        ? Math.round(data.prompt_eval_duration / 1e6)
        : 0;
    const evalMs =
      typeof data?.eval_duration === 'number' && data.eval_duration > 0
        ? Math.round(data.eval_duration / 1e6)
        : 0;

    // Latência aquecida: desconta o carregamento frio do disco para a VRAM para um ranking justo entre Local e Nuvem
    const warmLatencyMs =
      promptEvalMs + evalMs > 0
        ? Math.max(1, promptEvalMs + evalMs)
        : loadDurationMs !== null && totalWallMs > loadDurationMs + 50
        ? Math.max(1, totalWallMs - loadDurationMs)
        : totalWallMs;

    let tps: number | null = null;
    if (data?.eval_count && data?.eval_duration) {
      tps = Number((data.eval_count / (data.eval_duration / 1e9)).toFixed(1));
    } else if (data?.usage?.completion_tokens) {
      tps = Number((data.usage.completion_tokens / (warmLatencyMs / 1000)).toFixed(1));
    } else {
      const estTokens = Math.max(1, Math.round(text.length / 4));
      tps = Number((estTokens / (warmLatencyMs / 1000)).toFixed(1));
    }

    return {
      text,
      latencyMs: warmLatencyMs,
      ttftMs: promptEvalMs > 0 ? promptEvalMs : warmLatencyMs,
      tokensPerSec: tps,
      loadDurationMs,
      warmLatencyMs,
    };
  }

  if (entry.provider === 'nvidia' || entry.provider === 'openrouter') {
    const isNv = entry.provider === 'nvidia';
    const apiKey = isNv
      ? String(process.env.NVIDIA_API_KEY || '').trim()
      : String(process.env.OPENROUTER_API_KEY || '').trim();
    if (!apiKey) {
      throw new Error(isNv ? 'NVIDIA_API_KEY não configurada.' : 'OPENROUTER_API_KEY não configurada.');
    }

    const base = isNv ? getNvidiaBaseUrl() : DEFAULT_OPENROUTER_BASE_URL;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (!isNv) {
      headers['HTTP-Referer'] = process.env.APP_URL || 'https://pmrc.rj.gov.br';
      headers['X-Title'] = 'Docs PMRC - Rio Claro RJ';
    }

    const { controller, cleanup } = createLinkedAbort(opts.timeoutMs);
    try {
      const payload: Record<string, any> = {
        model: entry.resolvedModelId,
        messages: [
          { role: 'system', content: opts.systemInstruction },
          { role: 'user', content: opts.prompt },
        ],
        temperature: opts.temperature,
        max_tokens: opts.maxTokens,
      };
      if (opts.responseFormatJson) {
        payload.response_format = { type: 'json_object' };
      }
      if (isNv && opts.disableThinking) {
        payload.chat_template_kwargs = { enable_thinking: false };
      }

      const resp = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const body = await resp.text().catch(() => '');
        throw new Error(`HTTP ${resp.status} ${body.slice(0, 150)}`);
      }

      const data: any = await resp.json();
      const rawContent = data?.choices?.[0]?.message?.content;
      const text = typeof rawContent === 'string' ? stripReasoningTags(rawContent) : '';
      if (!text) throw new Error('Resposta vazia retornada pelo modelo.');

      const latencyMs = Math.max(1, Date.now() - t0);
      const completionTokens = Number(data?.usage?.completion_tokens || Math.max(1, Math.round(text.length / 4)));
      const tps = Number((completionTokens / (latencyMs / 1000)).toFixed(1));
      return { text, latencyMs, ttftMs: latencyMs, tokensPerSec: tps };
    } finally {
      cleanup();
    }
  }

  // Google Gemini via Interactions API (store: false)
  const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey || geminiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  const ai = new GoogleGenAI({ apiKey: geminiKey });
  const generationConfig: Record<string, any> = {
    temperature: opts.temperature,
    thinking_level: opts.disableThinking
      ? 'minimal'
      : entry.modelId === 'gemini-4-hydrogen'
      ? 'low'
      : 'minimal',
  };

  const interaction: any = await withTimeout(
    (ai as any).interactions.create({
      model: entry.resolvedModelId,
      input: opts.prompt,
      system_instruction: opts.systemInstruction,
      generation_config: generationConfig,
      store: false,
    }),
    opts.timeoutMs,
    entry.resolvedModelId
  );

  const text = extractTextFromInteraction(interaction);
  if (!text) throw new Error(`Resposta vazia em ${entry.resolvedModelId}`);

  const latencyMs = Math.max(1, Date.now() - t0);
  const outTokens = Number(
    interaction?.usage?.total_output_tokens || Math.max(1, Math.round(text.length / 4))
  );
  const tps = Number((outTokens / (latencyMs / 1000)).toFixed(1));
  return { text, latencyMs, ttftMs: latencyMs, tokensPerSec: tps };
}

// =============================================================================
// Ordenação do Ranking & Seleção de Candidatos com Circuit Breaker
// =============================================================================

function refreshExpiredCooldowns(now = Date.now()): void {
  modelsRegistry.forEach((m) => {
    if (m.status === 'cooldown' && m.cooldownUntil && now >= m.cooldownUntil) {
      m.status = 'online';
      m.cooldownUntil = null;
    }
  });
}

function getProviderTierWeight(provider: AiProviderId, policy: AiRoutingPolicy): number {
  if (policy === 'LOCAL_PRIMEIRO') {
    const order: Record<AiProviderId, number> = { ollama: 0, nvidia: 1, openrouter: 2, gemini: 3 };
    return order[provider];
  }
  if (policy === 'NVIDIA_PRIMEIRO') {
    const order: Record<AiProviderId, number> = { nvidia: 0, ollama: 1, openrouter: 2, gemini: 3 };
    return order[provider];
  }
  // CUSTO_ZERO_AUTO e APENAS_GRATIS: todos os provedores custo zero competem no tier 0 por velocidade/ranking; Google no tier 2
  return provider === 'gemini' ? 2 : 0;
}

function getStatusRankWeight(status: AiModelStatus): number {
  switch (status) {
    case 'online':
      return 0;
    case 'untested':
      return 1;
    case 'testing':
      return 2;
    case 'cooldown':
      return 3;
    case 'offline':
      return 4;
    case 'unconfigured':
      return 5;
  }
}

export function getRankedModels(): AiModelEntry[] {
  refreshExpiredCooldowns();
  const list = [...modelsRegistry];
  const pinnedKey = routerConfig.preferredModelKey;
  list.sort((a, b) => {
    // 0. Se o administrador escolheu um modelo principal fixo (e ele está habilitado/saudável), vai para #1!
    const aPinned =
      pinnedKey && a.id === pinnedKey && a.enabled && a.status !== 'unconfigured' && a.status !== 'offline' && a.status !== 'cooldown'
        ? 0
        : 1;
    const bPinned =
      pinnedKey && b.id === pinnedKey && b.enabled && b.status !== 'unconfigured' && b.status !== 'offline' && b.status !== 'cooldown'
        ? 0
        : 1;
    if (aPinned !== bPinned) return aPinned - bPinned;

    // 1. Habilitados e configurados primeiro
    const aAvail = a.enabled && a.status !== 'unconfigured' ? 0 : 1;
    const bAvail = b.enabled && b.status !== 'unconfigured' ? 0 : 1;
    if (aAvail !== bAvail) return aAvail - bAvail;

    // 2. Política de custo/provedor (sempre mantém gratuitos antes do Google pago)
    const aTier = getProviderTierWeight(a.provider, routerConfig.policy);
    const bTier = getProviderTierWeight(b.provider, routerConfig.policy);
    if (aTier !== bTier) return aTier - bTier;

    // 3. Saúde (online > untested > cooldown > offline)
    const aSt = getStatusRankWeight(a.status);
    const bSt = getStatusRankWeight(b.status);
    if (aSt !== bSt) return aSt - bSt;

    // 4. Se ordenação automática por velocidade está ativa e ambos têm latência medida, vence o mais rápido!
    if (routerConfig.autoSortByRanking && a.latencyMs !== null && b.latencyMs !== null) {
      if (a.latencyMs !== b.latencyMs) return a.latencyMs - b.latencyMs;
    }

    // 5. Desempate por prioridade definida pelo admin
    return a.priority - b.priority;
  });
  return list;
}

function getActiveCandidatesForRequest(
  forceModelKey?: string,
  bypassPolicy?: boolean,
  routingHints?: { preferLocalOllama?: boolean; localOnly?: boolean }
): AiModelEntry[] {
  refreshExpiredCooldowns();

  if (forceModelKey) {
    const exact = modelsRegistry.find((m) => m.id === forceModelKey);
    return exact ? [exact] : [];
  }

  const ranked = getRankedModels();
  const allowGoogle =
    bypassPolicy ||
    (routerConfig.policy !== 'APENAS_GRATIS' && routerConfig.allowGoogleFallback);

  let filtered = ranked.filter((m) => {
    if (!m.enabled) return false;
    if (!isProviderConfigured(m.provider)) return false;
    if (routingHints?.localOnly && m.provider !== 'ollama') return false;
    if (m.provider === 'gemini' && !allowGoogle) return false;
    // Pula modelos em cooldown ativo (a não ser que não sobre nenhum outro)
    if (m.status === 'cooldown' && m.cooldownUntil && Date.now() < m.cooldownUntil) {
      return false;
    }
    return true;
  });

  if (routingHints?.preferLocalOllama && !routingHints?.localOnly) {
    const locals = filtered.filter((m) => m.provider === 'ollama');
    const others = filtered.filter((m) => m.provider !== 'ollama');
    filtered = [...locals, ...others];
  }

  // Se o modelo principal escolhido manualmente está habilitado e não está em cooldown, garante ele como 1ª tentativa (com failover para o resto)
  if (routerConfig.preferredModelKey) {
    const prefIdx = filtered.findIndex((m) => m.id === routerConfig.preferredModelKey);
    if (prefIdx > 0 && (!routingHints?.preferLocalOllama || filtered[prefIdx].provider === 'ollama')) {
      const [pref] = filtered.splice(prefIdx, 1);
      filtered.unshift(pref);
    }
  }

  return filtered;
}

// =============================================================================
// Teste de Saúde / Benchmark de Ranking (Abertura + Sob Demanda)
// =============================================================================

const HEALTH_PROMPT = 'Responda em uma única frase formal: "Serviço de redação oficial operacional."';
const HEALTH_SYSTEM = 'Responda de forma extremamente breve, direta e em português do Brasil.';

export async function benchmarkSingleModel(modelKey: string): Promise<AiModelEntry | null> {
  const entry = await ensureModelInRegistry(modelKey);
  if (!entry) return null;

  if (!isProviderConfigured(entry.provider)) {
    entry.status = 'unconfigured';
    entry.lastError = 'Variável de ambiente não configurada no servidor.';
    entry.lastCheckedAt = new Date().toISOString();
    return entry;
  }

  entry.status = 'testing';
  const checkedAt = new Date().toISOString();
  const timeoutMs = entry.provider === 'ollama' ? 75000 : 14000;
  try {
    const result = await invokeSingleModel(entry, {
      prompt: HEALTH_PROMPT,
      systemInstruction: HEALTH_SYSTEM,
      temperature: 0.1,
      maxTokens: 160,
      timeoutMs,
      disableThinking: true,
    });
    entry.status = 'online';
    entry.latencyMs = result.latencyMs;
    entry.loadDurationMs = result.loadDurationMs ?? null;
    entry.warmLatencyMs = result.warmLatencyMs ?? result.latencyMs;
    entry.ttftMs = result.ttftMs;
    entry.tokensPerSec = result.tokensPerSec;
    entry.lastCheckedAt = checkedAt;
    entry.lastSuccessAt = checkedAt;
    entry.lastError = null;
    entry.cooldownUntil = null;
    entry.successCount += 1;
  } catch (err: any) {
    const rawMsg = String(err?.message || err || 'Erro desconhecido');
    const msg = /abort/i.test(rawMsg)
      ? entry.provider === 'ollama'
        ? `Tempo limite (${Math.round(timeoutMs / 1000)}s) carregando modelo na VRAM local.`
        : 'Tempo limite excedido no provedor.'
      : rawMsg.slice(0, 180);
    entry.status = /429|503|timeout|tempo limite|overloaded|high demand/i.test(msg) ? 'cooldown' : 'offline';
    entry.cooldownUntil =
      entry.status === 'cooldown' ? Date.now() + routerConfig.cooldownSeconds * 1000 : null;
    entry.lastCheckedAt = checkedAt;
    entry.lastError = msg;
    entry.failureCount += 1;
  }
  return entry;
}

export async function runFullModelsRanking(options?: {
  includeGoogle?: boolean;
  ollamaMode?: 'smart' | 'all' | 'none';
}): Promise<AiRouterSnapshot> {
  if (rankingInProgress) {
    return getAiRouterSnapshot();
  }
  rankingInProgress = true;
  try {
    await discoverProviderModels();

    const includeGoogle =
      options?.includeGoogle ??
      (routerConfig.policy !== 'APENAS_GRATIS' && routerConfig.allowGoogleFallback);
    const ollamaMode = options?.ollamaMode ?? 'all';

    const targets = modelsRegistry.filter((m) => {
      if (!m.enabled || !isProviderConfigured(m.provider)) return false;
      if (m.provider === 'gemini' && !includeGoogle) return false;
      return true;
    });

    const cloudTargets = targets.filter((m) => m.provider !== 'ollama');
    let localTargets = targets.filter((m) => m.provider === 'ollama');

    // No modo 'smart' (abertura), evita trocar 6 modelos pesados na GPU de uma vez:
    // testa o que já está carregado na VRAM ou o preferido/mais leve para liberar o sistema em segundos!
    if (ollamaMode === 'none') {
      localTargets = [];
    } else if (ollamaMode === 'smart' && localTargets.length > 1) {
      const vram = await fetchOllamaVramStatus().catch(() => ({ available: false, models: [] as OllamaVramItem[] }));
      const loadedNames = new Set(vram.models.map((v) => v.name.toLowerCase()));
      const alreadyLoaded = localTargets.filter((m) => loadedNames.has(m.modelId.toLowerCase()));
      if (alreadyLoaded.length > 0) {
        localTargets = alreadyLoaded.slice(0, 2);
      } else if (routerConfig.preferredModelKey) {
        const pref = localTargets.find((m) => m.id === routerConfig.preferredModelKey);
        if (pref) {
          localTargets = [pref];
        } else {
          const lightest = [...localTargets].sort((a, b) => (a.sizeGb ?? 999) - (b.sizeGb ?? 999))[0];
          localTargets = lightest ? [lightest] : [];
        }
      } else {
        const lightest = [...localTargets].sort((a, b) => (a.sizeGb ?? 999) - (b.sizeGb ?? 999))[0];
        localTargets = lightest ? [lightest] : [];
      }
    }

    // Testa provedores em nuvem em paralelo (sem disputa de GPU), mas testa modelos Ollama locais em SEQUÊNCIA para não disputar VRAM!
    await Promise.all([
      (async () => {
        for (const loc of localTargets) {
          await benchmarkSingleModel(loc.id);
        }
      })(),
      Promise.all(cloudTargets.map((cld) => benchmarkSingleModel(cld.id))),
    ]);

    lastFullRankingAt = new Date().toISOString();
    bootRankingDone = true;
  } finally {
    rankingInProgress = false;
  }
  return getAiRouterSnapshot();
}

/**
 * Modo Econômico Sob Demanda:
 * Na abertura do servidor, realiza APENAS descoberta passiva de catálogo (lista modelos disponíveis,
 * sem disparar nenhuma chamada de inferência LLM, sem consumir cota e sem carregar a GPU local).
 * Testes de benchmark/ranking só ocorrem quando o administrador clicar em "Rodar Ranking Agora".
 */
export function triggerStartupRankingOnce(): void {
  if (bootRankingDone || rankingInProgress) return;
  bootRankingDone = true;
  setTimeout(() => {
    discoverProviderModels().catch((err) => {
      console.warn('[Roteador IA] Falha na descoberta passiva inicial:', err?.message || err);
    });
  }, 1500);
}

// =============================================================================
// Roteamento Principal com Failover Automático
// =============================================================================

export async function routeTextCompletion(opts: RouteCompletionOptions): Promise<RouteCompletionResult> {
  const startedAt = Date.now();
  const attempts: RouteCompletionResult['attempts'] = [];

  // Garante descoberta inicial (e re-descoberta caso o túnel Ollama tenha voltado)
  await ensureProvidersDiscoveredIfNeeded(Boolean(opts.forceModelKey?.startsWith('ollama:')));

  if (opts.forceModelKey) {
    await ensureModelInRegistry(opts.forceModelKey);
  }

  let candidates = getActiveCandidatesForRequest(opts.forceModelKey, opts.bypassPolicyForTest, {
    preferLocalOllama: opts.preferLocalOllama,
    localOnly: opts.localOnly,
  });

  // Se todos os candidatos ativos estavam em cooldown, tenta mesmo assim os habilitados como última chance
  if (candidates.length === 0 && !opts.forceModelKey) {
    const allowGoogle =
      opts.bypassPolicyForTest ||
      (routerConfig.policy !== 'APENAS_GRATIS' && routerConfig.allowGoogleFallback);
    candidates = getRankedModels().filter(
      (m) =>
        m.enabled &&
        isProviderConfigured(m.provider) &&
        (!opts.localOnly || m.provider === 'ollama') &&
        (m.provider !== 'gemini' || allowGoogle)
    );
  }

  if (candidates.length === 0) {
    routerStats.failedRequests += 1;
    const bloqueouGoogle = routerConfig.policy === 'APENAS_GRATIS' || !routerConfig.allowGoogleFallback;
    return {
      success: false,
      latencyMs: Date.now() - startedAt,
      failoverUsed: false,
      attempts,
      statusCode: 503,
      error: opts.forceModelKey
        ? `O modelo "${opts.forceModelKey}" não está configurado ou acessível neste servidor.`
        : bloqueouGoogle
        ? 'Nenhum modelo gratuito (Ollama Local, NVIDIA NIM ou OpenRouter Free) está configurado ou online no momento. Configure OLLAMA_BASE_URL ou NVIDIA_API_KEY nos Secrets do servidor, ou habilite o fallback Google na Central Técnica.'
        : 'Nenhum provedor de IA configurado no servidor. Configure OLLAMA_BASE_URL, NVIDIA_API_KEY ou GEMINI_API_KEY.',
    };
  }

  let lastError = 'Todos os modelos falharam ao responder.';
  const maxAttempts = opts.maxAttempts && opts.maxAttempts > 0
    ? Math.min(candidates.length, opts.maxAttempts)
    : candidates.length;
  // Se o modelo #1 (ex.: Principal fixado pelo admin) for Ollama local, garante que o teto global comporte o tempo do Ollama + 1 failover em nuvem
  const effectiveMaxTotalMs =
    opts.maxTotalMs && opts.maxTotalMs > 0
      ? candidates[0]?.provider === 'ollama' && opts.ollamaTimeoutMs
        ? Math.max(opts.maxTotalMs, opts.ollamaTimeoutMs + 14000)
        : opts.maxTotalMs
      : null;
  const globalDeadline = effectiveMaxTotalMs !== null ? startedAt + effectiveMaxTotalMs : null;

  for (let idx = 0; idx < maxAttempts; idx++) {
    if (opts.signal?.aborted) {
      return {
        success: false,
        latencyMs: Date.now() - startedAt,
        failoverUsed: idx > 0,
        attempts,
        statusCode: 499,
        error: 'Auditoria cancelada pelo usuário.',
      };
    }

    if (globalDeadline !== null) {
      const remainingGlobalMs = globalDeadline - Date.now();
      if (remainingGlobalMs < 2500) {
        lastError = `Tempo máximo de resposta atingido (${Math.round((effectiveMaxTotalMs || 0) / 1000)}s).`;
        break;
      }
    }

    const candidate = candidates[idx];
    const tAttempt = Date.now();

    const baseAttemptTimeout =
      candidate.provider === 'ollama'
        ? opts.ollamaTimeoutMs ?? Math.max(opts.timeoutMs ?? routerConfig.requestTimeoutMs, 45000)
        : opts.timeoutMs ??
          (candidate.provider === 'gemini' && candidate.modelId === 'gemini-4-hydrogen'
            ? 11000
            : routerConfig.requestTimeoutMs);

    const effectiveTimeoutMs =
      globalDeadline !== null
        ? Math.max(2500, Math.min(baseAttemptTimeout, globalDeadline - Date.now()))
        : baseAttemptTimeout;

    try {
      const result = await invokeSingleModel(candidate, {
        prompt: opts.prompt,
        systemInstruction: opts.systemInstruction,
        temperature: opts.temperature ?? 0.35,
        maxTokens: opts.maxTokens ?? 2048,
        responseFormatJson: opts.responseFormatJson,
        disableThinking: opts.disableThinking,
        signal: opts.signal,
        timeoutMs: effectiveTimeoutMs,
      });

      if (opts.validateResponse && !opts.validateResponse(result.text)) {
        const formatErr: any = new Error('Resposta fora do formato estruturado esperado (JSON incompleto ou inválido).');
        formatErr.isFormatValidationError = true;
        throw formatErr;
      }

      const nowIso = new Date().toISOString();
      candidate.status = 'online';
      candidate.latencyMs =
        candidate.latencyMs === null
          ? result.latencyMs
          : Math.round(candidate.latencyMs * 0.6 + result.latencyMs * 0.4);
      if (result.loadDurationMs !== undefined) {
        candidate.loadDurationMs = result.loadDurationMs;
      }
      candidate.warmLatencyMs = result.warmLatencyMs ?? result.latencyMs;
      candidate.ttftMs = result.ttftMs;
      candidate.tokensPerSec = result.tokensPerSec;
      candidate.lastCheckedAt = nowIso;
      candidate.lastSuccessAt = nowIso;
      candidate.lastError = null;
      candidate.cooldownUntil = null;
      candidate.successCount += 1;

      attempts.push({ modelKey: candidate.id, ok: true, latencyMs: result.latencyMs });

      const failoverUsed = idx > 0;
      routerStats.totalRouted += 1;
      if (candidate.custoZero) routerStats.zeroCostRouted += 1;
      if (failoverUsed) routerStats.failoversRecovered += 1;

      pushHistory({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: nowIso,
        task: opts.task,
        provider: candidate.provider,
        modelId: candidate.resolvedModelId,
        custoZero: candidate.custoZero,
        latencyMs: result.latencyMs,
        failoverUsed,
        attemptedCount: idx + 1,
        success: true,
      });

      return {
        success: true,
        text: result.text,
        provider: candidate.provider,
        modelId: candidate.resolvedModelId,
        displayName: candidate.displayName,
        custoZero: candidate.custoZero,
        latencyMs: result.latencyMs,
        tokensPerSec: result.tokensPerSec,
        failoverUsed,
        attempts,
      };
    } catch (err: any) {
      if (opts.signal?.aborted || err?.name === 'ClientAbortError') {
        return {
          success: false,
          latencyMs: Date.now() - startedAt,
          failoverUsed: idx > 0,
          attempts,
          statusCode: 499,
          error: 'Auditoria cancelada pelo usuário.',
        };
      }

      const attemptMs = Date.now() - tAttempt;
      const errMsg = String(err?.message || err || 'Erro na chamada').slice(0, 180);
      lastError = errMsg;

      // Erro pontual de formato JSON não deve derrubar o modelo principal para outras tarefas por 120s
      if (!err?.isFormatValidationError) {
        candidate.failureCount += 1;
        candidate.lastCheckedAt = new Date().toISOString();
        candidate.lastError = errMsg;
        candidate.status = /404|401|403/i.test(errMsg) ? 'offline' : 'cooldown';
        candidate.cooldownUntil =
          candidate.status === 'cooldown' ? Date.now() + routerConfig.cooldownSeconds * 1000 : null;
      }

      attempts.push({ modelKey: candidate.id, ok: false, latencyMs: attemptMs, error: errMsg });
      console.warn(`[Roteador IA] Failover após falha em ${candidate.id} (${attemptMs}ms): ${errMsg}`);
    }
  }

  routerStats.failedRequests += 1;
  pushHistory({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    task: opts.task,
    provider: candidates[candidates.length - 1].provider,
    modelId: candidates[candidates.length - 1].resolvedModelId,
    custoZero: candidates[candidates.length - 1].custoZero,
    latencyMs: Date.now() - startedAt,
    failoverUsed: candidates.length > 1,
    attemptedCount: candidates.length,
    success: false,
    error: lastError,
  });

  return {
    success: false,
    latencyMs: Date.now() - startedAt,
    failoverUsed: candidates.length > 1,
    attempts,
    statusCode: 503,
    error: opts.forceModelKey
      ? `Falha ao chamar "${opts.forceModelKey}": ${lastError}`
      : 'Os modelos de IA disponíveis estão temporariamente indisponíveis ou sobrecarregados. Seu texto foi preservado — tente novamente em alguns segundos.',
  };
}

function pushHistory(item: AiRouteHistoryItem): void {
  recentHistory.unshift(item);
  if (recentHistory.length > 25) {
    recentHistory.length = 25;
  }
}

// =============================================================================
// Leitura de VRAM do Ollama Local (/api/ps)
// =============================================================================

export async function fetchOllamaVramStatus(): Promise<{ available: boolean; models: OllamaVramItem[]; error?: string }> {
  if (!isOllamaConfigured()) {
    return { available: false, models: [], error: 'OLLAMA_BASE_URL não configurada nos Secrets do servidor.' };
  }
  try {
    const resp = await withTimeout(
      fetch(`${getOllamaBaseUrl()}/api/ps`, { headers: getOllamaHeaders(false) }),
      5000,
      'Ollama /api/ps'
    );
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data: any = await resp.json();
    const list: OllamaVramItem[] = Array.isArray(data?.models)
      ? data.models.map((m: any) => ({
          name: String(m?.name || m?.model || ''),
          sizeVramGb: Number(((Number(m?.size_vram || m?.size || 0)) / 1073741824).toFixed(2)),
          sizeTotalGb: Number(((Number(m?.size || 0)) / 1073741824).toFixed(2)),
          expiresAt: m?.expires_at ? String(m.expires_at) : undefined,
        }))
      : [];
    return { available: true, models: list };
  } catch (err: any) {
    return { available: false, models: [], error: err?.message || 'Não foi possível consultar VRAM do Ollama.' };
  }
}

export async function unloadOllamaModelFromVram(modelName: string): Promise<{ success: boolean; error?: string }> {
  if (!isOllamaConfigured()) {
    return { success: false, error: 'OLLAMA_BASE_URL não configurada nos Secrets do servidor.' };
  }
  const cleanName = String(modelName || '')
    .trim()
    .replace(/^ollama:/, '')
    .slice(0, 140);
  if (!cleanName) {
    return { success: false, error: 'Informe o nome do modelo Ollama para descarregar da VRAM.' };
  }
  try {
    const resp = await withTimeout(
      fetch(`${getOllamaBaseUrl()}/api/generate`, {
        method: 'POST',
        headers: getOllamaHeaders(true),
        body: JSON.stringify({ model: cleanName, keep_alive: 0 }),
      }),
      8000,
      'Ollama /api/generate (unload)'
    );
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Não foi possível descarregar o modelo da VRAM.' };
  }
}

export async function refreshOllamaLocalModels(): Promise<{
  configured: boolean;
  models: AiModelEntry[];
  vram: { available: boolean; models: OllamaVramItem[]; error?: string };
  router: AiRouterSnapshot;
}> {
  await discoverProviderModels();
  const vram = await fetchOllamaVramStatus();
  const router = getAiRouterSnapshot();
  return {
    configured: isOllamaConfigured(),
    models: router.models.filter((m) => m.provider === 'ollama'),
    vram,
    router,
  };
}

export async function setOllamaModelsSelection(input: {
  enabledModelKeys?: string[];
  preferredModelKey?: string | null;
}): Promise<AiRouterSnapshot> {
  if (Array.isArray(input.enabledModelKeys)) {
    await ensureProvidersDiscoveredIfNeeded(true);
    const enabledSet = new Set(input.enabledModelKeys.map((k) => String(k).trim()));
    modelsRegistry.forEach((m) => {
      if (m.provider === 'ollama') {
        m.enabled = enabledSet.has(m.id);
      }
    });
  }
  if (input.preferredModelKey !== undefined) {
    if (input.preferredModelKey === null || input.preferredModelKey === '' || input.preferredModelKey === 'AUTO') {
      routerConfig.preferredModelKey = null;
    } else {
      const target = await ensureModelInRegistry(input.preferredModelKey);
      if (!target) {
        throw new Error(`Modelo "${input.preferredModelKey}" não foi encontrado no catálogo do roteador.`);
      }
      if (!isProviderConfigured(target.provider)) {
        throw new Error(`O provedor "${target.provider}" não está configurado nos Secrets do servidor.`);
      }
      target.enabled = true;
      // Limpa eventual cooldown/offline antigo se o admin acabou de escolher este modelo como principal
      if (target.status === 'cooldown' || target.status === 'offline') {
        target.cooldownUntil = null;
        target.status = 'untested';
        target.lastError = null;
      }
      routerConfig.preferredModelKey = target.id;
    }
  }
  return getAiRouterSnapshot();
}

export async function benchmarkOllamaModelsSequential(modelKeys?: string[]): Promise<AiRouterSnapshot> {
  if (!isOllamaConfigured()) {
    return getAiRouterSnapshot();
  }
  await discoverProviderModels();
  const keySet = Array.isArray(modelKeys) && modelKeys.length > 0 ? new Set(modelKeys) : null;
  const targets = modelsRegistry.filter(
    (m) => m.provider === 'ollama' && (keySet ? keySet.has(m.id) : m.enabled)
  );
  for (const loc of targets) {
    await benchmarkSingleModel(loc.id);
  }
  return getAiRouterSnapshot();
}

// =============================================================================
// Mutações seguras de configuração (sem URLs arbitrárias nem segredos)
// =============================================================================

export async function updateAiRouterConfig(patch: {
  policy?: AiRoutingPolicy;
  allowGoogleFallback?: boolean;
  autoSortByRanking?: boolean;
  cooldownSeconds?: number;
  requestTimeoutMs?: number;
  preferredModelKey?: string | null;
  supportAiEnabled?: boolean;
}): Promise<AiRouterConfigState> {
  const validPolicies: AiRoutingPolicy[] = [
    'CUSTO_ZERO_AUTO',
    'LOCAL_PRIMEIRO',
    'NVIDIA_PRIMEIRO',
    'APENAS_GRATIS',
  ];
  if (patch.policy && validPolicies.includes(patch.policy)) {
    routerConfig.policy = patch.policy;
    if (patch.policy === 'APENAS_GRATIS') {
      routerConfig.allowGoogleFallback = false;
    }
  }
  if (typeof patch.allowGoogleFallback === 'boolean') {
    routerConfig.allowGoogleFallback = patch.allowGoogleFallback;
    if (patch.allowGoogleFallback && routerConfig.policy === 'APENAS_GRATIS') {
      routerConfig.policy = 'CUSTO_ZERO_AUTO';
    }
  }
  if (typeof patch.autoSortByRanking === 'boolean') {
    routerConfig.autoSortByRanking = patch.autoSortByRanking;
  }
  if (typeof patch.cooldownSeconds === 'number' && Number.isFinite(patch.cooldownSeconds)) {
    routerConfig.cooldownSeconds = Math.max(15, Math.min(900, Math.round(patch.cooldownSeconds)));
  }
  if (typeof patch.requestTimeoutMs === 'number' && Number.isFinite(patch.requestTimeoutMs)) {
    routerConfig.requestTimeoutMs = Math.max(5000, Math.min(60000, Math.round(patch.requestTimeoutMs)));
  }
  if (typeof patch.supportAiEnabled === 'boolean') {
    routerConfig.supportAiEnabled = patch.supportAiEnabled;
  }
  if (patch.preferredModelKey !== undefined) {
    if (patch.preferredModelKey === null || patch.preferredModelKey === '' || patch.preferredModelKey === 'AUTO') {
      routerConfig.preferredModelKey = null;
    } else {
      const target = await ensureModelInRegistry(patch.preferredModelKey);
      if (target) {
        target.enabled = true;
        if (target.status === 'cooldown' || target.status === 'offline') {
          target.cooldownUntil = null;
          target.status = isProviderConfigured(target.provider) ? 'untested' : 'unconfigured';
          target.lastError = null;
        }
        routerConfig.preferredModelKey = target.id;
      }
    }
  }
  return { ...routerConfig };
}

export async function updateModelEntrySettings(
  modelKey: string,
  patch: { enabled?: boolean; priority?: number; resetCooldown?: boolean }
): Promise<AiModelEntry | null> {
  const entry = await ensureModelInRegistry(modelKey);
  if (!entry) return null;
  if (typeof patch.enabled === 'boolean') {
    entry.enabled = patch.enabled;
  }
  if (typeof patch.priority === 'number' && Number.isFinite(patch.priority)) {
    entry.priority = Math.max(1, Math.min(999, Math.round(patch.priority)));
  }
  if (patch.resetCooldown) {
    entry.cooldownUntil = null;
    if (entry.status === 'cooldown' || entry.status === 'offline') {
      entry.status = isProviderConfigured(entry.provider) ? 'untested' : 'unconfigured';
      entry.lastError = null;
    }
  }
  return entry;
}

export function registerCustomModelInCatalog(input: {
  provider: 'ollama' | 'nvidia' | 'openrouter';
  modelId: string;
  displayName?: string;
  bestUse?: string;
  inputs?: string[];
}): AiModelEntry {
  const cleanId = String(input.modelId || '')
    .trim()
    .replace(/[^a-zA-Z0-9._:/-]/g, '')
    .slice(0, 120);
  if (!cleanId || cleanId.length < 2) {
    throw new Error('Informe um ID de modelo válido (ex.: nvidia/nemotron-3.5-super-vl-120b-a12b).');
  }

  const key = `${input.provider}:${cleanId}`;
  const existing = modelsRegistry.find((m) => m.id === key);
  if (existing) {
    existing.enabled = true;
    return existing;
  }

  const creatorMap: Record<'ollama' | 'nvidia' | 'openrouter', string> = {
    ollama: 'Servidor Local (Ollama)',
    nvidia: 'NVIDIA NIM',
    openrouter: 'OpenRouter Free',
  };

  const created: AiModelEntry = {
    id: key,
    provider: input.provider,
    modelId: cleanId,
    resolvedModelId: cleanId,
    displayName: String(input.displayName || cleanId).trim().slice(0, 80),
    creator: creatorMap[input.provider],
    inputs: Array.isArray(input.inputs) && input.inputs.length > 0 ? input.inputs.slice(0, 4).map((x) => String(x).slice(0, 20)) : ['Texto'],
    bestUse: String(input.bestUse || 'Modelo adicionado manualmente pela Central Técnica').trim().slice(0, 160),
    custoZero: true,
    enabled: true,
    priority: 25,
    recommended: false,
    discovered: false,
    status: isProviderConfigured(input.provider) ? 'untested' : 'unconfigured',
    latencyMs: null,
    ttftMs: null,
    tokensPerSec: null,
    lastCheckedAt: null,
    lastSuccessAt: null,
    lastError: null,
    cooldownUntil: null,
    successCount: 0,
    failureCount: 0,
  };
  modelsRegistry.push(created);
  return created;
}

// =============================================================================
// Snapshot consolidado para a Central Técnica
// =============================================================================

export function getAiRouterSnapshot(): AiRouterSnapshot {
  const ranked = getRankedModels();
  const activeCandidates = getActiveCandidatesForRequest();
  const champion = activeCandidates.find((m) => m.status === 'online') || activeCandidates[0] || null;

  const providerDefs: Array<{
    provider: AiProviderId;
    label: string;
    custoZero: boolean;
    envHint: string;
    endpointLabel: string;
  }> = [
    {
      provider: 'ollama',
      label: 'Servidor Local (Ollama)',
      custoZero: true,
      envHint: 'OLLAMA_BASE_URL (+ opcional OLLAMA_API_KEY)',
      endpointLabel: isOllamaConfigured() ? maskEndpointHost(getOllamaBaseUrl(), 'Configurado') : 'Não configurado',
    },
    {
      provider: 'nvidia',
      label: 'NVIDIA NIM (Gratuito)',
      custoZero: true,
      envHint: 'NVIDIA_API_KEY (+ opcional NVIDIA_BASE_URL)',
      endpointLabel: maskEndpointHost(getNvidiaBaseUrl(), DEFAULT_NVIDIA_BASE_URL),
    },
    {
      provider: 'openrouter',
      label: 'OpenRouter (:free)',
      custoZero: true,
      envHint: 'OPENROUTER_API_KEY',
      endpointLabel: 'https://openrouter.ai/api/v1',
    },
    {
      provider: 'gemini',
      label: 'Google Gemini (Fallback)',
      custoZero: false,
      envHint: 'GEMINI_API_KEY',
      endpointLabel: 'Google GenAI Interactions API',
    },
  ];

  const providers: AiProviderHealthSummary[] = providerDefs.map((p) => {
    const pModels = ranked.filter((m) => m.provider === p.provider);
    return {
      ...p,
      configured: isProviderConfigured(p.provider),
      modelsCount: pModels.length,
      onlineCount: pModels.filter((m) => m.status === 'online').length,
      lastDiscoveryAt: providerMeta[p.provider].lastDiscoveryAt,
      discoveryError: providerMeta[p.provider].discoveryError,
    };
  });

  return {
    config: { ...routerConfig },
    rankingInProgress,
    lastFullRankingAt,
    bootRankingDone,
    championModelId: champion ? champion.id : null,
    providers,
    models: ranked,
    recentHistory: [...recentHistory],
    stats: { ...routerStats },
  };
}
