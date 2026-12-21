import React, { useState, useEffect } from 'react';
import {
  Blocks,
  Search,
  ExternalLink,
  FolderOpen,
  Trash2,
  Copy,
  CheckCircle2,
  SlidersHorizontal,
  Shield,
  Layers,
  Settings,
  HelpCircle,
  Play,
  RotateCw,
  Plus,
  X,
  Code2,
  DownloadCloud,
  ChevronRight,
  Info
} from 'lucide-react';
import { ExtensionItem } from '../types/browser';

interface DiaExtensionsPageProps {
  onNavigateToUrl?: (url: string) => void;
  onClose?: () => void;
  isTabMode?: boolean;
}

const FEATURED_EXTENSIONS: (ExtensionItem & {
  author: string;
  category: string;
  storeUrl: string;
  iconBg: string;
  rating: number;
})[] = [
  {
    id: 'cjpalhdlnbpafiamejdnhcphjbkeiagm',
    name: 'uBlock Origin',
    version: '1.59.0',
    enabled: true,
    author: 'Raymond Hill',
    description: 'An efficient wide-spectrum content blocker that blocks ads, trackers, coin miners, and malicious URLs.',
    storeUrl: 'https://chromewebstore.google.com/detail/ublock-origin/cjpalhdlnbpafiamejdnhcphjbkeiagm',
    category: 'Privacy & Security',
    iconBg: 'from-rose-500/30 to-red-600/30 text-rose-300 border-rose-500/30',
    rating: 4.9,
    permissions: ['webRequest', 'webRequestBlocking', 'storage', 'tabs', '<all_urls>']
  },
  {
    id: 'eimadpbcbfnmbkopoojfekhnkhdbieeh',
    name: 'Dark Reader',
    version: '4.9.86',
    enabled: true,
    author: 'darkreader.org',
    description: 'Dark mode for every website. Inverts brightness with high contrast, sepia, and custom font filters.',
    storeUrl: 'https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh',
    category: 'Accessibility',
    iconBg: 'from-amber-500/30 to-orange-600/30 text-amber-300 border-amber-500/30',
    rating: 4.8,
    permissions: ['storage', 'tabs', '<all_urls>']
  },
  {
    id: 'nngceckbapebfimnlniiiahkandclblb',
    name: 'Bitwarden Password Manager',
    version: '2024.6.0',
    enabled: true,
    author: 'Bitwarden Inc.',
    description: 'A secure, end-to-end encrypted password manager for logins, credit cards, identities, and notes.',
    storeUrl: 'https://chromewebstore.google.com/detail/bitwarden-free-password-m/nngceckbapebfimnlniiiahkandclblb',
    category: 'Productivity',
    iconBg: 'from-blue-500/30 to-indigo-600/30 text-blue-300 border-blue-500/30',
    rating: 4.8,
    permissions: ['storage', 'tabs', 'clipboard', 'contextMenus', '<all_urls>']
  },
  {
    id: 'gebbhagfogifgggkldgodflihgfeippi',
    name: 'Return YouTube Dislike',
    version: '3.0.0.8',
    enabled: true,
    author: 'returnyoutubedislike.com',
    description: 'Restores the ability to see the dislike count on all YouTube videos using crowd-sourced telemetry.',
    storeUrl: 'https://chromewebstore.google.com/detail/return-youtube-dislike/gebbhagfogifgggkldgodflihgfeippi',
    category: 'YouTube & Media',
    iconBg: 'from-red-500/30 to-rose-600/30 text-red-300 border-red-500/30',
    rating: 4.9,
    permissions: ['storage', 'https://*.youtube.com/*']
  },
  {
    id: 'mnjggcdmjocbbbhaepdhchncahnbgone',
    name: 'SponsorBlock for YouTube',
    version: '5.6.3',
    enabled: true,
    author: 'sponsor.ajay.app',
    description: 'Automatically skip sponsored segments, intros, subscription reminders, and non-music parts in videos.',
    storeUrl: 'https://chromewebstore.google.com/detail/sponsorblock-for-youtube/mnjggcdmjocbbbhaepdhchncahnbgone',
    category: 'YouTube & Media',
    iconBg: 'from-emerald-500/30 to-teal-600/30 text-emerald-300 border-emerald-500/30',
    rating: 4.9,
    permissions: ['storage', 'https://*.youtube.com/*']
  },
  {
    id: 'majdfhpaihoncoakbjgbdhglocklcgno',
    name: 'Free VPN for Chrome - VeePN',
    version: '2.5.1',
    enabled: false,
    author: 'veepn.com',
    description: 'Fast, secure and unlimited VPN proxy service with 2500+ global locations and military-grade encryption.',
    storeUrl: 'https://chromewebstore.google.com/detail/free-vpn-for-chrome-vpn-p/majdfhpaihoncoakbjgbdhglocklcgno',
    category: 'Privacy & Security',
    iconBg: 'from-cyan-500/30 to-sky-600/30 text-cyan-300 border-cyan-500/30',
    rating: 4.7,
    permissions: ['proxy', 'storage', 'webRequest', 'webRequestBlocking', '<all_urls>']
  },
  {
    id: 'fmkadmapgofadopljbjfkapdkoienihi',
    name: 'React Developer Tools',
    version: '5.2.0',
    enabled: true,
    author: 'Facebook',
    description: 'Inspect the React component tree, props, state, hooks, and performance profiler inside Chromium devtools.',
    storeUrl: 'https://chromewebstore.google.com/detail/react-developer-tools/fmkadmapgofadopljbjfkapdkoienihi',
    category: 'Developer Tools',
    iconBg: 'from-sky-500/30 to-blue-600/30 text-sky-300 border-sky-500/30',
    rating: 4.6,
    permissions: ['storage', '<all_urls>']
  }
];

