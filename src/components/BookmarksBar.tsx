import React, { useState, useEffect } from 'react';
import { BookmarkItem, getBookmarks, removeBookmark } from '../services/bookmarkService';
import { Globe, X, Plus, Star } from 'lucide-react';

interface BookmarksBarProps {
  isVisible: boolean;
  onNavigate: (url: string) => void;
  onClose: () => void;
}

export const BookmarksBar: React.FC<BookmarksBarProps> = ({ isVisible, onNavigate, onClose }) => {
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);

  useEffect(() => {
    setBookmarks(getBookmarks());
    const handleStorage = () => setBookmarks(getBookmarks());
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <div className="h-7 w-full bg-inherit border-b border-white/[0.04] px-2 flex items-center justify-between text-xs text-stone-300 select-none z-30 app-no-drag">
      <div className="flex items-center space-x-1 overflow-x-auto no-scrollbar flex-1 pr-2">
        <Star className="h-3 w-3 text-amber-400 mr-1 flex-shrink-0" />
        {bookmarks.map((bm) => (
          <div
            key={bm.id}
            className="group flex items-center space-x-1.5 px-2 py-0.5 rounded hover:bg-white/[0.06] cursor-pointer text-[11px] text-stone-300 hover:text-white transition-colors flex-shrink-0"
            onClick={() => onNavigate(bm.url)}
          >
            {bm.favicon ? (
              <img src={bm.favicon} alt="" className="h-3 w-3 rounded-sm object-contain" />
            ) : (
              <Globe className="h-3 w-3 text-stone-500" />
            )}
            <span className="truncate max-w-[120px]">{bm.title}</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                removeBookmark(bm.id);
                setBookmarks(getBookmarks());
                window.dispatchEvent(new Event('storage'));
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 text-stone-500 hover:text-stone-300 rounded"
              title="Remove Bookmark"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </div>
        ))}
      </div>

      <button
        onClick={onClose}
        className="p-1 rounded hover:bg-white/[0.08] text-stone-500 hover:text-stone-300 transition-colors"
        title="Hide Bookmarks Bar"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
};
