import { AiChatRequestPayload, AiChatResult, AiConfig, AppSettings, ChatMessage, ChatSource, Tab } from '../types/browser';
import {
  getActiveApiKey,
  getActiveBaseUrl,
  getActiveModel,
  getProviderPreset,
  loadAiConfig,
} from './aiProviders';
import { isPdfUrlOrTab } from './pdfTextCache';

const DEFAULT_SYSTEM_PROMPT = `You are Mark, an AI-native browser assistant.
You synthesize information across the user's open tabs (including web pages and full PDFs) to answer questions, compare data, find links, and produce crisp insights.
Always cite which tab or URL you got specific facts from (e.g. "[Tab 1: Title]").
If the tabs don't contain the answer, state that clearly and provide helpful reasoning based on general knowledge.`;

const GENERAL_SYSTEM_PROMPT = `You are Mark, a fast, helpful AI assistant built into Mark Browser.
Answer the user's question clearly, accurately, and concisely.`;

const STOPWORDS = new Set([
  'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'these', 'those',
  'have', 'has', 'had', 'were', 'was', 'are', 'been', 'being', 'will',
  'would', 'could', 'should', 'about', 'into', 'over', 'after', 'before',
  'between', 'under', 'again', 'then', 'once', 'here', 'there', 'only',
  'also', 'just', 'like', 'make', 'more', 'some', 'very', 'your', 'mine',
  'tell', 'give', 'show', 'find', 'explain', 'write', 'create', 'help',
]);

const TAB_CUE_REGEX =
  /\b(tab|tabs|page|pages|pdf|pdfs|document|documents|doc|docs|paper|article|video|youtube|site|website|webpage|link|url|reference|references|citation|citations|bibliography|section|chapter|paragraph|quote|table|figure|author|authors|conclusion|abstract|intro|introduction|acknowledgement|acknowledgements|summary|summarize|summarise|compare|difference|differences|takeaway|takeaways|highlight|highlights|outline|mentioned|says|said|listed|according|attached|open|opened|reading|watching)\b/i;

const GREETING_REGEX =
  /^(hi|hello|hey|yo|sup|good\s+(morning|afternoon|evening|night)|thanks|thank\s+you|thx|ok|okay|cool|nice|great|awesome|got\s+it|bye|goodbye)[!.?,\s]*$/i;

export function shouldUseTabContext(query: string, tabs: Tab[]): boolean {
  const trimmed = query.trim();
  if (!trimmed || tabs.length === 0) return false;
  if (GREETING_REGEX.test(trimmed)) return false;

  // Explicit reference to tabs, PDFs, pages, sections, citations, summaries, etc.
  if (TAB_CUE_REGEX.test(trimmed)) return true;

  // Check if query shares meaningful keywords with any selected tab's title
  const words = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));

  if (words.length > 0) {
    const titlesBlob = tabs
      .map((t) => `${t.customTitle || ''} ${t.title || ''} ${t.url || ''}`.toLowerCase())
      .join(' ');
    if (words.some((w) => titlesBlob.includes(w))) {
      return true;
    }

    // Check strong phrase/keyword match against cached extracted text (only if already in memory)
    const hitCount = tabs.reduce((acc, t) => {
      const txt = (t.extractedText || '').toLowerCase();
      if (!txt) return acc;
      return acc + words.filter((w) => txt.includes(w)).length;
    }, 0);
    // Require at least 2 keyword hits in page text (avoid triggering on generic words)
    if (hitCount >= 2) return true;
  }

  return false;
}

function buildTabContextText(tab: Tab, maxChars: number): string {
  const raw = tab.extractedText || '';
  if (!raw) return 'No content available';
  const isPdf = isPdfUrlOrTab(tab) || raw.includes('--- Page ');
  // PDFs commonly have References / Conclusions at the very end, so give them a larger budget
  // and preserve both beginning and end when truncating.
  const limit = isPdf ? Math.max(maxChars, 28000) : maxChars;
  if (raw.length <= limit) return raw;
  const headSize = Math.floor(limit * 0.6);
  const tailSize = limit - headSize;
  const omitted = raw.length - headSize - tailSize;
  return `${raw.slice(0, headSize)}\n\n[... ${omitted.toLocaleString()} middle characters omitted to fit context budget ...]\n\n${raw.slice(-tailSize)}`;
}

export class AIService {
  static async chatWithTabs(
    query: string,
    tabs: Tab[],
    history: ChatMessage[],
    _settings: AppSettings,
    configOverride?: AiConfig,
    options?: { skipTabContext?: boolean }
  ): Promise<{
    response: string;
    sources: ChatSource[];
    providerLabel?: string;
    usedTabContext?: boolean;
  }> {
    const config = configOverride || (await loadAiConfig());
    const preset = getProviderPreset(config.provider);
    const maxChars = config.maxCharsPerTab || 4000;
    const skipContext = Boolean(options?.skipTabContext);

    // Collect context from tabs unless fast off-topic bypass is active
    const validTabs = skipContext
      ? []
      : tabs.filter((t) => t.extractedText && t.extractedText.trim().length > 0);
    const sources: ChatSource[] = validTabs.map((t) => ({
      tabId: t.id,
      title: t.customTitle || t.title || 'Untitled Tab',
      url: t.url,
      excerpt: t.extractedText ? t.extractedText.slice(0, 150) + '...' : undefined,
    }));

    const tabsContext = validTabs
      .map((t, idx) => {
        const isPdf = isPdfUrlOrTab(t);
        const label = isPdf ? 'PDF' : 'TAB';
        const snippet = buildTabContextText(t, maxChars);
        return `--- ${label} [${idx + 1}]: "${t.customTitle || t.title}" (${t.url}) ---\n${snippet}\n`;
      })
      .join('\n\n');

    const systemPrompt = skipContext
      ? GENERAL_SYSTEM_PROMPT
      : config.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;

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
            usedTabContext: validTabs.length > 0,
          };
        }
        providerError = `${preset.name} error: ${res.error || 'Request failed'}`;
      }
    }

    const fallback = this.generateSmartLocalResponse(query, validTabs, sources);
    if (providerError) {
      fallback.response = `⚠️ ${providerError}\n\n---\n\n` + fallback.response;
    }
    return { ...fallback, providerLabel: 'Local Mode', usedTabContext: validTabs.length > 0 };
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
