import React, { useState, useEffect, useRef } from 'react';
import { Tab, AppSettings, DownloadItemInfo } from './types/browser';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { BookmarksBar } from './components/BookmarksBar';
import { WebViewContainer } from './components/WebViewContainer';
import { Omnibar } from './components/Omnibar';
import { ChatWithTabs } from './components/ChatWithTabs';
import { ClearBrowsingDataModal } from './components/ClearBrowsingDataModal';
import { QRCodeModal } from './components/QRCodeModal';
import { FindInPage } from './components/FindInPage';
import { ExtensionsModal } from './components/ExtensionsModal';
import { DownloadsModal } from './components/DownloadsModal';
import { DownloadExitModal } from './components/DownloadExitModal';
import { TabCustomizeModal, TabCustomizeModalState } from './components/TabCustomizeModal';
import { BookmarksManagerModal } from './components/BookmarksManagerModal';
import { SelectionContextMenu } from './components/SelectionContextMenu';
import { AIService } from './services/aiService';
import { clearCachedPdfText, isPdfUrlOrTab } from './services/pdfTextCache';
import { BOOKMARKS_UPDATED_EVENT, isBookmarked, addBookmark, removeBookmark } from './services/bookmarkService';
import { isColorLight, getCachedOrPredictedSiteColor, saveSiteColorToCache } from './utils/colorUtils';
import { loadHomescreenPrefs, resolveHomescreenColors, HomescreenPrefs } from './utils/homescreenThemes';

const DEFAULT_SETTINGS: AppSettings = {
  aiProvider: 'demo',
  geminiApiKey: '',
  openaiApiKey: '',
  claudeApiKey: '',
  ollamaEndpoint: 'http://localhost:11434',
  searchEngine: 'google',
  theme: 'liquid-glass'
};

const DEFAULT_INITIAL_TABS: Tab[] = [
  {
    id: 'tab-1',
    url: '',
    title: 'New Tab',
    isPinned: false,
    hasBeenOpened: true,
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    lastActive: Date.now()
  }
];

