import React, { useState, useRef, useEffect } from 'react';
import { Tab } from '../types/browser';
import { Search, Globe, Clock, ChevronRight, Shield, Bookmark, Blocks, Download, X } from 'lucide-react';

interface DiaDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  tabs: Tab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab?: (id: string) => void;
  onNewTab: (url?: string) => void;
  recentlyClosed: { url: string; title: string; favicon?: string }[];
  onOpenIncognito?: () => void;
  onOpenBookmarks?: () => void;
  onOpenExtensions?: () => void;
  onOpenPDFStudio?: () => void;
  onOpenChatWithTabs?: () => void;
  onOpenDownloads?: () => void;
}

export const DiaDropdown: React.FC<DiaDropdownProps> = ({
  isOpen,
  onClose,
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  recentlyClosed,
  onOpenIncognito,
  onOpenBookmarks,
  onOpenExtensions,
  onOpenPDFStudio,
  onOpenChatWithTabs,
  onOpenDownloads
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      const syncRect = () => {
        if (dropdownRef.current) {
          const r = dropdownRef.current.getBoundingClientRect();
          window.markAPI?.setOverlayOpen?.('dia-dropdown', true, {
            x: Math.max(0, r.left),
            y: Math.max(0, r.top),
            width: r.width,
            height: r.height,
            radius: 12
          });
        }
      };
      const raf = requestAnimationFrame(syncRect);
      const ro = new ResizeObserver(syncRect);
      if (dropdownRef.current) ro.observe(dropdownRef.current);
      return () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        window.markAPI?.setOverlayOpen?.('dia-dropdown', false);
      };
    } else {
      setSearchQuery('');
      window.markAPI?.setOverlayOpen?.('dia-dropdown', false);
    }
  }, [isOpen, tabs.length, searchQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const unsubGlobal = window.markAPI?.onGlobalPointerDown?.(onClose);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      unsubGlobal?.();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const query = searchQuery.toLowerCase().trim();

  // Active / Running Open tabs: unpinned tabs or pinned tabs explicitly opened by the user
  const openTabs = tabs.filter((t) => !t.isPinned || t.hasBeenOpened);
  const filteredTabs = openTabs.filter(
    (t) => (t.title && t.title.toLowerCase().includes(query)) || (t.url && t.url.toLowerCase().includes(query))
  );

  // Dormant pinned tabs: only surfaced when user explicitly searches for them
  const dormantPinnedTabs = tabs.filter((t) => t.isPinned && !t.hasBeenOpened);
  const filteredDormantPins = query
    ? dormantPinnedTabs.filter(
        (t) => (t.title && t.title.toLowerCase().includes(query)) || (t.url && t.url.toLowerCase().includes(query))
      )
    : [];

  const filteredRecentlyClosed = recentlyClosed.filter(
    (r) => (r.title && r.title.toLowerCase().includes(query)) || (r.url && r.url.toLowerCase().includes(query))
  );

  return (
    <>
      {/* Transparent backdrop to dismiss on click outside without half-dimming TopBar */}
      <div className="fixed inset-0 z-50 bg-transparent" onClick={onClose} />

      {/* Floating Dia Menu */}
      <div
        ref={dropdownRef}
        className="absolute left-2.5 top-10 w-80 bg-[#171414] border border-white/[0.10] rounded-xl shadow-2xl z-50 overflow-hidden text-xs text-stone-300 flex flex-col max-h-[82vh] animate-in fade-in duration-100 select-none"
      >
        {/* Top Search Input */}
        <div className="p-2 border-b border-white/[0.06]">
          <div className="flex items-center px-2 py-1.5 rounded-lg bg-[#221f1f] border border-white/[0.06] focus-within:border-white/[0.18] transition-colors">
            <Search className="h-3.5 w-3.5 text-stone-500 mr-2 flex-shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tabs"
              className="w-full bg-transparent text-xs text-stone-200 placeholder-stone-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Scrollable Items Container */}
        <div className="overflow-y-auto flex-1 p-1.5 space-y-3 custom-scrollbar">
          {/* Section 1: OPEN TABS */}
          {filteredTabs.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-stone-500 uppercase">
                Open Tabs
              </div>
              <div className="space-y-0.5">
                {filteredTabs.map((tab) => {
                  const isActive = tab.id === activeTabId;
                  const isGmail = tab.id === 'pin-gmail' || tab.url.includes('mail.google.com') || (tab.title && tab.title.toLowerCase().includes('gmail'));
                  const isDrive = tab.id === 'pin-drive' || tab.url.includes('drive.google.com') || (tab.title && tab.title.toLowerCase().includes('drive'));

                  return (
                    <div
                      key={tab.id}
                      onClick={() => {
                        onSelectTab(tab.id);
                        onClose();
                      }}
                      className={`group w-full flex items-center space-x-2 px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white/[0.08] text-white font-medium'
                          : 'hover:bg-white/[0.05] text-stone-300 hover:text-white'
                      }`}
                    >
                      {/* Favicon or custom icon */}
                      {tab.customIcon ? (
                        /^(data:image\/|https?:\/\/)/i.test(tab.customIcon) ? (
                          <img src={tab.customIcon} alt="" className="h-4 w-4 flex-shrink-0 rounded-sm object-contain" />
                        ) : (
                          <span className="h-4 w-4 flex-shrink-0 flex items-center justify-center text-xs">{tab.customIcon}</span>
                        )
                      ) : isGmail ? (
                        <div className="h-4 w-4 flex-shrink-0 flex items-center justify-center">
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24">
                            <path fill="#EA4335" d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                          </svg>
                        </div>
                      ) : isDrive ? (
                        <div className="h-4 w-4 flex-shrink-0 flex items-center justify-center">
                          <svg className="h-3.5 w-3.5" viewBox="0 0 87.3 78">
                            <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.9 2.5 3.2 3.3l16.3-28.2H0c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
                            <path d="M43.65 25 27.35 53.2h32.7l16.3-28.2c-.8-1.4-1.9-2.5-3.2-3.3H14.15c1.3.8 2.4 1.9 3.2 3.3z" fill="#00ac47"/>
                            <path d="m73.55 76.8c1.3-.8 2.4-1.9 3.2-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H53.65l5.85 10.15 14.05 13.65z" fill="#ea4335"/>
                            <path d="M43.65 25 59.95 53.2h26.2c0-1.55-.4-3.1-1.2-4.5L58.1 3.3C57.3 1.9 56.2.8 54.9 0L43.65 19.5z" fill="#ffba00"/>
                          </svg>
                        </div>
                      ) : tab.favicon ? (
                        <img src={tab.favicon} alt="" className="h-3.5 w-3.5 rounded flex-shrink-0" />
                      ) : (
                        <div className="h-2 w-2 rounded-full bg-stone-500 mx-1 flex-shrink-0" />
                      )}
                      <span className="truncate flex-1 text-[11px]">
                        {tab.customTitle || (tab.isAtHomePage ? 'New Tab' : tab.title) || 'New Tab'}
                      </span>
                      {onCloseTab && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseTab(tab.id);
                          }}
                          className="opacity-60 group-hover:opacity-100 p-0.5 rounded hover:bg-white/[0.12] text-stone-400 hover:text-white transition-all flex-shrink-0 cursor-pointer"
                          title={tab.isPinned ? 'Close tab (keep pinned icon)' : 'Close tab'}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section: PINNED APPS (Shown when user searches for them) */}
          {filteredDormantPins.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-stone-500 uppercase">
                Pinned Apps
              </div>
              <div className="space-y-0.5">
                {filteredDormantPins.map((tab) => {
                  const isGmail = tab.id === 'pin-gmail' || tab.url.includes('mail.google.com') || (tab.title && tab.title.toLowerCase().includes('gmail'));
                  const isDrive = tab.id === 'pin-drive' || tab.url.includes('drive.google.com') || (tab.title && tab.title.toLowerCase().includes('drive'));

                  return (
                    <button
                      key={tab.id}
                      onClick={() => {
                        onSelectTab(tab.id);
                        onClose();
                      }}
                      className="w-full flex items-center space-x-2 px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.05] text-stone-300 hover:text-white transition-colors"
                    >
                      {tab.customIcon ? (
                        /^(data:image\/|https?:\/\/)/i.test(tab.customIcon) ? (
                          <img src={tab.customIcon} alt="" className="h-4 w-4 flex-shrink-0 rounded-sm object-contain" />
                        ) : (
                          <span className="h-4 w-4 flex-shrink-0 flex items-center justify-center text-xs">{tab.customIcon}</span>
                        )
                      ) : isGmail ? (
                        <div className="h-4 w-4 flex-shrink-0 flex items-center justify-center">
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24">
                            <path fill="#EA4335" d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                          </svg>
                        </div>
                      ) : isDrive ? (
                        <div className="h-4 w-4 flex-shrink-0 flex items-center justify-center">
                          <svg className="h-3.5 w-3.5" viewBox="0 0 87.3 78">
                            <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.9 2.5 3.2 3.3l16.3-28.2H0c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
                            <path d="M43.65 25 27.35 53.2h32.7l16.3-28.2c-.8-1.4-1.9-2.5-3.2-3.3H14.15c1.3.8 2.4 1.9 3.2 3.3z" fill="#00ac47"/>
                            <path d="m73.55 76.8c1.3-.8 2.4-1.9 3.2-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H53.65l5.85 10.15 14.05 13.65z" fill="#ea4335"/>
                            <path d="M43.65 25 59.95 53.2h26.2c0-1.55-.4-3.1-1.2-4.5L58.1 3.3C57.3 1.9 56.2.8 54.9 0L43.65 19.5z" fill="#ffba00"/>
                          </svg>
                        </div>
                      ) : tab.favicon ? (
                        <img src={tab.favicon} alt="" className="h-3.5 w-3.5 rounded flex-shrink-0" />
                      ) : (
                        <div className="h-2 w-2 rounded-full bg-stone-500 mx-1 flex-shrink-0" />
                      )}
                      <span className="truncate flex-1 text-[11px]">{tab.customTitle || tab.title || tab.url}</span>
                      <span className="text-[10px] text-stone-500 px-1.5 py-0.5 rounded bg-white/[0.04]">Launch</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Section 2: RECENTLY CLOSED */}
          <div>
            <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-stone-500 uppercase">
              Recently Closed
            </div>
            <div className="space-y-0.5">
              {filteredRecentlyClosed.length > 0 ? (
                filteredRecentlyClosed.slice(0, 5).map((item, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      onNewTab(item.url);
                      onClose();
                    }}
                    className="w-full flex items-center space-x-2 px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.05] text-stone-400 hover:text-stone-200 transition-colors"
                  >
                    <Clock className="h-3 w-3 text-stone-500 flex-shrink-0" />
                    <span className="truncate flex-1 text-[11px]">{item.title || item.url}</span>
                  </button>
                ))
              ) : (
                <div className="px-2 py-1 text-[11px] text-stone-600 italic">No closed tabs yet</div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Quick Tools Bar */}
        <div className="p-1.5 border-t border-white/[0.06] bg-[#141212] flex items-center justify-between text-[11px]">
          <button
            onClick={() => {
              onOpenIncognito?.();
              onClose();
            }}
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-stone-400 hover:text-purple-300 flex items-center space-x-1.5 transition-colors"
            title="Open Incognito / Private Window"
          >
            <Shield className="h-3 w-3 text-purple-400" />
            <span>Incognito</span>
          </button>

          <button
            onClick={() => {
              onOpenBookmarks?.();
              onClose();
            }}
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-stone-400 hover:text-amber-300 flex items-center space-x-1.5 transition-colors"
            title="Bookmarks"
          >
            <Bookmark className="h-3 w-3 text-amber-400" />
            <span>Bookmarks</span>
          </button>

          <button
            onClick={() => {
              onOpenExtensions?.();
              onClose();
            }}
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-stone-400 hover:text-sky-300 flex items-center space-x-1.5 transition-colors cursor-pointer"
            title="Chrome Extensions"
          >
            <Blocks className="h-3 w-3 text-sky-400" />
            <span>Extensions</span>
          </button>

          <button
            onClick={() => {
              onOpenDownloads?.();
              onClose();
            }}
            className="px-2 py-1 rounded hover:bg-white/[0.06] text-stone-400 hover:text-emerald-300 flex items-center space-x-1.5 transition-colors cursor-pointer"
            title="Downloads"
          >
            <Download className="h-3 w-3 text-emerald-400" />
            <span>Downloads</span>
          </button>
        </div>
      </div>
    </>
  );
};
