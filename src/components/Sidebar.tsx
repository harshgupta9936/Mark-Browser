import React, { useState } from 'react';
import { Tab } from '../types/browser';
import { Plus, X, Globe, Loader2, ChevronDown, VolumeX, Moon } from 'lucide-react';
import { DiaDropdown } from './DiaDropdown';
import { TabContextMenu, TabContextMenuState } from './TabContextMenu';
import { isBookmarked } from '../services/bookmarkService';
import markLogo from '../assets/logo.png';

interface SidebarProps {
  isOpen: boolean;
  isIncognito?: boolean;
  tabs: Tab[];
  activeTabId: string;
  splitTabId?: string | null;
  activeSplitPane?: 'left' | 'right';
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: (url?: string) => void;
  recentlyClosed: { url: string; title: string; favicon?: string }[];
  onOpenIncognito: () => void;
  onOpenBookmarks: () => void;
  onOpenExtensions: () => void;
  onOpenPDFStudio: () => void;
  onOpenChatWithTabs: () => void;
  onOpenDownloads?: () => void;
  onTogglePin: (tabId: string) => void;
  onOpenAsSplit: (tabId: string) => void;
  onSwapSplitPanes?: () => void;
  onDuplicate: (tabId: string) => void;
  onCopyLink: (tabId: string) => void;
  onRename: (tabId: string) => void;
  onChangeIcon: (tabId: string) => void;
  onToggleMute: (tabId: string) => void;
  onAddToBookmarks: (tabId: string) => void;
  onCloseOtherTabs: (tabId: string) => void;
  onCloseTabsBelow: (tabId: string) => void;
  onReorderTab?: (sourceId: string, targetId: string, position: 'before' | 'after') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  isIncognito = false,
  tabs,
  activeTabId,
  splitTabId,
  activeSplitPane = 'left',
  onSelectTab,
  onCloseTab,
  onNewTab,
  recentlyClosed,
  onOpenIncognito,
  onOpenBookmarks,
  onOpenExtensions,
  onOpenPDFStudio,
  onOpenChatWithTabs,
  onOpenDownloads,
  onTogglePin,
  onOpenAsSplit,
  onSwapSplitPanes,
  onDuplicate,
  onCopyLink,
  onRename,
  onChangeIcon,
  onToggleMute,
  onAddToBookmarks,
  onCloseOtherTabs,
  onCloseTabsBelow,
  onReorderTab,
}) => {
  const [isDiaOpen, setIsDiaOpen] = useState(false);
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [draggedIsPinned, setDraggedIsPinned] = useState<boolean>(false);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropPosition, setDropPosition] = useState<'before' | 'after'>('after');
  const [contextMenu, setContextMenu] = useState<TabContextMenuState>({
    isOpen: false,
    x: 0,
    y: 0,
    tabId: '',
    isPinned: false
  });

  if (!isOpen) return null;

  const pinnedTabs = tabs.filter((t) => t.isPinned);
  const unpinnedTabs = tabs.filter((t) => !t.isPinned);
  const isSplitActive = !!splitTabId && splitTabId !== activeTabId && tabs.some((t) => t.id === splitTabId);
  const focusedTabId = isSplitActive && activeSplitPane === 'right' ? (splitTabId as string) : activeTabId;

  const clearDragState = () => {
    setDraggedTabId(null);
    setDropTargetId(null);
  };

  const handleTabDragStart = (e: React.DragEvent, tab: Tab, isPinned: boolean) => {
    setDraggedTabId(tab.id);
    setDraggedIsPinned(isPinned);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', tab.id);
    } catch {}
  };

  const handleTabDragOver = (
    e: React.DragEvent,
    targetTab: Tab,
    targetIsPinned: boolean
  ) => {
    if (!draggedTabId || draggedTabId === targetTab.id || draggedIsPinned !== targetIsPinned) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const pos: 'before' | 'after' = targetIsPinned
      ? e.clientX < rect.left + rect.width / 2
        ? 'before'
        : 'after'
      : e.clientY < rect.top + rect.height / 2
      ? 'before'
      : 'after';
    if (dropTargetId !== targetTab.id || dropPosition !== pos) {
      setDropTargetId(targetTab.id);
      setDropPosition(pos);
    }
  };

  const handleTabDrop = (
    e: React.DragEvent,
    targetTab: Tab,
    targetIsPinned: boolean
  ) => {
    e.preventDefault();
    const sourceId = draggedTabId || e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== targetTab.id && draggedIsPinned === targetIsPinned) {
      onReorderTab?.(sourceId, targetTab.id, dropPosition);
    }
    clearDragState();
  };

  const handleContextMenu = (e: React.MouseEvent, tab: Tab, isPinned: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      isOpen: true,
      x: e.clientX,
      y: e.clientY,
      tabId: tab.id,
      isPinned,
      hasBeenOpened: Boolean(tab.hasBeenOpened),
      hasUrl: Boolean(tab.url && tab.url !== 'about:blank' && !tab.url.startsWith('mark:')),
      isMuted: tab.isMuted,
      isBookmarked: Boolean(tab.url && isBookmarked(tab.url))
    });
  };

  return (
    <>
      <aside
        className="w-56 h-full flex flex-col bg-[#0c0a0a] p-2.5 pt-1 space-y-3 z-30 select-none flex-shrink-0 transition-all duration-200 relative"
      >
        {/* Window drag area at top of sidebar */}
        <div className="h-2 w-full app-drag-region shrink-0" />

        {/* 1. App Header / Dia Profile Dropdown Trigger (Screenshots 1, 2, 5) */}
        <div className="flex items-center justify-between px-1 app-no-drag">
          <button
            onClick={() => setIsDiaOpen((prev) => !prev)}
            className="flex items-center space-x-2 py-1.5 px-2 -ml-1 rounded-xl hover:bg-white/[0.08] active:bg-white/[0.12] transition-colors group cursor-pointer border border-transparent hover:border-white/[0.05]"
            title="Mark menu & tabs switcher"
          >
            {/* Mark Custom Logo */}
            <img
              src={markLogo}
              alt="Mark"
              className="h-5 w-5 rounded-full object-contain shadow-sm"
            />
            <span className="text-xs font-semibold text-stone-200">Mark</span>
            {isIncognito && (
              <span className="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider rounded bg-purple-500/20 text-purple-300 border border-purple-400/30">
                Private
              </span>
            )}
            <ChevronDown
              className={`h-3 w-3 text-stone-500 group-hover:text-stone-300 transition-transform duration-150 ${
                isDiaOpen ? 'rotate-180 text-stone-300' : ''
              }`}
            />
          </button>
        </div>

        {/* 2. Pinned Apps Cards Grid */}
        {pinnedTabs.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 px-0.5">
            {pinnedTabs.map((tab) => {
              const isFocused = tab.id === focusedTabId;
              const isInSplit = isSplitActive && (tab.id === activeTabId || tab.id === splitTabId);
              const splitSide = tab.id === activeTabId ? 'L' : tab.id === splitTabId ? 'R' : null;
              const isGmail = tab.id === 'pin-gmail' || tab.url.includes('mail.google.com') || (tab.title && tab.title.toLowerCase().includes('gmail'));
              const isDrive = tab.id === 'pin-drive' || tab.url.includes('drive.google.com') || (tab.title && tab.title.toLowerCase().includes('drive'));

              return (
                <button
                  key={tab.id}
                  draggable
                  onDragStart={(e) => handleTabDragStart(e, tab, true)}
                  onDragOver={(e) => handleTabDragOver(e, tab, true)}
                  onDrop={(e) => handleTabDrop(e, tab, true)}
                  onDragEnd={clearDragState}
                  onClick={() => onSelectTab(tab.id)}
                  onContextMenu={(e) => handleContextMenu(e, tab, true)}
                  className={`relative h-10 rounded-xl border flex items-center justify-center transition-all duration-150 mark-smooth-ease group shadow-sm cursor-pointer active:scale-[0.96] ${
                    draggedTabId === tab.id ? 'opacity-40 scale-95' : ''
                  } ${
                    dropTargetId === tab.id && draggedIsPinned
                      ? dropPosition === 'before'
                        ? 'ring-2 ring-purple-400/70 ring-inset'
                        : 'ring-2 ring-indigo-400/70 ring-inset'
                      : ''
                  } ${
                    isFocused
                      ? 'bg-white/[0.14] border-white/[0.18] text-white shadow-md'
                      : isInSplit
                      ? 'bg-purple-500/[0.10] border-purple-400/30 text-stone-200'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.05] text-stone-400 hover:text-stone-200'
                  }`}
                  title={tab.customTitle || tab.title || tab.url}
                >
                  {tab.isMuted && (
                    <span className="absolute top-1 left-1.5 text-stone-400" title="Muted">
                      <VolumeX className="h-2.5 w-2.5" />
                    </span>
                  )}
                  {splitSide && (
                    <span
                      className={`absolute top-1 right-1.5 text-[8.5px] font-bold px-1 rounded ${
                        isFocused ? 'bg-purple-500/35 text-purple-200' : 'bg-white/10 text-stone-400'
                      }`}
                    >
                      {splitSide}
                    </span>
                  )}
                  {tab.hasBeenOpened && !isFocused && !isInSplit && (
                    <span
                      className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1 rounded-full bg-white/45"
                      title="Running in background"
                    />
                  )}
                  {tab.customIcon ? (
                    /^(data:image\/|https?:\/\/)/i.test(tab.customIcon) ? (
                      <img src={tab.customIcon} alt="" className="h-4 w-4 rounded-sm object-contain" />
                    ) : (
                      <span className="text-sm">{tab.customIcon}</span>
                    )
                  ) : isGmail ? (
                    <svg className="h-4 w-4" viewBox="0 0 24 24">
                      <path
                        fill="#EA4335"
                        d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"
                      />
                    </svg>
                  ) : isDrive ? (
                    <svg className="h-4 w-4" viewBox="0 0 87.3 78">
                      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
                      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/>
                      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/>
                      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/>
                      <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/>
                      <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
                    </svg>
                  ) : tab.favicon ? (
                    <img src={tab.favicon} alt="" className="h-4 w-4 rounded-sm object-contain" />
                  ) : (
                    <Globe className="h-4 w-4 text-stone-400" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* 3. Open Tabs List */}
        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 no-scrollbar">
          {unpinnedTabs.map((tab) => {
            const isActive = tab.id === focusedTabId;
            const isInSplit = isSplitActive && (tab.id === activeTabId || tab.id === splitTabId);
            const splitSide = isSplitActive ? (tab.id === activeTabId ? 'L' : tab.id === splitTabId ? 'R' : null) : null;
            const displayTitle = tab.customTitle || (tab.isAtHomePage ? 'New Tab' : tab.title) || (tab.isLoading ? 'Loading...' : 'New Tab');

            return (
              <div
                key={tab.id}
                draggable
                onDragStart={(e) => handleTabDragStart(e, tab, false)}
                onDragOver={(e) => handleTabDragOver(e, tab, false)}
                onDrop={(e) => handleTabDrop(e, tab, false)}
                onDragEnd={clearDragState}
                onClick={() => onSelectTab(tab.id)}
                onContextMenu={(e) => handleContextMenu(e, tab, false)}
                className={`relative group flex items-center h-8 px-2.5 space-x-2 rounded-xl cursor-pointer text-xs transition-all duration-150 mark-smooth-ease mark-tab-in active:scale-[0.985] ${
                  draggedTabId === tab.id ? 'opacity-40 scale-[0.97]' : ''
                } ${
                  isActive
                    ? 'bg-white/[0.10] text-white shadow-sm border border-white/[0.08]'
                    : isInSplit
                    ? 'bg-purple-500/[0.08] text-stone-200 border border-purple-400/25'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                {dropTargetId === tab.id && !draggedIsPinned && (
                  <span
                    className={`pointer-events-none absolute left-2 right-2 h-[2px] rounded-full bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.8)] ${
                      dropPosition === 'before' ? '-top-[3px]' : '-bottom-[3px]'
                    }`}
                  />
                )}
                {/* Tab Favicon / Indicator */}
                <div className="flex-shrink-0">
                  {tab.isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 text-stone-300 animate-spin" />
                  ) : tab.isAtHomePage ? (
                    <Globe className="h-3.5 w-3.5 text-stone-400 opacity-60" />
                  ) : tab.customIcon ? (
                    /^(data:image\/|https?:\/\/)/i.test(tab.customIcon) ? (
                      <img src={tab.customIcon} alt="" className="h-3.5 w-3.5 rounded-sm object-contain" />
                    ) : (
                      <span className="text-xs">{tab.customIcon}</span>
                    )
                  ) : tab.favicon ? (
                    <img
                      src={tab.favicon}
                      alt=""
                      className="h-3.5 w-3.5 rounded-sm object-contain"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="h-3.5 w-3.5 rounded-full bg-stone-700/60 flex items-center justify-center">
                      <div className="h-1.5 w-1.5 rounded-full bg-stone-400" />
                    </div>
                  )}
                </div>

                {/* Title */}
                <span className="truncate flex-1 text-left font-normal text-[11.5px]">
                  {displayTitle}
                </span>

                {/* Split Pane indicator pill (L / R) */}
                {splitSide && (
                  <span
                    className={`text-[9px] font-bold px-1 py-0.2 rounded shrink-0 ${
                      isActive
                        ? 'bg-purple-500/30 text-purple-200 border border-purple-400/40'
                        : 'bg-white/[0.08] text-stone-400'
                    }`}
                    title={splitSide === 'L' ? 'Left Split Pane' : 'Right Split Pane'}
                  >
                    {splitSide}
                  </span>
                )}

                {/* Sleeping / RAM saver indicator */}
                {tab.isSleeping && !isActive && (
                  <span title="Sleeping to save RAM — click to wake" className="flex items-center">
                    <Moon className="h-3 w-3 text-sky-400/80 flex-shrink-0" />
                  </span>
                )}

                {/* Muted indicator */}
                {tab.isMuted && (
                  <span title="Tab is muted" className="flex items-center">
                    <VolumeX className="h-3 w-3 text-stone-500 flex-shrink-0" />
                  </span>
                )}

                {/* Close Button */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className={`p-0.5 rounded-lg text-stone-500 hover:text-white hover:bg-white/[0.1] transition-opacity ${
                    isActive ? 'opacity-70 group-hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                  title="Close Tab"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          {/* 4. "+ New tab" Button */}
          <button
            onClick={() => onNewTab('')}
            className="w-full flex items-center h-8 px-2.5 space-x-2 rounded-xl text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] text-[11.5px] transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-stone-400" />
            <span>New tab</span>
          </button>
        </div>
      </aside>

      {/* Dia Dropdown Menu attached to Mark */}
      <DiaDropdown
        isOpen={isDiaOpen}
        onClose={() => setIsDiaOpen(false)}
        tabs={tabs}
        activeTabId={focusedTabId}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onNewTab={onNewTab}
        recentlyClosed={recentlyClosed}
        onOpenIncognito={onOpenIncognito}
        onOpenBookmarks={onOpenBookmarks}
        onOpenExtensions={onOpenExtensions}
        onOpenPDFStudio={onOpenPDFStudio}
        onOpenChatWithTabs={onOpenChatWithTabs}
        onOpenDownloads={onOpenDownloads}
      />

      {/* Tab Context Menu */}
      <TabContextMenu
        state={contextMenu}
        isSplitActive={isSplitActive}
        splitTabIds={[activeTabId, splitTabId]}
        onClose={() => setContextMenu((prev) => ({ ...prev, isOpen: false }))}
        onSelectTab={onSelectTab}
        onTogglePin={onTogglePin}
        onOpenAsSplit={onOpenAsSplit}
        onSwapSplitPanes={onSwapSplitPanes}
        onDuplicate={onDuplicate}
        onCopyLink={onCopyLink}
        onRename={onRename}
        onChangeIcon={onChangeIcon}
        onToggleMute={onToggleMute}
        onAddToBookmarks={onAddToBookmarks}
        onCloseTab={onCloseTab}
        onCloseOtherTabs={onCloseOtherTabs}
        onCloseTabsBelow={onCloseTabsBelow}
      />
    </>
  );
};
