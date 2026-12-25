import React, { useLayoutEffect, useEffect, useRef } from 'react';
import {
  Pin,
  PinOff,
  Columns,
  ArrowLeftRight,
  Copy,
  Link,
  Edit2,
  Smile,
  VolumeX,
  Volume2,
  X,
  XCircle,
  BookmarkPlus,
  BookmarkMinus,
  ExternalLink
} from 'lucide-react';

export interface TabContextMenuState {
  isOpen: boolean;
  x: number;
  y: number;
  tabId: string;
  isPinned: boolean;
  hasBeenOpened?: boolean;
  hasUrl?: boolean;
  isMuted?: boolean;
  isBookmarked?: boolean;
}

interface TabContextMenuProps {
  state: TabContextMenuState;
  isSplitActive?: boolean;
  splitTabIds?: [string, string | null | undefined];
  onClose: () => void;
  onSelectTab?: (tabId: string) => void;
  onTogglePin: (tabId: string) => void;
  onOpenAsSplit: (tabId: string) => void;
  onSwapSplitPanes?: () => void;
  onDuplicate: (tabId: string) => void;
  onCopyLink: (tabId: string) => void;
  onRename: (tabId: string) => void;
  onChangeIcon: (tabId: string) => void;
  onToggleMute?: (tabId: string) => void;
  onAddToBookmarks?: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCloseOtherTabs?: (tabId: string) => void;
  onCloseTabsBelow?: (tabId: string) => void;
}

