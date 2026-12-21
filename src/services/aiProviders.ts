import { AiConfig, AiProviderId } from '../types/browser';

export type AiDialect = 'local-fallback' | 'gemini' | 'claude' | 'ollama' | 'openai-compat';

export interface AiProviderPreset {
  id: AiProviderId;
  name: string;
  shortName: string;
  group: 'recommended' | 'cloud' | 'local' | 'custom';
  tagline: string;
  kind: AiDialect;
  requiresKey: boolean;
  defaultBaseUrl: string;
  showBaseUrlByDefault: boolean;
  defaultModel: string;
  suggestedModels: string[];
  apiKeyUrl?: string;
  keyPlaceholder?: string;
  accent: string;
}

export const AI_PROVIDERS: AiProviderPreset[] = [
  {
    id: 'demo',
    name: 'Built-in Local Fallback',
    shortName: 'Local Mode',
    group: 'recommended',
    tagline: 'Offline keyword & excerpt synthesizer — no API key required.',
    kind: 'local-fallback',
    requiresKey: false,
    defaultBaseUrl: '',
    showBaseUrlByDefault: false,
    defaultModel: 'local-synthesizer',
    suggestedModels: [],
    accent: 'from-slate-500 to-slate-700',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    group: 'recommended',
    tagline: 'Fast, huge context window, generous free tier on AI Studio.',
    kind: 'gemini',
    requiresKey: true,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    showBaseUrlByDefault: false,
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'AIza...',
    accent: 'from-blue-500 to-cyan-400',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    group: 'recommended',
    tagline: 'GPT-4o mini, GPT-4.1, and o-series reasoning models.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.openai.com/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'sk-...',
    accent: 'from-emerald-500 to-teal-400',
  },
  {
    id: 'claude',
    name: 'Anthropic Claude',
    shortName: 'Claude',
    group: 'recommended',
    tagline: 'Strong writing, synthesis, and careful reading across tabs.',
    kind: 'claude',
    requiresKey: true,
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'claude-sonnet-4-20250514',
    suggestedModels: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    keyPlaceholder: 'sk-ant-...',
    accent: 'from-amber-500 to-orange-500',
  },
  {
    id: 'grok',
    name: 'xAI Grok',
    shortName: 'Grok',
    group: 'cloud',
    tagline: 'Grok models directly via xAI API.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.x.ai/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'grok-3-mini',
    suggestedModels: ['grok-3-mini', 'grok-3'],
    apiKeyUrl: 'https://console.x.ai/',
    keyPlaceholder: 'xai-...',
    accent: 'from-zinc-400 to-zinc-600',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    group: 'cloud',
    tagline: 'Low-cost DeepSeek Chat and Reasoner models.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.deepseek.com',
    showBaseUrlByDefault: false,
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    apiKeyUrl: 'https://platform.deepseek.com/api_keys',
    keyPlaceholder: 'sk-...',
    accent: 'from-indigo-500 to-blue-600',
  },
  {
    id: 'groq',
    name: 'Groq',
    shortName: 'Groq',
    group: 'cloud',
    tagline: 'Ultra-fast inference for Llama, Qwen, and Gemma.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'llama-3.3-70b-versatile',
    suggestedModels: ['llama-3.3-70b-versatile', 'qwen-qwq-32b', 'gemma2-9b-it'],
    apiKeyUrl: 'https://console.groq.com/keys',
    keyPlaceholder: 'gsk_...',
    accent: 'from-orange-500 to-red-500',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    shortName: 'Mistral',
    group: 'cloud',
    tagline: 'European flagship models with fast responses.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'mistral-small-latest',
    suggestedModels: ['mistral-small-latest', 'mistral-large-latest', 'codestral-latest'],
    apiKeyUrl: 'https://console.mistral.ai/api-keys/',
    keyPlaceholder: 'API key...',
    accent: 'from-amber-400 to-rose-500',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    shortName: 'Perplexity',
    group: 'cloud',
    tagline: 'Sonar models with built-in web grounding.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.perplexity.ai',
    showBaseUrlByDefault: false,
    defaultModel: 'sonar',
    suggestedModels: ['sonar', 'sonar-pro'],
    apiKeyUrl: 'https://www.perplexity.ai/settings/api',
    keyPlaceholder: 'pplx-...',
    accent: 'from-cyan-500 to-teal-500',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    group: 'cloud',
    tagline: 'One key for 100+ models (Claude, GPT, Gemini, DeepSeek, Llama).',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'openai/gpt-4o-mini',
    suggestedModels: [
      'openai/gpt-4o-mini',
      'anthropic/claude-sonnet-4',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-chat',
    ],
    apiKeyUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-or-v1-...',
    accent: 'from-purple-500 to-pink-500',
  },
  {
    id: 'together',
    name: 'Together AI',
    shortName: 'Together',
    group: 'cloud',
    tagline: 'Fast open-weights hosting for Llama, Qwen, and more.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.together.xyz/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    suggestedModels: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct-Turbo',
    ],
    apiKeyUrl: 'https://api.together.xyz/settings/api-keys',
    keyPlaceholder: 'API key...',
    accent: 'from-sky-500 to-indigo-500',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    shortName: 'Cohere',
    group: 'cloud',
    tagline: 'Command A & R+ models tuned for RAG and summaries.',
    kind: 'openai-compat',
    requiresKey: true,
    defaultBaseUrl: 'https://api.cohere.ai/compatibility/v1',
    showBaseUrlByDefault: false,
    defaultModel: 'command-a-03-2025',
    suggestedModels: ['command-a-03-2025', 'command-r-plus'],
    apiKeyUrl: 'https://dashboard.cohere.com/api-keys',
    keyPlaceholder: 'API key...',
    accent: 'from-rose-400 to-emerald-400',
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    shortName: 'Ollama',
    group: 'local',
    tagline: 'Run Llama, Qwen, Gemma, or Mistral locally — free & private.',
    kind: 'ollama',
    requiresKey: false,
    defaultBaseUrl: 'http://localhost:11434',
    showBaseUrlByDefault: true,
    defaultModel: 'llama3.2',
    suggestedModels: ['llama3.2', 'qwen2.5', 'gemma3', 'mistral'],
    apiKeyUrl: 'https://ollama.com/download',
    keyPlaceholder: 'Optional token',
    accent: 'from-slate-300 to-slate-500',
  },
  {
    id: 'lmstudio',
    name: 'LM Studio (Local)',
    shortName: 'LM Studio',
    group: 'local',
    tagline: 'Connect to LM Studio local server (OpenAI-compatible).',
    kind: 'openai-compat',
    requiresKey: false,
    defaultBaseUrl: 'http://localhost:1234/v1',
    showBaseUrlByDefault: true,
    defaultModel: 'local-model',
    suggestedModels: ['local-model'],
    apiKeyUrl: 'https://lmstudio.ai/',
    keyPlaceholder: 'Optional API key',
    accent: 'from-violet-500 to-indigo-600',
  },
  {
    id: 'custom',
    name: 'Custom (OpenAI-Compatible)',
    shortName: 'Custom',
    group: 'custom',
    tagline: 'Any endpoint using /chat/completions (Fireworks, vLLM, Azure, etc.).',
    kind: 'openai-compat',
    requiresKey: false,
    defaultBaseUrl: '',
    showBaseUrlByDefault: true,
    defaultModel: '',
    suggestedModels: [],
    keyPlaceholder: 'Optional API key',
    accent: 'from-fuchsia-500 to-purple-600',
  },
];

