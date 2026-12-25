import React, { useEffect, useRef, useState } from 'react';
import { Tab, AppSettings } from '../types/browser';
import { HomePage } from './HomePage';
import { PDFStudio } from './PDFStudio';
import { FullSettings } from './FullSettings';
import { DiaExtensionsPage } from './DiaExtensionsPage';
import { X, ArrowLeftRight, Globe, Loader2 } from 'lucide-react';
import { getCachedOrPredictedSiteColor, saveSiteColorToCache } from '../utils/colorUtils';
import { isLikelyUuidOrNoiseTitle, isPdfUrlOrTab } from '../services/pdfTextCache';

interface WebViewContainerProps {
  tabs: Tab[];
  activeTabId: string;
  splitTabId?: string | null;
  activeSplitPane?: 'left' | 'right';
  onFocusSplitPane?: (pane: 'left' | 'right') => void;
  onCloseSplit?: () => void;
  onCloseSplitPane?: (pane: 'left' | 'right') => void;
  onSwapSplitPanes?: () => void;
  onSelectTab?: (id: string) => void;
  onUpdateTab: (id: string, updates: Partial<Tab>) => void;
  onNewTabWithUrl: (url: string) => void;
  onOpenOmnibar: () => void;
  onAskAI: (prompt: string, mode: 'chat-with-tabs' | 'summarize-active') => void;
  navTrigger?: { action: 'back' | 'forward' | 'reload'; timestamp: number };
  onCloseTab?: (id: string) => void;
  settings?: AppSettings;
  onUpdateSettings?: (newSettings: AppSettings) => void;
}

const isTabInternalPage = (tab?: Tab) => {
  if (!tab) return true;
  const isEmpty = !tab.url || tab.url === 'about:blank' || tab.url === '';
  const isSettings = tab.url.startsWith('mark://settings') || tab.url.startsWith('about:settings');
  const isHistory = tab.url === 'mark://history' || tab.url === 'about:history';
  const isExtensions =
    tab.url === 'mark://extensions' ||
    tab.url === 'about:extensions' ||
    tab.url === 'chrome://extensions';
  const isPDF = isPdfUrlOrTab(tab);
  return isEmpty || Boolean(tab.isAtHomePage) || isSettings || isHistory || isExtensions || isPDF;
};

