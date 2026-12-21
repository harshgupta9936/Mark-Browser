import React, { useState, useRef, useEffect } from 'react';
import { Search, ArrowUp, Globe } from 'lucide-react';
import { Tab } from '../types/browser';
import { resolveNavigationUrl } from '../services/urlResolver';
import { loadHomescreenPrefs, resolveHomescreenColors, HomescreenPrefs } from '../utils/homescreenThemes';
import markLogo from '../assets/logo.png';

const QUICK_LAUNCH_LINKS = [
  { label: 'Google', url: 'https://www.google.com' },
  { label: 'YouTube', url: 'https://www.youtube.com' },
  { label: 'GitHub', url: 'https://github.com' },
  { label: 'Gmail', url: 'https://mail.google.com' },
  { label: 'Wikipedia', url: 'https://www.wikipedia.org' }
];

interface HomePageProps {
  onNavigate: (url: string) => void;
  onAskAI?: (prompt: string, mode: 'chat-with-tabs' | 'summarize-active') => void;
  openTabs: Tab[];
  searchEngine?: string;
}

export const HomePage: React.FC<HomePageProps> = ({
  onNavigate,
  searchEngine = 'google'
}) => {
  const [query, setQuery] = useState('');
  const [prefs, setPrefs] = useState<HomescreenPrefs>(() => loadHomescreenPrefs());
  const [nowTime, setNowTime] = useState<Date>(() => new Date());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const syncPrefs = () => setPrefs(loadHomescreenPrefs());
    window.addEventListener('mark-homescreen-prefs-updated', syncPrefs as EventListener);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener('mark-homescreen-prefs-updated', syncPrefs as EventListener);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  useEffect(() => {
    if (!prefs.showClock) return;
    setNowTime(new Date());
    const id = window.setInterval(() => setNowTime(new Date()), 15000);
    return () => window.clearInterval(id);
  }, [prefs.showClock]);

  const theme = resolveHomescreenColors(prefs);

  // Shortcut: Press '/' on Home Page to focus the search bar (like YouTube)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== inputRef.current) {
        const tag = document.activeElement?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    const resolved = resolveNavigationUrl(trimmed, searchEngine);
    onNavigate(resolved);
  };

  const getSearchEnginePlaceholder = () => {
    if (searchEngine === 'duckduckgo') return 'Search with DuckDuckGo or enter URL...';
    if (searchEngine === 'bing') return 'Search with Bing or enter URL...';
    return 'Search with Google or enter URL...';
  };

  return (
    <div
      className="flex-1 w-full h-full flex flex-col items-center justify-center p-4 select-none relative overflow-hidden transition-colors duration-300"
      style={{ backgroundColor: theme.bg, color: theme.text }}
    >
      {/* Background Style Layer */}
      {prefs.bgStyle === 'glow' && (
        <div
          className="absolute inset-0 pointer-events-none opacity-40 transition-opacity duration-500"
          style={{
            background: `radial-gradient(circle at 50% 38%, ${theme.accent}45 0%, transparent 62%)`
          }}
        />
      )}
      {prefs.bgStyle === 'mesh' && (
        <div
          className="absolute inset-0 pointer-events-none opacity-45 transition-opacity duration-500"
          style={{
            background: `radial-gradient(circle at 22% 24%, ${theme.accent}42 0%, transparent 48%), radial-gradient(circle at 78% 76%, ${theme.accentSecondary}38 0%, transparent 52%)`
          }}
        />
      )}
      {prefs.bgStyle === 'grid' && (
        <div
          className="absolute inset-0 pointer-events-none opacity-15"
          style={{
            backgroundImage: `linear-gradient(to right, ${theme.muted}33 1px, transparent 1px), linear-gradient(to bottom, ${theme.muted}33 1px, transparent 1px)`,
            backgroundSize: '36px 36px'
          }}
        />
      )}

      <div className="relative z-10 w-full max-w-xl flex flex-col items-center space-y-6 animate-in fade-in zoom-in-95 duration-200">

        {/* Live Clock (Optional) */}
        {prefs.showClock && (
          <div className="flex flex-col items-center space-y-0.5 mb-1">
            <div className="text-4xl font-bold tracking-tight" style={{ color: theme.text }}>
              {nowTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </div>
            <div className="text-xs font-medium" style={{ color: theme.muted }}>
              {nowTime.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
            </div>
          </div>
        )}

        {/* The Mark Custom Logo */}
        <div className="relative flex items-center justify-center">
          {prefs.themeId !== 'stock' && prefs.bgStyle !== 'solid' && (
            <div
              className="absolute inset-0 rounded-full blur-xl opacity-35 pointer-events-none"
              style={{ backgroundColor: theme.accent }}
            />
          )}
          <img
            src={markLogo}
            alt="Mark Logo"
            className="relative w-20 h-20 rounded-full shadow-2xl filter drop-shadow-[0_12px_30px_rgba(0,0,0,0.85)] object-contain transition-transform hover:scale-105 duration-200"
          />
        </div>

        {/* Custom Greeting (Optional) */}
        {prefs.greetingText.trim() && (
          <div className="text-sm font-medium tracking-wide text-center" style={{ color: theme.muted }}>
            {prefs.greetingText}
          </div>
        )}

        {/* Clean Center Search Bar */}
        <div
          className={`w-full transition-all border rounded-2xl p-3 shadow-2xl shadow-black/70 ${
            prefs.cardSurface === 'glass' ? 'backdrop-blur-xl' : ''
          }`}
          style={{
            backgroundColor: prefs.cardSurface === 'glass' ? 'rgba(255,255,255,0.06)' : theme.card,
            borderColor: query && prefs.themeId !== 'stock' ? `${theme.accent}66` : 'rgba(255,255,255,0.08)'
          }}
        >
          <form onSubmit={handleSubmit} className="flex items-center space-x-2.5 px-1.5 py-1">
            <Search className="h-4 w-4 flex-shrink-0" style={{ color: theme.muted }} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={getSearchEnginePlaceholder()}
              autoFocus
              className="w-full bg-transparent text-sm focus:outline-none"
              style={{ color: theme.text }}
            />
            {!query && (
              <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-stone-400 font-mono border border-white/[0.08] select-none" title="Press / to search">
                /
              </kbd>
            )}
            <button
              type="submit"
              disabled={!query.trim()}
              className="h-7 w-7 rounded-lg disabled:opacity-30 flex items-center justify-center text-white transition-all shadow-sm cursor-pointer shrink-0 ml-1"
              style={{
                background:
                  prefs.themeId === 'stock'
                    ? '#343030'
                    : query.trim()
                    ? `linear-gradient(135deg, ${theme.accent}, ${theme.accentSecondary})`
                    : 'rgba(255,255,255,0.12)'
              }}
              title="Search"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </form>
        </div>

        {/* Quick-Launch Shortcuts (Optional) */}
        {prefs.showQuickLinks && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {QUICK_LAUNCH_LINKS.map((link) => (
              <button
                key={link.url}
                type="button"
                onClick={() => onNavigate(link.url)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center space-x-1.5 transition-all hover:scale-105 cursor-pointer ${
                  prefs.cardSurface === 'glass' ? 'backdrop-blur-md' : ''
                }`}
                style={{
                  backgroundColor: prefs.cardSurface === 'glass' ? 'rgba(255,255,255,0.06)' : theme.card,
                  borderColor: 'rgba(255,255,255,0.08)',
                  color: theme.text
                }}
              >
                <Globe className="h-3.5 w-3.5" style={{ color: theme.accent }} />
                <span>{link.label}</span>
              </button>
            ))}
          </div>
        )}

      </div>
    </div>
  );
};
