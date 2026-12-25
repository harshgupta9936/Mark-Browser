import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  PanelLeft,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Minus,
  Square,
  X,
  Settings as SettingsIcon,
  Sparkles,
  Search,
  Globe,
  Lock,
  Star,
  Columns,
  PictureInPicture2,
  Bookmark,
  FolderOpen,
  Blocks,
  ChevronDown,
  Shield,
  Download,
  Play,
  ExternalLink,
  SlidersHorizontal,
  History as HistoryIcon,
  Trash2,
  ChevronRight,
  QrCode,
  Share2,
  Copy,
  LayoutTemplate,
  Music,
  Printer,
  StickyNote,
  FileDown,
  ZoomIn,
  ZoomOut,
  Palette
} from 'lucide-react';
import { ExtensionItem, HistoryItem } from '../types/browser';
import { BookmarkItem, BOOKMARKS_UPDATED_EVENT, getBookmarks, removeBookmark } from '../services/bookmarkService';
import { resolveNavigationUrl } from '../services/urlResolver';
import { NowPlayingPopover } from './NowPlayingPopover';
import { SiteInfoPopover } from './SiteInfoPopover';
import { WebsiteNotesPopover } from './WebsiteNotesPopover';
import { isColorLight } from '../utils/colorUtils';

interface TopBarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  onReload: () => void;
  currentUrl: string;
  onNavigate: (url: string) => void;
  onOpenSettings: (section?: 'appearance' | 'shields' | 'search' | 'history' | 'downloads' | 'extensions' | 'startup' | 'about') => void;
  onToggleChatWithTabs: () => void;
  isChatOpen: boolean;
  tabsCount: number;
  themeColor?: string;
  activeTabId?: string;
  zoom?: number;
  isAppMode?: boolean;
  appTitle?: string;
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  isSplitActive?: boolean;
  onToggleSplit?: () => void;
  onTriggerPiP?: () => void;
  isBookmarksBarVisible?: boolean;
  onToggleBookmarksBar?: () => void;
  onOpenFile?: () => void;
  onOpenExtensions?: () => void;
  onOpenWebStore?: (url: string) => void;
  onOpenDownloads?: () => void;
  onManageBookmarks?: () => void;
  activeDownloadsCount?: number;
  onOpenHistory?: () => void;
  onOpenClearData?: () => void;
  onFindInPage?: () => void;
  onOpenQR?: () => void;
  onInstallPWA?: () => void;
  onCopyLink?: () => void;
  onOpenNowPlaying?: () => void;
  isNowPlayingOpen?: boolean;
  hasActiveMedia?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  isSidebarOpen,
  onToggleSidebar,
  canGoBack,
  canGoForward,
  isLoading,
  onGoBack,
  onGoForward,
  onReload,
  currentUrl,
  onNavigate,
  onOpenSettings,
  onToggleChatWithTabs,
  isChatOpen,
  tabsCount,
  themeColor,
  activeTabId,
  zoom = 1,
  isAppMode = false,
  appTitle,
  isBookmarked,
  onToggleBookmark,
  isSplitActive,
  onToggleSplit,
  onTriggerPiP,
  isBookmarksBarVisible,
  onToggleBookmarksBar,
  onOpenFile,
  onOpenExtensions,
  onOpenWebStore,
  onOpenDownloads,
  onManageBookmarks,
  activeDownloadsCount = 0,
  onOpenHistory,
  onOpenClearData,
  onFindInPage,
  onOpenQR,
  onInstallPWA,
  onCopyLink,
  onOpenNowPlaying,
  isNowPlayingOpen: propIsNowPlayingOpen,
  hasActiveMedia: propHasActiveMedia
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [addressInput, setAddressInput] = useState(currentUrl);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isSiteInfoOpen, setIsSiteInfoOpen] = useState(false);
  const [siteInfoAnchor, setSiteInfoAnchor] = useState<{ left: number; top: number } | undefined>(undefined);
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [notesAnchor, setNotesAnchor] = useState<{ left: number; top: number } | undefined>(undefined);
  const [activeSubmenu, setActiveSubmenu] = useState<'none' | 'history' | 'bookmarks' | 'share' | 'extensions'>('none');
  const [pinnedSubmenu, setPinnedSubmenu] = useState<'none' | 'extensions'>('none');
  const hoverSubmenu = (next: 'none' | 'history' | 'bookmarks' | 'share' | 'extensions') => {
    if (pinnedSubmenu === 'none') {
      setActiveSubmenu(next);
    }
  };
  const [recentHistory, setRecentHistory] = useState<HistoryItem[]>([]);
  const [allBookmarks, setAllBookmarks] = useState<BookmarkItem[]>([]);
  const [isExtensionsMenuOpen, setIsExtensionsMenuOpen] = useState(false);
  const [isNowPlayingOpenLocal, setIsNowPlayingOpenLocal] = useState(false);
  const [hasActiveMediaLocal, setHasActiveMediaLocal] = useState(false);
  const [toolbarExtensions, setToolbarExtensions] = useState<ExtensionItem[]>([]);
  const [shieldsEnabled, setShieldsEnabled] = useState(true);
  const [shieldsLevel, setShieldsLevel] = useState<'aggressive' | 'standard' | 'allow'>('standard');
  const [shieldsBlockedCount, setShieldsBlockedCount] = useState(0);
  const [excludedSites, setExcludedSites] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);

  const activeNowPlaying = propIsNowPlayingOpen !== undefined ? propIsNowPlayingOpen : isNowPlayingOpenLocal;
  const activeMediaPlaying = propHasActiveMedia !== undefined ? propHasActiveMedia : hasActiveMediaLocal;
  const anyOverlayOpen = isToolsOpen || isExtensionsMenuOpen;

  useEffect(() => {
    if (!isToolsOpen) {
      setPinnedSubmenu('none');
      setActiveSubmenu('none');
    }
  }, [isToolsOpen]);

  // Close TopBar menus & popovers when user clicks anywhere inside a child WebView2 webpage
  useEffect(() => {
    if (!anyOverlayOpen) return;
    const unsubGlobal = window.markAPI?.onGlobalPointerDown?.(() => {
      setIsToolsOpen(false);
      setActiveSubmenu('none');
      setPinnedSubmenu('none');
      setIsExtensionsMenuOpen(false);
    });
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsToolsOpen(false);
        setActiveSubmenu('none');
        setPinnedSubmenu('none');
        setIsExtensionsMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      unsubGlobal?.();
      window.removeEventListener('keydown', onEscape);
    };
  }, [anyOverlayOpen]);

  // Close overlay region only when all TopBar menus close (prevents hover flicker)
  useEffect(() => {
    if (!anyOverlayOpen) {
      window.markAPI?.setOverlayOpen?.('topbar-menu', false);
    }
    return () => {
      if (!anyOverlayOpen) {
        window.markAPI?.setOverlayOpen?.('topbar-menu', false);
      }
    };
  }, [anyOverlayOpen]);

  // Update exact Win32 overlay rects without toggling false->true on submenu hover
  useEffect(() => {
    if (!anyOverlayOpen) return;

    const updateRect = () => {
      if (isToolsOpen && toolsMenuRef.current) {
        const r = toolsMenuRef.current.getBoundingClientRect();
        const rects = [
          {
            x: Math.max(0, r.left),
            y: Math.max(0, r.top),
            width: r.width,
            height: r.height,
            radius: 16
          }
        ];
        if (activeSubmenu !== 'none' && submenuRef.current) {
          const sr = submenuRef.current.getBoundingClientRect();
          rects.push({
            x: Math.max(0, sr.left),
            y: Math.max(0, sr.top),
            width: sr.width + 10,
            height: sr.height,
            radius: 16
          });
        }
        window.markAPI?.setOverlayOpen?.('topbar-menu', true, rects);
      } else {
        window.markAPI?.setOverlayOpen?.('topbar-menu', true, {
          x: Math.max(0, window.innerWidth - 420),
          y: 36,
          width: 420,
          height: 460
        });
      }
    };

    const raf = requestAnimationFrame(updateRect);
    const ro = new ResizeObserver(updateRect);
    if (toolsMenuRef.current) ro.observe(toolsMenuRef.current);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [anyOverlayOpen, isToolsOpen, activeSubmenu, toolbarExtensions.length, recentHistory.length, allBookmarks.length, shieldsLevel, shieldsEnabled, excludedSites.length]);

  // Detect active media playback via event-driven WebView2 audio state (zero background polling)
  useEffect(() => {
    let isCancelled = false;
    const unsubAudio = window.markAPI?.onMediaAudioChanged?.((hasPlaying) => {
      if (!isCancelled) {
        setHasActiveMediaLocal(Boolean(hasPlaying));
      }
    });
    const checkInitial = async () => {
      try {
        if (window.markAPI?.queryMedia) {
          const res = await window.markAPI.queryMedia();
          if (!isCancelled) {
            setHasActiveMediaLocal(Boolean(res && res.hasMedia && res.isPlaying));
          }
        }
      } catch {}
    };
    checkInitial();
    return () => {
      isCancelled = true;
      unsubAudio?.();
    };
  }, []);

  // Sync bookmarks and history whenever tools dropdown is opened or bookmarks change
  useEffect(() => {
    const syncBm = () => setAllBookmarks(getBookmarks());
    if (isToolsOpen) {
      setActiveSubmenu('none');
      syncBm();
      if (window.electronAPI?.getHistory) {
        window.electronAPI.getHistory().then((h) => {
          setRecentHistory((h || []).slice(0, 8));
        });
      }
    }
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, syncBm);
    return () => window.removeEventListener(BOOKMARKS_UPDATED_EVENT, syncBm);
  }, [isToolsOpen]);

  const refreshToolbarExtensions = async () => {
    if (window.electronAPI?.getExtensions) {
      try {
        const list = await window.electronAPI.getExtensions();
        setToolbarExtensions(list);
      } catch {}
    }
  };

  useEffect(() => {
    refreshToolbarExtensions();
  }, []);

  useEffect(() => {
    if (isExtensionsMenuOpen) {
      refreshToolbarExtensions();
    }
  }, [isExtensionsMenuOpen]);

  const handleToolbarToggleExtension = async (ext: ExtensionItem) => {
    if (!window.electronAPI?.toggleExtension) return;
    const nextState = !ext.enabled;
    try {
      const res = await window.electronAPI.toggleExtension(ext.id, nextState);
      if (res.success) {
        setToolbarExtensions((prev) =>
          prev.map((e) => (e.id === ext.id ? { ...e, enabled: nextState } : e))
        );
      }
    } catch {}
  };

  const handleToolbarOpenPopup = async (extId: string) => {
    if (window.electronAPI?.openExtensionPopup) {
      await window.electronAPI.openExtensionPopup(extId);
      setIsExtensionsMenuOpen(false);
    }
  };

  useEffect(() => {
    if (window.electronAPI?.getShieldsConfig) {
      window.electronAPI.getShieldsConfig().then((cfg) => {
        if (cfg) {
          setIsEnabledSafely(cfg.isEnabled !== false);
          if (cfg.blockingLevel === 'aggressive' || cfg.blockingLevel === 'standard' || cfg.blockingLevel === 'allow') {
            setShieldsLevel(cfg.blockingLevel);
          }
          setShieldsBlockedCount(cfg.totalBlocked || 0);
          if (Array.isArray(cfg.excludedSites)) {
            setExcludedSites(cfg.excludedSites);
          }
        }
      });
    } else if (window.electronAPI?.getShieldsStatus) {
      window.electronAPI.getShieldsStatus().then((status) => {
        setIsEnabledSafely(status.isEnabled);
        if (status.blockingLevel === 'aggressive' || status.blockingLevel === 'standard' || status.blockingLevel === 'allow') {
          setShieldsLevel(status.blockingLevel);
        }
        setShieldsBlockedCount(status.totalBlocked);
      });
    }
    if (window.electronAPI?.onShieldsUpdate) {
      const unsubscribe = window.electronAPI.onShieldsUpdate((stats: any) => {
        if (typeof stats.totalBlocked === 'number') {
          setShieldsBlockedCount(stats.totalBlocked);
        }
        if (typeof stats.isEnabled === 'boolean') {
          setShieldsEnabled(stats.isEnabled);
        }
        if (stats.blockingLevel === 'aggressive' || stats.blockingLevel === 'standard' || stats.blockingLevel === 'allow') {
          setShieldsLevel(stats.blockingLevel);
        }
        if (Array.isArray(stats.excludedSites)) {
          setExcludedSites(stats.excludedSites);
        }
      });
      return () => unsubscribe();
    }
  }, []);

  const setIsEnabledSafely = (val: boolean) => {
    setShieldsEnabled(val);
  };

  const currentHost = useMemo(() => {
    try {
      if (!currentUrl || !currentUrl.startsWith('http')) return '';
      return new URL(currentUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  }, [currentUrl]);

  const isCurrentSiteExcluded = useMemo(() => {
    if (!currentHost || !excludedSites || excludedSites.length === 0) return false;
    return excludedSites.some((item) => {
      const clean = item.toLowerCase().trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
      return currentHost === clean || currentHost.endsWith('.' + clean) || clean.endsWith('.' + currentHost);
    });
  }, [currentHost, excludedSites]);

  const isSiteShieldActive = shieldsEnabled && shieldsLevel !== 'allow' && !isCurrentSiteExcluded;

  const handleSelectShieldsLevel = async (lvl: 'aggressive' | 'standard' | 'allow') => {
    setShieldsLevel(lvl);
    if (lvl !== 'allow') {
      setShieldsEnabled(true);
      if (currentHost && isCurrentSiteExcluded && window.electronAPI?.removeShieldExclusion) {
        const res = await window.electronAPI.removeShieldExclusion(currentHost);
        if (res?.excludedSites) setExcludedSites(res.excludedSites);
      }
    }
    window.markAPI?.setShieldsLevel?.(lvl);
    if (currentHost) {
      onReload();
    }
  };

  const handleToggleShields = async () => {
    if (currentHost) {
      if (isCurrentSiteExcluded) {
        // Site was excluded (Shields disabled) -> Re-enable shields for current site
        const updated = excludedSites.filter(
          (s) => s.toLowerCase().replace(/^www\./, '') !== currentHost
        );
        setExcludedSites(updated);
        if (window.electronAPI?.removeShieldExclusion) {
          const res = await window.electronAPI.removeShieldExclusion(currentHost);
          if (res?.excludedSites) setExcludedSites(res.excludedSites);
        }
        onReload();
      } else {
        // Shields were active -> Add to excluded sites (Disable shields for current site)
        const updated = [...excludedSites, currentHost];
        setExcludedSites(updated);
        if (window.electronAPI?.addShieldExclusion) {
          const res = await window.electronAPI.addShieldExclusion(currentHost);
          if (res?.excludedSites) setExcludedSites(res.excludedSites);
        }
        onReload();
      }
    } else {
      const next = !shieldsEnabled;
      setShieldsEnabled(next);
      window.electronAPI?.toggleShields(next);
      onReload();
    }
  };

  useEffect(() => {
    if (!isEditing) {
      setAddressInput(currentUrl);
    }
  }, [currentUrl, isEditing]);

  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.isMaximized().then(setIsMaximized);
      const unsubscribe = window.electronAPI.onWindowStateChange((state) => {
        setIsMaximized(state.isMaximized);
      });
      return () => unsubscribe();
    }
  }, []);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const isInternalUrl =
    !currentUrl ||
    currentUrl === 'about:blank' ||
    currentUrl.startsWith('about:') ||
    currentUrl.startsWith('mark://');
  const isWebPage = Boolean(currentUrl && currentUrl !== 'about:blank' && currentUrl !== '');
  const isLight = isWebPage && isColorLight(themeColor);
  const zoomPercent = Math.round((zoom || 1) * 100);

  if (isAppMode) {
    return (
      <header
        className={`h-9 w-full flex items-center justify-between px-3 text-xs app-drag-region select-none z-40 transition-colors duration-75 border-b ${
          isLight ? 'border-black/[0.08]' : 'border-white/[0.06]'
        }`}
        style={{ backgroundColor: themeColor || '#0f0f0f' }}
      >
        <div className="flex items-center space-x-1 app-no-drag">
          <button
            onClick={onGoBack}
            disabled={!canGoBack}
            className={`p-1 rounded transition-colors cursor-pointer ${
              isLight
                ? canGoBack ? 'text-stone-800 hover:bg-black/[0.06]' : 'text-stone-400 opacity-50'
                : canGoBack ? 'text-stone-300 hover:bg-white/[0.08]' : 'text-stone-600 opacity-50'
            }`}
            title="Back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onGoForward}
            disabled={!canGoForward}
            className={`p-1 rounded transition-colors cursor-pointer ${
              isLight
                ? canGoForward ? 'text-stone-800 hover:bg-black/[0.06]' : 'text-stone-400 opacity-50'
                : canGoForward ? 'text-stone-300 hover:bg-white/[0.08]' : 'text-stone-600 opacity-50'
            }`}
            title="Forward"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onReload}
            className={`p-1 rounded transition-colors cursor-pointer ${
              isLight ? 'text-stone-800 hover:bg-black/[0.06]' : 'text-stone-300 hover:bg-white/[0.08]'
            }`}
            title="Reload"
          >
            <RotateCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-purple-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setSiteInfoAnchor({ left: r.left, top: r.bottom + 6 });
              setIsSiteInfoOpen((prev) => !prev);
            }}
            className={`ml-1 flex items-center space-x-1.5 px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
              isLight ? 'hover:bg-black/[0.06] text-stone-800' : 'hover:bg-white/[0.08] text-stone-200'
            }`}
            title="Site security & permissions"
          >
            {currentUrl.startsWith('https://') ? (
              <Lock className="h-3 w-3 text-emerald-400" />
            ) : (
              <Globe className="h-3 w-3 text-amber-400" />
            )}
            <span className="font-medium truncate max-w-[260px]">{appTitle || currentHost || currentUrl}</span>
          </button>
        </div>

        <div className="flex items-center space-x-1.5 app-no-drag">
          {zoomPercent !== 100 && (
            <button
              type="button"
              onClick={() => window.markAPI?.setZoom?.(activeTabId || '', 1.0)}
              className="px-2 py-0.5 rounded-md bg-white/[0.1] hover:bg-white/[0.18] text-[10px] font-semibold text-stone-200 cursor-pointer"
              title="Reset zoom to 100%"
            >
              {zoomPercent}%
            </button>
          )}
          <button
            onClick={() => window.electronAPI?.minimize()}
            className="h-6 w-6 flex items-center justify-center rounded-lg hover:bg-white/[0.08] cursor-pointer group"
            title="Minimize"
          >
            <span className="w-3.5 h-3.5 rounded-[5px] bg-amber-400/90 group-hover:bg-amber-400 border border-black/15 flex items-center justify-center">
              <Minus className="w-2.5 h-2.5 text-amber-950 opacity-0 group-hover:opacity-100 stroke-[2.5]" />
            </span>
          </button>
          <button
            onClick={() => {
              window.electronAPI?.maximize();
              setIsMaximized(!isMaximized);
            }}
            className="h-6 w-6 flex items-center justify-center rounded-lg hover:bg-white/[0.08] cursor-pointer group"
            title={isMaximized ? 'Restore Down' : 'Maximize'}
          >
            <span className="w-3.5 h-3.5 rounded-[5px] bg-emerald-400/90 group-hover:bg-emerald-400 border border-black/15 flex items-center justify-center">
              <Square className="w-2 h-2 text-emerald-950 opacity-0 group-hover:opacity-100 stroke-[2.5]" />
            </span>
          </button>
          <button
            onClick={() => window.electronAPI?.close()}
            className="h-6 w-6 flex items-center justify-center rounded-lg hover:bg-red-500/20 cursor-pointer group"
            title="Close"
          >
            <span className="w-3.5 h-3.5 rounded-[5px] bg-rose-500/90 group-hover:bg-rose-500 border border-black/15 flex items-center justify-center">
              <X className="w-2.5 h-2.5 text-rose-950 opacity-0 group-hover:opacity-100 stroke-[2.5]" />
            </span>
          </button>
        </div>

        <SiteInfoPopover
          isOpen={isSiteInfoOpen}
          currentUrl={currentUrl}
          isSiteShieldActive={isSiteShieldActive}
          onToggleSiteShield={handleToggleShields}
          onClose={() => setIsSiteInfoOpen(false)}
          anchorRect={siteInfoAnchor}
        />
      </header>
    );
  }

  const handleAddressSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!addressInput.trim()) return;
    const resolved = resolveNavigationUrl(addressInput);
    onNavigate(resolved);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleAddressSubmit();
    } else if (e.key === 'Escape') {
      setAddressInput(currentUrl);
      setIsEditing(false);
    }
  };

  return (
    <header
      className={`h-10 w-full flex items-center justify-between px-3 text-xs app-drag-region select-none z-40 transition-colors duration-75 ${
        isWebPage
          ? isLight
            ? 'border-b border-black/[0.08]'
            : 'border-b border-white/[0.06]'
          : 'bg-transparent border-b-0 border-transparent'
      }`}
      style={{
        backgroundColor: isWebPage ? (themeColor || '#0f0f0f') : 'transparent'
      }}
    >
      {/* Left: Sidebar Toggle & Browser Navigation Controls */}
      <div className="flex items-center space-x-1 app-no-drag">
        {/* Sidebar Toggle Icon [|] */}
        <button
          onClick={onToggleSidebar}
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            isLight
              ? 'text-stone-700 hover:text-black hover:bg-black/[0.06]'
              : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.08]'
          }`}
          title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        >
          <PanelLeft className="h-3.5 w-3.5" />
        </button>

        {/* Back Arrow ← */}
        <button
          onClick={onGoBack}
          disabled={!canGoBack}
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            isLight
              ? 'text-stone-700 hover:text-black hover:bg-black/[0.06] disabled:text-stone-400 disabled:opacity-35'
              : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.08] disabled:opacity-25'
          }`}
          title="Back"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>

        {/* Forward Arrow → */}
        <button
          onClick={onGoForward}
          disabled={!canGoForward}
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            isLight
              ? 'text-stone-700 hover:text-black hover:bg-black/[0.06] disabled:text-stone-400 disabled:opacity-35'
              : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.08] disabled:opacity-25'
          }`}
          title="Forward"
        >
          <ArrowRight className="h-3.5 w-3.5" />
        </button>

        {/* Reload ⟳ */}
        <button
          onClick={onReload}
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            isLight
              ? 'text-stone-700 hover:text-black hover:bg-black/[0.06]'
              : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.08]'
          }`}
          title="Reload"
        >
          <RotateCw className={`h-3.5 w-3.5 ${isLoading ? (isLight ? 'animate-spin text-black' : 'animate-spin text-stone-200') : ''}`} />
        </button>
      </div>

      {/* Center: Interactive Address Bar (Only visible when on web page, completely hidden on homepage) */}
      <div className="flex-1 max-w-lg mx-4 flex items-center justify-center">
        {isWebPage ? (
          <div
            onClick={() => setIsEditing(true)}
            className={`w-full h-6 px-2.5 rounded-md flex items-center space-x-2 text-[11px] transition-colors cursor-text group app-no-drag ${
              isLight
                ? 'bg-black/[0.05] hover:bg-black/[0.08] border border-black/[0.10] hover:border-black/[0.18] text-stone-800'
                : 'bg-white/[0.08] hover:bg-white/[0.12] border border-white/[0.08] hover:border-white/[0.16] text-stone-200'
            }`}
          >
            {isEditing ? (
              <form onSubmit={handleAddressSubmit} className="w-full flex items-center">
                <input
                  ref={inputRef}
                  type="text"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onBlur={() => setIsEditing(false)}
                  className={`w-full bg-transparent text-[11px] focus:outline-none ${
                    isLight ? 'text-stone-900 placeholder-stone-500' : 'text-white placeholder-stone-500'
                  }`}
                  placeholder="Enter URL or search..."
                />
              </form>
            ) : (
              <div className="w-full flex items-center justify-between space-x-1.5 truncate">
                <div className="flex items-center space-x-1.5 truncate flex-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      setSiteInfoAnchor({ left: r.left, top: r.bottom + 8 });
                      setIsToolsOpen(false);
                      setIsSiteInfoOpen((prev) => !prev);
                    }}
                    className={`p-0.5 -ml-0.5 rounded transition-colors flex-shrink-0 cursor-pointer ${
                      isLight ? 'hover:bg-black/[0.08]' : 'hover:bg-white/[0.12]'
                    }`}
                    title="View site security & permissions"
                  >
                    {currentUrl.startsWith('https://') ? (
                      <Lock className={`h-2.5 w-2.5 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} />
                    ) : (
                      <Globe className={`h-2.5 w-2.5 ${isLight ? 'text-stone-500' : 'text-stone-400'}`} />
                    )}
                  </button>
                  <span className={`truncate ${isLight ? 'text-stone-800 group-hover:text-black font-medium' : 'text-stone-300 group-hover:text-white'}`}>
                    {currentUrl}
                  </span>
                </div>

                {!isInternalUrl && (
                  <>
                    {/* Per-site Zoom Indicator Pill (visible when zoom != 100%) */}
                    {zoomPercent !== 100 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.markAPI?.setZoom?.(activeTabId || '', 1.0);
                        }}
                        className={`px-1.5 py-0.2 rounded text-[10px] font-semibold flex-shrink-0 cursor-pointer ${
                          isLight
                            ? 'bg-black/[0.08] text-stone-800 hover:bg-black/[0.14]'
                            : 'bg-white/[0.12] text-stone-200 hover:bg-white/[0.2]'
                        }`}
                        title="Current page zoom — Click to reset to 100% (Ctrl+0)"
                      >
                        {zoomPercent}%
                      </button>
                    )}

                    {/* Share via QR Code Icon */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenQR?.();
                      }}
                      className={`p-0.5 rounded transition-colors flex-shrink-0 cursor-pointer ${
                        isLight ? 'hover:bg-black/[0.08] text-stone-600 hover:text-black' : 'hover:bg-white/[0.1] text-stone-400 hover:text-purple-300'
                      }`}
                      title="Share link via QR Code"
                    >
                      <QrCode className="h-3 w-3" />
                    </button>

                    {/* Bookmark Star Icon */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBookmark?.();
                      }}
                      className={`p-0.5 rounded transition-colors flex-shrink-0 cursor-pointer ${
                        isLight ? 'hover:bg-black/[0.08]' : 'hover:bg-white/[0.1]'
                      }`}
                      title={isBookmarked ? 'Remove Bookmark (Ctrl+D)' : 'Add Bookmark (Ctrl+D)'}
                    >
                      <Star
                        className={`h-3 w-3 ${
                          isBookmarked
                            ? 'text-amber-400 fill-amber-400'
                            : isLight
                            ? 'text-stone-500 hover:text-amber-500'
                            : 'text-stone-400 hover:text-amber-300'
                        }`}
                      />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Address bar is NOT visible on Homepage - pure draggable region */
          <div className="w-full h-full app-drag-region" />
        )}
      </div>

      {/* Right: Now Playing + Tools Menu + Window Controls */}
      <div className="flex items-center space-x-1 app-no-drag relative">
        {/* Brave-style Now Playing Media Controls */}
        <div className="relative">
          <button
            onClick={() => {
              if (onOpenNowPlaying) {
                onOpenNowPlaying();
              } else {
                setIsNowPlayingOpenLocal((prev) => !prev);
              }
              setIsToolsOpen(false);
              setIsExtensionsMenuOpen(false);
            }}
            className={`h-7 w-7 relative flex items-center justify-center rounded-lg transition-colors group cursor-pointer app-no-drag ${
              activeNowPlaying
                ? 'bg-[#a8c7fa]/20 text-[#2563eb]'
                : activeMediaPlaying
                ? isLight ? 'hover:bg-black/[0.06] text-[#2563eb] animate-pulse' : 'hover:bg-white/[0.08] text-[#a8c7fa] animate-pulse'
                : isLight
                ? 'text-stone-700 hover:text-black hover:bg-black/[0.06]'
                : 'hover:bg-white/[0.08] text-stone-400 hover:text-stone-200'
            }`}
            title="Media controls (Now Playing)"
          >
            <Music className="h-3.5 w-3.5" />
            {activeMediaPlaying && (
              <span className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full animate-ping ${
                isLight ? 'bg-[#2563eb]' : 'bg-[#a8c7fa]'
              }`} />
            )}
          </button>

          <NowPlayingPopover
            isOpen={activeNowPlaying}
            onClose={() => {
              if (onOpenNowPlaying) onOpenNowPlaying();
              setIsNowPlayingOpenLocal(false);
            }}
            onTriggerPiP={onTriggerPiP}
            activeTabId={activeTabId}
          />
        </div>

        {/* Website Notes Trigger */}
        {currentUrl && !currentUrl.startsWith('mark:') && !currentUrl.startsWith('about:') && (
          <button
            type="button"
            onClick={(e) => {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setNotesAnchor({ left: rect.right - 320, top: rect.bottom + 6 });
              setIsNotesOpen((prev) => !prev);
            }}
            className={`h-7 w-7 flex items-center justify-center rounded-lg transition-colors cursor-pointer app-no-drag ${
              isNotesOpen
                ? isLight ? 'bg-amber-500/20 text-amber-700' : 'bg-amber-500/20 text-amber-300'
                : isLight
                ? 'text-stone-700 hover:text-black hover:bg-black/[0.06]'
                : 'hover:bg-white/[0.06] text-stone-400 hover:text-amber-300'
            }`}
            title="Website Notes (per-site scratchpad)"
          >
            <StickyNote className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Active Downloads Quick Trigger (visible while downloading) */}
        {activeDownloadsCount > 0 && (
          <button
            onClick={() => onOpenDownloads?.()}
            className={`h-7 px-2 flex items-center space-x-1 rounded-lg transition-colors cursor-pointer app-no-drag ${
              isLight
                ? 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25'
                : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            }`}
            title={`${activeDownloadsCount} active download${activeDownloadsCount === 1 ? '' : 's'} — Click to view`}
          >
            <Download className="h-3.5 w-3.5 animate-bounce" />
            <span className="text-[11px] font-semibold">{activeDownloadsCount}</span>
          </button>
        )}

        {/* Sleek Dropdown Trigger (Arrow Only) */}
        <div className="relative">
          <button
            onClick={() => setIsToolsOpen((prev) => !prev)}
            className={`h-7 w-7 relative flex items-center justify-center rounded-lg transition-colors group cursor-pointer app-no-drag ${
              isToolsOpen
                ? isLight ? 'bg-black/[0.08] text-black' : 'bg-white/[0.1] text-white'
                : isLight
                ? 'text-stone-700 hover:text-black hover:bg-black/[0.06]'
                : 'hover:bg-white/[0.06] text-stone-400 hover:text-white'
            }`}
            title="Tools & Features"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                isToolsOpen ? 'rotate-180' : ''
              }`}
            />
            {activeDownloadsCount > 0 && (
              <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>

          {/* Floating Dropdown Card */}
          {isToolsOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onPointerDown={() => {
                  setIsToolsOpen(false);
                  setActiveSubmenu('none');
                  setPinnedSubmenu('none');
                }}
              />
              <div ref={toolsMenuRef} className="absolute right-0 top-8 w-72 bg-[#1b1818] border border-white/[0.08] rounded-2xl p-2.5 shadow-2xl z-50 text-xs space-y-2 select-none">
                {/* 1. Brave-style Shields Card with All 3 Blocking Levels */}
                <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.05] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2.5 min-w-0 pr-2">
                      <div
                        className={`p-1.5 rounded-lg shrink-0 ${
                          isSiteShieldActive
                            ? shieldsLevel === 'aggressive'
                              ? 'bg-purple-500/20 text-purple-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                            : isCurrentSiteExcluded || shieldsLevel === 'allow'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-stone-800 text-stone-500'
                        }`}
                      >
                        <Shield className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5 flex-wrap">
                          <span className="font-semibold text-stone-200 text-xs">Shields</span>
                          {isSiteShieldActive ? (
                            <span
                              className={`text-[9px] uppercase font-medium px-1.5 py-0.5 rounded-full border ${
                                shieldsLevel === 'aggressive'
                                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {shieldsLevel === 'aggressive' ? 'Aggressive' : 'Standard'}
                            </span>
                          ) : isCurrentSiteExcluded ? (
                            <span className="text-[9px] uppercase font-medium px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              Disabled for Site
                            </span>
                          ) : shieldsLevel === 'allow' ? (
                            <span className="text-[9px] uppercase font-medium px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              Allow All
                            </span>
                          ) : (
                            <span className="text-[9px] uppercase font-medium px-1.5 py-0.5 rounded-full bg-stone-700 text-stone-400">
                              Paused
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-stone-400 truncate mt-0.5" title={currentHost ? `Protection for ${currentHost}` : undefined}>
                          {isSiteShieldActive
                            ? `${shieldsBlockedCount} ads & trackers blocked`
                            : isCurrentSiteExcluded
                            ? `${currentHost || 'Site'} is allowlisted`
                            : shieldsLevel === 'allow'
                            ? 'Ad blocking turned off globally'
                            : 'Ad blocking paused globally'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleShields}
                      title={
                        currentHost
                          ? isCurrentSiteExcluded
                            ? `Enable Shields on ${currentHost}`
                            : `Disable Shields on ${currentHost}`
                          : 'Toggle Shields globally'
                      }
                      className={`w-9 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                        isSiteShieldActive ? 'bg-emerald-500 justify-end' : 'bg-stone-700 justify-start'
                      }`}
                    >
                      <div className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {/* Three Trackers & Ads Blocking Levels */}
                  <div className="grid grid-cols-3 gap-1 bg-black/30 p-1 rounded-lg border border-white/[0.04]">
                    {[
                      { id: 'aggressive' as const, label: 'Aggressive', hint: 'Blocks all 1st & 3rd-party trackers & popups' },
                      { id: 'standard' as const, label: 'Standard', hint: 'Blocks cross-site trackers & intrusive ads' },
                      { id: 'allow' as const, label: 'Allow All', hint: 'Turns off ad blocking on all sites' }
                    ].map((opt) => {
                      const active = shieldsLevel === opt.id;
                      const activeClass =
                        opt.id === 'aggressive'
                          ? 'bg-purple-500/25 text-purple-200 border border-purple-500/40 shadow-sm'
                          : opt.id === 'standard'
                          ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35 shadow-sm'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-500/35 shadow-sm';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectShieldsLevel(opt.id)}
                          title={opt.hint}
                          className={`py-1 px-1.5 rounded-md text-[10.5px] font-medium transition-all cursor-pointer truncate ${
                            active
                              ? activeClass
                              : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.05] border border-transparent'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-stone-500 px-0.5">
                    <span className="truncate pr-2">
                      {shieldsLevel === 'aggressive'
                        ? 'Blocks 1st & 3rd-party trackers + popups'
                        : shieldsLevel === 'allow'
                        ? 'Ad blocking disabled while security remains active'
                        : 'Cross-site trackers & intrusive ads blocked'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenSettings('shields');
                        setIsToolsOpen(false);
                        setActiveSubmenu('none');
                      }}
                      className="text-purple-400 hover:text-purple-300 shrink-0 cursor-pointer font-medium"
                    >
                      Configure
                    </button>
                  </div>
                </div>

                <div className="h-[1px] bg-white/[0.06] my-1" />

                {/* 2. Menu Items */}
                <div className="space-y-0.5 relative">
                  {/* History Menu Item with Flyout */}
                  <div
                    className="relative"
                    onMouseEnter={() => hoverSubmenu('history')}
                    onMouseLeave={() => hoverSubmenu('none')}
                  >
                    <button
                      onClick={() => {
                        onOpenHistory?.();
                        setIsToolsOpen(false);
                        setActiveSubmenu('none');
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors"
                    >
                      <div className="flex items-center space-x-2.5">
                        <HistoryIcon className="h-4 w-4 text-purple-400" />
                        <span>History</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
                    </button>

                    {/* History Flyout Submenu */}
                    {activeSubmenu === 'history' && (
                      <div
                        ref={submenuRef}
                        className="absolute right-full top-0 pr-1.5 z-50 select-none"
                        onMouseEnter={() => setActiveSubmenu('history')}
                      >
                        <div className="w-72 bg-[#1b1818] border border-white/[0.08] rounded-2xl p-2.5 shadow-2xl text-xs space-y-1">
                        <button
                          onClick={() => {
                            onOpenHistory?.();
                            setIsToolsOpen(false);
                            setActiveSubmenu('none');
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-200 hover:text-white transition-colors"
                        >
                          <div className="flex items-center space-x-2">
                            <HistoryIcon className="h-4 w-4 text-purple-400" />
                            <span>Open history page</span>
                          </div>
                          <kbd className="text-[10px] text-stone-500 font-mono">Ctrl+H</kbd>
                        </button>

                        <button
                          onClick={() => {
                            onOpenClearData?.();
                            setIsToolsOpen(false);
                            setActiveSubmenu('none');
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-200 hover:text-white transition-colors"
                        >
                          <div className="flex items-center space-x-2">
                            <Trash2 className="h-4 w-4 text-red-400" />
                            <span>Delete browsing data...</span>
                          </div>
                          <kbd className="text-[10px] text-stone-500 font-mono">Ctrl+Shift+Del</kbd>
                        </button>

                        <div className="h-[1px] bg-white/[0.06] my-1" />

                        <div className="text-[10px] uppercase font-bold text-stone-500 px-2 py-1 tracking-wider">
                          Recent tabs
                        </div>

                        {recentHistory.length === 0 ? (
                          <div className="text-[11px] text-stone-500 px-2 py-1.5">No recent history</div>
                        ) : (
                          <div className="max-h-56 overflow-y-auto space-y-0.5">
                            {recentHistory.map((item) => (
                              <button
                                key={item.id}
                                onClick={() => {
                                  onNavigate(item.url);
                                  setIsToolsOpen(false);
                                  setActiveSubmenu('none');
                                }}
                                className="w-full flex items-center space-x-2 px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors group"
                                title={item.title || item.url}
                              >
                                {item.favicon ? (
                                  <img src={item.favicon} alt="" className="w-3.5 h-3.5 rounded shrink-0 object-contain" />
                                ) : (
                                  <Globe className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                                )}
                                <span className="truncate text-xs flex-1">{item.title || item.url}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Downloads Manager */}
                  <button
                    onMouseEnter={() => hoverSubmenu('none')}
                    onClick={() => {
                      onOpenDownloads?.();
                      setIsToolsOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <div className="flex items-center space-x-2.5">
                      <Download className="h-4 w-4 text-emerald-400" />
                      <span>Downloads</span>
                      {activeDownloadsCount > 0 && (
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded-full font-medium animate-pulse">
                          {activeDownloadsCount} active
                        </span>
                      )}
                    </div>
                    <kbd className="text-[10px] text-stone-500 font-mono">Ctrl+J</kbd>
                  </button>

                  {/* Bookmarks Menu Item with Direct Pure List Flyout */}
                  <div
                    className="relative"
                    onMouseEnter={() => hoverSubmenu('bookmarks')}
                    onMouseLeave={() => hoverSubmenu('none')}
                  >
                    <button
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors"
                    >
                      <div className="flex items-center space-x-2.5">
                        <Bookmark className="h-4 w-4 text-amber-400" />
                        <span>Bookmarks</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
                    </button>

                    {/* Bookmarks Flyout with Bar Toggle, Manage, and Quick Remove */}
                    {activeSubmenu === 'bookmarks' && (
                      <div
                        ref={submenuRef}
                        className="absolute right-full top-0 pr-1.5 z-50 select-none"
                        onMouseEnter={() => setActiveSubmenu('bookmarks')}
                      >
                        <div className="w-64 bg-[#1b1818] border border-white/[0.08] rounded-2xl p-2 shadow-2xl text-xs space-y-1 max-h-96 flex flex-col">
                          {/* Controls */}
                          <div className="space-y-0.5 pb-1.5 border-b border-white/[0.06] shrink-0">
                            {onToggleBookmarksBar && (
                              <button
                                onClick={() => {
                                  onToggleBookmarksBar();
                                  setIsToolsOpen(false);
                                  setActiveSubmenu('none');
                                }}
                                className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-200 hover:text-white transition-colors cursor-pointer"
                              >
                                <span className="text-xs">
                                  {isBookmarksBarVisible ? 'Hide Bookmarks Bar' : 'Show Bookmarks Bar'}
                                </span>
                                <kbd className="text-[9.5px] text-stone-500 font-mono">Ctrl+Shift+B</kbd>
                              </button>
                            )}
                            {onManageBookmarks && (
                              <button
                                onClick={() => {
                                  onManageBookmarks();
                                  setIsToolsOpen(false);
                                  setActiveSubmenu('none');
                                }}
                                className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-amber-300 hover:text-amber-200 transition-colors cursor-pointer"
                              >
                                <span className="text-xs font-medium">Manage Bookmarks...</span>
                                <span className="text-[10px] text-stone-500">{allBookmarks.length}</span>
                              </button>
                            )}
                          </div>

                          {/* Bookmarks List */}
                          <div className="overflow-y-auto space-y-0.5 max-h-60 custom-scrollbar">
                            {allBookmarks.length === 0 ? (
                              <div className="text-stone-500 px-3 py-3 text-center text-xs">No bookmarks saved yet</div>
                            ) : (
                              allBookmarks.map((bm) => (
                                <div
                                  key={bm.id}
                                  className="w-full flex items-center space-x-1 px-1 py-0.5 rounded-lg hover:bg-white/[0.06] transition-colors group"
                                >
                                  <button
                                    onClick={() => {
                                      onNavigate(bm.url);
                                      setIsToolsOpen(false);
                                      setActiveSubmenu('none');
                                    }}
                                    className="flex-1 min-w-0 flex items-center space-x-2 px-1 py-1 text-left text-stone-300 hover:text-white cursor-pointer"
                                    title={bm.title || bm.url}
                                  >
                                    {bm.favicon ? (
                                      <img src={bm.favicon} alt="" className="w-3.5 h-3.5 rounded shrink-0 object-contain" />
                                    ) : (
                                      <Bookmark className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    )}
                                    <span className="truncate text-xs flex-1">{bm.title || bm.url}</span>
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeBookmark(bm.id);
                                      setAllBookmarks(getBookmarks());
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-1 rounded text-stone-500 hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer shrink-0"
                                    title="Remove bookmark"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Chrome Extensions Menu Item with Flyout (click pins submenu; Manage Extensions opens full page) */}
                  <div
                    className="relative"
                    onMouseEnter={() => {
                      refreshToolbarExtensions();
                      hoverSubmenu('extensions');
                    }}
                    onMouseLeave={() => hoverSubmenu('none')}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        refreshToolbarExtensions();
                        if (pinnedSubmenu === 'extensions') {
                          setPinnedSubmenu('none');
                        } else {
                          setPinnedSubmenu('extensions');
                          setActiveSubmenu('extensions');
                        }
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                        pinnedSubmenu === 'extensions'
                          ? 'bg-sky-500/15 text-white'
                          : 'hover:bg-white/[0.06] text-stone-300 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center space-x-2.5">
                        <Blocks className="h-4 w-4 text-sky-400" />
                        <span>Extensions</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
                    </button>

                    {/* Extensions Flyout Submenu */}
                    {(activeSubmenu === 'extensions' || pinnedSubmenu === 'extensions') && (
                      <div
                        ref={submenuRef}
                        className="absolute right-full top-0 pr-1.5 z-50 select-none"
                        onMouseEnter={() => setActiveSubmenu('extensions')}
                      >
                        <div className="w-64 bg-[#1b1818] border border-white/[0.08] rounded-2xl p-2 shadow-2xl text-xs space-y-1 max-h-80 overflow-y-auto">
                        <div className="text-[10px] uppercase font-bold text-stone-500 px-2 py-1 tracking-wider">
                          Installed Extensions
                        </div>

                        {toolbarExtensions.filter((e) => e.enabled).length === 0 ? (
                          <div className="text-stone-500 px-3 py-2 text-center text-xs">No active extensions</div>
                        ) : (
                          toolbarExtensions
                            .filter((e) => e.enabled)
                            .map((ext) => (
                              <button
                                key={ext.id}
                                onClick={async () => {
                                  setIsToolsOpen(false);
                                  setActiveSubmenu('none');
                                  setPinnedSubmenu('none');
                                  if (window.electronAPI?.openExtensionPopup) {
                                    await window.electronAPI.openExtensionPopup(ext.id);
                                  }
                                }}
                                className="w-full flex items-center space-x-2.5 px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors group cursor-pointer"
                                title={`Open ${ext.name} popup`}
                              >
                                <div className="w-4 h-4 rounded bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0 font-bold text-[10px]">
                                  {ext.name ? ext.name[0].toUpperCase() : 'E'}
                                </div>
                                <span className="truncate text-xs flex-1">{ext.name}</span>
                                {ext.hasPopup && (
                                  <span className="text-[9px] px-1 py-0.2 rounded bg-white/10 text-stone-400 group-hover:text-stone-200">
                                    Popup
                                  </span>
                                )}
                              </button>
                            ))
                        )}

                        <div className="h-[1px] bg-white/[0.06] my-1" />

                        <button
                          onClick={() => {
                            onOpenExtensions?.();
                            setIsToolsOpen(false);
                            setActiveSubmenu('none');
                            setPinnedSubmenu('none');
                          }}
                          className="w-full flex items-center space-x-2 px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-200 hover:text-white transition-colors cursor-pointer"
                        >
                          <SettingsIcon className="h-3.5 w-3.5 text-stone-400" />
                          <span>Manage Extensions...</span>
                        </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="h-[1px] bg-white/[0.06] my-1" />

                  {/* Find in page */}
                  <button
                    onMouseEnter={() => hoverSubmenu('none')}
                    onClick={() => {
                      onFindInPage?.();
                      setIsToolsOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <div className="flex items-center space-x-2.5">
                      <Search className="h-4 w-4 text-stone-400" />
                      <span>Find in page...</span>
                    </div>
                    <kbd className="text-[10px] text-stone-500 font-mono">Ctrl+F</kbd>
                  </button>

                  {/* Cast, save, and share Menu Item with strictly 3 options */}
                  <div
                    className="relative"
                    onMouseEnter={() => hoverSubmenu('share')}
                    onMouseLeave={() => hoverSubmenu('none')}
                  >
                    <button
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors"
                    >
                      <div className="flex items-center space-x-2.5">
                        <Share2 className="h-4 w-4 text-stone-400" />
                        <span>Cast, save, and share</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
                    </button>

                    {/* Share Flyout Submenu */}
                    {activeSubmenu === 'share' && (
                      <div
                        ref={submenuRef}
                        className="absolute right-full top-0 pr-1.5 z-50 select-none"
                        onMouseEnter={() => setActiveSubmenu('share')}
                      >
                        <div className="w-60 bg-[#1b1818] border border-white/[0.08] rounded-2xl p-2 shadow-2xl text-xs space-y-0.5">
                        {/* 1. Install page as app */}
                        <button
                          onClick={() => {
                            onInstallPWA?.();
                            setIsToolsOpen(false);
                            setActiveSubmenu('none');
                          }}
                          className="w-full flex items-center space-x-2.5 px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-200 hover:text-white transition-colors"
                        >
                          <LayoutTemplate className="h-4 w-4 text-sky-400" />
                          <span>Install page as app...</span>
                        </button>

                        {/* 2. Copy link */}
                        <button
                          onClick={() => {
                            onCopyLink?.();
                            setIsToolsOpen(false);
                            setActiveSubmenu('none');
                          }}
                          className="w-full flex items-center space-x-2.5 px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-200 hover:text-white transition-colors"
                        >
                          <Copy className="h-4 w-4 text-emerald-400" />
                          <span>Copy link</span>
                        </button>

                        {/* 3. Create QR code */}
                        <button
                          onClick={() => {
                            onOpenQR?.();
                            setIsToolsOpen(false);
                            setActiveSubmenu('none');
                          }}
                          className="w-full flex items-center space-x-2.5 px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-200 hover:text-white transition-colors"
                        >
                          <QrCode className="h-4 w-4 text-purple-400" />
                          <span>Create QR code</span>
                        </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="h-[1px] bg-white/[0.06] my-1" />

                  {/* Chat with Tabs AI */}
                  <button
                    onMouseEnter={() => hoverSubmenu('none')}
                    onClick={() => {
                      onToggleChatWithTabs();
                      setIsToolsOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                      isChatOpen ? 'bg-purple-500/20 text-purple-200' : 'hover:bg-white/[0.06] text-stone-300 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5">
                      <Sparkles className="h-4 w-4 text-purple-400" />
                      <span>Chat with Tabs (AI)</span>
                    </div>
                    <kbd className="text-[10px] text-stone-500 font-mono">Ctrl+J</kbd>
                  </button>

                  {/* Split Screen */}
                  <button
                    onMouseEnter={() => hoverSubmenu('none')}
                    onClick={() => {
                      onToggleSplit?.();
                      setIsToolsOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                      isSplitActive ? 'bg-purple-500/20 text-purple-200' : 'hover:bg-white/[0.06] text-stone-300 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5">
                      <Columns className="h-4 w-4 text-stone-400" />
                      <span>Split Screen</span>
                    </div>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded ${isSplitActive ? 'bg-purple-500/30 text-purple-300' : 'bg-white/[0.05] text-stone-500'}`}>
                      {isSplitActive ? 'Active' : 'Off'}
                    </span>
                  </button>

                  {/* Picture-in-Picture */}
                  <button
                    onMouseEnter={() => setActiveSubmenu('none')}
                    onClick={() => {
                      onTriggerPiP?.();
                      setIsToolsOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors"
                  >
                    <div className="flex items-center space-x-2.5">
                      <PictureInPicture2 className="h-4 w-4 text-stone-400" />
                      <span>Picture-in-Picture</span>
                    </div>
                  </button>

                  {/* Zoom Controls */}
                  {!isInternalUrl && (
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-stone-300">
                      <span className="text-xs font-medium text-stone-300">Zoom</span>
                      <div className="flex items-center space-x-1 bg-white/[0.04] border border-white/[0.06] rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => window.markAPI?.zoomDelta?.(activeTabId || '', -0.1)}
                          className="p-1 rounded hover:bg-white/[0.08] text-stone-300 hover:text-white cursor-pointer"
                          title="Zoom Out (Ctrl+-)"
                        >
                          <ZoomOut className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => window.markAPI?.setZoom?.(activeTabId || '', 1.0)}
                          className="px-2 py-0.5 rounded hover:bg-white/[0.08] text-[11px] font-mono text-stone-200 cursor-pointer"
                          title="Reset Zoom (Ctrl+0)"
                        >
                          {zoomPercent}%
                        </button>
                        <button
                          type="button"
                          onClick={() => window.markAPI?.zoomDelta?.(activeTabId || '', 0.1)}
                          className="p-1 rounded hover:bg-white/[0.08] text-stone-300 hover:text-white cursor-pointer"
                          title="Zoom In (Ctrl+=)"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Print Page */}
                  {!isInternalUrl && (
                    <button
                      onMouseEnter={() => setActiveSubmenu('none')}
                      onClick={() => {
                        window.markAPI?.printPage?.(activeTabId || '');
                        setIsToolsOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors cursor-pointer"
                    >
                      <div className="flex items-center space-x-2.5">
                        <Printer className="h-4 w-4 text-stone-400" />
                        <span>Print...</span>
                      </div>
                      <kbd className="text-[10px] text-stone-500 font-mono">Ctrl+P</kbd>
                    </button>
                  )}

                  {/* Save Page as PDF */}
                  {!isInternalUrl && (
                    <button
                      onMouseEnter={() => setActiveSubmenu('none')}
                      onClick={() => {
                        window.markAPI?.savePageAsPdf?.(activeTabId || '');
                        setIsToolsOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors cursor-pointer"
                    >
                      <div className="flex items-center space-x-2.5">
                        <FileDown className="h-4 w-4 text-sky-400" />
                        <span>Save page as PDF</span>
                      </div>
                    </button>
                  )}

                  {/* Open Local Document / PDF */}
                  <button
                    onMouseEnter={() => hoverSubmenu('none')}
                    onClick={() => {
                      onOpenFile?.();
                      setIsToolsOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors"
                  >
                    <div className="flex items-center space-x-2.5">
                      <FolderOpen className="h-4 w-4 text-amber-400" />
                      <span>Open Document / PDF</span>
                    </div>
                    <kbd className="text-[10px] text-stone-500 font-mono">Ctrl+O</kbd>
                  </button>

                  <div className="h-[1px] bg-white/[0.06] my-1" />

                  {/* Homescreen Theme & Colors */}
                  <button
                    onMouseEnter={() => hoverSubmenu('none')}
                    onClick={() => {
                      onOpenSettings('appearance');
                      setIsToolsOpen(false);
                      setPinnedSubmenu('none');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <div className="flex items-center space-x-2.5">
                      <Palette className="h-4 w-4 text-purple-400" />
                      <span>Homescreen Theme &amp; Colors</span>
                    </div>
                  </button>

                  {/* Settings */}
                  <button
                    onMouseEnter={() => hoverSubmenu('none')}
                    onClick={() => {
                      onOpenSettings('appearance');
                      setIsToolsOpen(false);
                      setPinnedSubmenu('none');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-white/[0.06] text-stone-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <div className="flex items-center space-x-2.5">
                      <SettingsIcon className="h-4 w-4 text-stone-400" />
                      <span>Settings</span>
                    </div>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Crisp Vector Squircle Window Controls */}
        <div className="flex items-center space-x-1.5 pl-2 pr-0.5 app-no-drag">
          {/* Minimize */}
          <button
            onClick={() => window.electronAPI?.minimize()}
            style={{ WebkitAppRegion: 'no-drag' } as any}
            className={`h-6 w-6 flex items-center justify-center rounded-lg active:scale-95 transition-all duration-150 cursor-pointer app-no-drag group ${
              isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]'
            }`}
            title="Minimize"
          >
            <span className="w-3.5 h-3.5 rounded-[5px] bg-amber-400/90 group-hover:bg-amber-400 border border-black/15 flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
              <Minus className="w-2.5 h-2.5 text-amber-950 opacity-0 group-hover:opacity-100 transition-opacity stroke-[2.5]" />
            </span>
          </button>

          {/* Maximize / Restore */}
          <button
            onClick={() => {
              window.electronAPI?.maximize();
              setIsMaximized(!isMaximized);
            }}
            style={{ WebkitAppRegion: 'no-drag' } as any}
            className={`h-6 w-6 flex items-center justify-center rounded-lg active:scale-95 transition-all duration-150 cursor-pointer app-no-drag group ${
              isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]'
            }`}
            title={isMaximized ? 'Restore Down' : 'Maximize'}
          >
            <span className="w-3.5 h-3.5 rounded-[5px] bg-emerald-400/90 group-hover:bg-emerald-400 border border-black/15 flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
              <Square className="w-2 h-2 text-emerald-950 opacity-0 group-hover:opacity-100 transition-opacity stroke-[2.5]" />
            </span>
          </button>

          {/* Close */}
          <button
            onClick={() => window.electronAPI?.close()}
            style={{ WebkitAppRegion: 'no-drag' } as any}
            className={`h-6 w-6 flex items-center justify-center rounded-lg active:scale-95 transition-all duration-150 cursor-pointer app-no-drag group ${
              isLight ? 'hover:bg-red-500/15' : 'hover:bg-red-500/20'
            }`}
            title="Close"
          >
            <span className="w-3.5 h-3.5 rounded-[5px] bg-rose-500/90 group-hover:bg-rose-500 border border-black/15 flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
              <X className="w-2.5 h-2.5 text-rose-950 opacity-0 group-hover:opacity-100 transition-opacity stroke-[2.5]" />
            </span>
          </button>
        </div>
      </div>

      {/* Site Security & Permissions Popover */}
      <SiteInfoPopover
        isOpen={isSiteInfoOpen}
        currentUrl={currentUrl}
        isSiteShieldActive={isSiteShieldActive}
        onToggleSiteShield={handleToggleShields}
        onClose={() => setIsSiteInfoOpen(false)}
        anchorRect={siteInfoAnchor}
      />

      {/* Per-Site Notes Popover */}
      <WebsiteNotesPopover
        isOpen={isNotesOpen}
        currentUrl={currentUrl}
        onClose={() => setIsNotesOpen(false)}
        anchorRect={notesAnchor}
      />
    </header>
  );
};