// Single Tab Content Component
const SingleTabItem: React.FC<{
  tab: Tab;
  isDisplayed: boolean;
  isFocused: boolean;
  tabs: Tab[];
  onUpdateTab: (id: string, updates: Partial<Tab>) => void;
  onNewTabWithUrl: (url: string) => void;
  onAskAI: (prompt: string, mode: 'chat-with-tabs' | 'summarize-active') => void;
  navTrigger?: { action: 'back' | 'forward' | 'reload'; timestamp: number };
  onCloseTab?: (id: string) => void;
  settings?: AppSettings;
  onUpdateSettings?: (newSettings: AppSettings) => void;
  paneStyle?: React.CSSProperties;
  onClick?: () => void;
  registerPaneRef?: (tabId: string, el: HTMLDivElement | null) => void;
  rustSyncedUrlsRef?: React.MutableRefObject<Map<string, string>>;
}> = ({
  tab,
  isDisplayed,
  isFocused,
  tabs,
  onUpdateTab,
  onNewTabWithUrl,
  onAskAI,
  navTrigger,
  onCloseTab,
  settings,
  onUpdateSettings,
  paneStyle,
  onClick,
  registerPaneRef,
  rustSyncedUrlsRef
}) => {
  const paneRef = useRef<HTMLDivElement>(null);
  const lastLoadedUrlRef = useRef<string>(tab.url);
  const lastHandledNavTriggerRef = useRef<number>(navTrigger?.timestamp || 0);

  const isEmptyTab = !tab.url || tab.url === 'about:blank' || tab.url === '';
  const isSettings = tab.url.startsWith('mark://settings') || tab.url.startsWith('about:settings');
  const isHistory = tab.url === 'mark://history' || tab.url === 'about:history';
  const isExtensions =
    tab.url === 'mark://extensions' ||
    tab.url === 'about:extensions' ||
    tab.url === 'chrome://extensions';
  const isPDF = isPdfUrlOrTab(tab);

  const isInternalPage = isEmptyTab || tab.isAtHomePage || isSettings || isHistory || isExtensions || isPDF;

  useEffect(() => {
    registerPaneRef?.(tab.id, paneRef.current);
    return () => registerPaneRef?.(tab.id, null);
  }, [tab.id, registerPaneRef]);

  // Handle external navigation (e.g. user typed in address bar or Omnibar), ignoring URL echoes already reported by Rust
  useEffect(() => {
    if (!isFocused || isInternalPage) return;

    if (tab.url && tab.url !== lastLoadedUrlRef.current) {
      const lastFromRust = rustSyncedUrlsRef?.current?.get(tab.id);
      lastLoadedUrlRef.current = tab.url;
      if (lastFromRust === tab.url) {
        return;
      }
      window.markAPI?.navigateTab?.(tab.id, tab.url);
    }
  }, [tab.url, isFocused, isInternalPage, tab.id, rustSyncedUrlsRef]);

  // Instantaneous theme color prediction
  useEffect(() => {
    if (tab.url && !tab.url.startsWith('about:') && !tab.url.startsWith('mark:')) {
      const instantColor = getCachedOrPredictedSiteColor(tab.url);
      if (instantColor && !tab.themeColor) {
        onUpdateTab(tab.id, { themeColor: instantColor });
      }
    }
  }, [tab.url]);

  // Handle back / forward / reload triggers on focused tab (never replay stale triggers on mount or tab switch)
  useEffect(() => {
    if (!navTrigger || navTrigger.timestamp <= lastHandledNavTriggerRef.current) return;
    lastHandledNavTriggerRef.current = navTrigger.timestamp;
    if (!isFocused) return;

    if (isInternalPage) {
      if ((isSettings || isHistory) && !tab.isAtHomePage) {
        return;
      }
      if (navTrigger.action === 'back' && !tab.isAtHomePage) {
        onUpdateTab(tab.id, { isAtHomePage: true, canGoBack: false, canGoForward: Boolean(tab.url && tab.url !== 'about:blank') });
      } else if (navTrigger.action === 'forward' && tab.isAtHomePage && tab.url && tab.url !== 'about:blank') {
        onUpdateTab(tab.id, { isAtHomePage: false, canGoBack: true });
      }
      return;
    }

    if (navTrigger.action === 'back') {
      window.markAPI?.goBack?.(tab.id);
    } else if (navTrigger.action === 'forward') {
      window.markAPI?.goForward?.(tab.id);
    } else if (navTrigger.action === 'reload') {
      window.markAPI?.reload?.(tab.id);
    }
  }, [navTrigger]);

  // Pinned tabs that have not been clicked/opened yet must not mount
  if (tab.isPinned && !tab.hasBeenOpened && !isDisplayed) {
    return null;
  }

  return (
    <div
      ref={paneRef}
      onClick={onClick}
      className={`flex flex-col transition-opacity duration-150 ${
        isDisplayed ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: isDisplayed ? 10 : 0,
        opacity: isDisplayed ? 1 : 0,
        pointerEvents: isDisplayed ? 'auto' : 'none',
        display: isDisplayed ? 'flex' : 'none',
        ...paneStyle
      }}
    >
      {(isEmptyTab || tab.isAtHomePage) ? (
        <HomePage
          onNavigate={(url) => {
            onUpdateTab(tab.id, { url, isLoading: true, isAtHomePage: false });
            lastLoadedUrlRef.current = url;
            window.markAPI?.navigateTab?.(tab.id, url);
          }}
          onAskAI={onAskAI}
          openTabs={tabs.filter((t) => !t.isPinned || t.hasBeenOpened || t.id === tab.id)}
          searchEngine={settings?.searchEngine}
        />
      ) : isPDF ? (
        <PDFStudio
          tabId={tab.id}
          documentTitle={tab.title || 'PDF Studio Document'}
          fileUrl={
            tab.url && tab.url !== 'mark://pdf'
              ? (tab.url.startsWith('http') || tab.url.startsWith('file:') || tab.url.startsWith('blob:')
                  ? tab.url
                  : 'file:///' + tab.url.replace(/\\/g, '/'))
              : undefined
          }
          onClose={() => {
            if (onCloseTab) {
              onCloseTab(tab.id);
            } else {
              onUpdateTab(tab.id, { url: '', title: 'New Tab' });
            }
          }}
          onOpenFile={(newUrl, newTitle) => {
            onUpdateTab(tab.id, { url: newUrl, title: newTitle, extractedText: undefined });
          }}
          onOpenNewTab={(targetUrl) => {
            onNewTabWithUrl(targetUrl);
          }}
          onTextExtracted={(text, _pageCount, metaTitle) => {
            const updates: Partial<Tab> = { extractedText: text, isLoading: false };
            if (metaTitle && isLikelyUuidOrNoiseTitle(tab.title)) {
              updates.title = metaTitle;
            }
            onUpdateTab(tab.id, updates);
          }}
        />
      ) : isExtensions ? (
        <DiaExtensionsPage
          onNavigateToUrl={(targetUrl) => onNewTabWithUrl(targetUrl)}
          onClose={() => {
            if (onCloseTab) {
              onCloseTab(tab.id);
            } else {
              onUpdateTab(tab.id, { url: '', title: 'New Tab' });
            }
          }}
          isTabMode={true}
        />
      ) : isSettings || isHistory ? (
        <FullSettings
          isTabMode={true}
          navTrigger={navTrigger}
          isFocused={isFocused}
          onReturnHome={() => {
            onUpdateTab(tab.id, {
              isAtHomePage: true,
              canGoBack: false,
              canGoForward: Boolean(tab.url && tab.url !== 'about:blank')
            });
          }}
          initialSection={(() => {
            if (isHistory) return 'history';
            const m = tab.url.match(/[?&]section=([a-z]+)/i);
            const s = m?.[1]?.toLowerCase();
            if (
              s === 'appearance' ||
              s === 'ai' ||
              s === 'shields' ||
              s === 'search' ||
              s === 'history' ||
              s === 'downloads' ||
              s === 'extensions' ||
              s === 'startup' ||
              s === 'about'
            ) {
              return s;
            }
            return 'appearance';
          })()}
          initialExtensionsView={/[?&]view=shortcuts/i.test(tab.url) ? 'shortcuts' : 'list'}
          settings={settings || {
            aiProvider: 'demo',
            geminiApiKey: '',
            openaiApiKey: '',
            claudeApiKey: '',
            ollamaEndpoint: '',
            searchEngine: 'google',
            theme: 'liquid-glass'
          }}
          onUpdateSettings={onUpdateSettings || (() => {})}
          onNavigateToUrl={(targetUrl) => onNewTabWithUrl(targetUrl)}
          onClose={() => {
            if (onCloseTab) {
              onCloseTab(tab.id);
            } else {
              onUpdateTab(tab.id, { url: '', title: 'New Tab' });
            }
          }}
        />
      ) : (
        /* Native Chromium Viewport Placeholder: Rust child webview renders directly over this rect */
        <div className="w-full h-full flex-1 bg-transparent" />
      )}
    </div>
  );
};

export const WebViewContainer: React.FC<WebViewContainerProps> = ({
  tabs,
  activeTabId,
  splitTabId,
  activeSplitPane = 'left',
  onFocusSplitPane,
  onCloseSplit,
  onCloseSplitPane,
  onSwapSplitPanes,
  onSelectTab,
  onUpdateTab,
  onNewTabWithUrl,
  onAskAI,
  navTrigger,
  onCloseTab,
  settings,
  onUpdateSettings
}) => {
  const isSplitActive = !!splitTabId && splitTabId !== activeTabId && tabs.some((t) => t.id === splitTabId);
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const splitTab = isSplitActive ? tabs.find((t) => t.id === splitTabId) : undefined;
  const containerRef = useRef<HTMLDivElement>(null);
  const paneRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const rustSyncedUrlsRef = useRef<Map<string, string>>(new Map());
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const [splitRatio, setSplitRatio] = useState<number>(0.5);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const dragRatioRef = useRef<number | null>(null);
  const [isResizingSplit, setIsResizingSplit] = useState<boolean>(false);

  useEffect(() => {
    if (!isResizingSplit) {
      window.markAPI?.setOverlayOpen?.('split-divider-drag', false);
      return;
    }
    dragRatioRef.current = splitRatio;
    setDragRatio(splitRatio);
    window.markAPI?.setOverlayOpen?.('split-divider-drag', true);

    const handlePointerMove = (e: PointerEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nextRatio = Math.min(0.78, Math.max(0.22, (e.clientX - rect.left) / rect.width));
      dragRatioRef.current = nextRatio;
      setDragRatio(nextRatio);
    };

    const finishDrag = () => {
      if (dragRatioRef.current !== null) {
        setSplitRatio(dragRatioRef.current);
      }
      dragRatioRef.current = null;
      setDragRatio(null);
      setIsResizingSplit(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('blur', finishDrag);
    return () => {
      window.markAPI?.setOverlayOpen?.('split-divider-drag', false);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('blur', finishDrag);
    };
  }, [isResizingSplit]);

  const registerPaneRef = React.useCallback((tabId: string, el: HTMLDivElement | null) => {
    if (el) {
      paneRefs.current.set(tabId, el);
    } else {
      paneRefs.current.delete(tabId);
    }
  }, []);

  // Sync multi-pane layout (single or split screen) to Rust child webviews
  // Pauses live WebView resizes while user drags the split divider to prevent flickering
  useEffect(() => {
    if (isResizingSplit) return;

    const syncLayout = () => {
      const panesToSync: {
        tabId: string;
        url: string;
        x: number;
        y: number;
        width: number;
        height: number;
        visible: boolean;
        focused: boolean;
      }[] = [];

      const addPane = (t: Tab | undefined, focused: boolean) => {
        if (!t) return;
        const el = paneRefs.current.get(t.id);
        const isInternal = isTabInternalPage(t);
        if (!el || isInternal) {
          panesToSync.push({
            tabId: t.id,
            url: t.url || '',
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            visible: false,
            focused
          });
          return;
        }
        const rect = el.getBoundingClientRect();
        panesToSync.push({
          tabId: t.id,
          url: t.url,
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          visible: rect.width > 10 && rect.height > 10,
          focused
        });
      };

      if (isSplitActive && splitTab) {
        addPane(activeTab, activeSplitPane === 'left');
        addPane(splitTab, activeSplitPane === 'right');
      } else {
        addPane(activeTab, true);
      }

      window.markAPI?.setLayout?.(panesToSync);
    };

    const raf = requestAnimationFrame(syncLayout);
    const resizeObserver = new ResizeObserver(syncLayout);
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }
    window.addEventListener('resize', syncLayout);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      window.removeEventListener('resize', syncLayout);
    };
  }, [tabs, activeTabId, splitTabId, activeSplitPane, isSplitActive, activeTab, splitTab, splitRatio, isResizingSplit]);

  // Listen to tab updates from Rust Child WebViews
  useEffect(() => {
    const unbind = window.markAPI?.onTabUpdate?.((tabId, updates) => {
      if (updates.url) {
        rustSyncedUrlsRef.current.set(tabId, updates.url);
      }
      onUpdateTab(tabId, updates);
      const existing = tabsRef.current.find((t) => t.id === tabId);
      const effectiveUrl = updates.url || existing?.url || '';
      const effectiveTitle = updates.title || existing?.title || effectiveUrl;

      if (updates.url) {
        const detectedColor = getCachedOrPredictedSiteColor(updates.url);
        if (detectedColor) {
          saveSiteColorToCache(updates.url, detectedColor);
          onUpdateTab(tabId, { themeColor: detectedColor });
        }
      }

      if (
        effectiveUrl &&
        (effectiveUrl.startsWith('http://') || effectiveUrl.startsWith('https://')) &&
        (updates.isLoading === false || Boolean(updates.title))
      ) {
        let favicon = existing?.favicon;
        if (!favicon) {
          try {
            const host = new URL(effectiveUrl).hostname;
            favicon = `https://www.google.com/s2/favicons?domain=${host}&sz=32`;
          } catch {}
        }
        window.markAPI?.addHistoryItem?.({
          url: effectiveUrl,
          title: effectiveTitle,
          favicon
        });
      }
    });

    return () => {
      unbind?.();
    };
  }, [onUpdateTab]);

  const getHostLabel = (url?: string) => {
    if (!url || url === 'about:blank' || url.startsWith('mark://')) return '';
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  };

  const visualRatio = dragRatio ?? splitRatio;
  const leftPct = (visualRatio * 100).toFixed(3);
  const rightPct = ((1 - visualRatio) * 100).toFixed(3);
  const leftRoundedPct = Math.round(visualRatio * 100);
  const rightRoundedPct = 100 - leftRoundedPct;

  return (
    <div ref={containerRef} className="flex-1 w-full h-full relative overflow-hidden bg-transparent">
      {/* Split Screen Header Bar & Interactive Divider */}
      {isSplitActive && splitTab && (
        <>
          <div className="absolute top-0 left-0 right-0 h-8 flex items-stretch z-30 select-none bg-[#121011] border-b border-white/[0.08]">
            {/* Left Pane Header */}
            <div
              onClick={() => onFocusSplitPane?.('left')}
              style={{ width: `${leftPct}%` }}
              className={`h-full px-3 pr-5 flex items-center justify-between border-r border-white/[0.08] cursor-pointer transition-colors relative min-w-0 ${
                activeSplitPane === 'left'
                  ? 'bg-[#1a171c] text-stone-100'
                  : 'bg-[#121011] text-stone-400 hover:bg-[#171518] hover:text-stone-200'
              }`}
            >
              {activeSplitPane === 'left' && (
                <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-purple-400" />
              )}
              <div className="flex items-center space-x-2 min-w-0 flex-1 pr-2">
                {activeTab?.isLoading ? (
                  <Loader2 className="h-3 w-3 text-purple-400 animate-spin shrink-0" />
                ) : activeTab?.favicon ? (
                  <img src={activeTab.favicon} alt="" className="h-3.5 w-3.5 rounded-sm object-contain shrink-0" />
                ) : (
                  <Globe className="h-3 w-3 text-stone-500 shrink-0" />
                )}
                <span className="truncate font-medium text-[11px]">
                  {activeTab?.customTitle || (activeTab?.isAtHomePage ? 'New Tab' : activeTab?.title) || 'Left Pane'}
                </span>
                {getHostLabel(activeTab?.url) && (
                  <span className="text-[10px] text-stone-500 truncate hidden sm:inline shrink-0">
                    {getHostLabel(activeTab?.url)}
                  </span>
                )}
              </div>

              <div className="flex items-center space-x-1.5 shrink-0">
                <span
                  className={`text-[9.5px] px-1.5 py-0.5 rounded font-medium ${
                    activeSplitPane === 'left'
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                      : 'bg-white/[0.04] text-stone-500'
                  }`}
                >
                  {activeSplitPane === 'left' ? 'Focused' : 'Left'}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onCloseSplitPane) {
                      onCloseSplitPane('left');
                    } else {
                      onCloseSplit?.();
                    }
                  }}
                  className="p-0.5 rounded hover:bg-white/[0.1] text-stone-400 hover:text-white transition-colors cursor-pointer"
                  title="Close left split pane (keeps tab in sidebar)"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>

            {/* Swap Panes Button straddling the center seam */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSwapSplitPanes?.();
              }}
              style={{ left: `calc(${leftPct}% - 12px)` }}
              className="absolute top-1/2 -translate-y-1/2 z-30 h-5 w-6 rounded-md bg-[#221e26] hover:bg-purple-500/30 border border-white/[0.12] hover:border-purple-400/50 text-stone-300 hover:text-white flex items-center justify-center shadow-md transition-colors cursor-pointer"
              title="Swap left & right panes"
            >
              <ArrowLeftRight className="h-3 w-3" />
            </button>

            {/* Right Pane Header */}
            <div
              onClick={() => onFocusSplitPane?.('right')}
              style={{ width: `${rightPct}%` }}
              className={`h-full px-3 pl-5 flex items-center justify-between cursor-pointer transition-colors relative min-w-0 ${
                activeSplitPane === 'right'
                  ? 'bg-[#1a171c] text-stone-100'
                  : 'bg-[#121011] text-stone-400 hover:bg-[#171518] hover:text-stone-200'
              }`}
            >
              {activeSplitPane === 'right' && (
                <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-purple-400" />
              )}
              <div className="flex items-center space-x-2 min-w-0 flex-1 pr-2">
                {splitTab.isLoading ? (
                  <Loader2 className="h-3 w-3 text-purple-400 animate-spin shrink-0" />
                ) : splitTab.favicon ? (
                  <img src={splitTab.favicon} alt="" className="h-3.5 w-3.5 rounded-sm object-contain shrink-0" />
                ) : (
                  <Globe className="h-3 w-3 text-stone-500 shrink-0" />
                )}
                <span className="truncate font-medium text-[11px]">
                  {splitTab.customTitle || (splitTab.isAtHomePage ? 'New Tab' : splitTab.title) || 'Right Pane'}
                </span>
                {getHostLabel(splitTab.url) && (
                  <span className="text-[10px] text-stone-500 truncate hidden sm:inline shrink-0">
                    {getHostLabel(splitTab.url)}
                  </span>
                )}
              </div>

              <div className="flex items-center space-x-1.5 shrink-0">
                <span
                  className={`text-[9.5px] px-1.5 py-0.5 rounded font-medium ${
                    activeSplitPane === 'right'
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                      : 'bg-white/[0.04] text-stone-500'
                  }`}
                >
                  {activeSplitPane === 'right' ? 'Focused' : 'Right'}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onCloseSplitPane) {
                      onCloseSplitPane('right');
                    } else {
                      onCloseSplit?.();
                    }
                  }}
                  className="p-0.5 rounded hover:bg-white/[0.1] text-stone-400 hover:text-white transition-colors cursor-pointer"
                  title="Close right split pane (keeps tab in sidebar)"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Resizable Vertical Divider between Panes */}
          <div
            onPointerDown={(e) => {
              e.preventDefault();
              setIsResizingSplit(true);
            }}
            onDoubleClick={() => setSplitRatio(0.5)}
            style={{ left: `calc(${leftPct}% - 2px)`, top: 32, bottom: 0, width: 4 }}
            className={`absolute z-40 cursor-col-resize flex items-center justify-center group transition-colors ${
              isResizingSplit ? 'bg-purple-500/80' : 'bg-[#1a181b] hover:bg-purple-500/50'
            }`}
            title="Drag to resize split panes (double-click to reset 50/50)"
          >
            <div
              className={`w-[1px] h-8 rounded-full transition-colors ${
                isResizingSplit ? 'bg-purple-200' : 'bg-white/20 group-hover:bg-purple-200'
              }`}
            />
          </div>

          {/* Frosted/Blurred Preview Overlay while Dragging Split Divider (zero flicker until release) */}
          {isResizingSplit && (
            <div className="absolute inset-x-0 top-8 bottom-0 z-25 flex select-none pointer-events-none bg-[#0c0a0d]/85 backdrop-blur-2xl">
              <div
                style={{ width: `calc(${leftPct}% - 2px)` }}
                className="h-full flex flex-col items-center justify-center p-6 bg-white/[0.02] border-r border-white/[0.06] space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center shadow-lg">
                  {activeTab?.favicon ? (
                    <img src={activeTab.favicon} alt="" className="w-6 h-6 rounded object-contain" />
                  ) : (
                    <Globe className="w-5 h-5 text-stone-400" />
                  )}
                </div>
                <div className="text-center max-w-full px-4">
                  <div className="text-xs font-medium text-stone-200 truncate">
                    {activeTab?.customTitle || (activeTab?.isAtHomePage ? 'New Tab' : activeTab?.title) || 'Left Pane'}
                  </div>
                  <div className="text-[11px] font-mono text-purple-300/90 mt-1">{leftRoundedPct}%</div>
                </div>
              </div>

              <div className="w-[4px] h-full shrink-0" />

              <div
                style={{ width: `calc(${rightPct}% - 2px)` }}
                className="h-full flex flex-col items-center justify-center p-6 bg-white/[0.02] space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center shadow-lg">
                  {splitTab.favicon ? (
                    <img src={splitTab.favicon} alt="" className="w-6 h-6 rounded object-contain" />
                  ) : (
                    <Globe className="w-5 h-5 text-stone-400" />
                  )}
                </div>
                <div className="text-center max-w-full px-4">
                  <div className="text-xs font-medium text-stone-200 truncate">
                    {splitTab.customTitle || (splitTab.isAtHomePage ? 'New Tab' : splitTab.title) || 'Right Pane'}
                  </div>
                  <div className="text-[11px] font-mono text-purple-300/90 mt-1">{rightRoundedPct}%</div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Render All Open Tabs */}
      {tabs.map((tab) => {
        const isCurrentActive = tab.id === activeTabId;
        const isCurrentSplit = isSplitActive && tab.id === splitTabId;
        if (tab.isPinned && !tab.hasBeenOpened && !isCurrentActive && !isCurrentSplit) {
          return null;
        }

        let isDisplayed = false;
        let isFocused = false;
        let paneStyle: React.CSSProperties = { display: 'none' };

        if (isSplitActive) {
          if (isCurrentActive) {
            isDisplayed = true;
            isFocused = activeSplitPane === 'left';
            paneStyle = {
              position: 'absolute',
              left: 0,
              top: 32,
              width: `calc(${leftPct}% - 2px)`,
              height: 'calc(100% - 32px)',
              display: 'flex'
            };
          } else if (isCurrentSplit) {
            isDisplayed = true;
            isFocused = activeSplitPane === 'right';
            paneStyle = {
              position: 'absolute',
              left: `calc(${leftPct}% + 2px)`,
              top: 32,
              width: `calc(${rightPct}% - 2px)`,
              height: 'calc(100% - 32px)',
              display: 'flex'
            };
          }
        } else {
          if (isCurrentActive) {
            isDisplayed = true;
            isFocused = true;
            paneStyle = {
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              display: 'flex'
            };
          }
        }

        return (
          <SingleTabItem
            key={tab.id}
            tab={tab}
            isDisplayed={isDisplayed}
            isFocused={isFocused}
            tabs={tabs}
            onUpdateTab={onUpdateTab}
            onNewTabWithUrl={onNewTabWithUrl}
            onAskAI={onAskAI}
            navTrigger={navTrigger}
            onCloseTab={onCloseTab}
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            paneStyle={paneStyle}
            registerPaneRef={registerPaneRef}
            rustSyncedUrlsRef={rustSyncedUrlsRef}
            onClick={() => {
              if (isSplitActive) {
                if (isCurrentActive && activeSplitPane !== 'left') {
                  onFocusSplitPane?.('left');
                } else if (isCurrentSplit && activeSplitPane !== 'right') {
                  onFocusSplitPane?.('right');
                }
              }
            }}
          />
        );
      })}
    </div>
  );
};
