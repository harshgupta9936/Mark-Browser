import React, { useState, useRef, useEffect } from 'react';
import { Tab, ChatMessage, AppSettings } from '../types/browser';
import { AIService, shouldUseTabContext } from '../services/aiService';
import {
  extractPdfTextFromUrl,
  getCachedPdfText,
  isLikelyUuidOrNoiseTitle,
  isPdfUrlOrTab,
} from '../services/pdfTextCache';
import {
  AI_CONFIG_UPDATED_EVENT,
  DEFAULT_AI_CONFIG,
  getActiveModel,
  getProviderPreset,
  isProviderReady,
  loadAiConfig,
} from '../services/aiProviders';
import { AiConfig } from '../types/browser';
import { EXTRACT_PAGE_CONTENT_SCRIPT } from '../services/tabExtractor';
import { 
  Sparkles, X, Send, Bot, User, Layers, ExternalLink, 
  Trash2, Loader2, Settings, Zap, FileText
} from 'lucide-react';

function renderInlineMarkdown(text: string, onOpenUrl?: (url: string) => void): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-black/40 border border-white/[0.08] font-mono text-[10.5px] text-purple-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      return (
        <a
          key={i}
          href={href}
          onClick={(e) => {
            e.preventDefault();
            onOpenUrl?.(href);
          }}
          className="text-indigo-300 hover:text-indigo-200 underline decoration-indigo-400/50 hover:decoration-indigo-300 cursor-pointer"
          title={href}
        >
          {label}
        </a>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function renderMarkdownBlock(content: string, onOpenUrl?: (url: string) => void): React.ReactNode {
  const lines = content.split('\n');
  return (
    <div className="space-y-1 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1.5" />;
        }
        if (/^---+$/.test(line)) {
          return <hr key={idx} className="border-white/[0.1] my-2" />;
        }
        const hMatch = line.match(/^(#{1,4})\s+(.*)$/);
        if (hMatch) {
          const level = hMatch[1].length;
          return (
            <div
              key={idx}
              className={`font-semibold text-white pt-1 ${level <= 2 ? 'text-[13px]' : 'text-[12px]'}`}
            >
              {renderInlineMarkdown(hMatch[2], onOpenUrl)}
            </div>
          );
        }
        if (line.startsWith('> ')) {
          return (
            <blockquote
              key={idx}
              className="pl-2.5 border-l-2 border-purple-400/60 text-slate-300 italic my-1"
            >
              {renderInlineMarkdown(line.slice(2), onOpenUrl)}
            </blockquote>
          );
        }
        const bMatch = line.match(/^([*\-•])\s+(.*)$/);
        if (bMatch) {
          return (
            <div key={idx} className="flex items-start space-x-1.5 pl-1">
              <span className="text-purple-400 shrink-0 leading-relaxed">•</span>
              <span className="flex-1">{renderInlineMarkdown(bMatch[2], onOpenUrl)}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineMarkdown(rawLine, onOpenUrl)}
          </p>
        );
      })}
    </div>
  );
}

interface ChatWithTabsProps {
  isOpen: boolean;
  onClose: () => void;
  tabs: Tab[];
  onSelectTab: (tabId: string) => void;
  onOpenUrl?: (url: string) => void;
  onOpenAiSettings?: () => void;
  settings: AppSettings;
  initialPrompt?: string;
  onPromptConsumed?: () => void;
}