export const DEFAULT_AI_CONFIG: AiConfig = {
  provider: 'demo',
  apiKeys: {},
  models: {},
  baseUrls: {},
  maxCharsPerTab: 4000,
  temperature: 0.3,
  systemPrompt: '',
};

export const AI_CONFIG_UPDATED_EVENT = 'mark:ai-config-updated';
const AI_CONFIG_STORAGE_KEY = 'mark_ai_config';

export function getProviderPreset(id: string): AiProviderPreset {
  return AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS[0];
}

export function getActiveApiKey(cfg: AiConfig, providerId: AiProviderId = cfg.provider): string {
  return (cfg.apiKeys?.[providerId] || '').trim();
}

export function getActiveModel(cfg: AiConfig, providerId: AiProviderId = cfg.provider): string {
  const saved = (cfg.models?.[providerId] || '').trim();
  if (saved) return saved;
  return getProviderPreset(providerId).defaultModel;
}

export function getActiveBaseUrl(cfg: AiConfig, providerId: AiProviderId = cfg.provider): string {
  const saved = (cfg.baseUrls?.[providerId] || '').trim();
  if (saved) return saved;
  return getProviderPreset(providerId).defaultBaseUrl;
}

export function isProviderReady(cfg: AiConfig, providerId: AiProviderId = cfg.provider): boolean {
  const preset = getProviderPreset(providerId);
  if (preset.id === 'demo') return false;
  if (preset.requiresKey && !getActiveApiKey(cfg, providerId)) return false;
  if (preset.id === 'custom' && (!getActiveBaseUrl(cfg, providerId) || !getActiveModel(cfg, providerId))) {
    return false;
  }
  return true;
}