export const TabContextMenu: React.FC<TabContextMenuProps> = ({
  state,
  isSplitActive = false,
  splitTabIds,
  onClose,
  onSelectTab,
  onTogglePin,
  onOpenAsSplit,
  onSwapSplitPanes,
  onDuplicate,
  onCopyLink,
  onRename,
  onChangeIcon,
  onToggleMute,
  onAddToBookmarks,
  onCloseTab,
  onCloseOtherTabs,
  onCloseTabsBelow
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  const syncRect = () => {
    const el = menuRef.current;
    if (!el) return;
    const rawW = el.offsetWidth || 208;
    const rawH = el.offsetHeight || 280;
    const clampedX = Math.max(8, Math.min(state.x, window.innerWidth - rawW - 8));
    const clampedY = Math.max(8, Math.min(state.y, window.innerHeight - rawH - 8));
    el.style.left = `${clampedX}px`;
    el.style.top = `${clampedY}px`;
    const r = el.getBoundingClientRect();
    window.markAPI?.setOverlayOpen?.('tab-context-menu', true, {
      x: Math.max(0, r.left),
      y: Math.max(0, r.top),
      width: r.width,
      height: r.height,
      radius: 12
    });
  };

  useLayoutEffect(() => {
    if (!state.isOpen) {
      window.markAPI?.setOverlayOpen?.('tab-context-menu', false);
      return;
    }
    syncRect();
    const ro = new ResizeObserver(syncRect);
    if (menuRef.current) ro.observe(menuRef.current);
    return () => {
      ro.disconnect();
      window.markAPI?.setOverlayOpen?.('tab-context-menu', false);
    };
  }, [state.isOpen, state.x, state.y, state.tabId]);

  useEffect(() => {
    if (!state.isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const unsubGlobal = window.markAPI?.onGlobalPointerDown?.(onClose);
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      unsubGlobal?.();
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [state.isOpen, onClose]);

  if (!state.isOpen) return null;

  // Initial fallback bounds; exact clamping runs synchronously inside useLayoutEffect
  const menuX = Math.max(8, Math.min(state.x, window.innerWidth - 224));
  const menuY = Math.max(8, Math.min(state.y, window.innerHeight - 330));
  const isTabAlreadyInSplit = isSplitActive && !!splitTabIds && (splitTabIds[0] === state.tabId || splitTabIds[1] === state.tabId);
  const isDormantPinned = state.isPinned && !state.hasBeenOpened;

  return (
    <div
      ref={menuRef}
      style={{ left: `${menuX}px`, top: `${menuY}px` }}
      className="fixed z-50 w-52 bg-[#1a181a] border border-white/[0.10] rounded-xl shadow-2xl p-1.5 text-xs text-stone-200 select-none space-y-0.5"
    >
      {/* 0. Dormant Pinned Tab: Quick Open */}
      {isDormantPinned && onSelectTab && (
        <button
          onClick={() => {
            onSelectTab(state.tabId);
            onClose();
          }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-white font-medium transition-colors cursor-pointer"
        >
          <ExternalLink className="h-3.5 w-3.5 text-purple-400 shrink-0" />
          <span>Open</span>
        </button>
      )}

      {/* 1. Pin / Unpin */}
      <button
        onClick={() => {
          onTogglePin(state.tabId);
          onClose();
        }}
        className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors cursor-pointer"
      >
        {state.isPinned ? (
          <PinOff className="h-3.5 w-3.5 text-stone-400 shrink-0" />
        ) : (
          <Pin className="h-3.5 w-3.5 text-stone-400 shrink-0" />
        )}
        <span>{state.isPinned ? 'Unpin' : 'Pin'}</span>
      </button>

      {/* 2. Split View action */}
      {isTabAlreadyInSplit && onSwapSplitPanes ? (
        <button
          onClick={() => {
            onSwapSplitPanes();
            onClose();
          }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-purple-500/15 text-purple-300 hover:text-purple-200 transition-colors cursor-pointer"
        >
          <ArrowLeftRight className="h-3.5 w-3.5 text-purple-400 shrink-0" />
          <span>Swap split panes</span>
        </button>
      ) : (
        <button
          onClick={() => {
            onOpenAsSplit(state.tabId);
            onClose();
          }}
          className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors cursor-pointer"
        >
          <Columns className="h-3.5 w-3.5 text-purple-400 shrink-0" />
          <span>Open as split</span>
        </button>
      )}

      {/* 3. Duplicate / Open copy in new tab */}
      <button
        onClick={() => {
          onDuplicate(state.tabId);
          onClose();
        }}
        className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors cursor-pointer"
      >
        <Copy className="h-3.5 w-3.5 text-stone-400 shrink-0" />
        <span>{state.isPinned ? 'Open copy in tab' : 'Duplicate'}</span>
      </button>

      <div className="h-[1px] bg-white/[0.06] my-1 mx-1" />

      {/* 4. Bookmark & Copy link (when URL exists) */}
      {state.hasUrl !== false && (
        <>
          <button
            onClick={() => {
              onAddToBookmarks?.(state.tabId);
              onClose();
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] transition-colors cursor-pointer ${
              state.isBookmarked ? 'text-rose-300 hover:text-rose-200' : 'text-stone-300 hover:text-white'
            }`}
          >
            {state.isBookmarked ? (
              <BookmarkMinus className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            ) : (
              <BookmarkPlus className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            )}
            <span>{state.isBookmarked ? 'Remove from bookmarks' : 'Add to bookmarks...'}</span>
          </button>

          <button
            onClick={() => {
              onCopyLink(state.tabId);
              onClose();
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors cursor-pointer"
          >
            <Link className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>Copy link</span>
          </button>
        </>
      )}

      {/* 5. Rename */}
      <button
        onClick={() => {
          onRename(state.tabId);
          onClose();
        }}
        className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors cursor-pointer"
      >
        <Edit2 className="h-3.5 w-3.5 text-stone-400 shrink-0" />
        <span>Rename...</span>
      </button>

      {/* 6. Change icon */}
      <button
        onClick={() => {
          onChangeIcon(state.tabId);
          onClose();
        }}
        className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors cursor-pointer"
      >
        <Smile className="h-3.5 w-3.5 text-stone-400 shrink-0" />
        <span>Change icon...</span>
      </button>

      {/* 7. Mute Site */}
      <button
        onClick={() => {
          onToggleMute?.(state.tabId);
          onClose();
        }}
        className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors cursor-pointer"
      >
        {state.isMuted ? (
          <Volume2 className="h-3.5 w-3.5 text-stone-400 shrink-0" />
        ) : (
          <VolumeX className="h-3.5 w-3.5 text-stone-400 shrink-0" />
        )}
        <span>{state.isMuted ? 'Unmute Site' : 'Mute Site'}</span>
      </button>

      {/* 8. Close actions (only show Close for open tabs or unpinned tabs) */}
      {(!state.isPinned || state.hasBeenOpened) && (
        <>
          <div className="h-[1px] bg-white/[0.06] my-1 mx-1" />
          <button
            onClick={() => {
              onCloseTab(state.tabId);
              onClose();
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-red-500/15 text-stone-300 hover:text-red-300 transition-colors cursor-pointer"
            title={state.isPinned ? 'Closes running tab session while keeping pinned icon' : 'Close tab'}
          >
            <X className="h-3.5 w-3.5 text-red-400 shrink-0" />
            <span>{state.isPinned ? 'Close tab' : 'Close'}</span>
          </button>
        </>
      )}

      {/* 9. Unpinned only: Close other tabs & Close tabs below */}
      {!state.isPinned && (
        <>
          <button
            onClick={() => {
              onCloseOtherTabs?.(state.tabId);
              onClose();
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-400 hover:text-stone-200 transition-colors cursor-pointer"
          >
            <XCircle className="h-3.5 w-3.5 text-stone-500 shrink-0" />
            <span>Close other tabs</span>
          </button>
          <button
            onClick={() => {
              onCloseTabsBelow?.(state.tabId);
              onClose();
            }}
            className="w-full px-2.5 py-1.5 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.08] text-stone-400 hover:text-stone-200 transition-colors cursor-pointer"
          >
            <XCircle className="h-3.5 w-3.5 text-stone-500 shrink-0" />
            <span>Close tabs below</span>
          </button>
        </>
      )}
    </div>
  );
};