const PERMISSION_EXPLANATIONS: Record<string, string> = {
  proxy: 'Configure proxy servers and network routing (required for VPNs and connection privacy)',
  storage: 'Store extension settings, cache, and preferences locally',
  webRequest: 'Intercept, observe, and inspect network requests and headers',
  webRequestBlocking: 'Block or modify HTTP requests before they are sent',
  declarativeNetRequest: 'Block or modify network requests declaratively based on rule sets',
  scripting: 'Inject custom CSS stylesheets and JavaScript scripts into web pages',
  tabs: 'Query and navigate active browser tabs and inspect tab details',
  activeTab: 'Access the contents and properties of the currently active tab',
  cookies: 'Read, modify, and manage cookies for visited domains',
  alarms: 'Schedule periodic tasks, background timer events, and keep-alive checks',
  notifications: 'Display native desktop notifications and system alerts',
  contextMenus: 'Add custom actions to the right-click context menu',
  management: 'Inspect and manage installed extensions, apps, and browser components',
  clipboard: 'Read and write data to system clipboard',
  '<all_urls>': 'Read and change data on all websites visited in the browser'
};

export const DiaExtensionsPage: React.FC<DiaExtensionsPageProps> = ({
  onNavigateToUrl = () => {},
  onClose,
  isTabMode = true
}) => {
  const [extensions, setExtensions] = useState<ExtensionItem[]>([]);
  const [installingId, setInstallingId] = useState<string | null>(null);

  const [devMode, setDevMode] = useState<boolean>(() => {
    return localStorage.getItem('mark_extensions_dev_mode') === 'true';
  });

  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'disabled' | 'discover'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedExtForDetails, setSelectedExtForDetails] = useState<ExtensionItem | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const api = window.markAPI || window.electronAPI;
    api?.getExtensions?.().then((list) => {
      if (Array.isArray(list)) {
        setExtensions(list);
      }
    });
    const unsub = api?.onExtensionsUpdate?.((list) => {
      if (Array.isArray(list)) {
        setExtensions(list);
        setSelectedExtForDetails((prev) =>
          prev ? list.find((e) => e.id === prev.id) || null : null
        );
      }
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handleToggleDevMode = (val: boolean) => {
    setDevMode(val);
    localStorage.setItem('mark_extensions_dev_mode', val ? 'true' : 'false');
  };

  const handleToggleExtension = async (id: string) => {
    const target = extensions.find((e) => e.id === id);
    if (!target) return;
    const nextState = !target.enabled;
    const api = window.markAPI || window.electronAPI;
    await api?.toggleExtension?.(id, nextState);
    setExtensions((prev) =>
      prev.map((ext) => (ext.id === id ? { ...ext, enabled: nextState } : ext))
    );
    setStatusMessage(`Extension "${target.name}" is now ${nextState ? 'enabled' : 'disabled'}. Restart or open a new tab to apply.`);
  };

  const handleSetExtensionOption = async (
    id: string,
    option: 'allowInIncognito' | 'allowFileAccess',
    enable: boolean
  ) => {
    const api = window.markAPI || window.electronAPI;
    await api?.setExtensionOption?.(id, option, enable);
    setExtensions((prev) =>
      prev.map((ext) => (ext.id === id ? { ...ext, [option]: enable } : ext))
    );
    setSelectedExtForDetails((prev) =>
      prev && prev.id === id ? { ...prev, [option]: enable } : prev
    );
    if (option === 'allowInIncognito') {
      setStatusMessage(
        enable
          ? 'Extension allowed in Incognito windows (applies to newly opened Incognito windows).'
          : 'Extension disabled in Incognito windows.'
      );
    } else {
      setStatusMessage(
        enable
          ? 'Access to file:// URLs enabled for this extension.'
          : 'Access to file:// URLs disabled for this extension.'
      );
    }
  };

  const handleRemoveExtension = async (id: string, name: string) => {
    const api = window.markAPI || window.electronAPI;
    await api?.removeExtension?.(id);
    setExtensions((prev) => prev.filter((e) => e.id !== id));
    setConfirmRemoveId(null);
    if (selectedExtForDetails?.id === id) {
      setSelectedExtForDetails(null);
    }
    setStatusMessage(`Removed "${name}" from Mark Browser.`);
  };

  const handleInstallFeatured = async (item: (typeof FEATURED_EXTENSIONS)[0]) => {
    if (extensions.some((e) => e.id === item.id)) {
      setStatusMessage(`"${item.name}" is already installed!`);
      return;
    }
    const api = window.markAPI || window.electronAPI;
    if (api?.installExtensionFromStore) {
      setInstallingId(item.id);
      setStatusMessage(`Downloading & unpacking "${item.name}" from Chrome Web Store...`);
      const res = await api.installExtensionFromStore(item.id);
      setInstallingId(null);
      if (res.success) {
        setStatusMessage(`Successfully installed "${res.name || item.name}"!`);
        const updated = await api.getExtensions?.();
        if (Array.isArray(updated)) setExtensions(updated);
      } else {
        setStatusMessage(`Failed to install "${item.name}": ${res.error || 'Unknown error'}`);
      }
    }
  };

  const handleCopyId = (id: string) => {
    const api = window.markAPI || window.electronAPI;
    api?.copyText?.(id);
    try {
      navigator.clipboard?.writeText(id)?.catch?.(() => {});
    } catch {}
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const activeCount = extensions.filter((e) => e.enabled).length;
  const disabledCount = extensions.filter((e) => !e.enabled).length;

  const filteredExtensions = extensions.filter((ext) => {
    const matchesSearch =
      ext.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (ext.description && ext.description.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;
    if (activeFilter === 'active') return ext.enabled;
    if (activeFilter === 'disabled') return !ext.enabled;
    return true;
  });

  return (
    <div className="flex-1 w-full h-full bg-[#0d0b0c] text-stone-200 overflow-y-auto select-none flex flex-col font-sans">
      {/* Background ambient glow */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute top-[-10%] left-[20%] w-[500px] h-[500px] rounded-full bg-purple-900/10 blur-[140px]" />
        <div className="absolute top-[20%] right-[10%] w-[450px] h-[450px] rounded-full bg-sky-900/10 blur-[130px]" />
      </div>

      <div className="relative z-10 w-full max-w-6xl mx-auto px-6 py-8 space-y-7">
        {/* Top Header / Dia Aesthetic Hero */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div className="space-y-1">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600/40 to-pink-500/20 border border-purple-500/30 flex items-center justify-center text-purple-300 shadow-lg shadow-purple-500/10">
                <Blocks className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white flex items-center space-x-2.5">
                  <span>Extensions</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 font-medium">
                    Dia Style
                  </span>
                </h1>
                <p className="text-xs text-stone-400">
                  Manage Chromium extensions, privacy permissions, and developer tools
                </p>
              </div>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center space-x-3">
            {/* Developer Mode Toggle */}
            <div className="flex items-center space-x-2.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08]">
              <Code2 className="w-4 h-4 text-stone-400" />
              <span className="text-xs font-medium text-stone-300">Developer mode</span>
              <button
                type="button"
                onClick={() => handleToggleDevMode(!devMode)}
                className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer ${
                  devMode ? 'bg-emerald-500 justify-end' : 'bg-stone-700 justify-start'
                }`}
                title="Toggle developer mode"
              >
                <div className="w-4 h-4 rounded-full bg-white shadow-md transform transition-transform" />
              </button>
            </div>

            {/* Keyboard Shortcuts Link */}
            <button
              type="button"
              onClick={() => onNavigateToUrl('mark://settings?section=extensions&view=shortcuts')}
              className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-stone-200 text-xs font-medium transition-colors flex items-center space-x-1.5 cursor-pointer"
              title="Configure extension keyboard shortcuts"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-purple-300" />
              <span>Keyboard shortcuts</span>
            </button>

            {/* Chrome Web Store Link */}
            <button
              onClick={() => onNavigateToUrl('https://chromewebstore.google.com/')}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-medium transition-all shadow-md shadow-purple-600/20 flex items-center space-x-2 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Chrome Web Store</span>
            </button>
          </div>
        </div>

        {/* Developer Mode Action Bar (revealed when devMode is ON) */}
        {devMode && (
          <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-2xl bg-purple-950/20 border border-purple-500/20 animate-in fade-in duration-200">
            <span className="text-xs font-semibold text-purple-300 flex items-center space-x-1.5 mr-2">
              <Code2 className="w-4 h-4" />
              <span>Developer Tools:</span>
            </span>
            <button
              onClick={() => {
                setStatusMessage('Unpacked extensions can be placed in %LOCALAPPDATA%\\MarkBrowser\\Extensions');
              }}
              className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-stone-200 transition-colors flex items-center space-x-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
              <span>Load unpacked extension...</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const api = window.markAPI || window.electronAPI;
                const list = await api?.getExtensions?.();
                if (Array.isArray(list)) setExtensions(list);
                setStatusMessage('Extensions list refreshed.');
              }}
              className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-stone-200 transition-colors flex items-center space-x-1.5 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5 text-sky-400" />
              <span>Refresh extensions</span>
            </button>
          </div>
        )}

        {/* Status Toast Message */}
        {statusMessage && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-200 text-xs animate-in slide-in-from-top-2 duration-150">
            <div className="flex items-center space-x-2">
              <Info className="w-4 h-4 text-purple-400 shrink-0" />
              <span>{statusMessage}</span>
            </div>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-stone-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search Bar & Filter Tabs */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Filter Pills */}
          <div className="flex items-center space-x-1 p-1 bg-white/[0.04] border border-white/[0.06] rounded-xl self-start">
            {[
              { id: 'all', label: `All (${extensions.length})` },
              { id: 'active', label: `Active (${activeCount})` },
              { id: 'disabled', label: `Disabled (${disabledCount})` },
              { id: 'discover', label: 'Discover & Featured' }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  activeFilter === tab.id
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative min-w-[260px]">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search extensions..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-white/[0.04] border border-white/[0.08] focus:border-purple-500/60 focus:bg-white/[0.06] text-xs text-stone-200 placeholder-stone-500 outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* SECTION 1: INSTALLED EXTENSIONS (when not on 'discover' tab) */}
        {activeFilter !== 'discover' && (
          <div className="space-y-4">
            {filteredExtensions.length === 0 ? (
              <div className="py-16 text-center rounded-2xl bg-white/[0.02] border border-white/[0.06] space-y-3">
                <Blocks className="w-10 h-10 text-stone-600 mx-auto" />
                <h3 className="text-sm font-semibold text-stone-300">No extensions found</h3>
                <p className="text-xs text-stone-500 max-w-sm mx-auto">
                  {searchQuery
                    ? `No installed extension matches "${searchQuery}"`
                    : 'You do not have any extensions matching this filter.'}
                </p>
                <button
                  onClick={() => setActiveFilter('discover')}
                  className="mt-2 px-4 py-2 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 text-xs font-medium transition-colors border border-purple-500/30"
                >
                  Browse Featured Extensions
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredExtensions.map((ext) => {
                  const isEnabled = ext.enabled;
                  return (
                    <div
                      key={ext.id}
                      className={`group relative rounded-2xl border transition-all duration-200 p-5 flex flex-col justify-between backdrop-blur-xl ${
                        isEnabled
                          ? 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.08] hover:border-white/[0.18]'
                          : 'bg-black/30 border-white/[0.04] opacity-75'
                      }`}
                    >
                      {/* Top Header Row */}
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-2.5">
                          <div className="flex items-center space-x-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500/20 to-sky-500/20 border border-white/[0.1] flex items-center justify-center text-purple-300 font-bold text-sm shrink-0 shadow-inner">
                              {ext.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center space-x-2">
                                <h3 className="font-semibold text-sm text-white truncate" title={ext.name}>
                                  {ext.name}
                                </h3>
                                <span className="text-[10px] font-mono px-2 py-0.2 rounded-full bg-white/[0.06] text-stone-300 shrink-0">
                                  v{ext.version}
                                </span>
                              </div>
                              <p className="text-[11px] text-stone-400 truncate">
                                {ext.id.slice(0, 16)}...
                              </p>
                            </div>
                          </div>

                          {/* Smooth Toggle Switch (iOS / Dia style) */}
                          <button
                            type="button"
                            onClick={() => handleToggleExtension(ext.id)}
                            className={`w-11 h-6 rounded-full transition-all duration-200 p-0.5 flex items-center cursor-pointer shrink-0 ${
                              isEnabled
                                ? 'bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.35)] justify-end'
                                : 'bg-stone-700/80 justify-start'
                            }`}
                            title={isEnabled ? 'Click to disable' : 'Click to enable'}
                          >
                            <div className="w-5 h-5 rounded-full bg-white shadow-md transform transition-transform" />
                          </button>
                        </div>

                        {/* Description */}
                        <p className="text-xs text-stone-400 line-clamp-2 leading-relaxed my-2">
                          {ext.description || 'No description provided for this extension.'}
                        </p>

                        {/* Dev Mode details */}
                        {devMode && (
                          <div className="my-2 p-2 rounded-lg bg-black/40 border border-white/[0.06] text-[11px] font-mono text-stone-400 flex items-center justify-between">
                            <span className="truncate mr-2">ID: {ext.id}</span>
                            <button
                              onClick={() => handleCopyId(ext.id)}
                              className="text-stone-400 hover:text-white shrink-0"
                              title="Copy Extension ID"
                            >
                              {copiedId === ext.id ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Bottom Action Footer */}
                      <div className="flex items-center justify-between pt-3 mt-2 border-t border-white/[0.06]">
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => {
                              setConfirmRemoveId(null);
                              setSelectedExtForDetails(ext);
                            }}
                            className="px-3 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-stone-300 transition-colors flex items-center space-x-1 cursor-pointer"
                          >
                            <span>Details</span>
                            <ChevronRight className="w-3.5 h-3.5 text-stone-500" />
                          </button>
                          {ext.enabled && ext.hasPopup && (
                            <button
                              type="button"
                              onClick={() => {
                                const api = window.markAPI || window.electronAPI;
                                api?.openExtensionPopup?.(ext.id);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/25 text-xs font-medium text-sky-300 transition-colors cursor-pointer"
                            >
                              Popup
                            </button>
                          )}
                        </div>

                        {confirmRemoveId === ext.id ? (
                          <div className="flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleRemoveExtension(ext.id, ext.name)}
                              className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 text-[11px] font-medium transition-colors cursor-pointer"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-stone-300 text-[11px] font-medium transition-colors cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(ext.id)}
                            className="p-1.5 rounded-lg text-stone-500 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                            title="Remove extension"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SECTION 2: DISCOVER & FEATURED EXTENSIONS */}
        {(activeFilter === 'discover' || activeFilter === 'all') && (
          <div className="space-y-4 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white flex items-center space-x-2">
                  <span>Discover Essential Extensions</span>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Verified
                  </span>
                </h2>
                <p className="text-xs text-stone-400">
                  Recommended privacy, dark mode, media, and productivity extensions for Mark
                </p>
              </div>
              <button
                onClick={() => onNavigateToUrl('https://chromewebstore.google.com/')}
                className="text-xs text-purple-400 hover:text-purple-300 flex items-center space-x-1"
              >
                <span>Browse entire Web Store</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {FEATURED_EXTENSIONS.map((feat) => {
                const isInstalled = extensions.some((e) => e.id === feat.id);
                return (
                  <div
                    key={feat.id}
                    className="p-4 rounded-2xl bg-white/[0.02] hover:bg-white/[0.05] border border-white/[0.06] hover:border-white/[0.14] transition-all duration-200 flex flex-col justify-between backdrop-blur-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl bg-gradient-to-tr ${feat.iconBg} border flex items-center justify-center font-bold text-xs shrink-0 shadow-sm`}
                          >
                            {feat.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-semibold text-xs text-white truncate" title={feat.name}>
                              {feat.name}
                            </h4>
                            <span className="text-[10px] text-stone-400 truncate block">
                              by {feat.author}
                            </span>
                          </div>
                        </div>

                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-amber-300 font-medium shrink-0">
                          ★ {feat.rating}
                        </span>
                      </div>

                      <p className="text-[11px] text-stone-400 line-clamp-2 leading-relaxed my-1.5">
                        {feat.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 mt-2 border-t border-white/[0.05]">
                      <span className="text-[10px] text-stone-500 font-medium">{feat.category}</span>
                      {isInstalled ? (
                        <span className="flex items-center space-x-1 text-[11px] font-medium text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Installed</span>
                        </span>
                      ) : (
                        <button
                          onClick={() => handleInstallFeatured(feat)}
                          disabled={installingId === feat.id}
                          className="px-3 py-1 rounded-xl bg-white/[0.08] hover:bg-purple-600 disabled:opacity-60 text-stone-200 hover:text-white text-xs font-medium transition-all flex items-center space-x-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{installingId === feat.id ? 'Installing...' : 'Add to Mark'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SECTION 3: EXTENSION DETAILS DRAWER / MODAL */}
        {selectedExtForDetails && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
            <div className="w-full max-w-xl max-h-[85vh] bg-[#161416] border border-white/[0.1] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-stone-200">
              {/* Modal Header */}
              <div className="flex items-center justify-between p-5 border-b border-white/[0.08]">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500/30 to-sky-500/30 border border-white/10 flex items-center justify-center text-purple-300 font-bold text-sm">
                    {selectedExtForDetails.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-base">
                      {selectedExtForDetails.name}
                    </h3>
                    <p className="text-xs text-stone-400 font-mono">
                      Version {selectedExtForDetails.version}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedExtForDetails(null)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto space-y-5 text-xs">
                {/* Description */}
                <div>
                  <h4 className="font-semibold text-stone-300 mb-1">Description</h4>
                  <p className="text-stone-400 leading-relaxed">
                    {selectedExtForDetails.description || 'No description available.'}
                  </p>
                </div>

                {/* Extension ID */}
                <div>
                  <h4 className="font-semibold text-stone-300 mb-1.5">Extension ID</h4>
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/[0.06] font-mono text-[11px] text-stone-300">
                    <span className="truncate mr-2">{selectedExtForDetails.id}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyId(selectedExtForDetails.id)}
                      className="text-stone-400 hover:text-white shrink-0 flex items-center space-x-1 cursor-pointer"
                    >
                      {copiedId === selectedExtForDetails.id ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400 text-[10px]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span className="text-[10px]">Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Permissions Breakdown */}
                <div>
                  <h4 className="font-semibold text-stone-300 mb-1.5 flex items-center space-x-1.5">
                    <Shield className="w-3.5 h-3.5 text-purple-400" />
                    <span>Permissions & Privacy</span>
                  </h4>
                  {selectedExtForDetails.permissions && selectedExtForDetails.permissions.length > 0 ? (
                    <div className="space-y-1.5">
                      {selectedExtForDetails.permissions.map((perm) => (
                        <div
                          key={perm}
                          className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex flex-col space-y-0.5"
                        >
                          <span className="font-mono text-[11px] text-purple-300">{perm}</span>
                          <span className="text-[10px] text-stone-400">
                            {PERMISSION_EXPLANATIONS[perm] || 'Provides specialized extension functionality'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-stone-500">This extension requires no special host permissions.</p>
                  )}
                </div>

                {/* Privacy & Incognito Access Toggles */}
                <div className="pt-2 space-y-3 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium text-stone-200">Allow in Incognito</div>
                      <div className="text-[10px] text-stone-500">
                        Mark browser cannot prevent extensions from recording browsing history in incognito mode.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleSetExtensionOption(
                          selectedExtForDetails.id,
                          'allowInIncognito',
                          !selectedExtForDetails.allowInIncognito
                        )
                      }
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer shrink-0 ${
                        selectedExtForDetails.allowInIncognito
                          ? 'bg-purple-600 shadow-[0_0_10px_rgba(147,51,234,0.4)] justify-end'
                          : 'bg-stone-700 justify-start'
                      }`}
                      title={selectedExtForDetails.allowInIncognito ? 'Disable in Incognito' : 'Allow in Incognito'}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium text-stone-200">Allow access to file URLs</div>
                      <div className="text-[10px] text-stone-500">
                        Allow this extension to read and interact with local file:// paths.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleSetExtensionOption(
                          selectedExtForDetails.id,
                          'allowFileAccess',
                          !selectedExtForDetails.allowFileAccess
                        )
                      }
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 flex items-center cursor-pointer shrink-0 ${
                        selectedExtForDetails.allowFileAccess
                          ? 'bg-purple-600 shadow-[0_0_10px_rgba(147,51,234,0.4)] justify-end'
                          : 'bg-stone-700 justify-start'
                      }`}
                      title={selectedExtForDetails.allowFileAccess ? 'Disable file URL access' : 'Allow access to file URLs'}
                    >
                      <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-4 bg-white/[0.02] border-t border-white/[0.08] flex items-center justify-between">
                {confirmRemoveId === selectedExtForDetails.id ? (
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleRemoveExtension(selectedExtForDetails.id, selectedExtForDetails.name)
                      }
                      className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors flex items-center space-x-1.5 cursor-pointer shadow-sm"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Confirm Remove</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(null)}
                      className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-stone-300 text-xs font-medium transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveId(selectedExtForDetails.id)}
                    className="px-3.5 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-medium transition-colors flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Extension</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRemoveId(null);
                    setSelectedExtForDetails(null);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
