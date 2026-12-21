import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Eye,
  EyeOff,
  ExternalLink,
  Check,
  AlertCircle,
  Loader2,
  Trash2,
  Sliders,
  Lock,
  Cpu,
  Globe,
  Zap,
  Server,
} from 'lucide-react';
import { AiChatResult, AiConfig, AiProviderId, AppSettings } from '../types/browser';
import {
  AI_PROVIDERS,
  AiProviderPreset,
  DEFAULT_AI_CONFIG,
  getActiveApiKey,
  getActiveBaseUrl,
  getActiveModel,
  getProviderPreset,
  loadAiConfig,
  saveAiConfig,
} from '../services/aiProviders';
import { AIService } from '../services/aiService';

interface AiSettingsSectionProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenUrl: (url: string) => void;
}

const GROUPS: Array<{ id: AiProviderPreset['group']; title: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'recommended', title: 'Popular & Recommended', icon: Zap },
  { id: 'cloud', title: 'More Cloud Providers', icon: Globe },
  { id: 'local', title: 'Local & Private (No API Key)', icon: Server },
  { id: 'custom', title: 'Custom Endpoint', icon: Cpu },
];

export const AiSettingsSection: React.FC<AiSettingsSectionProps> = ({
  settings,
  onUpdateSettings,
  onOpenUrl,
}) => {
  const [config, setConfig] = useState<AiConfig>(DEFAULT_AI_CONFIG);
  const [loaded, setLoaded] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiChatResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAiConfig().then((cfg) => {
      if (!cancelled) {
        setConfig(cfg);
        setLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activePreset = getProviderPreset(config.provider);
  const activeKey = config.apiKeys?.[activePreset.id] || '';
  const activeModel = config.models?.[activePreset.id] ?? activePreset.defaultModel;
  const activeBaseUrl = config.baseUrls?.[activePreset.id] ?? activePreset.defaultBaseUrl;

  const persistConfig = async (next: AiConfig) => {
    setConfig(next);
    setSaving(true);
    setSavedNotice(false);
    const saved = await saveAiConfig(next);
    setSaving(false);
    setSavedNotice(true);
    if (settings.aiProvider !== saved.provider) {
      onUpdateSettings({ ...settings, aiProvider: saved.provider });
    }
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const selectProvider = (id: AiProviderId) => {
    setShowKey(false);
    setTestResult(null);
    const next: AiConfig = { ...config, provider: id };
    persistConfig(next);
  };

  const updateKey = (val: string) => {
    setTestResult(null);
    setConfig((prev) => ({
      ...prev,
      apiKeys: { ...prev.apiKeys, [activePreset.id]: val },
    }));
  };

  const updateModel = (val: string) => {
    setTestResult(null);
    setConfig((prev) => ({
      ...prev,
      models: { ...prev.models, [activePreset.id]: val },
    }));
  };

  const updateBaseUrl = (val: string) => {
    setTestResult(null);
    setConfig((prev) => ({
      ...prev,
      baseUrls: { ...prev.baseUrls, [activePreset.id]: val },
    }));
  };

  const handleSave = async () => {
    await persistConfig(config);
  };

  const handleClearKey = async () => {
    const nextKeys = { ...config.apiKeys };
    delete nextKeys[activePreset.id];
    const next = { ...config, apiKeys: nextKeys };
    setTestResult(null);
    await persistConfig(next);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    await persistConfig(config);
    const res = await AIService.testConnection(config);
    setTesting(false);
    setTestResult(res);
  };

  if (!loaded) {
    return (
      <div className="flex items-center space-x-2 text-xs text-stone-400 py-12">
        <Loader2 className="h-4 w-4 animate-spin text-purple-400" />
        <span>Loading AI provider settings...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center space-x-2">
            <Sparkles className="h-5 w-5 text-purple-400" />
            <span>AI &amp; Talk with Tabs</span>
          </h2>
          <p className="text-xs text-stone-400 mt-1">
            Connect almost any major LLM provider for cross-tab synthesis, summaries, and Q&amp;A.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
              activePreset.id === 'demo'
                ? 'bg-white/[0.04] text-stone-300 border-white/[0.1]'
                : activePreset.requiresKey && !getActiveApiKey(config, activePreset.id)
                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
            }`}
          >
            {activePreset.id === 'demo'
              ? 'Local Fallback'
              : activePreset.requiresKey && !getActiveApiKey(config, activePreset.id)
              ? `${activePreset.shortName} · Needs Key`
              : `${activePreset.shortName} · Active`}
          </span>
        </div>
      </div>

      {/* Active Provider Configuration Card */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <div className={`w-2.5 h-2.5 rounded-full bg-gradient-to-tr ${activePreset.accent}`} />
              <h3 className="text-sm font-semibold text-white">{activePreset.name}</h3>
            </div>
            <p className="text-xs text-stone-400 mt-0.5">{activePreset.tagline}</p>
          </div>
          {activePreset.apiKeyUrl && (
            <button
              type="button"
              onClick={() => onOpenUrl(activePreset.apiKeyUrl!)}
              className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] text-indigo-300 hover:text-indigo-200 flex items-center space-x-1 transition-colors cursor-pointer"
            >
              <span>{activePreset.requiresKey ? 'Get API Key' : 'Download / Docs'}</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>

        {activePreset.id !== 'demo' ? (
          <div className="space-y-4 pt-1">
            {/* API Key Input */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-stone-300 flex items-center justify-between">
                <span>
                  API Key{' '}
                  {!activePreset.requiresKey && <span className="text-stone-500 font-normal">(optional)</span>}
                </span>
                {activeKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center space-x-1 cursor-pointer"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                    <span>Clear key</span>
                  </button>
                )}
              </label>
              <div className="relative flex items-center">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={activeKey}
                  onChange={(e) => updateKey(e.target.value)}
                  onBlur={handleSave}
                  placeholder={activePreset.keyPlaceholder || 'Paste your API key...'}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full px-3 py-2 pr-10 rounded-xl bg-black/40 border border-white/[0.1] focus:border-purple-500/60 focus:outline-none text-xs text-white font-mono placeholder:text-stone-600"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="absolute right-2.5 p-1 text-stone-400 hover:text-stone-200 cursor-pointer"
                  title={showKey ? 'Hide key' : 'Show key'}
                >
                  {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {/* Model Input + Quick Chips */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-stone-300">Model</label>
              <input
                type="text"
                value={activeModel}
                onChange={(e) => updateModel(e.target.value)}
                onBlur={handleSave}
                placeholder={activePreset.defaultModel || 'Enter model name (e.g. gpt-4o-mini)'}
                spellCheck={false}
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-purple-500/60 focus:outline-none text-xs text-white font-mono placeholder:text-stone-600"
              />
              {activePreset.suggestedModels.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activePreset.suggestedModels.map((m) => {
                    const selected = (getActiveModel(config, activePreset.id) || '') === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          const next = {
                            ...config,
                            models: { ...config.models, [activePreset.id]: m },
                          };
                          persistConfig(next);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-purple-500/20 text-purple-200 border-purple-500/40'
                            : 'bg-white/[0.04] text-stone-400 border-white/[0.08] hover:text-stone-200 hover:bg-white/[0.08]'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Base URL (always visible for Ollama/LM Studio/Custom, collapsible otherwise) */}
            {(activePreset.showBaseUrlByDefault || showAdvanced) && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-stone-300">Base URL</label>
                <input
                  type="text"
                  value={activeBaseUrl}
                  onChange={(e) => updateBaseUrl(e.target.value)}
                  onBlur={handleSave}
                  placeholder={activePreset.defaultBaseUrl || 'https://api.example.com/v1'}
                  spellCheck={false}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-purple-500/60 focus:outline-none text-xs text-white font-mono placeholder:text-stone-600"
                />
                <p className="text-[10px] text-stone-500">
                  Default: <code className="text-stone-400">{getActiveBaseUrl({ ...DEFAULT_AI_CONFIG }, activePreset.id) || 'User specified'}</code>
                </p>
              </div>
            )}

            {/* Save + Test Connection Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : savedNotice ? (
                  <Check className="h-3.5 w-3.5" />
                ) : null}
                <span>{savedNotice ? 'Saved' : 'Save Settings'}</span>
              </button>

              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-60 text-stone-200 text-xs font-medium flex items-center space-x-1.5 transition-colors cursor-pointer"
              >
                {testing && <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-300" />}
                <span>{testing ? 'Testing...' : 'Test Connection'}</span>
              </button>

              {!activePreset.showBaseUrlByDefault && (
                <button
                  type="button"
                  onClick={() => setShowAdvanced((s) => !s)}
                  className="ml-auto text-[11px] text-stone-400 hover:text-stone-200 flex items-center space-x-1 cursor-pointer"
                >
                  <Sliders className="h-3 w-3" />
                  <span>{showAdvanced ? 'Hide Base URL' : 'Custom Base URL'}</span>
                </button>
              )}
            </div>

            {/* Test Result Banner */}
            {testResult && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start space-x-2 border ${
                  testResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                }`}
              >
                {testResult.ok ? (
                  <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 break-words">
                  {testResult.ok ? (
                    <span>
                      Connected to <strong>{activePreset.shortName}</strong>
                      {testResult.model ? ` (${testResult.model})` : ''}
                      {typeof testResult.latencyMs === 'number' ? ` in ${testResult.latencyMs} ms` : ''}.
                      {testResult.content ? ` Reply: "${testResult.content.trim().slice(0, 80)}"` : ''}
                    </span>
                  ) : (
                    <span>{testResult.error || 'Connection failed.'}</span>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-xs text-stone-400 bg-black/25 rounded-xl px-3.5 py-3 border border-white/[0.06]">
            Mark is using the built-in offline keyword synthesizer. Pick any provider below and add your API key (or connect Ollama / LM Studio locally) for full natural-language answers across tabs.
          </div>
        )}

        {/* Privacy Note */}
        <div className="flex items-start space-x-2 pt-2 border-t border-white/[0.06] text-[11px] text-stone-500">
          <Lock className="h-3.5 w-3.5 text-stone-400 shrink-0 mt-0.5" />
          <span>
            API keys are saved locally in <code className="text-stone-400">%LOCALAPPDATA%\MarkBrowser\ai_config.json</code>. Requests go directly from Mark&apos;s native Rust core to your chosen provider (no proxy servers, no browser CORS issues).
          </span>
        </div>
      </div>

      {/* Provider Grid */}
      <div className="space-y-5">
        {GROUPS.map((group) => {
          const items = AI_PROVIDERS.filter((p) => p.group === group.id);
          const GroupIcon = group.icon;
          return (
            <div key={group.id} className="space-y-2.5">
              <div className="flex items-center space-x-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                <GroupIcon className="h-3.5 w-3.5 text-purple-400" />
                <span>{group.title}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {items.map((preset) => {
                  const isSelected = config.provider === preset.id;
                  const hasKey = Boolean(getActiveApiKey(config, preset.id));
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => selectProvider(preset.id)}
                      className={`text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col gap-1 ${
                        isSelected
                          ? 'bg-purple-600/15 border-purple-500/50 ring-1 ring-purple-500/30'
                          : 'bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.05] hover:border-white/[0.14]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 bg-gradient-to-tr ${preset.accent}`} />
                          <span className={`text-xs font-semibold truncate ${isSelected ? 'text-white' : 'text-stone-200'}`}>
                            {preset.name}
                          </span>
                        </div>
                        {isSelected ? (
                          <Check className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                        ) : hasKey ? (
                          <span
                            className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                            title="API key saved"
                          />
                        ) : null}
                      </div>
                      <p className="text-[11px] text-stone-400 leading-snug line-clamp-2">{preset.tagline}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Advanced Context & Generation Settings */}
      <div className="rounded-2xl bg-white/[0.025] border border-white/[0.08] p-5 space-y-4">
        <div className="flex items-center space-x-2 text-xs font-semibold text-white">
          <Sliders className="h-4 w-4 text-purple-400" />
          <span>Context &amp; Response Tuning</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-stone-300 font-medium">Max characters per tab</span>
              <span className="font-mono text-purple-300">{config.maxCharsPerTab.toLocaleString()}</span>
            </div>
            <input
              type="range"
              min={1000}
              max={16000}
              step={500}
              value={config.maxCharsPerTab}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, maxCharsPerTab: Number(e.target.value) }))
              }
              onMouseUp={handleSave}
              onTouchEnd={handleSave}
              className="w-full accent-purple-500 cursor-pointer"
            />
            <p className="text-[10px] text-stone-500">Lower saves API tokens &amp; replies faster; higher reads longer pages.</p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-stone-300 font-medium">Temperature</span>
              <span className="font-mono text-purple-300">{config.temperature.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.1}
              value={config.temperature}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, temperature: Number(e.target.value) }))
              }
              onMouseUp={handleSave}
              onTouchEnd={handleSave}
              className="w-full accent-purple-500 cursor-pointer"
            />
            <p className="text-[10px] text-stone-500">0.0–0.3 is crisp &amp; factual; 0.7–1.0 is more creative.</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-stone-300">
            Custom System Instructions <span className="text-stone-500 font-normal">(optional)</span>
          </label>
          <textarea
            rows={3}
            value={config.systemPrompt}
            onChange={(e) => setConfig((prev) => ({ ...prev, systemPrompt: e.target.value }))}
            onBlur={handleSave}
            placeholder="Leave blank to use Mark's default cross-tab citation prompt..."
            className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] focus:border-purple-500/60 focus:outline-none text-xs text-white placeholder:text-stone-600 resize-y"
          />
        </div>
      </div>
    </div>
  );
};
