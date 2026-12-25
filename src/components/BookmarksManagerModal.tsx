import React, { useState, useEffect } from 'react';
import {
  Star,
  X,
  Search,
  Plus,
  Pencil,
  Trash2,
  Check,
  Globe,
  ExternalLink,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import {
  BookmarkItem,
  BOOKMARKS_UPDATED_EVENT,
  addBookmark,
  clearAllBookmarks,
  getBookmarks,
  normalizeBookmarkUrl,
  removeBookmark,
  saveBookmarks,
  updateBookmark,
} from '../services/bookmarkService';

interface BookmarksManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (url: string) => void;
  onOpenInNewTab?: (url: string) => void;
  isBookmarksBarVisible: boolean;
  onToggleBookmarksBar: () => void;
}

export const BookmarksManagerModal: React.FC<BookmarksManagerModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenInNewTab,
  isBookmarksBarVisible,
  onToggleBookmarksBar,
}) => {
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [query, setQuery] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const sync = () => setBookmarks(getBookmarks());
    sync();
    setConfirmClear(false);
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(BOOKMARKS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filtered = query.trim()
    ? bookmarks.filter(
        (b) =>
          b.title.toLowerCase().includes(query.toLowerCase()) ||
          b.url.toLowerCase().includes(query.toLowerCase())
      )
    : bookmarks;

  const handleAdd = () => {
    const normalized = normalizeBookmarkUrl(newUrl);
    if (!normalized) return;
    let title = newTitle.trim();
    if (!title) {
      try {
        title = new URL(normalized).hostname.replace(/^www\./, '');
      } catch {
        title = normalized;
      }
    }
    addBookmark({ title, url: normalized });
    setNewTitle('');
    setNewUrl('');
  };

  const handleSaveEdit = () => {
    if (!editingId) return;
    if (!editUrl.trim()) return;
    updateBookmark(editingId, { title: editTitle, url: editUrl });
    setEditingId(null);
  };

  const handleMove = (id: string, dir: -1 | 1) => {
    const idx = bookmarks.findIndex((b) => b.id === id);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= bookmarks.length) return;
    const next = bookmarks.slice();
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    saveBookmarks(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 mark-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#161419] border border-white/[0.1] rounded-2xl shadow-2xl flex flex-col max-h-[82vh] overflow-hidden mark-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Star className="h-4 w-4 text-amber-400 fill-amber-400/30" />
            <h2 className="text-sm font-semibold text-white">Manage Bookmarks</h2>
            <span className="text-[11px] font-mono text-stone-400">({bookmarks.length})</span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onToggleBookmarksBar}
              className={`px-2.5 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                isBookmarksBarVisible
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.04] border-white/[0.08] text-stone-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {isBookmarksBarVisible ? 'Hide Bookmarks Bar' : 'Show Bookmarks Bar'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search + Add Bar */}
        <div className="p-4 border-b border-white/[0.06] space-y-2.5 bg-black/20">
          <div className="relative flex items-center">
            <Search className="h-3.5 w-3.5 text-stone-500 absolute left-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bookmarks by name or URL..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder-stone-500 focus:outline-none focus:border-purple-500/50"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="Title (optional)"
              className="sm:w-40 px-3 py-1.5 rounded-xl bg-[#0d0c11] border border-white/[0.08] text-xs text-white placeholder-stone-500 focus:outline-none focus:border-purple-500/50"
            />
            <input
              type="text"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="Add URL (e.g. github.com)"
              className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-[#0d0c11] border border-white/[0.08] text-xs text-white font-mono placeholder-stone-500 focus:outline-none focus:border-purple-500/50"
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={!newUrl.trim()}
              className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center space-x-1 cursor-pointer shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Bookmarks List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-500">
              {query.trim() ? 'No bookmarks match your search.' : 'No bookmarks saved yet.'}
            </div>
          ) : (
            filtered.map((bm) => {
              const globalIdx = bookmarks.findIndex((b) => b.id === bm.id);
              const isEditing = editingId === bm.id;
              return (
                <div
                  key={bm.id}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.025] hover:bg-white/[0.05] border border-white/[0.06] transition-colors"
                >
                  {isEditing ? (
                    <>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit();
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="w-36 px-2.5 py-1 rounded-lg bg-black/50 border border-white/[0.12] text-xs text-white focus:outline-none focus:border-purple-500/60"
                      />
                      <input
                        type="text"
                        value={editUrl}
                        onChange={(e) => setEditUrl(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit();
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-black/50 border border-white/[0.12] text-xs text-white font-mono focus:outline-none focus:border-purple-500/60"
                      />
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                        title="Save"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg bg-white/[0.06] text-stone-400 hover:text-white cursor-pointer"
                        title="Cancel"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      {bm.favicon ? (
                        <img src={bm.favicon} alt="" className="w-4 h-4 rounded-sm shrink-0 object-contain" />
                      ) : (
                        <Globe className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate(bm.url);
                          onClose();
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                        title={bm.url}
                      >
                        <div className="text-xs font-medium text-stone-100 hover:text-white truncate">{bm.title}</div>
                        <div className="text-[10.5px] text-stone-500 font-mono truncate">{bm.url}</div>
                      </button>
                      <div className="flex items-center space-x-0.5 shrink-0">
                        {!query.trim() && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleMove(bm.id, -1)}
                              disabled={globalIdx <= 0}
                              className="p-1 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white disabled:opacity-25 cursor-pointer"
                              title="Move up"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMove(bm.id, 1)}
                              disabled={globalIdx >= bookmarks.length - 1}
                              className="p-1 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white disabled:opacity-25 cursor-pointer"
                              title="Move down"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {onOpenInNewTab && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenInNewTab(bm.url);
                              onClose();
                            }}
                            className="p-1 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-indigo-300 cursor-pointer"
                            title="Open in new tab"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(bm.id);
                            setEditTitle(bm.title);
                            setEditUrl(bm.url);
                          }}
                          className="p-1 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-purple-300 cursor-pointer"
                          title="Edit bookmark"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBookmark(bm.id)}
                          className="p-1 rounded-lg hover:bg-rose-500/15 text-stone-400 hover:text-rose-400 cursor-pointer"
                          title="Remove bookmark"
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

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/[0.08] flex items-center justify-between text-xs bg-black/20">
          {bookmarks.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center space-x-2">
                <span className="text-rose-300 text-[11px]">Remove all {bookmarks.length} bookmarks?</span>
                <button
                  type="button"
                  onClick={() => {
                    clearAllBookmarks();
                    setConfirmClear(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-medium cursor-pointer"
                >
                  Yes, clear all
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1 rounded-lg bg-white/[0.06] text-stone-300 text-[11px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-stone-400 hover:text-rose-400 text-[11px] cursor-pointer"
              >
                Clear all bookmarks
              </button>
            )
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-stone-200 font-medium cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
