import React, { useState, useEffect, useRef } from 'react';
import { Search, Sparkles, Globe, FileText, ArrowRight, CornerDownLeft, Layers, Compass, ExternalLink } from 'lucide-react';
import { Tab } from '../types/browser';
import { resolveNavigationUrl } from '../services/urlResolver';

interface OmnibarProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (url: string) => void;
  onAskAI: (prompt: string, mode: 'chat-with-tabs' | 'summarize-active') => void;
  currentUrl: string;
  tabs: Tab[];
  onSelectTab: (id: string) => void;
  searchEngine?: string;
}

export const Omnibar: React.FC<OmnibarProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onAskAI,
  currentUrl,
  tabs,
  onSelectTab,
  searchEngine = 'google'
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const searchEngineLabel =
    searchEngine === 'duckduckgo' ? 'DuckDuckGo' : searchEngine === 'bing' ? 'Bing' : 'Google';

  // Determine if query resolves to a direct URL/scheme instead of a web search
  const isUrl = (text: string) => {
    const t = text.trim();
    if (!t || t.includes(' ')) return false;
    const resolved = resolveNavigationUrl(t, searchEngine);
    return (
      !resolved.includes('google.com/search?q=') &&
      !resolved.includes('duckduckgo.com/?q=') &&
      !resolved.includes('bing.com/search?q=')
    );
  };

  const isQuestionOrCommand = (text: string) => {
    const lower = text.toLowerCase().trim();
    return lower.startsWith('what') ||
           lower.startsWith('how') ||
           lower.startsWith('why') ||
           lower.startsWith('compare') ||
           lower.startsWith('summarize') ||
           lower.startsWith('explain') ||
           lower.startsWith('find') ||
           lower.includes('?') ||
           lower.startsWith('/ai') ||
           lower.startsWith('ask:');
  };

  // Build suggestions list
  const suggestions: Array<{
    id: string;
    type: 'nav' | 'ai-tabs' | 'ai-summarize' | 'search' | 'switch-tab';
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    action: () => void;
  }> = [];

  const trimmed = query.trim();

  if (trimmed.length > 0) {
    // 1. Direct Navigate or Web Search (respects user's selected search engine)
    const resolvedUrl = resolveNavigationUrl(trimmed, searchEngine);
    if (isUrl(trimmed)) {
      suggestions.push({
        id: 'direct-nav',
        type: 'nav',
        title: `Navigate to ${trimmed}`,
        subtitle: resolvedUrl,
        icon: <Globe className="h-4 w-4 text-emerald-400" />,
        action: () => { onNavigate(resolvedUrl); onClose(); }
      });
    } else {
      suggestions.push({
        id: 'web-search',
        type: 'search',
        title: `Search ${searchEngineLabel} for "${trimmed}"`,
        subtitle: 'Web Search',
        icon: <Search className="h-4 w-4 text-sky-400" />,
        action: () => {
          onNavigate(resolvedUrl);
          onClose();
        }
      });
    }

    // 2. Chat with Tabs / AI synthesis
    suggestions.push({
      id: 'ai-chat-tabs',
      type: 'ai-tabs',
      title: `Ask all tabs: "${trimmed}"`,
      subtitle: `Synthesize answers across ${tabs.length} open tab${tabs.length > 1 ? 's' : ''}`,
      icon: <Sparkles className="h-4 w-4 text-purple-400" />,
      action: () => {
        onAskAI(trimmed, 'chat-with-tabs');
        onClose();
      }
    });

    // 3. Filter open tabs matching query
    const matchingTabs = tabs.filter(t => 
      t.title.toLowerCase().includes(trimmed.toLowerCase()) || 
      t.url.toLowerCase().includes(trimmed.toLowerCase())
    );
    matchingTabs.forEach(tab => {
      suggestions.push({
        id: `tab-${tab.id}`,
        type: 'switch-tab',
        title: `Switch to: ${tab.title || 'Untitled'}`,
        subtitle: tab.url,
        icon: <Layers className="h-4 w-4 text-indigo-400" />,
        action: () => {
          onSelectTab(tab.id);
          onClose();
        }
      });
    });
  } else {
    // Default quick suggestions when empty
    suggestions.push(
      {
        id: 'quick-summarize',
        type: 'ai-summarize',
        title: 'Summarize Active Page',
        subtitle: 'Extract 3 core takeaways and actionable insights',
        icon: <FileText className="h-4 w-4 text-indigo-400" />,
        action: () => {
          onAskAI('Summarize this page in 3 bullet points with key takeaways.', 'summarize-active');
          onClose();
        }
      },
      {
        id: 'quick-chat-tabs',
        type: 'ai-tabs',
        title: 'Chat Across All Tabs',
        subtitle: `Cross-tab intelligence over ${tabs.length} open tabs`,
        icon: <Sparkles className="h-4 w-4 text-purple-400" />,
        action: () => {
          onAskAI('Synthesize and compare the key themes across my open tabs.', 'chat-with-tabs');
          onClose();
        }
      },
      {
        id: 'quick-hacker-news',
        type: 'nav',
        title: 'Open Hacker News',
        subtitle: 'news.ycombinator.com',
        icon: <Compass className="h-4 w-4 text-orange-400" />,
        action: () => {
          onNavigate('https://news.ycombinator.com');
          onClose();
        }
      },
      {
        id: 'quick-github',
        type: 'nav',
        title: 'Open GitHub',
        subtitle: 'github.com',
        icon: <ExternalLink className="h-4 w-4 text-slate-300" />,
        action: () => {
          onNavigate('https://github.com');
          onClose();
        }
      }
    );
  }

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestions[selectedIndex]) {
        suggestions[selectedIndex].action();
      } else if (trimmed) {
        onNavigate(resolveNavigationUrl(trimmed, searchEngine));
        onClose();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-md z-50 flex items-start justify-center pt-24 px-4 transition-all animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl glass-dropdown rounded-2xl overflow-hidden shadow-2xl omnibar-glow border border-white/[0.12] transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Omnibar Input Field */}
        <div className="flex items-center px-4 py-3.5 border-b border-white/[0.08] bg-white/[0.02]">
          {isQuestionOrCommand(query) ? (
            <Sparkles className="h-5 w-5 text-purple-400 mr-3 animate-pulse flex-shrink-0" />
          ) : (
            <Search className="h-5 w-5 text-slate-400 mr-3 flex-shrink-0" />
          )}

          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type a URL, search query, or ask Mark anything across tabs..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
          />

          <kbd className="hidden sm:inline-flex items-center space-x-1 px-2 py-0.5 text-[10px] font-mono text-slate-400 bg-white/[0.06] rounded border border-white/[0.08]">
            <span>ESC</span>
          </kbd>
        </div>

        {/* Suggestion Chips / Action Modes */}
        <div className="px-3 py-2 flex items-center space-x-2 border-b border-white/[0.04] bg-black/20 overflow-x-auto text-xs">
          <button
            onClick={() => {
              if (query) onAskAI(query, 'chat-with-tabs');
              else onAskAI('Summarize and compare my open tabs', 'chat-with-tabs');
              onClose();
            }}
            className="flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 transition-colors"
          >
            <Sparkles className="h-3 w-3" />
            <span>Chat with Tabs</span>
          </button>

          <button
            onClick={() => {
              onAskAI('Summarize this page in 3 bullet points with key takeaways.', 'summarize-active');
              onClose();
            }}
            className="flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 transition-colors"
          >
            <FileText className="h-3 w-3" />
            <span>Summarize Page</span>
          </button>

          <span className="text-[10px] text-slate-500 ml-auto hidden sm:inline">
            ↑↓ to navigate · ↵ to open
          </span>
        </div>

        {/* Suggestions List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {suggestions.map((item, index) => {
            const isSelected = index === selectedIndex;
            return (
              <div
                key={item.id}
                onClick={item.action}
                onMouseEnter={() => setSelectedIndex(index)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl cursor-pointer text-xs transition-all ${
                  isSelected
                    ? 'bg-white/[0.12] text-white shadow-sm border border-white/[0.15]'
                    : 'text-slate-300 hover:bg-white/[0.05] border border-transparent'
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="p-1.5 rounded-lg bg-white/[0.06] flex-shrink-0">
                    {item.icon}
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium truncate text-white">{item.title}</p>
                    <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                  </div>
                </div>

                {isSelected && (
                  <CornerDownLeft className="h-3.5 w-3.5 text-slate-400 flex-shrink-0 ml-2" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