function normalizeConfig(raw: any): AiConfig {
  const provider =
    raw && typeof raw.provider === 'string' && AI_PROVIDERS.some((p) => p.id === raw.provider)
      ? (raw.provider as AiProviderId)
      : 'demo';
  return {
    provider,
    apiKeys: raw && typeof raw.apiKeys === 'object' && raw.apiKeys ? { ...raw.apiKeys } : {},
    models: raw && typeof raw.models === 'object' && raw.models ? { ...raw.models } : {},
    baseUrls: raw && typeof raw.baseUrls === 'object' && raw.baseUrls ? { ...raw.baseUrls } : {},
    maxCharsPerTab:
      typeof raw?.maxCharsPerTab === 'number' && Number.isFinite(raw.maxCharsPerTab)
        ? Math.min(32000, Math.max(500, Math.round(raw.maxCharsPerTab)))
        : 4000,
    temperature:
      typeof raw?.temperature === 'number' && Number.isFinite(raw.temperature)
        ? Math.min(2, Math.max(0, raw.temperature))
        : 0.3,
    systemPrompt: typeof raw?.systemPrompt === 'string' ? raw.systemPrompt : '',
  };
}

function readLegacyFallback(): AiConfig {
  try {
    const raw = localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (raw) return normalizeConfig(JSON.parse(raw));
  } catch {}
  try {
    const rawSettings = localStorage.getItem('mark_browser_settings');
    if (rawSettings) {
      const s = JSON.parse(rawSettings);
      const apiKeys: Record<string, string> = {};
      if (s.geminiApiKey) apiKeys.gemini = s.geminiApiKey;
      if (s.openaiApiKey) apiKeys.openai = s.openaiApiKey;
      if (s.claudeApiKey) apiKeys.claude = s.claudeApiKey;
      const baseUrls: Record<string, string> = {};
      if (s.ollamaEndpoint) baseUrls.ollama = s.ollamaEndpoint;
      return normalizeConfig({
        provider: s.aiProvider || 'demo',
        apiKeys,
        baseUrls,
      });
    }
  } catch {}
  return { ...DEFAULT_AI_CONFIG };
}

export async function loadAiConfig(): Promise<AiConfig> {
  const api = window.markAPI || window.electronAPI;
  if (api?.getAiConfig) {
    try {
      const nativeCfg = await api.getAiConfig();
      if (nativeCfg && typeof nativeCfg === 'object') {
        const normalized = normalizeConfig(nativeCfg);
        // Migrate legacy localStorage keys once if native config is still completely empty
        const hasNativeKeys = Object.values(normalized.apiKeys).some((v) => v && v.trim());
        if (!hasNativeKeys && normalized.provider === 'demo') {
          const legacy = readLegacyFallback();
          if (legacy.provider !== 'demo' || Object.keys(legacy.apiKeys).length > 0) {
            await saveAiConfig(legacy);
            return legacy;
          }
        }
        return normalized;
      }
    } catch {}
  }
  return readLegacyFallback();
}

export async function saveAiConfig(cfg: AiConfig): Promise<AiConfig> {
  const normalized = normalizeConfig(cfg);
  const api = window.markAPI || window.electronAPI;
  if (api?.saveAiConfig) {
    try {
      await api.saveAiConfig(normalized);
    } catch {}
  }
  // Keep a backup copy only when running outside the native shell
  if (!api?.saveAiConfig) {
    try {
      localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
  } else {
    try {
      localStorage.removeItem(AI_CONFIG_STORAGE_KEY);
    } catch {}
  }
  try {
    window.dispatchEvent(new CustomEvent(AI_CONFIG_UPDATED_EVENT, { detail: normalized }));
  } catch {}
  return normalized;
}