function loadSavedPinnedTabs(): Tab[] {
  try {
    const rawPins = localStorage.getItem('mark_pinned_tabs');
    if (!rawPins) {
      return [];
    }
    const parsed = JSON.parse(rawPins);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: Tab[] = [];
    for (const t of parsed) {
      if (t && t.id && !seen.has(t.id)) {
        seen.add(t.id);
        out.push({
          ...t,
          isPinned: true,
          hasBeenOpened: false,
          isLoading: false
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export const App: React.FC = () => {
  const isIncognito = Boolean(window.markAPI?.isIncognito || window.electronAPI?.isIncognito);
  const isAppMode = Boolean(window.markAPI?.isAppMode);
  const appUrl = window.markAPI?.appUrl || '';
  const appTitle = window.markAPI?.appTitle || '';
  const initialUrl = window.markAPI?.initialUrl || '';

  // Tabs State: respects --app, --url, incognito, or mark_startup_mode ('newtab' | 'continue' | 'urls')
  const [tabs, setTabs] = useState<Tab[]>(() => {
    if (isAppMode && appUrl) {
      return [
        {
          id: 'app-tab-1',
          url: appUrl,
          title: appTitle || 'Mark App',
          isPinned: false,
          hasBeenOpened: true,
          isLoading: true,
          canGoBack: false,
          canGoForward: false,
          lastActive: Date.now()
        }
      ];
    }

    if (isIncognito) {
      return [
        {
          id: `tab-${Date.now()}`,
          url: initialUrl || '',
          title: initialUrl ? 'Loading...' : 'Incognito Tab',
          isPinned: false,
          hasBeenOpened: true,
          isLoading: Boolean(initialUrl),
          canGoBack: false,
          canGoForward: false,
          lastActive: Date.now()
        }
      ];
    }

    const savedPinnedTabs = loadSavedPinnedTabs();

    if (initialUrl) {
      const startupTab: Tab = {
        id: `tab-launch-${Date.now()}`,
        url: initialUrl,
        title: 'Loading...',
        isPinned: false,
        hasBeenOpened: true,
        isLoading: true,
        canGoBack: false,
        canGoForward: false,
        lastActive: Date.now()
      };
      return [...savedPinnedTabs, startupTab];
    }

    const startupMode = (localStorage.getItem('mark_startup_mode') as 'newtab' | 'continue' | 'urls') || 'newtab';
    const startupUrl = localStorage.getItem('mark_startup_url') || 'https://www.google.com';

    if (startupMode === 'continue') {
      try {
        const saved = localStorage.getItem('mark_browser_tabs');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const seenIds = new Set<string>();
            const cleanedTabs: Tab[] = [];
            const hasExplicitPinsKey = localStorage.getItem('mark_pinned_tabs') !== null;

            for (const tab of parsed) {
              if (!tab || !tab.id || seenIds.has(tab.id)) continue;
              // On legacy profiles before mark_pinned_tabs existed, ignore unpinned/default pin-gmail & pin-drive
              if (!hasExplicitPinsKey && (tab.id === 'pin-gmail' || tab.id === 'pin-drive') && !tab.hasBeenOpened) {
                continue;
              }
              seenIds.add(tab.id);
              cleanedTabs.push({
                ...tab,
                themeColor: tab.themeColor || getCachedOrPredictedSiteColor(tab.url) || undefined,
                isLoading: tab.isPinned ? false : tab.isLoading,
                hasBeenOpened: tab.isPinned ? false : true
              });
            }

            // Ensure any user-pinned tabs from mark_pinned_tabs are present
            const finalTabs: Tab[] = [];
            for (const pt of savedPinnedTabs) {
              if (!seenIds.has(pt.id)) {
                seenIds.add(pt.id);
                finalTabs.push(pt);
              }
            }
            finalTabs.push(...cleanedTabs);

            // Guarantee at least one unpinned tab in the sidebar
            if (!finalTabs.some((t) => !t.isPinned)) {
              finalTabs.push({
                ...DEFAULT_INITIAL_TABS[0],
                id: 'tab-1',
                lastActive: Date.now()
              });
            }

            if (finalTabs.length > 0) return finalTabs;
          }
        }
      } catch { }
    } else if (startupMode === 'urls') {
      // Start with the specific URL configured in settings
      return [
        ...savedPinnedTabs,
        {
          id: `tab-${Date.now()}`,
          url: startupUrl,
          title: 'Loading...',
          isPinned: false,
          hasBeenOpened: true,
          isLoading: true,
          canGoBack: false,
          canGoForward: false,
          lastActive: Date.now()
        }
      ];
    }

    // Default & 'newtab': Start cleanly with user's pinned tabs (none on first launch) and a blank homepage tab
    return [
      ...savedPinnedTabs,
      {
        ...DEFAULT_INITIAL_TABS[0],
        id: 'tab-1',
        lastActive: Date.now()
      }
    ];
  });

  useEffect(() => {
    if (isIncognito || isAppMode) return;
    try {
      localStorage.setItem('mark_browser_tabs', JSON.stringify(tabs));
      localStorage.setItem('mark_pinned_tabs', JSON.stringify(tabs.filter((t) => t.isPinned)));
    } catch { }
    const t = setTimeout(() => {
      window.markAPI?.saveSessionTabs?.(tabs, activeTabId);
    }, 600);
    return () => clearTimeout(t);
  }, [tabs, isIncognito, isAppMode]);
  const [activeTabId, setActiveTabId] = useState<string>(() => {
    if (initialUrl) {
      const launchTab = tabs.find((t) => t.url === initialUrl && !t.isPinned);
      if (launchTab) return launchTab.id;
    }
    const firstUnpinned = tabs.find((t) => !t.isPinned);
    return firstUnpinned ? firstUnpinned.id : (tabs[0]?.id || 'tab-1');
  });
  const [crashRecovery, setCrashRecovery] = useState<{
    tabs: Tab[];
    active_tab_id?: string | null;
  } | null>(null);

  useEffect(() => {
    if (isIncognito || isAppMode || initialUrl) return;
    window.markAPI?.getCrashRecovery?.().then((rec) => {
      if (rec && Array.isArray(rec.tabs) && rec.tabs.length > 0) {
        const hasWeb = rec.tabs.some(
          (t) => t.url && !t.url.startsWith('about:') && !t.url.startsWith('mark:')
        );
        if (hasWeb) {
          setCrashRecovery({ tabs: rec.tabs, active_tab_id: rec.active_tab_id });
        }
      }
    });
  }, [isIncognito, isAppMode]);
  const [splitTabId, setSplitTabId] = useState<string | null>(null);
  const [activeSplitPane, setActiveSplitPane] = useState<'left' | 'right'>('left');

  // Recently Closed Tabs for Dia Dropdown
  const [recentlyClosed, setRecentlyClosed] = useState<{ url: string; title: string; favicon?: string }[]>(() =>
    isIncognito
      ? []
      : [
        { url: 'https://github.com', title: 'GitHub: Let’s build from here' },
        { url: 'https://news.ycombinator.com', title: 'Hacker News' },
        { url: 'https://en.wikipedia.org', title: 'Wikipedia, the free encyclopedia' }
      ]
  );

  // Bookmarks Bar Visibility (persisted) & Version tracker
  const [isBookmarksBarVisible, setIsBookmarksBarVisible] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mark_bookmarks_bar_visible') === 'true';
    } catch {
      return false;
    }
  });
  const [bookmarkVersion, setBookmarkVersion] = useState<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem('mark_bookmarks_bar_visible', isBookmarksBarVisible ? 'true' : 'false');
    } catch {}
  }, [isBookmarksBarVisible]);

  useEffect(() => {
    const syncBookmarks = () => setBookmarkVersion((v) => v + 1);
    window.addEventListener('storage', syncBookmarks);
    return () => window.removeEventListener('storage', syncBookmarks);
  }, []);

  // UI Modals & Drawers
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isOmnibarOpen, setIsOmnibarOpen] = useState(false);
  const [isChatWithTabsOpen, setIsChatWithTabsOpen] = useState(false);
  const [isClearDataOpen, setIsClearDataOpen] = useState(false);
  const [isQRCodeOpen, setIsQRCodeOpen] = useState(false);
  const [isFindInPageOpen, setIsFindInPageOpen] = useState(false);
  const [isExtensionsOpen, setIsExtensionsOpen] = useState(false);
  const [isDownloadsOpen, setIsDownloadsOpen] = useState(false);
  const [isBookmarksManagerOpen, setIsBookmarksManagerOpen] = useState(false);
  const [tabCustomizeModal, setTabCustomizeModal] = useState<TabCustomizeModalState>({
    isOpen: false,
    mode: 'icon',
    tabId: '',
    initialValue: ''
  });
  const [closePrompt, setClosePrompt] = useState<{ isOpen: boolean; items: DownloadItemInfo[] }>({
    isOpen: false,
    items: []
  });

  // Listen for close confirmation when downloads are active
  useEffect(() => {
    const unsub = window.electronAPI?.onClosePromptRequest?.((info) => {
      setClosePrompt({
        isOpen: true,
        items: Array.isArray(info?.items) ? info.items : []
      });
    });
    return () => {
      unsub?.();
    };
  }, []);

  // Hide native child webview while any floating Omnibar or Modal is open
  useEffect(() => {
    const anyModalOpen =
      isOmnibarOpen ||
      isClearDataOpen ||
      isQRCodeOpen ||
      isExtensionsOpen ||
      isDownloadsOpen ||
      tabCustomizeModal.isOpen ||
      closePrompt.isOpen;
    window.markAPI?.setOverlayOpen?.('app-modal', anyModalOpen);
    return () => {
      window.markAPI?.setOverlayOpen?.('app-modal', false);
    };
  }, [isOmnibarOpen, isClearDataOpen, isQRCodeOpen, isExtensionsOpen, isDownloadsOpen, tabCustomizeModal.isOpen, closePrompt.isOpen]);
  const [activeDownloadsCount, setActiveDownloadsCount] = useState<number>(0);
  const [activePromptForChat, setActivePromptForChat] = useState<string>('');
  const [navTrigger, setNavTrigger] = useState<{ action: 'back' | 'forward' | 'reload'; timestamp: number } | undefined>();
  const lastOpenedTabRef = useRef<{ url: string; time: number }>({ url: '', time: 0 });

  // Settings with LocalStorage persistence
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem('mark_browser_settings');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const saveSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    localStorage.setItem('mark_browser_settings', JSON.stringify(newSettings));
  };

  const [homescreenPrefs, setHomescreenPrefs] = useState<HomescreenPrefs>(() => loadHomescreenPrefs());
  useEffect(() => {
    const syncPrefs = () => setHomescreenPrefs(loadHomescreenPrefs());
    window.addEventListener('mark-homescreen-prefs-updated', syncPrefs as EventListener);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener('mark-homescreen-prefs-updated', syncPrefs as EventListener);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  // Active Tab is whichever pane is currently focused in split mode, or activeTabId
  const isSplitActive = !!splitTabId && splitTabId !== activeTabId && tabs.some((t) => t.id === splitTabId);
  const activeTab = (isSplitActive && activeSplitPane === 'right')
    ? (tabs.find((t) => t.id === splitTabId) || tabs.find((t) => t.id === activeTabId) || tabs[0])
    : (tabs.find((t) => t.id === activeTabId) || tabs[0]);
  const tabIsBookmarked = activeTab ? isBookmarked(activeTab.url) : false;

  // Real-time references to prevent stale closure bugs in IPC handlers & callbacks
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const splitTabIdRef = useRef(splitTabId);
  splitTabIdRef.current = splitTabId;
  const tabFocusHistoryRef = useRef<string[]>(activeTabId ? [activeTabId] : []);

  useEffect(() => {
    if (!activeTabId) return;
    const prev = tabFocusHistoryRef.current.filter((id) => id !== activeTabId);
    tabFocusHistoryRef.current = [activeTabId, ...prev].slice(0, 50);
  }, [activeTabId]);
  const isSplitActiveRef = useRef(isSplitActive);
  isSplitActiveRef.current = isSplitActive;
  const activeSplitPaneRef = useRef(activeSplitPane);
  activeSplitPaneRef.current = activeSplitPane;

  // Sync native focus clicks from inside child WebView2 split panes & return-to-home back navigation
  useEffect(() => {
    const unsubFocus = window.markAPI?.onTabFocus?.((focusedTabId) => {
      if (!isSplitActiveRef.current) return;
      if (focusedTabId === activeTabIdRef.current) {
        setActiveSplitPane('left');
      } else if (focusedTabId === splitTabIdRef.current) {
        setActiveSplitPane('right');
      }
    });
    const unsubReturnHome = window.markAPI?.onReturnToHome?.((tabId) => {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tabId
            ? { ...t, isAtHomePage: true, isLoading: false, canGoBack: false, canGoForward: Boolean(t.url) }
            : t
        )
      );
    });
    const unsubCloseTab = window.markAPI?.onCloseTab?.((tabId) => {
      handleCloseTabRef.current(tabId);
    });
    return () => {
      unsubFocus?.();
      unsubReturnHome?.();
      unsubCloseTab?.();
    };
  }, []);

  // Tab Selection: strictly preserves split screen!
  const handleSelectTab = (id: string) => {
    // When selecting a tab (including a dormant pinned tab), wake it cleanly without stale homepage flag
    setTabs((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
            ...t,
            hasBeenOpened: true,
            isAtHomePage: t.isPinned && !t.hasBeenOpened ? false : t.isAtHomePage,
            lastActive: Date.now()
          }
          : t
      )
    );

    if (isSplitActive) {
      if (activeSplitPane === 'right') {
        if (id === activeTabId) {
          // Clicked the tab displayed in the left pane -> shift focus to left pane
          setActiveSplitPane('left');
        } else {
          // Switch right pane to this tab
          setSplitTabId(id);
        }
      } else {
        if (id === splitTabId) {
          // Clicked the tab displayed in the right pane -> shift focus to right pane
          setActiveSplitPane('right');
        } else {
          // Switch left pane to this tab
          setActiveTabId(id);
        }
      }
    } else {
      setActiveTabId(id);
    }
  };

  // Tab Operations
  const insertTabAfterOpenerSiblings = (prev: Tab[], newTab: Tab, fromOpener: boolean): Tab[] => {
    if (!fromOpener || !newTab.openerTabId) {
      return [...prev, newTab];
    }
    const openerIdx = prev.findIndex((t) => t.id === newTab.openerTabId);
    if (openerIdx === -1) {
      return [...prev, newTab];
    }

    const family = new Set<string>([newTab.openerTabId]);
    let insertIdx = openerIdx + 1;

    // If opener is a pinned tab, skip past the rest of the pinned block first
    if (prev[openerIdx].isPinned) {
      while (insertIdx < prev.length && prev[insertIdx].isPinned) {
        insertIdx++;
      }
    }

    // Walk past any contiguous tabs opened from the opener (or its descendants):
    // A, B, C, D, E -> open F from B => A, B, F, C, D, E -> open G from B => A, B, F, G, C, D, E
    while (
      insertIdx < prev.length &&
      prev[insertIdx].openerTabId &&
      family.has(prev[insertIdx].openerTabId!)
    ) {
      family.add(prev[insertIdx].id);
      insertIdx++;
    }

    const next = prev.slice();
    next.splice(insertIdx, 0, newTab);
    return next;
  };

  const handleReorderTab = (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    setTabs((prev) => {
      const sourceIdx = prev.findIndex((t) => t.id === sourceId);
      const targetIdx = prev.findIndex((t) => t.id === targetId);
      if (sourceIdx === -1 || targetIdx === -1) return prev;
      if (Boolean(prev[sourceIdx].isPinned) !== Boolean(prev[targetIdx].isPinned)) {
        return prev;
      }
      const next = prev.slice();
      const [moved] = next.splice(sourceIdx, 1);
      let newTargetIdx = next.findIndex((t) => t.id === targetId);
      if (newTargetIdx === -1) return prev;
      if (position === 'after') newTargetIdx += 1;
      next.splice(newTargetIdx, 0, moved);
      return next;
    });
  };

  const handleNewTab = (rawUrl: string = '', fromOpener: boolean = false) => {
    if (!rawUrl && window.electronAPI?.getNewTabOverrideUrl) {
      window.electronAPI
        .getNewTabOverrideUrl()
        .then((overrideUrl) => {
          if (overrideUrl) {
            executeCreateTab(overrideUrl, false);
          } else {
            executeCreateTab('', false);
          }
        })
        .catch(() => executeCreateTab('', false));
      return;
    }
    executeCreateTab(rawUrl, fromOpener);
  };

  const executeCreateTab = (rawUrl: string = '', fromOpener: boolean = false) => {
    let url = rawUrl;
    if (/^[a-zA-Z]:[/\\]/.test(url)) {
      url = 'file:///' + url.replace(/\\/g, '/');
    }

    const now = Date.now();
    if (url && lastOpenedTabRef.current.url === url && now - lastOpenedTabRef.current.time < 800) {
      return;
    }
    lastOpenedTabRef.current = { url, time: now };

    const isPdfDoc =
      url === 'mark://pdf' ||
      url.toLowerCase().includes('.pdf') ||
      url.toLowerCase().includes('application/pdf') ||
      url.toLowerCase().startsWith('blob:');

    const isInternalSettings = url.startsWith('mark://settings') || url.startsWith('about:settings');
    const isInternalHistory = url === 'mark://history' || url === 'about:history';
    const isInternalExtensions = url === 'mark://extensions' || url === 'about:extensions' || url === 'chrome://extensions';

    const hashFilenameMatch = url.match(/#filename=([^&]+)/);
    let cleanName = hashFilenameMatch ? decodeURIComponent(hashFilenameMatch[1]) : '';
    if (!cleanName) {
      cleanName = url.split(/[/\\]/).pop()?.split('?')[0]?.split('#')[0] || '';
      try { cleanName = decodeURIComponent(cleanName); } catch { }
    }
    const tabTitle =
      isPdfDoc && cleanName && cleanName.toLowerCase().endsWith('.pdf')
        ? cleanName
        : isPdfDoc
          ? (cleanName || 'PDF Studio')
          : isInternalSettings
            ? 'Settings'
            : isInternalHistory
              ? 'History'
              : isInternalExtensions
                ? 'Extensions'
                : url
                  ? 'Loading...'
                  : 'New Tab';

    // If active tab in current pane is a blank "New Tab", reuse it!
    const predictedColor = getCachedOrPredictedSiteColor(url) || undefined;
    const currentPaneActiveTabId = isSplitActiveRef.current && activeSplitPaneRef.current === 'right' ? splitTabIdRef.current : activeTabIdRef.current;
    const currentTab = tabsRef.current.find((t) => t.id === currentPaneActiveTabId);
    if (currentTab && !currentTab.isPinned && (!currentTab.url || currentTab.url === 'about:blank') && url) {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === currentTab.id
            ? {
              ...t,
              url,
              themeColor: isInternalSettings || isInternalHistory ? '#0d0c11' : (predictedColor || t.themeColor),
              title: tabTitle,
              isAtHomePage: false,
              isLoading: !isPdfDoc && !isInternalSettings && !isInternalHistory && !isInternalExtensions,
              hasBeenOpened: true,
              lastActive: now
            }
            : t
        )
      );
      if (isSplitActiveRef.current) {
        if (activeSplitPaneRef.current === 'right') {
          setSplitTabId(currentTab.id);
        } else {
          setActiveTabId(currentTab.id);
        }
      } else {
        setActiveTabId(currentTab.id);
      }
      return;
    }

    const openerId = isSplitActiveRef.current && activeSplitPaneRef.current === 'right'
      ? (splitTabIdRef.current || activeTabIdRef.current || undefined)
      : (activeTabIdRef.current || undefined);

    const newId = `tab-${now}`;
    const newTab: Tab = {
      id: newId,
      url: url,
      openerTabId: openerId,
      themeColor: isInternalSettings || isInternalHistory ? '#0d0c11' : predictedColor,
      title: tabTitle,
      isPinned: false,
      isAtHomePage: false,
      hasBeenOpened: true,
      isLoading: !!url && !isPdfDoc && !isInternalSettings && !isInternalHistory && !isInternalExtensions,
      canGoBack: false,
      canGoForward: false,
      lastActive: now
    };
    setTabs((prev) => insertTabAfterOpenerSiblings(prev, newTab, fromOpener));

    // When in split screen, open new tab strictly in the currently active pane!
    if (isSplitActiveRef.current) {
      if (activeSplitPaneRef.current === 'right') {
        setSplitTabId(newId);
      } else {
        setActiveTabId(newId);
      }
    } else {
      setActiveTabId(newId);
    }
  };

  const handleCloseTab = (idToClose: string, permanentlyRemovePinned: boolean = false) => {
    const target = tabs.find((t) => t.id === idToClose);
    const wasOpenedTab = Boolean(target && (!target.isPinned || target.hasBeenOpened));
    if (wasOpenedTab && target && target.url && target.url !== 'about:blank' && !target.url.startsWith('mark://')) {
      setRecentlyClosed((prev) => [
        { url: target.url, title: target.customTitle || target.title || target.url, favicon: target.favicon },
        ...prev.filter((r) => r.url !== target.url)
      ].slice(0, 20));
    }

    if (splitTabId === idToClose) {
      setSplitTabId(null);
      setActiveSplitPane('left');
    }

    window.markAPI?.closeTab?.(idToClose);
    clearCachedPdfText(idToClose);
    tabFocusHistoryRef.current = tabFocusHistoryRef.current.filter((id) => id !== idToClose);

    const pickNextFocusId = (openCandidates: Tab[], unpinnedCandidates: Tab[]): string => {
      if (target?.openerTabId && openCandidates.some((t) => t.id === target.openerTabId)) {
        return target.openerTabId;
      }
      const mruId = tabFocusHistoryRef.current.find((histId) => openCandidates.some((t) => t.id === histId));
      if (mruId) return mruId;
      if (unpinnedCandidates.length > 0) return unpinnedCandidates[unpinnedCandidates.length - 1].id;
      return openCandidates[openCandidates.length - 1].id;
    };

    // Closing an opened pinned tab sleeps/deactivates it instead of removing its icon from the left bar
    if (target?.isPinned && !permanentlyRemovePinned) {
      let nextTabs = tabs.map((t) =>
        t.id === idToClose
          ? { ...t, hasBeenOpened: false, isLoading: false, isAtHomePage: false }
          : t
      );
      const openTabsRemaining = nextTabs.filter((t) => !t.isPinned || t.hasBeenOpened !== false);

      if (openTabsRemaining.length === 0) {
        const freshTab: Tab = {
          id: `tab-${Date.now()}`,
          url: '',
          title: 'New Tab',
          isPinned: false,
          hasBeenOpened: true,
          isLoading: false,
          canGoBack: false,
          canGoForward: false,
          lastActive: Date.now()
        };
        nextTabs = [...nextTabs, freshTab];
        setTabs(nextTabs);
        if (activeTabId === idToClose) {
          setActiveTabId(freshTab.id);
        }
        return;
      }

      setTabs(nextTabs);
      if (activeTabId === idToClose) {
        if (splitTabId && splitTabId !== idToClose) {
          setActiveTabId(splitTabId);
          setSplitTabId(null);
          setActiveSplitPane('left');
        } else {
          setActiveTabId(pickNextFocusId(openTabsRemaining, nextTabs.filter((t) => !t.isPinned)));
        }
      }
      return;
    }

    const newTabs = tabs.filter((t) => t.id !== idToClose);
    const openTabsRemaining = newTabs.filter((t) => !t.isPinned || t.hasBeenOpened !== false);

    // Only create a fresh New Tab when no open tabs remain (preserve returning to opener/last opened tab)
    if (openTabsRemaining.length === 0) {
      const freshTab: Tab = {
        id: `tab-${Date.now()}`,
        url: '',
        title: 'New Tab',
        isPinned: false,
        hasBeenOpened: true,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        lastActive: Date.now()
      };
      setTabs([...newTabs, freshTab]);
      setActiveTabId(freshTab.id);
      return;
    }

    setTabs(newTabs);

    if (activeTabId === idToClose) {
      if (splitTabId && splitTabId !== idToClose) {
        // If left pane closed but right pane is open, promote right pane to active
        setActiveTabId(splitTabId);
        setSplitTabId(null);
        setActiveSplitPane('left');
      } else {
        setActiveTabId(pickNextFocusId(openTabsRemaining, newTabs.filter((t) => !t.isPinned)));
      }
    }
  };
  const handleCloseTabRef = useRef(handleCloseTab);
  handleCloseTabRef.current = handleCloseTab;

  const handleUpdateTab = (id: string, updates: Partial<Tab>) => {
    if (updates.themeColor) {
      const target = tabs.find((t) => t.id === id);
      const urlToCache = updates.url || target?.url;
      if (urlToCache) {
        saveSiteColorToCache(urlToCache, updates.themeColor);
      }
    }
    setTabs((prev) =>
      prev.map((tab) => (tab.id === id ? { ...tab, ...updates, lastActive: Date.now() } : tab))
    );
  };

  const openOrSwitchInternalTab = (url: string, title: string) => {
    const isSettings = url.startsWith('mark://settings') || url.startsWith('about:settings');
    const isHistory = url.startsWith('mark://history') || url.startsWith('about:history');
    const isExtensions =
      url.startsWith('mark://extensions') ||
      url.startsWith('about:extensions') ||
      url.startsWith('chrome://extensions');
    const existing = tabs.find(
      (t) =>
        t.url === url ||
        (isSettings && (t.url.startsWith('mark://settings') || t.url.startsWith('about:settings'))) ||
        (isHistory && (t.url.startsWith('mark://history') || t.url.startsWith('about:history'))) ||
        (isExtensions &&
          (t.url.startsWith('mark://extensions') ||
            t.url.startsWith('about:extensions') ||
            t.url.startsWith('chrome://extensions')))
    );
    if (existing) {
      setTabs((prev) =>
        prev.map((t) =>
          t.id === existing.id
            ? {
              ...t,
              url,
              title: t.customTitle || title,
              isAtHomePage: false,
              isLoading: false,
              hasBeenOpened: true
            }
            : t
        )
      );
      setActiveTabId(existing.id);
    } else {
      handleNewTab(url);
    }
  };

  const handleNavigate = (url: string) => {
    if (url.startsWith('mark://settings') || url.startsWith('about:settings')) {
      openOrSwitchInternalTab(url, 'Settings');
      return;
    }
    if (url === 'mark://history' || url === 'about:history') {
      openOrSwitchInternalTab('mark://history', 'History');
      return;
    }
    if (url === 'mark://extensions' || url === 'about:extensions' || url === 'chrome://extensions') {
      openOrSwitchInternalTab('mark://extensions', 'Extensions');
      return;
    }
    if (activeTab) {
      const predicted = getCachedOrPredictedSiteColor(url);
      handleUpdateTab(activeTab.id, {
        url,
        isAtHomePage: false,
        isLoading: url !== 'mark://pdf',
        ...(predicted ? { themeColor: predicted } : {})
      });
    }
  };

  // Browser Navigation with 250ms debouncing to prevent multi-event duplicate jumps
  const lastNavActionTimeRef = useRef(0);
  const handleGoBack = () => {
    const now = Date.now();
    if (now - lastNavActionTimeRef.current < 250) return;
    lastNavActionTimeRef.current = now;
    setNavTrigger({ action: 'back', timestamp: now });
  };

  const handleGoForward = () => {
    const now = Date.now();
    if (now - lastNavActionTimeRef.current < 250) return;
    lastNavActionTimeRef.current = now;
    setNavTrigger({ action: 'forward', timestamp: now });
  };

  const handleReload = () => {
    setNavTrigger({ action: 'reload', timestamp: Date.now() });
  };

  // Bookmark actions
  const handleToggleBookmark = () => {
    if (!activeTab || !activeTab.url || activeTab.url === 'about:blank' || activeTab.url.startsWith('mark://')) return;
    if (isBookmarked(activeTab.url)) {
      removeBookmark(activeTab.url);
    } else {
      addBookmark({
        title: activeTab.customTitle || activeTab.title || activeTab.url,
        url: activeTab.url,
        favicon: activeTab.favicon
      });
    }
    window.dispatchEvent(new Event('storage'));
    setBookmarkVersion((v) => v + 1);
  };

  // Split Screen Actions: always open a clean New Tab in the split pane (never grab Gmail or pinned tabs)
  const handleToggleSplit = () => {
    if (splitTabId) {
      setSplitTabId(null);
      setActiveSplitPane('left');
    } else {
      const now = Date.now();
      const newTab: Tab = {
        id: `tab-${now}`,
        url: '',
        title: 'New Tab',
        isPinned: false,
        hasBeenOpened: true,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        lastActive: now
      };
      setTabs((prev) => [...prev, newTab]);
      setSplitTabId(newTab.id);
      setActiveSplitPane('right');
    }
  };

  const handleOpenAsSplit = (tabId: string) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === tabId
          ? {
            ...t,
            hasBeenOpened: true,
            isAtHomePage: t.isPinned && !t.hasBeenOpened ? false : t.isAtHomePage,
            lastActive: Date.now()
          }
          : t
      )
    );
    if (isSplitActive) {
      if (tabId === activeTabId) {
        setActiveSplitPane('left');
      } else if (tabId === splitTabId) {
        setActiveSplitPane('right');
      } else if (activeSplitPane === 'left') {
        setSplitTabId(tabId);
        setActiveSplitPane('right');
      } else {
        setActiveTabId(tabId);
        setActiveSplitPane('left');
      }
      return;
    }

    if (tabId === activeTabId) {
      const now = Date.now();
      const blankRightTab: Tab = {
        id: `tab-${now}`,
        url: '',
        title: 'New Tab',
        isPinned: false,
        hasBeenOpened: true,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        lastActive: now
      };
      setTabs((prev) => [...prev, blankRightTab]);
      setSplitTabId(blankRightTab.id);
      setActiveSplitPane('right');
    } else {
      setSplitTabId(tabId);
      setActiveSplitPane('right');
    }
  };

  const handleCloseSplitPane = (pane: 'left' | 'right') => {
    if (!splitTabId) {
      setActiveSplitPane('left');
      return;
    }
    if (pane === 'left') {
      // Promote right pane tab to main active view while keeping left tab in sidebar
      setActiveTabId(splitTabId);
      setSplitTabId(null);
      setActiveSplitPane('left');
    } else {
      setSplitTabId(null);
      setActiveSplitPane('left');
    }
  };

  const handleSwapSplitPanes = () => {
    if (!isSplitActive || !splitTabId) return;
    const prevLeft = activeTabId;
    const prevRight = splitTabId;
    setActiveTabId(prevRight);
    setSplitTabId(prevLeft);
    setActiveSplitPane((prev) => (prev === 'left' ? 'right' : 'left'));
  };

  const handleFocusSplitPane = (pane: 'left' | 'right') => {
    setActiveSplitPane(pane);
    const targetId = pane === 'right' ? splitTabId : activeTabId;
    if (targetId) {
      window.markAPI?.setFocusedTab?.(targetId);
    }
  };

  // Picture in picture (runs via CDP Runtime.evaluate userGesture=true on focused/media child webview)
  const handleTriggerPiP = () => {
    window.markAPI?.triggerPiP?.(activeTab?.id || activeTabId);
  };

  // PDF Studio Launcher
  const handleOpenPDFStudio = () => {
    const existingPdf = tabs.find((t) => t.url === 'mark://pdf');
    if (existingPdf) {
      setActiveTabId(existingPdf.id);
    } else {
      const now = Date.now();
      const newTab: Tab = {
        id: `tab-${now}`,
        url: 'mark://pdf',
        title: 'PDF Studio Document',
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        lastActive: now
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);
    }
  };

  // Incognito Window Launcher
  const handleOpenIncognito = () => {
    const fn = window.markAPI?.openIncognito || window.electronAPI?.openIncognito;
    if (fn) {
      fn();
    }
  };

  // Extensions Viewer / Manager (Dia Style)
  const handleOpenExtensions = () => {
    openOrSwitchInternalTab('mark://extensions', 'Extensions');
  };

  // Local PDF / File Opener
  const handleOpenLocalFile = async () => {
    if (window.electronAPI?.openFileDialog) {
      const filePath = await window.electronAPI.openFileDialog('pdf');
      if (filePath) {
        const normalized = filePath.replace(/\\/g, '/');
        const fileUrl = 'file:///' + normalized;
        handleNewTab(fileUrl);
      }
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.pdf,application/pdf';
      input.onchange = (e: any) => {
        const file = e.target.files?.[0];
        if (file) {
          const url = URL.createObjectURL(file);
          handleNewTab(url);
        }
      };
      input.click();
    }
  };

  // Tab Context Handlers: Pin/Unpin persists across restarts; unpinning an open tab returns it to unpinned tabs
  const handleTogglePin = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (!target) return;

    if (target.isPinned) {
      if (target.hasBeenOpened) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId ? { ...t, isPinned: false, hasBeenOpened: true } : t
          )
        );
      } else {
        handleCloseTab(tabId, true);
      }
    } else {
      // Pinning an open tab cleanly without mutating activeTabId inside setTabs updater
      const updated = tabs.map((t) =>
        t.id === tabId ? { ...t, isPinned: true, hasBeenOpened: true } : t
      );
      const hasUnpinned = updated.some((t) => !t.isPinned);
      if (!hasUnpinned) {
        const freshTab: Tab = {
          id: `tab-${Date.now()}`,
          url: '',
          title: 'New Tab',
          isPinned: false,
          hasBeenOpened: true,
          isLoading: false,
          canGoBack: false,
          canGoForward: false,
          lastActive: Date.now()
        };
        setTabs([...updated, freshTab]);
      } else {
        setTabs(updated);
      }
    }
  };

  const handleDuplicate = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (!target) return;
    const now = Date.now();
    const isWeb = Boolean(target.url && target.url !== 'about:blank' && !target.url.startsWith('mark:'));
    const duplicateTab: Tab = {
      ...target,
      id: `tab-${now}`,
      isPinned: false,
      hasBeenOpened: true,
      isAtHomePage: Boolean(target.isAtHomePage && !target.isPinned),
      isLoading: isWeb && !(target.isAtHomePage && !target.isPinned),
      isMuted: false,
      lastActive: now
    };
    setTabs((prev) => [...prev, duplicateTab]);
    if (isSplitActive) {
      if (activeSplitPane === 'right') {
        setSplitTabId(duplicateTab.id);
      } else {
        setActiveTabId(duplicateTab.id);
      }
    } else {
      setActiveTabId(duplicateTab.id);
    }
  };

  const handleCopyLink = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (target?.url) {
      if (window.markAPI?.copyText) {
        window.markAPI.copyText(target.url);
      } else {
        navigator.clipboard?.writeText(target.url)?.catch(() => { });
      }
    }
  };

  const handleRename = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (!target) return;
    setTabCustomizeModal({
      isOpen: true,
      mode: 'rename',
      tabId,
      initialValue: target.customTitle || target.title || '',
      fallbackTitle: target.title
    });
  };

  const handleChangeIcon = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (!target) return;
    setTabCustomizeModal({
      isOpen: true,
      mode: 'icon',
      tabId,
      initialValue: target.customIcon || ''
    });
  };

  const handleSaveTabCustomize = (tabId: string, mode: 'rename' | 'icon', value: string) => {
    if (mode === 'rename') {
      handleUpdateTab(tabId, { customTitle: value });
    } else {
      handleUpdateTab(tabId, { customIcon: value });
    }
  };

  const handleToggleMute = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    const nextMuted = !target?.isMuted;
    window.markAPI?.setTabMuted?.(tabId, nextMuted);
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, isMuted: nextMuted } : t))
    );
  };

  useEffect(() => {
    const syncBm = () => setBookmarkVersion((v) => v + 1);
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, syncBm);
    window.addEventListener('storage', syncBm);
    return () => {
      window.removeEventListener(BOOKMARKS_UPDATED_EVENT, syncBm);
      window.removeEventListener('storage', syncBm);
    };
  }, []);

  const handleAddToBookmarks = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (target && target.url && target.url !== 'about:blank' && !target.url.startsWith('mark://')) {
      if (isBookmarked(target.url)) {
        removeBookmark(target.url);
      } else {
        addBookmark({
          title: target.customTitle || target.title || target.url,
          url: target.url,
          favicon: target.favicon
        });
      }
      setBookmarkVersion((v) => v + 1);
    }
  };

  const handleSearchSelection = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const engine = settings.searchEngine || 'google';
    const searchUrl =
      engine === 'duckduckgo'
        ? `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`
        : engine === 'bing'
        ? `https://www.bing.com/search?q=${encodeURIComponent(trimmed)}`
        : `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
    handleNewTab(searchUrl, true);
  };

  const handleSearchSelectionRef = useRef(handleSearchSelection);
  handleSearchSelectionRef.current = handleSearchSelection;

  useEffect(() => {
    const unsub = window.markAPI?.onSearchSelection?.((text: string) => {
      handleSearchSelectionRef.current(text);
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handleCloseOtherTabs = (tabId: string) => {
    const closed = tabs.filter((t) => !t.isPinned && t.id !== tabId && t.url && t.url !== 'about:blank');
    setRecentlyClosed((prev) => [
      ...closed.map((c) => ({ url: c.url, title: c.title, favicon: c.favicon })),
      ...prev
    ].slice(0, 20));

    const kept = tabs.filter((t) => t.isPinned || t.id === tabId);
    const hasUnpinned = kept.some((t) => !t.isPinned);
    if (!hasUnpinned) {
      const freshTab: Tab = {
        id: `tab-${Date.now()}`,
        url: '',
        title: 'New Tab',
        isPinned: false,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        lastActive: Date.now()
      };
      kept.push(freshTab);
      setActiveTabId(freshTab.id);
    } else {
      setActiveTabId(tabId);
    }

    setTabs(kept);
    if (splitTabId && splitTabId !== tabId) setSplitTabId(null);
  };

  const handleCloseTabsBelow = (tabId: string) => {
    const unpinnedTabs = tabs.filter((t) => !t.isPinned);
    const unpinnedIdx = unpinnedTabs.findIndex((t) => t.id === tabId);
    if (unpinnedIdx < 0) return;
    const below = unpinnedTabs.slice(unpinnedIdx + 1);
    const closed = below.filter((t) => t.url && t.url !== 'about:blank');
    setRecentlyClosed((prev) => [
      ...closed.map((c) => ({ url: c.url, title: c.title, favicon: c.favicon })),
      ...prev
    ].slice(0, 20));

    const keptUnpinned = unpinnedTabs.slice(0, unpinnedIdx + 1);
    const pinned = tabs.filter((t) => t.isPinned);
    const kept = [...pinned, ...keptUnpinned];
    setTabs(kept);
    if (!kept.some((t) => t.id === activeTabId)) {
      setActiveTabId(tabId);
    }
    if (splitTabId && !kept.some((t) => t.id === splitTabId)) {
      setSplitTabId(null);
    }
  };

  // AI Workflows
  const handleAskAI = (prompt: string, mode: 'chat-with-tabs' | 'summarize-active') => {
    if (mode === 'summarize-active') {
      handleQuickSummarize();
    } else {
      setActivePromptForChat(prompt);
      setIsChatWithTabsOpen(true);
    }
  };

  const handleQuickSummarize = async () => {
    if (!activeTab) return;
    setIsChatWithTabsOpen(true);
    setActivePromptForChat(`Summarize the active tab "${activeTab.title}" into 3 actionable bullet points.`);
  };

  // Keyboard Shortcuts Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl + K or Ctrl + L: Omnibar
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'l')) {
        e.preventDefault();
        setIsOmnibarOpen((prev) => !prev);
      }
      // Ctrl + T: New Tab
      else if ((e.ctrlKey || e.metaKey) && e.key === 't') {
        e.preventDefault();
        handleNewTab();
      }
      // Ctrl + O: Open File / PDF
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        handleOpenLocalFile();
      }
      // Ctrl + W: Close Active Tab
      else if ((e.ctrlKey || e.metaKey) && e.key === 'w') {
        e.preventDefault();
        if (activeTab) handleCloseTab(activeTab.id);
      }
      // Ctrl + H: Open History
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        openOrSwitchInternalTab('mark://history', 'History');
      }
      // Ctrl + F: Toggle Find in Page (let PDFStudio handle Ctrl+F on PDF tabs)
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        const curTab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
        if (curTab && isPdfUrlOrTab(curTab)) {
          window.dispatchEvent(new CustomEvent('mark:pdf-find'));
        } else {
          setIsFindInPageOpen((prev) => !prev);
        }
      }
      // Ctrl + Shift + Delete: Clear Browsing Data
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'Delete' || e.key === 'Del')) {
        e.preventDefault();
        setIsClearDataOpen(true);
      }
      // Ctrl + Shift + J: Toggle Downloads Manager
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'J' || e.key === 'j')) {
        e.preventDefault();
        setIsDownloadsOpen((prev) => !prev);
      }
      // Ctrl + J: Toggle Chat With Tabs
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'j' || e.key === 'J')) {
        e.preventDefault();
        setIsChatWithTabsOpen((prev) => !prev);
      }
      // Ctrl + Shift + B: Toggle Bookmarks Bar
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'B' || e.key === 'b')) {
        e.preventDefault();
        setIsBookmarksBarVisible((prev) => !prev);
      }
      // Ctrl + D: Bookmark Active Page
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        handleToggleBookmark();
      }
      // Ctrl + \: Toggle Split Screen
      else if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        handleToggleSplit();
      }
      // Ctrl + P: Print Active Page
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        window.markAPI?.printPage?.(activeTabId);
      }
      // Ctrl + = / +: Zoom In
      else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        window.markAPI?.zoomDelta?.(activeTabId, 0.1);
      }
      // Ctrl + -: Zoom Out
      else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        window.markAPI?.zoomDelta?.(activeTabId, -0.1);
      }
      // Ctrl + 0: Reset Zoom
      else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        window.markAPI?.setZoom?.(activeTabId, 1.0);
      }
      // Ctrl + Shift + T: Reopen Last Closed Tab
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        if (recentlyClosed.length > 0) {
          const [last, ...rest] = recentlyClosed;
          setRecentlyClosed(rest);
          handleNewTab(last.url);
        }
      }
      // Ctrl + Shift + N: Open Incognito Window
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        handleOpenIncognito();
      }
      // Ctrl + Tab / Ctrl + Shift + Tab: Next / Previous Tab
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Tab') {
        e.preventDefault();
        if (tabs.length > 0) {
          const currentIndex = Math.max(0, tabs.findIndex((t) => t.id === activeTabId));
          const delta = e.shiftKey ? -1 : 1;
          const nextIndex = (currentIndex + delta + tabs.length) % tabs.length;
          handleSelectTab(tabs[nextIndex].id);
        }
      }
      // Ctrl + 1..9: Jump directly to tab N (9 jumps to last tab)
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        if (tabs.length > 0) {
          const idx = e.key === '9' ? tabs.length - 1 : Math.min(parseInt(e.key, 10) - 1, tabs.length - 1);
          if (tabs[idx]) handleSelectTab(tabs[idx].id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTabId, tabs, activeTab, recentlyClosed]);

  // Mouse Back / Forward buttons & Hardware navigation listeners
  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) {
        e.preventDefault();
      }
    };
    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        handleGoBack();
      } else if (e.button === 4) {
        e.preventDefault();
        handleGoForward();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'BrowserBack' || (!isInput && e.altKey && e.key === 'ArrowLeft')) {
        e.preventDefault();
        handleGoBack();
      } else if (e.key === 'BrowserForward' || (!isInput && e.altKey && e.key === 'ArrowRight')) {
        e.preventDefault();
        handleGoForward();
      }
    };

    let appWheelAccum = 0;
    let appWheelTimeout: any = null;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.1) {
        appWheelAccum += e.deltaX;
        if (appWheelTimeout) clearTimeout(appWheelTimeout);
        appWheelTimeout = setTimeout(() => {
          if (appWheelAccum <= -80) {
            handleGoBack();
          } else if (appWheelAccum >= 80) {
            handleGoForward();
          }
          appWheelAccum = 0;
        }, 140);
      }
    };

    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('mouseup', handleMouseUp, true);
    window.addEventListener('pointerup', handleMouseUp, true);
    window.addEventListener('auxclick', handleMouseUp, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('wheel', handleWheel, { passive: true });

    let unsubBack: (() => void) | undefined;
    let unsubForward: (() => void) | undefined;

    if (window.electronAPI?.onNavigateBack) {
      unsubBack = window.electronAPI.onNavigateBack(() => {
        handleGoBack();
      });
    }
    if (window.electronAPI?.onNavigateForward) {
      unsubForward = window.electronAPI.onNavigateForward(() => {
        handleGoForward();
      });
    }

    return () => {
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('mouseup', handleMouseUp, true);
      window.removeEventListener('pointerup', handleMouseUp, true);
      window.removeEventListener('auxclick', handleMouseUp, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('wheel', handleWheel);
      if (unsubBack) unsubBack();
      if (unsubForward) unsubForward();
    };
  }, [activeTab]);

  // Listen for tab sleep/wake status from Rust RAM saver
  useEffect(() => {
    const unsub = window.markAPI?.onTabSleepChanged?.((tabId, isSleeping) => {
      setTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, isSleeping } : t))
      );
    });
    return () => {
      unsub?.();
    };
  }, []);

  // Active Downloads Count tracking (event-driven — avoids getDownloads() IPC storms during parallel downloads)
  useEffect(() => {
    const activeIds = new Set<string>();
    const loadInitial = async () => {
      if (window.electronAPI?.getDownloads) {
        try {
          const data = await window.electronAPI.getDownloads();
          activeIds.clear();
          for (const d of data.active || []) {
            if (d?.id) activeIds.add(d.id);
          }
          setActiveDownloadsCount(activeIds.size);
        } catch { }
      }
    };

    loadInitial();

    const unsubProgress = window.electronAPI?.onDownloadProgress?.((item) => {
      if (!item?.id) return;
      if (item.state === 'progressing' || item.state === 'paused') {
        activeIds.add(item.id);
      } else {
        activeIds.delete(item.id);
      }
      setActiveDownloadsCount(activeIds.size);
    });

    const unsubComplete = window.electronAPI?.onDownloadComplete?.((item) => {
      if (!item?.id) return;
      activeIds.delete(item.id);
      setActiveDownloadsCount(activeIds.size);
    });

    const unsubDownloadTab = window.markAPI?.onDownloadTabStarted?.((dlTabId) => {
      if (!dlTabId) return;
      const target = tabsRef.current.find((t) => t.id === dlTabId);
      // Auto-close blank transient "Loading..." popup tabs opened solely to trigger a download
      // (Rust keeps the hidden WebView alive until the download completes).
      if (
        target &&
        !target.isPinned &&
        !target.canGoBack &&
        !target.canGoForward &&
        !target.isAtHomePage &&
        (!target.title || target.title === 'Loading...' || target.title === 'New Tab') &&
        tabsRef.current.length > 1
      ) {
        handleCloseTabRef.current(dlTabId);
      }
    });

    return () => {
      if (unsubProgress) unsubProgress();
      if (unsubComplete) unsubComplete();
      if (unsubDownloadTab) unsubDownloadTab();
    };
  }, []);

  const handleNewTabRef = useRef(handleNewTab);
  handleNewTabRef.current = handleNewTab;

  // Listen for intercepted popups & new tabs from web pages
  useEffect(() => {
    if (window.electronAPI?.onOpenNewTab) {
      const unsubscribe = window.electronAPI.onOpenNewTab((url: string) => {
        if (url && typeof url === 'string' && url !== 'about:blank') {
          handleNewTabRef.current(url, true);
        }
      });
      return () => unsubscribe();
    }
  }, []);

  // Global Drag and Drop Listener for PDF and Document files dropped anywhere onto the browser
  useEffect(() => {
    const hasDraggedFiles = (e: DragEvent) =>
      Boolean(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));

    const handleWindowDragOver = (e: DragEvent) => {
      // Only intercept OS file drags so internal drag-and-drop (tabs, PDF pages) works freely
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleWindowDrop = (e: DragEvent) => {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        let filePath = '';
        if (window.electronAPI?.getPathForFile) {
          try {
            filePath = window.electronAPI.getPathForFile(file);
          } catch { }
        }
        if (!filePath) {
          filePath = (file as any).path || '';
        }
        if (filePath && (filePath.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf')) {
          handleNewTab(filePath);
        } else if (file.name && file.name.toLowerCase().endsWith('.pdf')) {
          const objectUrl = URL.createObjectURL(file);
          const pdfUrl = `${objectUrl}#filename=${encodeURIComponent(file.name)}`;
          handleNewTab(pdfUrl);
        }
      }
    };

    window.addEventListener('dragover', handleWindowDragOver, true);
    window.addEventListener('drop', handleWindowDrop, true);
    return () => {
      window.removeEventListener('dragover', handleWindowDragOver, true);
      window.removeEventListener('drop', handleWindowDrop, true);
    };
  }, []);

  const isInternalTab =
    activeTab?.url.startsWith('mark://settings') ||
    activeTab?.url.startsWith('about:settings') ||
    activeTab?.url === 'mark://history' ||
    activeTab?.url === 'about:history' ||
    activeTab?.url === 'mark://extensions' ||
    activeTab?.url === 'about:extensions' ||
    activeTab?.url === 'chrome://extensions' ||
    activeTab?.url === 'mark://pdf';

  const isWebPage = Boolean(
    !isInternalTab &&
    !activeTab?.isAtHomePage &&
    activeTab?.url &&
    activeTab.url !== 'about:blank' &&
    !activeTab.url.startsWith('mark://newtab') &&
    activeTab.url !== ''
  );

  const activeSiteColor =
    isInternalTab || activeTab?.isAtHomePage
      ? (isInternalTab ? '#0d0c11' : '#1e1c1d')
      : activeTab?.themeColor ||
      getCachedOrPredictedSiteColor(activeTab?.url) ||
      (isWebPage ? '#0f0f0f' : '#1e1c1d');

  return (
    <div className="h-screen w-screen flex flex-row text-stone-200 overflow-hidden font-sans select-none bg-[#0c0a0a]">
      {/* 1. Left Sidebar (hidden in standalone PWA App mode) */}
      {!isAppMode && (
        <Sidebar
          isOpen={isSidebarOpen}
          isIncognito={isIncognito}
          tabs={tabs}
          activeTabId={activeTabId}
          splitTabId={splitTabId}
          activeSplitPane={activeSplitPane}
          onSelectTab={handleSelectTab}
          onCloseTab={handleCloseTab}
          onNewTab={(url) => handleNewTab(url || '')}
          recentlyClosed={recentlyClosed}
          onOpenIncognito={handleOpenIncognito}
          onOpenBookmarks={() => setIsBookmarksBarVisible(true)}
          onOpenExtensions={handleOpenExtensions}
          onOpenPDFStudio={handleOpenPDFStudio}
          onOpenChatWithTabs={() => setIsChatWithTabsOpen(true)}
          onOpenDownloads={() => setIsDownloadsOpen(true)}
          onTogglePin={handleTogglePin}
          onOpenAsSplit={handleOpenAsSplit}
          onSwapSplitPanes={handleSwapSplitPanes}
          onDuplicate={handleDuplicate}
          onCopyLink={handleCopyLink}
          onRename={handleRename}
          onChangeIcon={handleChangeIcon}
          onToggleMute={handleToggleMute}
          onAddToBookmarks={handleAddToBookmarks}
          onCloseOtherTabs={handleCloseOtherTabs}
          onCloseTabsBelow={handleCloseTabsBelow}
          onReorderTab={handleReorderTab}
        />
      )}

      {/* 2. Main Viewing/Working Window Card (TopBar + Webview act as a single window with rounded corners) */}
      <div className={`flex-1 h-full flex flex-col relative overflow-hidden min-w-0 pt-[4px] pb-[4px] pr-[4px] ${isAppMode ? 'pl-[4px]' : 'pl-[2px]'}`}>
        <div
          className={`w-full h-full flex flex-col rounded-xl overflow-hidden shadow-2xl transition-colors duration-75 ${isWebPage
              ? isColorLight(activeSiteColor)
                ? 'border border-black/[0.12]'
                : 'border border-white/[0.06]'
              : 'border border-white/[0.06]'
            }`}
          style={{
            backgroundColor: isWebPage ? 'transparent' : resolveHomescreenColors(homescreenPrefs).bg
          }}
        >
          {/* TopBar (Inside the single working card, sharing the window color with thin separator on sites) */}
          <TopBar
            activeTabId={activeTabId}
            zoom={activeTab?.zoom ?? 1}
            isAppMode={isAppMode}
            appTitle={appTitle || activeTab?.title}
            themeColor={activeSiteColor}
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
            canGoBack={
              activeTab?.isAtHomePage
                ? false
                : Boolean(activeTab?.url && activeTab.url !== 'about:blank') || (activeTab?.canGoBack || false)
            }
            canGoForward={
              activeTab?.isAtHomePage
                ? Boolean(activeTab?.url && activeTab.url !== 'about:blank')
                : (activeTab?.canGoForward || false)
            }
            isLoading={activeTab?.isLoading || false}
            onGoBack={handleGoBack}
            onGoForward={handleGoForward}
            onReload={handleReload}
            currentUrl={activeTab?.isAtHomePage ? '' : (activeTab?.url || '')}
            onNavigate={handleNavigate}
            onOpenSettings={(section?: string) => {
              const sec = typeof section === 'string' && section ? section : '';
              openOrSwitchInternalTab(sec ? `mark://settings?section=${sec}` : 'mark://settings', 'Settings');
            }}
            onOpenHistory={() => {
              openOrSwitchInternalTab('mark://history', 'History');
            }}
            onOpenClearData={() => setIsClearDataOpen(true)}
            onFindInPage={() => {
              if (activeTab && isPdfUrlOrTab(activeTab)) {
                window.dispatchEvent(new CustomEvent('mark:pdf-find'));
              } else {
                setIsFindInPageOpen(true);
              }
            }}
            onOpenQR={() => setIsQRCodeOpen(true)}
            onInstallPWA={() => {
              if (activeTab?.url && window.electronAPI?.installPageAsApp) {
                window.electronAPI.installPageAsApp({
                  url: activeTab.url,
                  title: activeTab.title || 'Mark App'
                });
              }
            }}
            onCopyLink={() => {
              if (activeTab?.url) {
                if (window.markAPI?.copyText) {
                  window.markAPI.copyText(activeTab.url);
                } else {
                  navigator.clipboard?.writeText(activeTab.url)?.catch(() => { });
                }
              }
            }}
            onToggleChatWithTabs={() => setIsChatWithTabsOpen((prev) => !prev)}
            isChatOpen={isChatWithTabsOpen}
            tabsCount={tabs.length}
            isBookmarked={tabIsBookmarked}
            onToggleBookmark={handleToggleBookmark}
            isSplitActive={!!splitTabId}
            onToggleSplit={handleToggleSplit}
            onTriggerPiP={handleTriggerPiP}
            isBookmarksBarVisible={isBookmarksBarVisible}
            onToggleBookmarksBar={() => setIsBookmarksBarVisible((prev) => !prev)}
            onOpenFile={handleOpenLocalFile}
            onOpenExtensions={handleOpenExtensions}
            onOpenWebStore={handleNewTab}
            onOpenDownloads={() => setIsDownloadsOpen(true)}
            onManageBookmarks={() => setIsBookmarksManagerOpen(true)}
            activeDownloadsCount={activeDownloadsCount}
          />

          {/* Bookmarks Bar (Inside the single working card) */}
          {!isAppMode && (
            <BookmarksBar
              isVisible={isBookmarksBarVisible}
              onNavigate={handleNavigate}
              onClose={() => setIsBookmarksBarVisible(false)}
              onManage={() => setIsBookmarksManagerOpen(true)}
            />
          )}

          {/* Crash Recovery Prompt */}
          {crashRecovery && (
            <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between text-xs text-amber-100 select-none shrink-0 z-30">
              <span>
                Mark closed unexpectedly last time. Restore{' '}
                <strong>
                  {crashRecovery.tabs.filter((t) => !t.isPinned && t.url && !t.url.startsWith('about:')).length ||
                    crashRecovery.tabs.length}
                </strong>{' '}
                previous tab(s)?
              </span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    const restored = crashRecovery.tabs.map((t) =>
                      t.isPinned ? { ...t, hasBeenOpened: false, isLoading: false } : { ...t, isLoading: false }
                    );
                    setTabs(restored);
                    if (
                      crashRecovery.active_tab_id &&
                      restored.some((t) => t.id === crashRecovery.active_tab_id)
                    ) {
                      setActiveTabId(crashRecovery.active_tab_id);
                    } else {
                      const firstWeb = restored.find((t) => !t.isPinned);
                      if (firstWeb) setActiveTabId(firstWeb.id);
                    }
                    setCrashRecovery(null);
                    window.markAPI?.dismissCrashRecovery?.();
                  }}
                  className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-[11px] transition-colors cursor-pointer"
                >
                  Restore Tabs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCrashRecovery(null);
                    window.markAPI?.dismissCrashRecovery?.();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-stone-200 text-[11px] transition-colors cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Content Viewport (Inside the single working card) */}
          <main
            className="flex-1 h-full flex relative overflow-hidden min-w-0 transition-colors duration-75"
            style={{
              backgroundColor: isWebPage ? 'transparent' : resolveHomescreenColors(homescreenPrefs).bg
            }}
          >
            {/* Real Chromium WebViews, PDF Studio, or Split Screen */}
            <WebViewContainer
              tabs={tabs}
              activeTabId={activeTabId}
              splitTabId={splitTabId}
              activeSplitPane={activeSplitPane}
              onFocusSplitPane={handleFocusSplitPane}
              onCloseSplit={() => {
                setSplitTabId(null);
                setActiveSplitPane('left');
              }}
              onCloseSplitPane={handleCloseSplitPane}
              onSwapSplitPanes={handleSwapSplitPanes}
              onSelectTab={handleSelectTab}
              onUpdateTab={handleUpdateTab}
              onNewTabWithUrl={(url) => handleNewTab(url, true)}
              onOpenOmnibar={() => setIsOmnibarOpen(true)}
              onAskAI={handleAskAI}
              navTrigger={navTrigger}
              onCloseTab={handleCloseTab}
              settings={settings}
              onUpdateSettings={saveSettings}
            />

            {/* Dia-style "Chat with Tabs" Side Panel */}
            <ChatWithTabs
              isOpen={isChatWithTabsOpen}
              onClose={() => setIsChatWithTabsOpen(false)}
              tabs={tabs}
              onSelectTab={handleSelectTab}
              onOpenUrl={(url) => handleNewTab(url)}
              onOpenAiSettings={() => openOrSwitchInternalTab('mark://settings?section=ai', 'Settings')}
              settings={settings}
              initialPrompt={activePromptForChat}
              onPromptConsumed={() => setActivePromptForChat('')}
            />

            {/* Floating Find In Page widget (Ctrl+F) */}
            <FindInPage
              isOpen={isFindInPageOpen}
              onClose={() => setIsFindInPageOpen(false)}
              webviewEl={
                (document.querySelector(`webview[data-tab-id="${activeTabId}"]`) as any) ||
                (Array.from(document.querySelectorAll('webview'))[0] as any)
              }
            />
          </main>
        </div>
      </div>

      {/* 5. The Signature Floating AI Omnibar (Ctrl+K) */}
      <Omnibar
        isOpen={isOmnibarOpen}
        onClose={() => setIsOmnibarOpen(false)}
        onNavigate={handleNavigate}
        onAskAI={handleAskAI}
        currentUrl={activeTab?.url || ''}
        tabs={tabs}
        onSelectTab={handleSelectTab}
        searchEngine={settings.searchEngine}
      />

      {/* 6b. Clear Browsing Data Modal */}
      <ClearBrowsingDataModal
        isOpen={isClearDataOpen}
        onClose={() => setIsClearDataOpen(false)}
      />

      {/* 6c. QR Code Modal */}
      <QRCodeModal
        isOpen={isQRCodeOpen}
        onClose={() => setIsQRCodeOpen(false)}
        url={activeTab?.url || ''}
        title={activeTab?.title || ''}
      />

      {/* 7. Chrome Extensions Manager Modal */}
      <ExtensionsModal
        isOpen={isExtensionsOpen}
        onClose={() => setIsExtensionsOpen(false)}
        onOpenWebStore={handleNewTab}
      />

      {/* 8. Downloads Manager Modal (View Downloads) */}
      <DownloadsModal
        isOpen={isDownloadsOpen}
        onClose={() => setIsDownloadsOpen(false)}
        onOpenFullDownloads={() => openOrSwitchInternalTab('mark://settings?section=downloads', 'Settings')}
      />

      {/* 9. Tab Customize Modal (Rename & Change Icon without blocking window.prompt) */}
      <TabCustomizeModal
        state={tabCustomizeModal}
        onClose={() => setTabCustomizeModal((prev) => ({ ...prev, isOpen: false }))}
        onSave={handleSaveTabCustomize}
      />

      {/* 9b. Bookmarks Manager Modal */}
      <BookmarksManagerModal
        isOpen={isBookmarksManagerOpen}
        onClose={() => setIsBookmarksManagerOpen(false)}
        onNavigate={handleNavigate}
        onOpenInNewTab={(url) => handleNewTab(url, true)}
        isBookmarksBarVisible={isBookmarksBarVisible}
        onToggleBookmarksBar={() => setIsBookmarksBarVisible((prev) => !prev)}
      />

      {/* 9c. Browser-wide Selection Right-Click Menu (Copy & Web Search) */}
      <SelectionContextMenu onSearchSelection={handleSearchSelection} />

      {/* 10. Active Download Exit Confirmation Modal */}
      <DownloadExitModal
        isOpen={closePrompt.isOpen}
        initialDownloads={closePrompt.items}
        onContinueDownloading={() => setClosePrompt({ isOpen: false, items: [] })}
        onQuit={() => {
          setClosePrompt({ isOpen: false, items: [] });
          window.electronAPI?.forceClose?.();
        }}
      />
    </div>
  );
};
