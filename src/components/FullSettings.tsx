import React, { useState, useEffect } from 'react';
import {
  Search,
  History,
  Download,
  Blocks,
  Power,
  Info,
  Trash2,
  ExternalLink,
  ChevronRight,
  Folder,
  Check,
  X,
  Globe,
  Shield,
  Sparkles,
  RefreshCw,
  Clock,
  Plus,
  Palette,
  Keyboard,
  Pencil,
  KeyRound,
  Moon,
  Cpu,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import { AppSettings, HistoryItem, ExtensionItem, BrowserPrefs, UpdateCheckResult, AllSitePrefsData } from '../types/browser';
import { ClearBrowsingDataModal } from './ClearBrowsingDataModal';
import { AiSettingsSection } from './AiSettingsSection';
import { DownloadsManagerContent } from './DownloadsManagerContent';
import {
  HOMESCREEN_THEMES,
  HomescreenPrefs,
  DEFAULT_HOMESCREEN_PREFS,
  DEFAULT_QUICK_LINKS,
  QuickLaunchShortcut,
  normalizeShortcutUrl,
  loadHomescreenPrefs,
  saveHomescreenPrefs,
  resolveHomescreenColors
} from '../utils/homescreenThemes';

export type SettingsSection = 'appearance' | 'ai' | 'shields' | 'passwords' | 'search' | 'history' | 'downloads' | 'extensions' | 'startup' | 'about';

interface FullSettingsProps {
  initialSection?: SettingsSection;
  initialExtensionsView?: 'list' | 'shortcuts';
  settings: AppSettings;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onNavigateToUrl: (url: string) => void;
  onClose?: () => void;
  isTabMode?: boolean;
  navTrigger?: { action: 'back' | 'forward' | 'reload'; timestamp: number };
  isFocused?: boolean;
  onReturnHome?: () => void;
}

export const FullSettings: React.FC<FullSettingsProps> = ({
  initialSection = 'shields',
  initialExtensionsView = 'list',
  settings,
  onUpdateSettings,
  onNavigateToUrl,
  onClose,
  isTabMode = false,
  navTrigger,
  isFocused = true,
  onReturnHome
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);
  const [extSubView, setExtSubView] = useState<'list' | 'shortcuts'>(initialExtensionsView);
  const [recordingShortcutKey, setRecordingShortcutKey] = useState<string | null>(null);
  const sectionHistoryRef = React.useRef<SettingsSection[]>([initialSection]);
  const sectionIdxRef = React.useRef<number>(0);
  const lastHandledNavRef = React.useRef<number>(navTrigger?.timestamp || 0);
  const [isClearDataOpen, setIsClearDataOpen] = useState(false);

  const navigateToSection = (nextSection: SettingsSection) => {
    setActiveSection(nextSection);
    const cur = sectionHistoryRef.current[sectionIdxRef.current];
    if (cur !== nextSection) {
      const sliced = sectionHistoryRef.current.slice(0, sectionIdxRef.current + 1);
      sliced.push(nextSection);
      sectionHistoryRef.current = sliced;
      sectionIdxRef.current = sliced.length - 1;
    }
  };

  // Homescreen theme & appearance customization
  const [homescreenPrefs, setHomescreenPrefs] = useState<HomescreenPrefs>(() => loadHomescreenPrefs());
  const updateHomescreen = (patch: Partial<HomescreenPrefs>) => {
    setHomescreenPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveHomescreenPrefs(next);
      return next;
    });
  };
  const resolvedHomescreenTheme = resolveHomescreenColors(homescreenPrefs);

  // Quick-Launch shortcut editor state
  const [newShortcutLabel, setNewShortcutLabel] = useState('');
  const [newShortcutUrl, setNewShortcutUrl] = useState('');
  const [editingShortcutId, setEditingShortcutId] = useState<string | null>(null);
  const [editShortcutLabel, setEditShortcutLabel] = useState('');
  const [editShortcutUrl, setEditShortcutUrl] = useState('');

  const handleAddQuickLink = () => {
    const normalized = normalizeShortcutUrl(newShortcutUrl);
    if (!normalized) return;
    let label = newShortcutLabel.trim();
    if (!label) {
      try {
        label = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {
        label = normalized;
      }
    }
    const nextItem: QuickLaunchShortcut = {
      id: `ql-${Date.now()}`,
      label,
      url: normalized
    };
    updateHomescreen({
      quickLinks: [...homescreenPrefs.quickLinks, nextItem],
      showQuickLinks: true
    });
    setNewShortcutLabel('');
    setNewShortcutUrl('');
  };

  const handleDeleteQuickLink = (id: string) => {
    updateHomescreen({
      quickLinks: homescreenPrefs.quickLinks.filter((q) => q.id !== id)
    });
    if (editingShortcutId === id) setEditingShortcutId(null);
  };

  const handleMoveQuickLink = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= homescreenPrefs.quickLinks.length) return;
    const next = homescreenPrefs.quickLinks.slice();
    const [item] = next.splice(idx, 1);
    next.splice(targetIdx, 0, item);
    updateHomescreen({ quickLinks: next });
  };

  const handleStartEditQuickLink = (item: QuickLaunchShortcut) => {
    setEditingShortcutId(item.id);
    setEditShortcutLabel(item.label);
    setEditShortcutUrl(item.url);
  };

  const handleSaveEditQuickLink = () => {
    if (!editingShortcutId) return;
    const normalized = normalizeShortcutUrl(editShortcutUrl);
    if (!normalized) return;
    let label = editShortcutLabel.trim();
    if (!label) {
      try {
        label = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {
        label = normalized;
      }
    }
    updateHomescreen({
      quickLinks: homescreenPrefs.quickLinks.map((q) =>
        q.id === editingShortcutId ? { ...q, label, url: normalized } : q
      )
    });
    setEditingShortcutId(null);
  };

  // Shields state
  const [isShieldsEnabled, setIsShieldsEnabled] = useState(true);
  const [totalBlocked, setTotalBlocked] = useState(0);
  const [protectionLevel, setProtectionLevel] = useState<'aggressive' | 'standard' | 'allow'>('standard');
  const [isYouTubeShieldEnabled, setIsYouTubeShieldEnabled] = useState(true);
  const [blockThirdPartyCookies, setBlockThirdPartyCookies] = useState(true);
  const [blockFingerprinting, setBlockFingerprinting] = useState(true);
  const [upgradeHttps, setUpgradeHttps] = useState(true);
  const [sendDnt, setSendDnt] = useState(true);
  const [sendGpc, setSendGpc] = useState(true);
  const [isDefaultBrowser, setIsDefaultBrowser] = useState(false);
  const [excludedSites, setExcludedSites] = useState<string[]>([]);
  const [newExclusionInput, setNewExclusionInput] = useState('');
  const [exclusionError, setExclusionError] = useState('');

  // Load Shields Configuration & Default Browser status
  useEffect(() => {
    const api = window.markAPI || window.electronAPI;
    api?.getDefaultBrowserStatus?.().then((res) => {
      if (res && typeof res.isDefault === 'boolean') {
        setIsDefaultBrowser(res.isDefault);
      }
    });
    if (window.electronAPI?.getShieldsConfig) {
      window.electronAPI.getShieldsConfig().then((cfg) => {
        if (cfg) {
          setIsShieldsEnabled(cfg.isEnabled);
          if (cfg.blockingLevel === 'aggressive' || cfg.blockingLevel === 'standard' || cfg.blockingLevel === 'allow') {
            setProtectionLevel(cfg.blockingLevel);
          }
          if (typeof cfg.isYouTubeShieldEnabled === 'boolean') {
            setIsYouTubeShieldEnabled(cfg.isYouTubeShieldEnabled);
          }
          if (typeof cfg.blockThirdPartyCookies === 'boolean') {
            setBlockThirdPartyCookies(cfg.blockThirdPartyCookies);
          }
          if (typeof cfg.blockFingerprinting === 'boolean') {
            setBlockFingerprinting(cfg.blockFingerprinting);
          }
          if (typeof cfg.upgradeHttps === 'boolean') {
            setUpgradeHttps(cfg.upgradeHttps);
          }
          if (typeof cfg.sendDnt === 'boolean') {
            setSendDnt(cfg.sendDnt);
          }
          if (typeof cfg.sendGpc === 'boolean') {
            setSendGpc(cfg.sendGpc);
          }
          if (typeof cfg.totalBlocked === 'number') {
            setTotalBlocked(cfg.totalBlocked);
          }
          if (Array.isArray(cfg.excludedSites)) {
            setExcludedSites(cfg.excludedSites);
          }
        }
      });
    } else if (window.electronAPI?.getShieldsStatus) {
      window.electronAPI.getShieldsStatus().then((st) => {
        setIsShieldsEnabled(st.isEnabled);
        if (st.blockingLevel === 'aggressive' || st.blockingLevel === 'standard' || st.blockingLevel === 'allow') {
          setProtectionLevel(st.blockingLevel);
        }
        setTotalBlocked(st.totalBlocked);
      });
    }

    if (window.electronAPI?.onShieldsUpdate) {
      return window.electronAPI.onShieldsUpdate((stats) => {
        if (typeof stats.totalBlocked === 'number') setTotalBlocked(stats.totalBlocked);
        if (typeof stats.isEnabled === 'boolean') setIsShieldsEnabled(stats.isEnabled);
        if (stats.blockingLevel === 'aggressive' || stats.blockingLevel === 'standard' || stats.blockingLevel === 'allow') {
          setProtectionLevel(stats.blockingLevel);
        }
        if (typeof stats.isYouTubeShieldEnabled === 'boolean') setIsYouTubeShieldEnabled(stats.isYouTubeShieldEnabled);
        if (typeof stats.blockThirdPartyCookies === 'boolean') setBlockThirdPartyCookies(stats.blockThirdPartyCookies);
        if (typeof stats.blockFingerprinting === 'boolean') setBlockFingerprinting(stats.blockFingerprinting);
        if (typeof stats.upgradeHttps === 'boolean') setUpgradeHttps(stats.upgradeHttps);
        if (typeof stats.sendDnt === 'boolean') setSendDnt(stats.sendDnt);
        if (typeof stats.sendGpc === 'boolean') setSendGpc(stats.sendGpc);
        if (Array.isArray(stats.excludedSites)) setExcludedSites(stats.excludedSites);
      });
    }
  }, []);

  const handleToggleShields = (enable: boolean) => {
    setIsShieldsEnabled(enable);
    if (window.electronAPI?.toggleShields) {
      window.electronAPI.toggleShields(enable);
    }
  };

  const updatePrivacyFlag = (key: 'blockThirdPartyCookies' | 'blockFingerprinting' | 'upgradeHttps' | 'sendDnt' | 'sendGpc', next: boolean) => {
    if (key === 'blockThirdPartyCookies') setBlockThirdPartyCookies(next);
    if (key === 'blockFingerprinting') setBlockFingerprinting(next);
    if (key === 'upgradeHttps') setUpgradeHttps(next);
    if (key === 'sendDnt') setSendDnt(next);
    if (key === 'sendGpc') setSendGpc(next);
    window.electronAPI?.setShieldsConfig?.({ [key]: next });
  };

  const handleToggleYouTubeShield = (enable: boolean) => {
    setIsYouTubeShieldEnabled(enable);
    if (window.electronAPI?.setShieldsConfig) {
      window.electronAPI.setShieldsConfig({
        isEnabled: isShieldsEnabled,
        isYouTubeShieldEnabled: enable,
        excludedSites
      });
    }
  };

  const handleAddExclusion = async (siteToAdd?: string) => {
    const raw = (siteToAdd || newExclusionInput).trim();
    if (!raw) return;

    let domain = raw.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '').trim();
    if (!domain || !domain.includes('.')) {
      setExclusionError('Please enter a valid domain (e.g. example.com)');
      return;
    }

    setExclusionError('');
    if (excludedSites.includes(domain)) {
      setNewExclusionInput('');
      return;
    }

    const updated = [...excludedSites, domain];
    setExcludedSites(updated);
    setNewExclusionInput('');

    if (window.electronAPI?.addShieldExclusion) {
      const res = await window.electronAPI.addShieldExclusion(domain);
      if (res && res.excludedSites) {
        setExcludedSites(res.excludedSites);
      }
    }
  };

  const handleRemoveExclusion = async (domain: string) => {
    const updated = excludedSites.filter((s) => s !== domain);
    setExcludedSites(updated);

    if (window.electronAPI?.removeShieldExclusion) {
      const res = await window.electronAPI.removeShieldExclusion(domain);
      if (res && res.excludedSites) {
        setExcludedSites(res.excludedSites);
      }
    }
  };

  // History state
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<Set<string>>(new Set());
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Extensions state
  const [extensions, setExtensions] = useState<ExtensionItem[]>([]);

  // Startup preference
  const [startupMode, setStartupMode] = useState<'newtab' | 'continue' | 'urls'>(() => {
    return (localStorage.getItem('mark_startup_mode') as any) || 'newtab';
  });
  const [startupUrl, setStartupUrl] = useState(() => {
    return localStorage.getItem('mark_startup_url') || 'https://www.google.com';
  });

  // Downloads settings
  const [askSavePath, setAskSavePath] = useState(() => {
    return localStorage.getItem('mark_ask_save_path') === 'true';
  });

  // Browser prefs (Passwords, Autofill, Auto Dark Mode, Tab Sleeping, Auto-Update repo)
  const [browserPrefs, setBrowserPrefs] = useState<BrowserPrefs>({
    passwordAutosave: true,
    generalAutofill: true,
    autoDarkMode: false,
    tabSleepingEnabled: true,
    updateRepo: '',
  });
  const [allSitePrefs, setAllSitePrefs] = useState<AllSitePrefsData>({
    zoomByHost: {},
    permissionsByOrigin: {},
  });
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);

  const loadBrowserPrefsAndSitePrefs = () => {
    window.markAPI?.getBrowserPrefs?.().then((p) => {
      if (p) setBrowserPrefs(p);
    }).catch(() => {});
    window.markAPI?.getAllSitePrefs?.().then((d) => {
      if (d) setAllSitePrefs(d);
    }).catch(() => {});
  };

  const updateBrowserPrefs = (patch: Partial<BrowserPrefs>) => {
    setBrowserPrefs((prev) => ({ ...prev, ...patch }));
    window.markAPI?.setBrowserPrefs?.(patch);
  };

  const handleCheckUpdates = async () => {
    setUpdateChecking(true);
    setUpdateResult(null);
    updateBrowserPrefs({ updateRepo: browserPrefs.updateRepo });
    try {
      const res = await window.markAPI?.checkForUpdates?.(browserPrefs.updateRepo);
      if (res) setUpdateResult(res);
    } catch (e: any) {
      setUpdateResult({
        status: 'error',
        currentVersion: '1.1.0',
        error: e?.message || 'Update check failed',
      });
    } finally {
      setUpdateChecking(false);
    }
  };

  useEffect(() => {
    loadBrowserPrefsAndSitePrefs();
    window.markAPI?.getAskSavePath?.().then((val) => {
      if (typeof val === 'boolean') {
        setAskSavePath(val);
        localStorage.setItem('mark_ask_save_path', val ? 'true' : 'false');
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    navigateToSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setExtSubView(initialExtensionsView);
  }, [initialExtensionsView]);

  useEffect(() => {
    if (!navTrigger || navTrigger.timestamp <= lastHandledNavRef.current) return;
    lastHandledNavRef.current = navTrigger.timestamp;
    if (!isFocused) return;
    if (navTrigger.action === 'back') {
      if (sectionIdxRef.current > 0) {
        sectionIdxRef.current -= 1;
        setActiveSection(sectionHistoryRef.current[sectionIdxRef.current]);
      } else {
        onReturnHome?.();
      }
    } else if (navTrigger.action === 'forward') {
      if (sectionIdxRef.current < sectionHistoryRef.current.length - 1) {
        sectionIdxRef.current += 1;
        setActiveSection(sectionHistoryRef.current[sectionIdxRef.current]);
      }
    } else if (navTrigger.action === 'reload') {
      if (activeSection === 'extensions') {
        loadExtensions();
      } else if (activeSection === 'history') {
        loadHistory();
      }
    }
  }, [navTrigger, isFocused, onReturnHome, activeSection]);

  // Load History
  const loadHistory = async () => {
    if (window.electronAPI?.getHistory) {
      setIsLoadingHistory(true);
      try {
        const list = await window.electronAPI.getHistory();
        setHistoryItems(list || []);
      } catch (e) {
        console.error('Failed to load history:', e);
      } finally {
        setIsLoadingHistory(false);
      }
    }
  };

  useEffect(() => {
    if (activeSection === 'history') {
      loadHistory();
    }
  }, [activeSection]);

  // Load Extensions & stay synced on focus/live updates
  const loadExtensions = () => {
    if (window.electronAPI?.getExtensions) {
      window.electronAPI.getExtensions().then((exts) => {
        setExtensions(exts || []);
      });
    }
  };

  useEffect(() => {
    if (activeSection === 'extensions' && isFocused) {
      loadExtensions();
    }
  }, [activeSection, isFocused]);

  useEffect(() => {
    const unsub = window.electronAPI?.onExtensionsUpdate?.((list) => {
      setExtensions(list || []);
    });
    return () => {
      unsub?.();
    };
  }, []);

  // History Selection & Deletion
  const toggleSelectHistory = (id: string) => {
    setSelectedHistoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllHistory = () => {
    if (selectedHistoryIds.size === filteredHistory.length) {
      setSelectedHistoryIds(new Set());
    } else {
      setSelectedHistoryIds(new Set(filteredHistory.map((h) => h.id)));
    }
  };

  const handleDeleteSelectedHistory = async () => {
    if (!window.electronAPI?.removeHistoryItem || selectedHistoryIds.size === 0) return;
    for (const id of selectedHistoryIds) {
      await window.electronAPI.removeHistoryItem(id);
    }
    setSelectedHistoryIds(new Set());
    loadHistory();
  };

  const handleDeleteSingleHistory = async (id: string) => {
    if (!window.electronAPI?.removeHistoryItem) return;
    await window.electronAPI.removeHistoryItem(id);
    loadHistory();
  };

  // Group history by date
  const filteredHistory = historyItems.filter((item) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return item.title.toLowerCase().includes(q) || item.url.toLowerCase().includes(q);
  });

  const groupHistoryByDate = (items: HistoryItem[]) => {
    const groups: { [key: string]: HistoryItem[] } = {};
    const todayStr = new Date().toDateString();
    const yesterday = new Date(Date.now() - 86400000).toDateString();

    for (const item of items) {
      const itemDate = new Date(item.timestamp).toDateString();
      let key = itemDate;
      if (itemDate === todayStr) key = 'Today';
      else if (itemDate === yesterday) key = 'Yesterday';

      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    }
    return groups;
  };

  const historyGroups = groupHistoryByDate(filteredHistory);

  return (
    <div
      className={
        isTabMode
          ? 'w-full h-full bg-[#0d0c11] text-stone-200 flex flex-col select-none overflow-hidden font-sans'
          : 'fixed inset-0 bg-[#0f0e13] text-stone-200 z-50 flex flex-col select-none overflow-hidden font-sans'
      }
    >
      {/* Top Header (only when in overlay mode) */}
      {!isTabMode && (
        <div className="h-14 border-b border-white/[0.08] px-6 flex items-center justify-between bg-[#14121a]/90 backdrop-blur-md shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center shadow-md">
              <span className="text-white font-black text-sm tracking-tighter">M</span>
            </div>
            <span className="font-semibold text-sm text-white tracking-wide">Settings</span>
          </div>

          {onClose && (
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Close Settings"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Main Body with Sidebar + Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar */}
        <aside className="w-64 border-r border-white/[0.08] bg-[#121017] p-3 space-y-1 shrink-0 overflow-y-auto">
          {[
            { id: 'appearance', label: 'Appearance & Homescreen', icon: Palette },
            { id: 'ai', label: 'AI & Talk with Tabs', icon: Sparkles },
            { id: 'shields', label: 'Shields & Ad Protection', icon: Shield },
            { id: 'passwords', label: 'Passwords & Site Data', icon: KeyRound },
            { id: 'search', label: 'Search engine', icon: Search },
            { id: 'history', label: 'History and browsing data', icon: History },
            { id: 'downloads', label: 'Downloads', icon: Download },
            { id: 'extensions', label: 'Extensions', icon: Blocks },
            { id: 'startup', label: 'On startup', icon: Power },
            { id: 'about', label: 'About Mark', icon: Info }
          ].map((sec) => {
            const Icon = sec.icon;
            const isActive = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                onClick={() => navigateToSection(sec.id as SettingsSection)}
                className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all text-left ${
                  isActive
                    ? 'bg-purple-600/20 text-purple-200 font-semibold border border-purple-500/30'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'text-purple-400' : 'text-stone-400'}`} />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Content Area */}
        <main className="flex-1 overflow-y-auto bg-[#0d0c11] p-8 max-w-4xl custom-scrollbar">
          {/* AI & TALK WITH TABS */}
          {activeSection === 'ai' && (
            <AiSettingsSection
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              onOpenUrl={onNavigateToUrl}
            />
          )}

          {/* -1. APPEARANCE & HOMESCREEN CUSTOMIZATION */}
          {activeSection === 'appearance' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-white/[0.08]">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                    <Palette className="h-5 w-5 text-purple-400" />
                    <span>Appearance &amp; Homescreen</span>
                  </h2>
                  <p className="text-xs text-stone-400 mt-1">
                    Choose from 10 curated theme color combinations or customize your Homescreen layout and surface.
                  </p>
                </div>
                <button
                  onClick={() => {
                    setHomescreenPrefs(DEFAULT_HOMESCREEN_PREFS);
                    saveHomescreenPrefs(DEFAULT_HOMESCREEN_PREFS);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-stone-300 bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors cursor-pointer self-start sm:self-auto"
                >
                  Reset to Default
                </button>
              </div>

              {/* Live Homescreen Preview */}
              <div
                className="relative h-44 rounded-2xl border border-white/[0.1] overflow-hidden flex flex-col items-center justify-center p-5 transition-all duration-300"
                style={{ backgroundColor: resolvedHomescreenTheme.bg }}
              >
                {homescreenPrefs.bgStyle === 'glow' && (
                  <div
                    className="absolute inset-0 pointer-events-none opacity-45"
                    style={{
                      background: `radial-gradient(circle at 50% 35%, ${resolvedHomescreenTheme.accent}55 0%, transparent 65%)`
                    }}
                  />
                )}
                {homescreenPrefs.bgStyle === 'mesh' && (
                  <div
                    className="absolute inset-0 pointer-events-none opacity-50"
                    style={{
                      background: `radial-gradient(circle at 22% 25%, ${resolvedHomescreenTheme.accent}50 0%, transparent 50%), radial-gradient(circle at 78% 75%, ${resolvedHomescreenTheme.accentSecondary}45 0%, transparent 52%)`
                    }}
                  />
                )}
                {homescreenPrefs.bgStyle === 'grid' && (
                  <div
                    className="absolute inset-0 pointer-events-none opacity-20"
                    style={{
                      backgroundImage: `linear-gradient(to right, ${resolvedHomescreenTheme.muted}40 1px, transparent 1px), linear-gradient(to bottom, ${resolvedHomescreenTheme.muted}40 1px, transparent 1px)`,
                      backgroundSize: '26px 26px'
                    }}
                  />
                )}

                <div className="relative z-10 flex flex-col items-center space-y-2.5 w-full max-w-sm">
                  {homescreenPrefs.showClock && (
                    <div
                      className="text-xl font-bold tracking-tight"
                      style={{ color: resolvedHomescreenTheme.text }}
                    >
                      {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  )}
                  {homescreenPrefs.greetingText.trim() && (
                    <div className="text-xs font-medium" style={{ color: resolvedHomescreenTheme.muted }}>
                      {homescreenPrefs.greetingText}
                    </div>
                  )}
                  <div
                    className={`w-full px-3.5 py-2 rounded-xl border flex items-center justify-between text-xs ${
                      homescreenPrefs.cardSurface === 'glass' ? 'backdrop-blur-md' : ''
                    }`}
                    style={{
                      backgroundColor:
                        homescreenPrefs.cardSurface === 'glass'
                          ? 'rgba(255,255,255,0.07)'
                          : resolvedHomescreenTheme.card,
                      borderColor: `${resolvedHomescreenTheme.accent}55`,
                      color: resolvedHomescreenTheme.muted
                    }}
                  >
                    <span>Search or enter web address...</span>
                    <span
                      className="w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold text-white"
                      style={{
                        background: `linear-gradient(135deg, ${resolvedHomescreenTheme.accent}, ${resolvedHomescreenTheme.accentSecondary})`
                      }}
                    >
                      Go
                    </span>
                  </div>
                  {homescreenPrefs.showQuickLinks && homescreenPrefs.quickLinks.length > 0 && (
                    <div className="flex flex-wrap justify-center items-center gap-1.5 pt-0.5">
                      {homescreenPrefs.quickLinks.slice(0, 5).map((item) => (
                        <span
                          key={item.id}
                          className="px-2 py-0.5 rounded-md text-[10px] border truncate max-w-[90px]"
                          style={{
                            backgroundColor: resolvedHomescreenTheme.card,
                            borderColor: 'rgba(255,255,255,0.08)',
                            color: resolvedHomescreenTheme.text
                          }}
                        >
                          {item.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 10 Theme Color Combinations */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-white">Theme Color Combinations</div>
                    <div className="text-xs text-stone-400">
                      Pick the original Stock theme, 10 color palettes, or craft your own custom combination.
                    </div>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/25 font-medium">
                    {resolvedHomescreenTheme.name}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {HOMESCREEN_THEMES.map((preset) => {
                    const selected = homescreenPrefs.themeId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        onClick={() =>
                          updateHomescreen({
                            themeId: preset.id,
                            bgStyle:
                              preset.id === 'stock'
                                ? 'solid'
                                : homescreenPrefs.themeId === 'stock' && homescreenPrefs.bgStyle === 'solid'
                                ? 'glow'
                                : homescreenPrefs.bgStyle
                          })
                        }
                        className={`group relative rounded-xl p-3 border text-left transition-all cursor-pointer ${
                          selected
                            ? 'border-purple-400 bg-white/[0.06] ring-1 ring-purple-400/50'
                            : 'border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/[0.16]'
                        }`}
                      >
                        <div
                          className="h-10 rounded-lg border border-white/[0.08] mb-2.5 relative overflow-hidden flex items-end justify-end p-1.5"
                          style={{ backgroundColor: preset.bg }}
                        >
                          <div
                            className="absolute inset-0 opacity-45"
                            style={{
                              background: `radial-gradient(circle at 28% 30%, ${preset.accent}88, transparent 70%)`
                            }}
                          />
                          <div className="relative flex items-center -space-x-1">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/40"
                              style={{ backgroundColor: preset.accent }}
                            />
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/40"
                              style={{ backgroundColor: preset.accentSecondary }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold text-stone-200 truncate">
                            {preset.name}
                          </span>
                          {selected && <Check className="h-3.5 w-3.5 text-purple-400 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Color Combination */}
                <div
                  className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-4 transition-all ${
                    homescreenPrefs.themeId === 'custom'
                      ? 'border-purple-400 bg-purple-500/10'
                      : 'border-white/[0.08] bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <button
                      onClick={() => updateHomescreen({ themeId: 'custom' })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        homescreenPrefs.themeId === 'custom'
                          ? 'bg-purple-600 text-white border-purple-500'
                          : 'bg-white/[0.05] text-stone-200 border-white/[0.1] hover:bg-white/[0.1]'
                      }`}
                    >
                      {homescreenPrefs.themeId === 'custom' ? 'Using Custom' : 'Use Custom Colors'}
                    </button>
                    <span className="text-xs text-stone-400">
                      Set any custom background and accent color pair
                    </span>
                  </div>

                  <div className="flex items-center space-x-4">
                    <label className="flex items-center space-x-2 text-xs text-stone-300 cursor-pointer">
                      <span>Base</span>
                      <input
                        type="color"
                        value={homescreenPrefs.customBg}
                        onChange={(e) =>
                          updateHomescreen({ themeId: 'custom', customBg: e.target.value })
                        }
                        className="w-7 h-7 rounded-lg bg-transparent border border-white/[0.15] cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center space-x-2 text-xs text-stone-300 cursor-pointer">
                      <span>Accent</span>
                      <input
                        type="color"
                        value={homescreenPrefs.customAccent}
                        onChange={(e) =>
                          updateHomescreen({ themeId: 'custom', customAccent: e.target.value })
                        }
                        className="w-7 h-7 rounded-lg bg-transparent border border-white/[0.15] cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Additional Homescreen Customization Options */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-5">
                <div className="text-sm font-semibold text-white">Homescreen Customization Options</div>

                {/* Background Style */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-stone-300">Background Style</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        { id: 'glow', label: 'Ambient Glow' },
                        { id: 'mesh', label: 'Dual Mesh' },
                        { id: 'grid', label: 'Subtle Grid' },
                        { id: 'solid', label: 'Pure Solid' }
                      ] as const
                    ).map((opt) => {
                      const active = homescreenPrefs.bgStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() => updateHomescreen({ bgStyle: opt.id })}
                          className={`py-2 px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-purple-600/20 text-purple-200 border-purple-500/40'
                              : 'bg-white/[0.03] text-stone-300 border-white/[0.06] hover:bg-white/[0.07]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Card & Search Bar Surface */}
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
                  <div>
                    <div className="text-xs font-semibold text-white">Search Box &amp; Card Surface</div>
                    <div className="text-[11px] text-stone-400">
                      Switch between tinted theme surface and translucent frosted glass.
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    {(['solid', 'glass'] as const).map((surf) => (
                      <button
                        key={surf}
                        onClick={() => updateHomescreen({ cardSurface: surf })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border transition-colors cursor-pointer ${
                          homescreenPrefs.cardSurface === surf
                            ? 'bg-purple-600/20 text-purple-200 border-purple-500/40'
                            : 'bg-white/[0.03] text-stone-400 border-white/[0.06] hover:text-stone-200'
                        }`}
                      >
                        {surf}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clock Toggle */}
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
                  <div>
                    <div className="text-xs font-semibold text-white">Show Live Clock on Homescreen</div>
                    <div className="text-[11px] text-stone-400">
                      Display the current time above the search bar on new tabs.
                    </div>
                  </div>
                  <button
                    onClick={() => updateHomescreen({ showClock: !homescreenPrefs.showClock })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                      homescreenPrefs.showClock ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </button>
                </div>

                {/* Quick-Launch Shortcuts Toggle */}
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
                  <div>
                    <div className="text-xs font-semibold text-white">Show Quick-Launch Shortcuts</div>
                    <div className="text-[11px] text-stone-400">
                      Show quick-access site chips below the Homescreen search bar.
                    </div>
                  </div>
                  <button
                    onClick={() => updateHomescreen({ showQuickLinks: !homescreenPrefs.showQuickLinks })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                      homescreenPrefs.showQuickLinks ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </button>
                </div>

                {/* Quick-Launch Shortcuts Manager */}
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">Manage Quick-Launch Shortcuts</div>
                      <div className="text-[11px] text-stone-400">
                        Add, edit, reorder, or remove site shortcuts shown on your New Tab screen.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateHomescreen({ quickLinks: DEFAULT_QUICK_LINKS })}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[10.5px] text-stone-300 hover:text-white transition-colors cursor-pointer shrink-0"
                    >
                      Reset Defaults
                    </button>
                  </div>

                  {/* Existing Shortcuts List */}
                  <div className="space-y-1.5">
                    {homescreenPrefs.quickLinks.length === 0 ? (
                      <div className="text-[11px] text-stone-500 bg-[#0d0c11] border border-white/[0.06] rounded-xl px-3.5 py-3 text-center">
                        No shortcuts yet — add one below.
                      </div>
                    ) : (
                      homescreenPrefs.quickLinks.map((item, idx) => {
                        const isEditing = editingShortcutId === item.id;
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl bg-[#0d0c11] border border-white/[0.07] px-3 py-2 flex items-center gap-2"
                          >
                            {isEditing ? (
                              <>
                                <input
                                  type="text"
                                  value={editShortcutLabel}
                                  onChange={(e) => setEditShortcutLabel(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveEditQuickLink();
                                    if (e.key === 'Escape') setEditingShortcutId(null);
                                  }}
                                  placeholder="Label"
                                  className="w-32 px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-purple-500/50"
                                />
                                <input
                                  type="text"
                                  value={editShortcutUrl}
                                  onChange={(e) => setEditShortcutUrl(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveEditQuickLink();
                                    if (e.key === 'Escape') setEditingShortcutId(null);
                                  }}
                                  placeholder="https://example.com"
                                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-xs text-white font-mono focus:outline-none focus:border-purple-500/50"
                                />
                                <button
                                  type="button"
                                  onClick={handleSaveEditQuickLink}
                                  className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 cursor-pointer"
                                  title="Save shortcut"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingShortcutId(null)}
                                  className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-stone-400 hover:text-white cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <Globe className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-medium text-stone-100 truncate">{item.label}</div>
                                  <div className="text-[10.5px] text-stone-500 font-mono truncate">{item.url}</div>
                                </div>
                                <div className="flex items-center space-x-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleMoveQuickLink(idx, -1)}
                                    disabled={idx === 0}
                                    className="p-1 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white disabled:opacity-25 cursor-pointer"
                                    title="Move up"
                                  >
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleMoveQuickLink(idx, 1)}
                                    disabled={idx === homescreenPrefs.quickLinks.length - 1}
                                    className="p-1 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white disabled:opacity-25 cursor-pointer"
                                    title="Move down"
                                  >
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditQuickLink(item)}
                                    className="p-1 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-purple-300 cursor-pointer"
                                    title="Edit shortcut"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteQuickLink(item.id)}
                                    className="p-1 rounded-lg hover:bg-rose-500/15 text-stone-400 hover:text-rose-400 cursor-pointer"
                                    title="Remove shortcut"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Add New Shortcut Row */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={newShortcutLabel}
                      onChange={(e) => setNewShortcutLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddQuickLink();
                      }}
                      placeholder="Label (e.g. ChatGPT)"
                      maxLength={32}
                      className="sm:w-36 px-3 py-2 rounded-xl bg-[#0d0c11] border border-white/[0.08] text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-purple-500/50"
                    />
                    <input
                      type="text"
                      value={newShortcutUrl}
                      onChange={(e) => setNewShortcutUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddQuickLink();
                      }}
                      placeholder="URL (e.g. chatgpt.com or https://...)"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#0d0c11] border border-white/[0.08] text-xs text-stone-200 font-mono placeholder-stone-500 focus:outline-none focus:border-purple-500/50"
                    />
                    <button
                      type="button"
                      onClick={handleAddQuickLink}
                      disabled={!newShortcutUrl.trim()}
                      className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                {/* Custom Greeting Text */}
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <div className="text-xs font-semibold text-white">Custom Greeting / Headline</div>
                  <input
                    type="text"
                    value={homescreenPrefs.greetingText}
                    onChange={(e) => updateHomescreen({ greetingText: e.target.value })}
                    placeholder="Optional greeting on your Homescreen (e.g. Focus mode)"
                    maxLength={60}
                    className="w-full px-3.5 py-2 rounded-xl bg-[#0d0c11] border border-white/[0.08] text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-purple-500/50"
                  />
                </div>
              </div>

              {/* Performance & Reading Comfort */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-6 space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-white">Reading Comfort & RAM Saver</h3>
                  <p className="text-xs text-stone-400 mt-0.5">Control smart Auto Dark Mode and background tab sleeping</p>
                </div>

                {/* Auto Dark Mode */}
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                  <div className="flex items-start space-x-2.5">
                    <Moon className="h-4 w-4 text-purple-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">Auto Dark Mode for light websites</div>
                      <div className="text-[11px] text-stone-400 mt-0.5">
                        Applies a smart dark filter to bright pages while keeping images, videos, and dark sites natural
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateBrowserPrefs({ autoDarkMode: !browserPrefs.autoDarkMode })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center cursor-pointer shrink-0 ${
                      browserPrefs.autoDarkMode ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </button>
                </div>

                {/* Tab Sleeping / RAM Saver */}
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                  <div className="flex items-start space-x-2.5">
                    <Cpu className="h-4 w-4 text-sky-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">Sleep idle background tabs (RAM Saver)</div>
                      <div className="text-[11px] text-stone-400 mt-0.5">
                        Automatically suspends inactive tabs after 30s (never pauses audio or active downloads)
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateBrowserPrefs({ tabSleepingEnabled: !browserPrefs.tabSleepingEnabled })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center cursor-pointer shrink-0 ${
                      browserPrefs.tabSleepingEnabled ? 'bg-sky-600 justify-end' : 'bg-stone-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PASSWORDS & SITE DATA */}
          {activeSection === 'passwords' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div>
                <h2 className="text-lg font-bold text-white">Passwords & Site Data</h2>
                <p className="text-xs text-stone-400 mt-1">Manage native login autofill, site permissions, and saved per-site zoom levels</p>
              </div>

              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-white">Save passwords automatically</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">
                      Enables native Chromium/WebView2 password saving & sign-in prompts (disabled in Incognito)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateBrowserPrefs({ passwordAutosave: !browserPrefs.passwordAutosave })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center cursor-pointer shrink-0 ${
                      browserPrefs.passwordAutosave ? 'bg-emerald-600 justify-end' : 'bg-stone-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </button>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                  <div>
                    <div className="text-xs font-semibold text-white">General form autofill</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">
                      Remember usernames, emails, and addresses in web forms
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateBrowserPrefs({ generalAutofill: !browserPrefs.generalAutofill })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center cursor-pointer shrink-0 ${
                      browserPrefs.generalAutofill ? 'bg-emerald-600 justify-end' : 'bg-stone-700 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-[11px] text-stone-400 leading-relaxed">
                  Saved credentials are encrypted natively by Windows DPAPI inside your local WebView2 profile
                  (<code className="text-stone-300">%LOCALAPPDATA%\MarkBrowser</code>) and are never deleted when clearing browsing history, cookies, or cache.
                  For viewing/exporting passwords across devices, install a password manager extension such as Bitwarden.
                </div>
              </div>

              {/* Saved Site Permissions */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Saved Site Permissions</h3>
                    <p className="text-[11px] text-stone-400 mt-0.5">Camera, microphone, location, notification, and clipboard rules</p>
                  </div>
                  {Object.keys(allSitePrefs.permissionsByOrigin).length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        window.markAPI?.clearAllSitePermissions?.();
                        setAllSitePrefs((prev) => ({ ...prev, permissionsByOrigin: {} }));
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium cursor-pointer"
                    >
                      Reset all
                    </button>
                  )}
                </div>
                {Object.keys(allSitePrefs.permissionsByOrigin).length === 0 ? (
                  <p className="text-xs text-stone-500">No custom site permissions saved yet. Click the lock icon in the address bar on any site to customize.</p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(allSitePrefs.permissionsByOrigin).map(([origin, perms]) => (
                      <div key={origin} className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-stone-200 truncate">{origin}</span>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(perms).map(([k, v]) => (
                            <span
                              key={k}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-medium capitalize ${
                                v === 'allow'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {k}: {v}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Saved Per-Site Zoom */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Saved Zoom Levels</h3>
                  <p className="text-[11px] text-stone-400 mt-0.5">Per-domain zoom percentages remembered across restarts</p>
                </div>
                {Object.keys(allSitePrefs.zoomByHost).length === 0 ? (
                  <p className="text-xs text-stone-500">All sites are currently using default 100% zoom.</p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(allSitePrefs.zoomByHost).map(([host, z]) => (
                      <div key={host} className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-between text-xs">
                        <span className="text-stone-200 font-medium">{host}</span>
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-purple-300">{Math.round(z * 100)}%</span>
                          <button
                            type="button"
                            onClick={() => {
                              window.markAPI?.resetSiteZoom?.(host);
                              setAllSitePrefs((prev) => {
                                const next = { ...prev.zoomByHost };
                                delete next[host];
                                return { ...prev, zoomByHost: next };
                              });
                            }}
                            className="px-2 py-0.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-stone-300 text-[10px] cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 0. SHIELDS & AD PROTECTION */}
          {activeSection === 'shields' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-white/[0.08]">
                <div>
                  <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                    <Shield className="h-5 w-5 text-purple-400" />
                    <span>Shields & Ad Protection</span>
                  </h2>
                  <p className="text-xs text-stone-400 mt-1">
                    Control ad blocking, tracker protection, and customize which sites run Shields by default.
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-medium border ${
                      isShieldsEnabled
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                        : 'bg-stone-500/10 text-stone-400 border-stone-500/20'
                    }`}
                  >
                    {isShieldsEnabled ? 'Shields Active' : 'Shields Paused'}
                  </span>
                </div>
              </div>

              {/* Master Global Shield Control */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-white">Shields Master Protection</div>
                    <div className="text-xs text-stone-400">
                      Block aggressive ads, invasive trackers, video promotions, and fingerprinting scripts across all sites.
                    </div>
                  </div>
                  <button
                    onClick={() => handleToggleShields(!isShieldsEnabled)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                      isShieldsEnabled ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                    }`}
                  >
                    <div className="w-5 h-5 rounded-full bg-white shadow-md" />
                  </button>
                </div>

                {/* Stats Counter */}
                <div className="pt-3 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-white/[0.02] p-3 rounded-xl border border-white/[0.04] flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                      <Shield className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">{totalBlocked.toLocaleString()}</div>
                      <div className="text-[11px] text-stone-400">Total Ads & Trackers Blocked</div>
                    </div>
                  </div>

                  <div className="bg-white/[0.02] p-3 rounded-xl border border-white/[0.04] flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
                      <Globe className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">{excludedSites.length}</div>
                      <div className="text-[11px] text-stone-400">Excluded Sites (Shields Off)</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Protection Level */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <label className="block text-xs font-semibold text-stone-300">Trackers & Ads Blocking Level</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {[
                    { id: 'aggressive', title: 'Aggressive', desc: 'Blocks all first- and third-party trackers, popups, and aggressive promotions.' },
                    { id: 'standard', title: 'Standard (Recommended)', desc: 'Blocks cross-site trackers and intrusive ads without breaking site functionality.' },
                    { id: 'allow', title: 'Allow All', desc: 'Turns off ad blocking while maintaining basic security.' }
                  ].map((lvl) => (
                    <button
                      key={lvl.id}
                      onClick={() => {
                        const level = lvl.id as 'aggressive' | 'standard' | 'allow';
                        setProtectionLevel(level);
                        if (level !== 'allow') setIsShieldsEnabled(true);
                        window.electronAPI?.setShieldsLevel?.(level);
                      }}
                      className={`p-3.5 rounded-xl border text-left transition-all ${
                        protectionLevel === lvl.id
                          ? 'border-purple-500 bg-purple-500/10 text-white shadow-md'
                          : 'border-white/[0.08] bg-white/[0.02] text-stone-300 hover:border-white/20 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold">{lvl.title}</span>
                        {protectionLevel === lvl.id && <Check className="h-3.5 w-3.5 text-purple-400" />}
                      </div>
                      <p className="text-[11px] text-stone-400 leading-normal">{lvl.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Advanced Shield Protections */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <h3 className="text-xs font-semibold text-stone-300">Advanced Shield Settings</h3>

                <div className="space-y-3 divide-y divide-white/[0.06]">
                  {/* YouTube Ad Shield */}
                  <div className="pt-2 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">YouTube Shield Protection</div>
                      <div className="text-[11px] text-stone-400">
                        Bypasses YouTube video ads, eliminates 0s black screens, and silences anti-adblock detection.
                      </div>
                    </div>
                    <button
                      onClick={() => handleToggleYouTubeShield(!isYouTubeShieldEnabled)}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                        isYouTubeShieldEnabled ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {/* Third-Party Cookie Blocking */}
                  <div className="pt-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">Block Cross-Site Tracking Cookies</div>
                      <div className="text-[11px] text-stone-400">
                        Prevent third-party advertisers from tracking your browsing across different domains.
                      </div>
                    </div>
                    <button
                      onClick={() => updatePrivacyFlag('blockThirdPartyCookies', !blockThirdPartyCookies)}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                        blockThirdPartyCookies ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {/* Fingerprinting Protection */}
                  <div className="pt-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">Block Device Fingerprinting</div>
                      <div className="text-[11px] text-stone-400">
                        Defend against canvas, audio API, and WebGL device recognition attempts.
                      </div>
                    </div>
                    <button
                      onClick={() => updatePrivacyFlag('blockFingerprinting', !blockFingerprinting)}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                        blockFingerprinting ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {/* HTTPS Everywhere */}
                  <div className="pt-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">Automatically Upgrade Connections (HTTPS)</div>
                      <div className="text-[11px] text-stone-400">
                        Secure unencrypted HTTP connections by upgrading to HTTPS whenever supported.
                      </div>
                    </div>
                    <button
                      onClick={() => updatePrivacyFlag('upgradeHttps', !upgradeHttps)}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                        upgradeHttps ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {/* Do Not Track (DNT) */}
                  <div className="pt-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">Send Do Not Track Signal (DNT)</div>
                      <div className="text-[11px] text-stone-400">
                        Include the DNT: 1 header and navigator.doNotTrack signal with browsing requests.
                      </div>
                    </div>
                    <button
                      onClick={() => updatePrivacyFlag('sendDnt', !sendDnt)}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                        sendDnt ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {/* Global Privacy Control (GPC) */}
                  <div className="pt-3 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium text-white">Send Global Privacy Control Signal (Sec-GPC)</div>
                      <div className="text-[11px] text-stone-400">
                        Tell websites not to sell or share your personal data via Sec-GPC: 1 and navigator.globalPrivacyControl.
                      </div>
                    </div>
                    <button
                      onClick={() => updatePrivacyFlag('sendGpc', !sendGpc)}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                        sendGpc ? 'bg-purple-600 justify-end' : 'bg-stone-700 justify-start'
                      }`}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>
                </div>
              </div>

              {/* SITE EXCLUSION / ALLOWLIST */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-white">Excluded Sites (Allowlist)</h3>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      Shields will NOT run on these websites by default. Add sites that require ads or break with shields enabled.
                    </p>
                  </div>
                </div>

                {/* Add Site Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddExclusion();
                  }}
                  className="space-y-2"
                >
                  <div className="flex items-center space-x-2">
                    <div className="relative flex-1">
                      <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                      <input
                        type="text"
                        value={newExclusionInput}
                        onChange={(e) => {
                          setNewExclusionInput(e.target.value);
                          if (exclusionError) setExclusionError('');
                        }}
                        placeholder="Add domain to exclude (e.g. example.com, mybank.com)"
                        className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-purple-500 transition-colors"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!newExclusionInput.trim()}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center space-x-1.5 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Site</span>
                    </button>
                  </div>

                  {exclusionError && (
                    <div className="text-[11px] text-red-400 pl-1">{exclusionError}</div>
                  )}
                </form>

                {/* Excluded Sites List */}
                <div className="pt-2">
                  {excludedSites.length > 0 ? (
                    <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                      {excludedSites.map((site) => (
                        <div
                          key={site}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.04] transition-colors"
                        >
                          <div className="flex items-center space-x-2.5">
                            <div className="w-6 h-6 rounded-lg bg-stone-800 flex items-center justify-center text-stone-400 text-xs">
                              <Globe className="h-3.5 w-3.5" />
                            </div>
                            <div>
                              <span className="text-xs font-medium text-white">{site}</span>
                              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                Shields Disabled
                              </span>
                            </div>
                          </div>

                          <button
                            onClick={() => handleRemoveExclusion(site)}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                            title="Remove exclusion and re-enable Shields"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-white/[0.01] border border-dashed border-white/[0.06] text-center text-xs text-stone-500">
                      No sites excluded yet. Shields protection is actively filtering ads on all websites.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          {/* 1. SEARCH ENGINE */}
          {activeSection === 'search' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div>
                <h2 className="text-lg font-bold text-white">Search engine</h2>
                <p className="text-xs text-stone-400 mt-1">Choose the default search engine used in the Omnibar address bar</p>
              </div>

              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                <label className="block text-xs font-medium text-stone-300">Default Search Provider</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { id: 'google', name: 'Google', domain: 'google.com' },
                    { id: 'duckduckgo', name: 'DuckDuckGo', domain: 'duckduckgo.com' },
                    { id: 'bing', name: 'Microsoft Bing', domain: 'bing.com' }
                  ].map((engine) => (
                    <button
                      key={engine.id}
                      onClick={() => onUpdateSettings({ ...settings, searchEngine: engine.id as any })}
                      className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all ${
                        settings.searchEngine === engine.id
                          ? 'border-purple-500 bg-purple-500/10 text-white'
                          : 'border-white/[0.08] bg-white/[0.02] text-stone-300 hover:border-white/20 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold">{engine.name}</div>
                        <div className="text-[11px] text-stone-500">{engine.domain}</div>
                      </div>
                      {settings.searchEngine === engine.id && (
                        <Check className="h-4 w-4 text-purple-400" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 2. HISTORY & BROWSING DATA */}
          {activeSection === 'history' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-white/[0.08]">
                <div>
                  <h2 className="text-lg font-bold text-white">Mark History</h2>
                  <p className="text-xs text-stone-400 mt-1">Review, search, or clear your browsing history and site data</p>
                </div>

                <div className="flex items-center space-x-2.5">
                  {selectedHistoryIds.size > 0 && (
                    <button
                      onClick={handleDeleteSelectedHistory}
                      className="px-3 py-1.5 rounded-xl bg-red-600/20 border border-red-500/30 text-red-300 hover:bg-red-600/30 text-xs font-medium transition-all flex items-center space-x-1.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete ({selectedHistoryIds.size})</span>
                    </button>
                  )}

                  <button
                    onClick={() => setIsClearDataOpen(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium shadow-md transition-all flex items-center space-x-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete browsing data...</span>
                  </button>
                </div>
              </div>

              {/* History Search Bar */}
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search history..."
                  className="w-full bg-[#17151f] border border-white/[0.08] rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-purple-500"
                />
              </div>

              {/* History Items List */}
              {isLoadingHistory ? (
                <div className="py-12 text-center text-xs text-stone-400 flex flex-col items-center space-y-2">
                  <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                  <span>Loading history...</span>
                </div>
              ) : Object.keys(historyGroups).length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-500 bg-[#17151f] rounded-2xl border border-white/[0.06]">
                  {historySearch ? 'No history entries matched your search' : 'No browsing history recorded yet'}
                </div>
              ) : (
                <div className="space-y-6">
                  {Object.entries(historyGroups).map(([dateLabel, items]) => (
                    <div key={dateLabel} className="space-y-2">
                      <div className="text-xs font-bold text-stone-400 uppercase tracking-wider px-1">
                        {dateLabel}
                      </div>

                      <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl divide-y divide-white/[0.04] overflow-hidden">
                        {items.map((item) => {
                          const isSelected = selectedHistoryIds.has(item.id);
                          const timeStr = new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                          return (
                            <div
                              key={item.id}
                              className={`flex items-center justify-between px-3.5 py-2.5 hover:bg-white/[0.03] transition-colors group ${
                                isSelected ? 'bg-purple-500/10' : ''
                              }`}
                            >
                              <div className="flex items-center space-x-3 min-w-0 flex-1 mr-3">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSelectHistory(item.id)}
                                  className="h-3.5 w-3.5 rounded accent-purple-500 bg-stone-800 border-white/20 cursor-pointer"
                                />
                                <span className="text-[11px] font-mono text-stone-500 shrink-0 w-14">
                                  {timeStr}
                                </span>

                                {item.favicon ? (
                                  <img src={item.favicon} alt="" className="w-4 h-4 rounded shrink-0 object-contain" />
                                ) : (
                                  <Globe className="w-4 h-4 text-stone-500 shrink-0" />
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    onNavigateToUrl(item.url);
                                    if (!isTabMode) onClose?.();
                                  }}
                                  className="text-xs text-stone-200 hover:text-purple-300 font-medium truncate text-left transition-colors"
                                  title={item.title || item.url}
                                >
                                  {item.title || item.url}
                                </button>

                                <span className="text-[10px] text-stone-500 truncate shrink-0 max-w-[140px]">
                                  {new URL(item.url).hostname.replace('www.', '')}
                                </span>
                              </div>

                              <button
                                onClick={() => handleDeleteSingleHistory(item.id)}
                                className="opacity-0 group-hover:opacity-100 p-1.5 text-stone-400 hover:text-red-400 rounded-lg hover:bg-white/[0.06] transition-all"
                                title="Remove from history"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. DOWNLOADS */}
          {activeSection === 'downloads' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div>
                <h2 className="text-lg font-bold text-white">Downloads</h2>
                <p className="text-xs text-stone-400 mt-1">Manage download location and file saving preferences</p>
              </div>

              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-5">
                <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
                  <div>
                    <div className="text-xs font-semibold text-white">Downloads location</div>
                    <div className="text-[11px] text-stone-400 mt-0.5 font-mono">
                      C:\Users\...\Downloads
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (window.electronAPI?.openDownloadsFolder) {
                        window.electronAPI.openDownloadsFolder();
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-stone-200 transition-colors flex items-center space-x-1.5"
                  >
                    <Folder className="h-3.5 w-3.5 text-amber-400" />
                    <span>Open folder</span>
                  </button>
                </div>

                {/* Ask where to save toggle */}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-white">Ask where to save each file before downloading</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">Prompt for folder destination on every download</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !askSavePath;
                      setAskSavePath(next);
                      localStorage.setItem('mark_ask_save_path', next ? 'true' : 'false');
                      window.markAPI?.setAskSavePath?.(next);
                    }}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                      askSavePath ? 'bg-purple-600 justify-end' : 'bg-white/10 justify-start'
                    }`}
                  >
                    <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </button>
                </div>
              </div>

              {/* Full live Downloads Manager (same features as the Downloads popup) */}
              <DownloadsManagerContent active={activeSection === 'downloads'} embedded={true} />
            </div>
          )}

          {/* 4. EXTENSIONS */}
          {activeSection === 'extensions' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-white">Extensions</h2>
                  <p className="text-xs text-stone-400 mt-1">Manage installed Chrome extensions and keyboard shortcuts</p>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={loadExtensions}
                    title="Refresh installed extensions"
                    className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-stone-200 text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateToUrl('https://chromewebstore.google.com/');
                      if (!isTabMode) onClose?.();
                    }}
                    className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium transition-all flex items-center space-x-1.5 shadow-md cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Chrome Web Store</span>
                  </button>
                </div>
              </div>

              {/* Extensions Sub-View Tabs (My extensions | Keyboard shortcuts) */}
              <div className="flex items-center space-x-2 border-b border-white/[0.08] pb-3">
                <button
                  type="button"
                  onClick={() => setExtSubView('list')}
                  className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    extSubView === 'list'
                      ? 'bg-purple-600/20 text-purple-200 border border-purple-500/35'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Blocks className="h-3.5 w-3.5" />
                  <span>My extensions</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExtSubView('shortcuts')}
                  className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    extSubView === 'shortcuts'
                      ? 'bg-purple-600/20 text-purple-200 border border-purple-500/35'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  <span>Keyboard shortcuts</span>
                </button>
              </div>

              {extSubView === 'list' ? (
                <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-3">
                  {extensions.length === 0 ? (
                    <div className="py-8 text-center text-xs text-stone-400 space-y-3">
                      <Blocks className="h-8 w-8 text-stone-500 mx-auto" />
                      <p>No extensions currently installed</p>
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateToUrl('https://chromewebstore.google.com/');
                          if (!isTabMode) onClose?.();
                        }}
                        className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-white transition-colors cursor-pointer"
                      >
                        Browse Web Store
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {extensions.map((ext) => (
                        <div
                          key={ext.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]"
                        >
                          <div className="flex items-center space-x-3">
                            <div className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center font-bold text-xs">
                              {ext.name.charAt(0)}
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-white">{ext.name}</div>
                              <div className="text-[10px] text-stone-400">v{ext.version}</div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-2">
                            {ext.enabled && ext.hasPopup && (
                              <button
                                type="button"
                                onClick={() => window.electronAPI?.openExtensionPopup?.(ext.id)}
                                className="text-[10px] px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/25 font-medium transition-colors cursor-pointer"
                              >
                                Popup
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await window.electronAPI?.toggleExtension?.(ext.id, !ext.enabled);
                                loadExtensions();
                              }}
                              className={`text-[10px] px-2.5 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                                ext.enabled
                                  ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                  : 'bg-stone-700/50 text-stone-400 hover:bg-stone-700/80'
                              }`}
                              title={ext.enabled ? 'Click to disable' : 'Click to enable'}
                            >
                              {ext.enabled ? 'Active' : 'Disabled'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {extensions.filter((e) => e.enabled).length === 0 ? (
                    <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-8 text-center text-xs text-stone-400">
                      No enabled extensions with keyboard shortcuts.
                    </div>
                  ) : (
                    extensions
                      .filter((e) => e.enabled)
                      .map((ext) => {
                        const cmds = ext.commands && ext.commands.length > 0
                          ? ext.commands
                          : [{ name: '_execute_action', shortcut: '', description: 'Activate the extension' }];
                        return (
                          <div
                            key={ext.id}
                            className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4"
                          >
                            <div className="flex items-center space-x-3 pb-2 border-b border-white/[0.06]">
                              <div className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center font-bold text-xs">
                                {ext.name.charAt(0)}
                              </div>
                              <span className="text-sm font-semibold text-white">{ext.name}</span>
                            </div>

                            <div className="space-y-3">
                              {cmds.map((cmd) => {
                                const recKey = `${ext.id}::${cmd.name}`;
                                const isRecording = recordingShortcutKey === recKey;
                                return (
                                  <div
                                    key={cmd.name}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                  >
                                    <span className="text-xs text-stone-300">
                                      {cmd.description || cmd.name}
                                    </span>

                                    <div className="flex items-center space-x-2">
                                      <button
                                        type="button"
                                        data-recording-shortcut={isRecording ? 'true' : undefined}
                                        onClick={() => setRecordingShortcutKey(isRecording ? null : recKey)}
                                        onKeyDown={(e) => {
                                          if (!isRecording) return;
                                          e.preventDefault();
                                          e.stopPropagation();
                                          if (e.key === 'Escape') {
                                            setRecordingShortcutKey(null);
                                            return;
                                          }
                                          if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
                                            return;
                                          }
                                          const parts: string[] = [];
                                          if (e.ctrlKey) parts.push('Ctrl');
                                          if (e.altKey) parts.push('Alt');
                                          if (e.shiftKey) parts.push('Shift');
                                          const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
                                          if (parts.length === 0) return;
                                          parts.push(k);
                                          const combo = parts.join('+');
                                          setRecordingShortcutKey(null);
                                          window.electronAPI?.setExtensionShortcut?.(ext.id, cmd.name, combo);
                                        }}
                                        className={`min-w-[140px] px-3 py-1.5 rounded-lg text-xs text-left border transition-all cursor-pointer ${
                                          isRecording
                                            ? 'bg-purple-600/20 border-purple-400 text-purple-200 ring-1 ring-purple-400/50'
                                            : 'bg-[#0d0c11] border-white/[0.1] text-stone-200 hover:border-white/[0.2]'
                                        }`}
                                        title="Click and press a shortcut (e.g. Ctrl+M)"
                                      >
                                        {isRecording
                                          ? 'Type a shortcut...'
                                          : cmd.shortcut || 'Not set'}
                                      </button>

                                      <button
                                        type="button"
                                        data-recording-shortcut={isRecording ? 'true' : undefined}
                                        onClick={() => setRecordingShortcutKey(isRecording ? null : recKey)}
                                        className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                                        title="Edit shortcut"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRecordingShortcutKey(null);
                                          window.electronAPI?.setExtensionShortcut?.(ext.id, cmd.name, '');
                                        }}
                                        disabled={!cmd.shortcut}
                                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-300 hover:bg-white/[0.08] disabled:opacity-30 transition-colors cursor-pointer"
                                        title="Clear shortcut"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. ON STARTUP */}
          {activeSection === 'startup' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div>
                <h2 className="text-lg font-bold text-white">On startup</h2>
                <p className="text-xs text-stone-400 mt-1">Configure what Mark opens when you launch the browser</p>
              </div>

              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 space-y-4">
                {[
                  { id: 'newtab', label: 'Open the New Tab page', desc: 'Starts with a clean search and AI canvas' },
                  { id: 'continue', label: 'Continue where you left off', desc: 'Restores all open tabs from your previous session' },
                  { id: 'urls', label: 'Open a specific page or set of pages', desc: 'Always load your favorite websites on launch' }
                ].map((opt) => (
                  <label key={opt.id} className="flex items-start space-x-3 cursor-pointer group">
                    <input
                      type="radio"
                      name="startup_mode"
                      value={opt.id}
                      checked={startupMode === opt.id}
                      onChange={() => {
                        setStartupMode(opt.id as any);
                        localStorage.setItem('mark_startup_mode', opt.id);
                      }}
                      className="mt-0.5 h-4 w-4 accent-purple-500 cursor-pointer"
                    />
                    <div className="flex-1">
                      <span className="text-xs font-medium text-white group-hover:text-purple-300 transition-colors">
                        {opt.label}
                      </span>
                      <p className="text-[11px] text-stone-400 mt-0.5">{opt.desc}</p>
                    </div>
                  </label>
                ))}

                {startupMode === 'urls' && (
                  <div className="pt-2 pl-7">
                    <input
                      type="text"
                      value={startupUrl}
                      onChange={(e) => {
                        setStartupUrl(e.target.value);
                        localStorage.setItem('mark_startup_url', e.target.value);
                      }}
                      placeholder="https://example.com"
                      className="w-full bg-white/[0.06] border border-white/[0.1] rounded-xl px-3 py-1.5 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-purple-500 font-mono"
                    />
                  </div>
                )}
              </div>

              {/* Default Browser Registration */}
              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-white">Default Browser</div>
                  <div className="text-[11px] text-stone-400 mt-0.5">
                    {isDefaultBrowser
                      ? 'Mark is currently set as your default browser.'
                      : 'Register Mark to open web links and HTML/PDF files from other apps.'}
                  </div>
                </div>
                {isDefaultBrowser ? (
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-medium flex items-center space-x-1.5 shrink-0">
                    <Check className="h-3.5 w-3.5" />
                    <span>Default</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      const api = window.markAPI || window.electronAPI;
                      await api?.setDefaultBrowser?.();
                      setTimeout(() => {
                        api?.getDefaultBrowserStatus?.().then((res) => {
                          if (res && typeof res.isDefault === 'boolean') {
                            setIsDefaultBrowser(res.isDefault);
                          }
                        });
                      }, 1500);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium transition-colors cursor-pointer shrink-0"
                  >
                    Make Default
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 6. ABOUT MARK */}
          {activeSection === 'about' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div>
                <h2 className="text-lg font-bold text-white">About Mark</h2>
                <p className="text-xs text-stone-400 mt-1">Version and build information</p>
              </div>

              <div className="bg-[#17151f] border border-white/[0.08] rounded-2xl p-6 space-y-5">
                <div className="flex items-center space-x-4 pb-4 border-b border-white/[0.08]">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-sky-500 flex items-center justify-center shadow-lg">
                    <span className="text-white font-black text-2xl tracking-tighter">M</span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">Mark Browser</h3>
                    <p className="text-xs text-stone-400 mt-0.5">Version 1.1.0 (Official Build) (64-bit)</p>
                    <div className="flex items-center space-x-1.5 text-xs mt-1">
                      {updateResult?.status === 'update_available' ? (
                        <span className="text-amber-300 font-medium">
                          Update available: v{updateResult.latestVersion}
                        </span>
                      ) : updateResult?.status === 'error' ? (
                        <span className="text-rose-400">{updateResult.error}</span>
                      ) : updateResult?.status === 'not_configured' ? (
                        <span className="text-stone-400">{updateResult.error}</span>
                      ) : (
                        <span className="text-emerald-400 flex items-center space-x-1">
                          <Check className="h-3.5 w-3.5" />
                          <span>Mark is up to date</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Auto-Update Checker */}
                <div className="space-y-2.5 bg-white/[0.02] border border-white/[0.06] rounded-xl p-4">
                  <div className="text-xs font-semibold text-white">Update Checker (GitHub Releases)</div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={browserPrefs.updateRepo}
                      onChange={(e) => setBrowserPrefs((prev) => ({ ...prev, updateRepo: e.target.value }))}
                      onBlur={() => updateBrowserPrefs({ updateRepo: browserPrefs.updateRepo })}
                      placeholder="owner/repo (e.g. yourname/mark-browser)"
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#0d0c11] border border-white/[0.08] text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-purple-500/50"
                    />
                    <button
                      type="button"
                      onClick={handleCheckUpdates}
                      disabled={updateChecking}
                      className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-medium flex items-center space-x-1.5 cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
                      <span>{updateChecking ? 'Checking…' : 'Check for updates'}</span>
                    </button>
                  </div>
                  {updateResult?.status === 'update_available' && updateResult.releaseUrl && (
                    <div className="pt-2 space-y-1.5">
                      {updateResult.notes && (
                        <p className="text-[11px] text-stone-400 whitespace-pre-wrap line-clamp-3">{updateResult.notes}</p>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigateToUrl?.(updateResult.releaseUrl!)}
                        className="inline-flex items-center space-x-1 text-xs font-medium text-purple-300 hover:text-purple-200 underline cursor-pointer"
                      >
                        <span>Open release v{updateResult.latestVersion}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="bg-white/[0.02] p-3 rounded-xl border border-white/[0.04]">
                    <div className="text-stone-400">Web Engine</div>
                    <div className="font-semibold text-white mt-0.5">Chromium (WebView2)</div>
                  </div>
                  <div className="bg-white/[0.02] p-3 rounded-xl border border-white/[0.04]">
                    <div className="text-stone-400">Native Shell</div>
                    <div className="font-semibold text-white mt-0.5">Rust (wry + Win32)</div>
                  </div>
                </div>

                <p className="text-[11px] text-stone-500 pt-2 leading-relaxed">
                  Mark is an AI-native Chromium browser designed for maximum speed, deep tab synthesis, and total ad protection. Built with Rust and React on Windows 11.
                </p>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Clear Browsing Data Modal */}
      <ClearBrowsingDataModal
        isOpen={isClearDataOpen}
        onClose={() => setIsClearDataOpen(false)}
        onCleared={loadHistory}
      />
    </div>
  );
};
