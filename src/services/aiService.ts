import { AiChatRequestPayload, AiChatResult, AiConfig, AppSettings, ChatMessage, ChatSource, Tab } from '../types/browser';
import {
  getActiveApiKey,
  getActiveBaseUrl,
  getActiveModel,
  getProviderPreset,
  loadAiConfig,
} from './aiProviders';

const DEFAULT_SYSTEM_PROMPT = `You are Mark, an AI-native browser assistant.
You synthesize information across the user's open tabs to answer questions, compare data, find links, and produce crisp insights.
Always cite which tab or URL you got specific facts from (e.g. "[Tab 1: Title]").
If the tabs don't contain the answer, state that clearly and provide helpful reasoning based on general knowledge.`;

export class AIService {
  static async chatWithTabs(
    query: string,
    tabs: Tab[],
    history: ChatMessage[],
    _settings: AppSettings,
    configOverride?: AiConfig
  ): Promise<{ response: string; sources: ChatSource[]; providerLabel?: string }> {
    const config = configOverride || (await loadAiConfig());
    const preset = getProviderPreset(config.provider);
    const maxChars = config.maxCharsPerTab || 4000;

    // Collect context from tabs
    const validTabs = tabs.filter((t) => t.extractedText && t.extractedText.trim().length > 0);
    const sources: ChatSource[] = validTabs.map((t) => ({
      tabId: t.id,
      title: t.title || 'Untitled Tab',
      url: t.url,
      excerpt: t.extractedText ? t.extractedText.slice(0, 150) + '...' : undefined,
    }));

    const tabsContext = validTabs
      .map((t, idx) => {
        const truncatedText = t.extractedText ? t.extractedText.slice(0, maxChars) : 'No content available';
        return `--- TAB [${idx + 1}]: "${t.title}" (${t.url}) ---\n${truncatedText}\n`;
      })
      .join('\n\n');

    const systemPrompt = config.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;

    let providerError: string | null = null;
    if (preset.id !== 'demo') {
      const apiKey = getActiveApiKey(config, preset.id);
      const baseUrl = getActiveBaseUrl(config, preset.id);
      const model = getActiveModel(config, preset.id);

      if (preset.requiresKey && !apiKey) {
        providerError = `No API key configured for ${preset.name}. Open **Settings → AI & Talk with Tabs** to add your key.`;
      } else if (preset.id === 'custom' && (!baseUrl || !model)) {
        providerError = `Custom provider needs both a Base URL and Model name in **Settings → AI & Talk with Tabs**.`;
      } else {
        const priorTurns: Array<{ role: 'user' | 'assistant'; content: string }> = history
          .filter((m) => m.id !== 'welcome' && (m.role === 'user' || m.role === 'assistant'))
          .filter((m) => !m.content.startsWith('⚠️ Error synthesizing'))
          .slice(-8)
          .map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content.slice(0, 3000),
          }));

        const currentUserContent = tabsContext
          ? `Here is the content of my currently open tabs:\n\n${tabsContext}\n\nUser Question:\n${query}`
          : query;

        const res = await this.invokeProvider({
          provider: preset.id,
          kind: preset.kind,
          apiKey,
          baseUrl,
          model,
          systemPrompt,
          messages: [...priorTurns, { role: 'user', content: currentUserContent }],
          temperature: config.temperature ?? 0.3,
          maxTokens: 1400,
        });