export const ChatWithTabs: React.FC<ChatWithTabsProps> = ({
  isOpen,
  onClose,
  tabs,
  onSelectTab,
  onOpenUrl,
  onOpenAiSettings,
  settings,
  initialPrompt,
  onPromptConsumed
}) => {
  const [messages, setMessages] = useState<Array<ChatMessage & { usedTabContext?: boolean; queryText?: string }>>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hello! I'm **Mark**, your AI browsing partner. Ask me about your open tabs & PDFs — or ask any general question for a fast reply!`,
      timestamp: Date.now()
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Thinking...');
  const [contextMode, setContextMode] = useState<'auto' | 'tabs' | 'off'>('auto');
  const [selectedTabIds, setSelectedTabIds] = useState<Set<string>>(new Set(tabs.map(t => t.id)));
  const [aiConfig, setAiConfig] = useState<AiConfig>(DEFAULT_AI_CONFIG);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const webTabCacheRef = useRef<Map<string, { url: string; title: string; text: string; updatedAt: number }>>(new Map());
  const WEB_CACHE_TTL_MS = 3 * 60 * 1000;

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadAiConfig().then((cfg) => {
        if (active) setAiConfig(cfg);
      });
    };
    refresh();
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<AiConfig>).detail;
      if (detail && active) setAiConfig(detail);
      else refresh();
    };
    window.addEventListener(AI_CONFIG_UPDATED_EVENT, onUpdated);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener(AI_CONFIG_UPDATED_EVENT, onUpdated);
      window.removeEventListener('focus', refresh);
    };
  }, [isOpen]);

  // Keep all tabs selected by default when tabs list changes
  useEffect(() => {
    setSelectedTabIds(new Set(tabs.map(t => t.id)));
  }, [tabs.length]);

  // Handle initial prompt if opened via Omnibar shortcut
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      handleSend(initialPrompt);
      onPromptConsumed?.();
    }
  }, [initialPrompt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const toggleTabSelection = (tabId: string) => {
    const next = new Set(selectedTabIds);
    if (next.has(tabId)) {
      if (next.size > 1) next.delete(tabId); // Keep at least 1 tab selected
    } else {
      next.add(tabId);
    }
    setSelectedTabIds(next);
  };

  const handleSend = async (queryText?: string, forceUseTabs?: boolean) => {
    const textToSend = queryText || input;
    if (!textToSend.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: textToSend.trim(),
      timestamp: Date.now()
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const selectedTabs = tabs.filter(t => selectedTabIds.has(t.id));

      // Attach any already-cached PDF/web text so shouldUseTabContext can inspect it for zero cost
      const hydratedTabs = selectedTabs.map((t) => {
        if (isPdfUrlOrTab(t)) {
          const cachedPdf = getCachedPdfText(t.id, t.url);
          if (cachedPdf?.text) {
            return {
              ...t,
              title: cachedPdf.title && isLikelyUuidOrNoiseTitle(t.title) ? cachedPdf.title : t.title,
              extractedText: cachedPdf.text,
            };
          }
          return t;
        }
        const cachedWeb = webTabCacheRef.current.get(t.id);
        if (cachedWeb && cachedWeb.url === t.url && Date.now() - cachedWeb.updatedAt < WEB_CACHE_TTL_MS) {
          return {
            ...t,
            title: cachedWeb.title || t.title,
            extractedText: cachedWeb.text,
          };
        }
        return t;
      });

      const needsTabContext =
        forceUseTabs === true ||
        contextMode === 'tabs' ||
        (contextMode === 'auto' && shouldUseTabContext(textToSend, hydratedTabs));

      let activeTabsForContext = hydratedTabs;

      if (needsTabContext) {
        setLoadingLabel('Reading & synthesizing tabs...');

        // 1. Extract PDFs directly via pdfjs-dist (if not yet cached)
        const pdfTabsMissing = hydratedTabs.filter(
          (t) => isPdfUrlOrTab(t) && (!t.extractedText || !t.extractedText.trim())
        );
        const pdfExtractedMap = new Map<string, { text: string; title?: string }>();
        if (pdfTabsMissing.length > 0) {
          await Promise.all(
            pdfTabsMissing.map(async (pt) => {
              const res = await extractPdfTextFromUrl(pt.url, pt.id);
              if (res?.text) {
                pdfExtractedMap.set(pt.id, { text: res.text, title: res.title });
              }
            })
          );
        }

        // 2. Only extract web tabs whose cache is missing, stale, or URL changed
        const webTabIdsToFetch = hydratedTabs
          .filter((t) => {
            if (isPdfUrlOrTab(t)) return false;
            if (!t.url || t.url.startsWith('about:') || t.url.startsWith('mark:') || t.isAtHomePage) return false;
            const cached = webTabCacheRef.current.get(t.id);
            return !cached || cached.url !== t.url || Date.now() - cached.updatedAt >= WEB_CACHE_TTL_MS;
          })
          .map((t) => t.id);

        let extractedMap: Record<string, { title?: string; url?: string; text?: string }> = {};
        if (webTabIdsToFetch.length > 0 && window.markAPI?.extractTabsText) {
          try {
            extractedMap = await window.markAPI.extractTabsText(webTabIdsToFetch, EXTRACT_PAGE_CONTENT_SCRIPT);
          } catch {}
        }

        activeTabsForContext = hydratedTabs.map((t) => {
          const pdfExt = pdfExtractedMap.get(t.id);
          if (pdfExt) {
            return {
              ...t,
              title: pdfExt.title && isLikelyUuidOrNoiseTitle(t.title) ? pdfExt.title : t.title,
              extractedText: pdfExt.text,
            };
          }
          const ext = extractedMap[t.id];
          if (ext && typeof ext.text === 'string' && ext.text.trim().length > 0) {
            const title = ext.title || t.title;
            webTabCacheRef.current.set(t.id, {
              url: t.url,
              title,
              text: ext.text,
              updatedAt: Date.now(),
            });
            return {
              ...t,
              title,
              url: ext.url || t.url,
              extractedText: ext.text,
            };
          }
          return t;
        });
      } else {
        setLoadingLabel('Answering directly...');
      }

      const latestConfig = await loadAiConfig();
      setAiConfig(latestConfig);
      const result = await AIService.chatWithTabs(
        textToSend,
        activeTabsForContext,
        messages,
        settings,
        latestConfig,
        { skipTabContext: !needsTabContext }
      );

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: result.response,
          sources: result.sources,
          timestamp: Date.now(),
          usedTabContext: Boolean(result.usedTabContext),
          queryText: textToSend.trim(),
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ Error synthesizing tabs: ${err.message || 'Unknown error'}. Please check your API key in Settings.`,
          timestamp: Date.now()
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <aside className="w-96 h-full flex flex-col bg-[#0f1118]/95 backdrop-blur-2xl border-l border-white/[0.08] shadow-2xl z-40 select-text mark-drawer-in">
      {/* Drawer Header */}
      <div className="h-12 px-4 flex items-center justify-between border-b border-white/[0.08] bg-white/[0.02]">
        <div className="flex items-center space-x-2">
          <div className="p-1 rounded-md bg-purple-500/20 text-purple-300">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-white">Chat with Tabs</h2>
            <p className="text-[10px] text-slate-400">
              Cross-tab synthesis · {selectedTabIds.size} of {tabs.length} tabs active
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-1">
          {onOpenAiSettings && (
            <button
              onClick={onOpenAiSettings}
              className="p-1.5 text-slate-400 hover:text-purple-200 hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
              title="AI Provider & API Key Settings"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={() => setMessages([messages[0]])}
            className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] rounded-md transition-colors"
            title="Clear Chat"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-white/[0.06] rounded-md transition-colors"
            title="Close Panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Active Provider Bar */}
      {(() => {
        const preset = getProviderPreset(aiConfig.provider);
        const ready = isProviderReady(aiConfig, preset.id);
        const model = getActiveModel(aiConfig, preset.id);
        return (
          <button
            type="button"
            onClick={() => onOpenAiSettings?.()}
            className="w-full px-3 py-1.5 border-b border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] flex items-center justify-between text-[10.5px] transition-colors cursor-pointer"
            title="Click to configure AI provider, API key, or model"
          >
            <span className="flex items-center space-x-1.5 min-w-0">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  preset.id === 'demo'
                    ? 'bg-slate-400'
                    : ready
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
                }`}
              />
              <span className="text-slate-300 font-medium truncate">
                {preset.id === 'demo'
                  ? 'Local Mode (no API key)'
                  : ready
                  ? `${preset.shortName} · ${model}`
                  : `${preset.shortName} · Add API key`}
              </span>
            </span>
            <span className="text-indigo-400 shrink-0 ml-2">
              {ready ? 'Change' : 'Configure'}
            </span>
          </button>
        );
      })()}

      {/* Tabs Filter Bar */}
      <div className="px-3 py-2 border-b border-white/[0.06] bg-black/20">
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
          <span>Active Context Tabs:</span>
          <div className="flex items-center space-x-2">
            <div className="flex items-center rounded-md bg-white/[0.05] p-0.5 text-[9.5px]">
              {(['auto', 'tabs', 'off'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setContextMode(m)}
                  className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer capitalize ${
                    contextMode === m
                      ? 'bg-purple-500/30 text-purple-200 font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={
                    m === 'auto'
                      ? 'Smart: skip tab context for off-topic questions'
                      : m === 'tabs'
                      ? 'Always include selected tabs'
                      : 'General chat only (fastest, no tabs)'
                  }
                >
                  {m}
                </button>
              ))}
            </div>
            <button
              onClick={() => setSelectedTabIds(new Set(tabs.map(t => t.id)))}
              className="text-indigo-400 hover:text-indigo-300 text-[10px] underline cursor-pointer"
            >
              All
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
          {tabs.map((tab) => {
            const isSelected = selectedTabIds.has(tab.id);
            const isPdf = isPdfUrlOrTab(tab);
            const pdfCached = isPdf ? getCachedPdfText(tab.id, tab.url) : null;
            const pillTitle =
              tab.customTitle ||
              (isPdf && isLikelyUuidOrNoiseTitle(tab.title) && pdfCached?.title
                ? pdfCached.title
                : tab.title) ||
              'Untitled';
            return (
              <button
                key={tab.id}
                onClick={() => toggleTabSelection(tab.id)}
                className={`flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] transition-all truncate max-w-[170px] cursor-pointer ${
                  isSelected && contextMode !== 'off'
                    ? 'bg-purple-500/20 text-purple-200 border border-purple-500/30'
                    : 'bg-white/[0.04] text-slate-500 border border-white/[0.05] opacity-60'
                }`}
                title={pillTitle}
              >
                {isPdf ? (
                  <FileText className="h-2.5 w-2.5 text-rose-300 shrink-0" />
                ) : (
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isSelected && contextMode !== 'off' ? 'bg-purple-400' : 'bg-slate-600'}`} />
                )}
                <span className="truncate">{pillTitle}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Chat Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex space-x-2.5 mark-msg-in ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
                  <Bot className="h-3.5 w-3.5 text-white" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                  isUser
                    ? 'bg-indigo-600 text-white rounded-br-none shadow-sm'
                    : 'bg-white/[0.06] text-slate-200 border border-white/[0.08] rounded-tl-none shadow-sm'
                }`}
              >
                {/* Render Markdown formatting safely */}
                {renderMarkdownBlock(msg.content, onOpenUrl)}

                {/* Fast Off-Topic Mode Notice */}
                {!isUser && msg.id !== 'welcome' && msg.usedTabContext === false && msg.queryText && (
                  <div className="mt-2 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-400">
                    <span className="flex items-center space-x-1">
                      <Zap className="h-2.5 w-2.5 text-amber-300" />
                      <span>Fast reply · skipped tabs</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSend(msg.queryText, true)}
                      className="text-indigo-400 hover:text-indigo-300 underline cursor-pointer"
                    >
                      Re-ask with tabs
                    </button>
                  </div>
                )}

                {/* Sources / Tab Citations */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-1">
                    <p className="text-[10px] font-semibold text-slate-400 flex items-center space-x-1">
                      <Layers className="h-3 w-3" />
                      <span>Citations & Tab Sources:</span>
                    </p>
                    <div className="flex flex-col space-y-1">
                      {msg.sources.map((src, idx) => (
                        <div
                          key={idx}
                          onClick={() => onSelectTab(src.tabId)}
                          className="flex items-center justify-between px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer text-[10px] text-indigo-300 transition-colors"
                        >
                          <span className="truncate max-w-[200px]">{src.title}</span>
                          <ExternalLink className="h-2.5 w-2.5 text-slate-400 flex-shrink-0" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {isUser && (
                <div className="w-6 h-6 rounded-full bg-slate-700 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <User className="h-3.5 w-3.5 text-slate-300" />
                </div>
              )}
            </div>
          );
        })}

        {isLoading && (
          <div className="flex space-x-2.5 items-center text-slate-400 text-xs py-2 mark-msg-in">
            <div className="w-6 h-6 rounded-full bg-purple-600/30 flex items-center justify-center">
              <Loader2 className="h-3.5 w-3.5 text-purple-400 animate-spin" />
            </div>
            <span>{loadingLabel}</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompt Starters */}
      <div className="px-3 py-1.5 border-t border-white/[0.04] flex items-center space-x-1 overflow-x-auto text-[11px] no-scrollbar">
        <button
          onClick={() => handleSend('Compare the key arguments across all open tabs.')}
          className="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 flex-shrink-0 transition-colors"
        >
          ⚖️ Compare Tabs
        </button>
        <button
          onClick={() => handleSend('What are the main action items or takeaways?')}
          className="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 flex-shrink-0 transition-colors"
        >
          📌 Key Takeaways
        </button>
      </div>

      {/* Input Field */}
      <div className="p-3 border-t border-white/[0.08] bg-black/30">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center space-x-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about these tabs..."
            disabled={isLoading}
            className="flex-1 bg-white/[0.06] border border-white/[0.1] focus:border-purple-500 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="p-2 bg-gradient-to-tr from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 disabled:opacity-40 text-white rounded-xl transition-all shadow-md flex-shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </aside>
  );
};