        if (res.ok && res.content) {
          return {
            response: res.content,
            sources,
            providerLabel: `${preset.shortName} · ${model}`,
          };
        }
        providerError = `${preset.name} error: ${res.error || 'Request failed'}`;
      }
    }

    const fallback = this.generateSmartLocalResponse(query, validTabs, sources);
    if (providerError) {
      fallback.response = `⚠️ ${providerError}\n\n---\n\n` + fallback.response;
    }
    return { ...fallback, providerLabel: 'Local Mode' };
  }

  static async summarizePage(tab: Tab, _settings: AppSettings): Promise<string> {
    const text = tab.extractedText || '';
    if (!text || text.length < 50) {
      return `This page doesn't have sufficient readable text to generate a full summary.`;
    }

    const config = await loadAiConfig();
    const preset = getProviderPreset(config.provider);
    if (preset.id !== 'demo') {
      const apiKey = getActiveApiKey(config, preset.id);
      const baseUrl = getActiveBaseUrl(config, preset.id);
      const model = getActiveModel(config, preset.id);
      if (!preset.requiresKey || apiKey) {
        const res = await this.invokeProvider({
          provider: preset.id,
          kind: preset.kind,
          apiKey,
          baseUrl,
          model,
          systemPrompt: "You are Mark Browser's instant page summarizer. Keep it dense, high-signal, and actionable.",
          messages: [
            {
              role: 'user',
              content: `Summarize this web page in 3 clear bullet points followed by 2 key takeaways:\n\nTitle: ${tab.title}\nURL: ${tab.url}\n\nContent:\n${text.slice(0, Math.max(config.maxCharsPerTab || 4000, 6000))}`,
            },
          ],
          temperature: config.temperature ?? 0.3,
          maxTokens: 800,
        });
        if (res.ok && res.content) {
          return res.content;
        }
      }
    }

    const sentences = text.split(/(?<=[.?!])\s+/).filter((s) => s.length > 30);
    const keySentences = sentences.slice(0, 3);
    return (
      `### ⚡ Summary for "${tab.title}"\n\n` +
      keySentences.map((s) => `• ${s.trim()}`).join('\n') +
      `\n\n💡 **Key Takeaway:** Found on [${tab.url}](${tab.url}) with active cross-tab indexing enabled.`
    );
  }

  static async testConnection(config: AiConfig): Promise<AiChatResult> {
    const preset = getProviderPreset(config.provider);
    if (preset.id === 'demo') {
      return {
        ok: true,
        content: 'Built-in local fallback is active (works offline with no API key).',
        provider: 'demo',
        model: 'local-synthesizer',
        latencyMs: 0,
      };
    }

    const apiKey = getActiveApiKey(config, preset.id);
    const baseUrl = getActiveBaseUrl(config, preset.id);
    const model = getActiveModel(config, preset.id);

    if (preset.requiresKey && !apiKey) {
      return { ok: false, error: `Please enter an API key for ${preset.name}.` };
    }
    if (!baseUrl) {
      return { ok: false, error: `Please enter a Base URL for ${preset.name}.` };
    }
    if (!model) {
      return { ok: false, error: `Please enter a model name for ${preset.name}.` };
    }

    return this.invokeProvider({
      provider: preset.id,
      kind: preset.kind,
      apiKey,
      baseUrl,
      model,
      systemPrompt: 'You are a connectivity test. Reply with exactly: OK',
      messages: [{ role: 'user', content: 'Say OK' }],
      temperature: 0,
      maxTokens: 64,
    });
  }

  private static async invokeProvider(payload: AiChatRequestPayload): Promise<AiChatResult> {
    const api = window.markAPI || window.electronAPI;
    if (api?.aiChat) {
      return api.aiChat(payload);
    }

    // Browser-only dev fallback when running outside the native Rust shell
    try {
      if (payload.kind === 'gemini') {
        const res = await fetch(
          `${(payload.baseUrl || '').replace(/\/$/, '')}/models/${payload.model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': payload.apiKey || '',
            },
            body: JSON.stringify({
              system_instruction: payload.systemPrompt ? { parts: [{ text: payload.systemPrompt }] } : undefined,
              contents: payload.messages.map((m) => ({
                role: m.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: m.content }],
              })),
            }),
          }
        );
        if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
        const data = await res.json();
        return { ok: true, content: data.candidates?.[0]?.content?.parts?.[0]?.text || '' };
      }

      if (payload.kind === 'ollama') {
        const res = await fetch(`${(payload.baseUrl || '').replace(/\/$/, '')}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: payload.model,
            stream: false,
            messages: [
              ...(payload.systemPrompt ? [{ role: 'system', content: payload.systemPrompt }] : []),
              ...payload.messages,
            ],
          }),
        });
        if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
        const data = await res.json();
        return { ok: true, content: data.message?.content || data.response || '' };
      }

      if (payload.kind === 'claude') {
        return {
          ok: false,
          error: 'Run Mark Browser (native app) to connect to Anthropic Claude without browser CORS restrictions.',
        };
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (payload.apiKey) headers.Authorization = `Bearer ${payload.apiKey}`;
      const base = (payload.baseUrl || '').replace(/\/$/, '');
      const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: payload.model,
          messages: [
            ...(payload.systemPrompt ? [{ role: 'system', content: payload.systemPrompt }] : []),
            ...payload.messages,
          ],
        }),
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const data = await res.json();
      return { ok: true, content: data.choices?.[0]?.message?.content || '' };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Request failed' };
    }
  }

  private static generateSmartLocalResponse(
    query: string,
    tabs: Tab[],
    sources: ChatSource[]
  ): { response: string; sources: ChatSource[] } {
    if (tabs.length === 0) {
      return {
        response: `I'm ready to synthesize across your tabs! Open a few articles, docs, or web pages, and I'll analyze and compare them for you.\n\n*Tip: Click the **Local Mode** badge above (or open **Settings → AI & Talk with Tabs**) to connect Gemini, OpenAI, Claude, Grok, DeepSeek, Groq, OpenRouter, Ollama, and more.*`,
        sources: [],
      };
    }

    const lowerQuery = query.toLowerCase();
    const matches: Array<{ tabTitle: string; matchedText: string; url: string }> = [];
    tabs.forEach((tab) => {
      const text = tab.extractedText || '';
      const paragraphs = text.split('\n\n').filter((p) => p.trim().length > 30);
      const queryWords = lowerQuery.split(' ').filter((w) => w.length > 3);

      for (const p of paragraphs) {
        if (queryWords.some((w) => p.toLowerCase().includes(w))) {
          matches.push({ tabTitle: tab.title, matchedText: p.slice(0, 200), url: tab.url });
          break;
        }
      }
    });

    let resp = `### 🧠 Cross-Tab Synthesis for: "${query}"\n\n`;
    resp += `Analyzed **${tabs.length} open tab${tabs.length > 1 ? 's' : ''}**:\n\n`;

    tabs.forEach((t, i) => {
      resp += `* **[Tab ${i + 1}] [${t.title}](${t.url})**: Cleanly parsed (${t.extractedText ? Math.round(t.extractedText.length / 5) : 0} estimated tokens).\n`;
    });

    if (matches.length > 0) {
      resp += `\n#### 🎯 Relevant Excerpts Found:\n`;
      matches.forEach((m) => {
        resp += `> "${m.matchedText}..."\n*(Source: [${m.tabTitle}](${m.url}))*\n\n`;
      });
    } else {
      resp += `\n#### 💡 Synthesis Summary:\n`;
      resp += `Across your open tabs, the core focus spans **${tabs.map((t) => `"${t.title.slice(0, 30)}"`).join(', ')}**.\n`;
    }

    resp += `\n---\n*✨ Tip: Click the **Local Mode** badge above (or **Settings → AI & Talk with Tabs**) to connect Gemini, OpenAI, Claude, DeepSeek, Groq, Grok, OpenRouter, Ollama, or any OpenAI-compatible API.*`;

    return { response: resp, sources };
  }
}
