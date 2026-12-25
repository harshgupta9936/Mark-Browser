export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  folder?: string;
  createdAt: number;
}

const STORAGE_KEY = 'mark_browser_bookmarks';
export const BOOKMARKS_UPDATED_EVENT = 'mark:bookmarks-updated';

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  { id: 'bm-1', title: 'YouTube', url: 'https://www.youtube.com', createdAt: Date.now() },
  { id: 'bm-2', title: 'GitHub', url: 'https://github.com', createdAt: Date.now() },
  { id: 'bm-3', title: 'Reddit', url: 'https://www.reddit.com', createdAt: Date.now() },
  { id: 'bm-4', title: 'Wikipedia', url: 'https://www.wikipedia.org', createdAt: Date.now() }
];

export function normalizeBookmarkUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function emitBookmarksUpdated() {
  try {
    window.dispatchEvent(new Event(BOOKMARKS_UPDATED_EVENT));
    window.dispatchEvent(new Event('storage'));
  } catch {}
}

export const getBookmarks = (): BookmarkItem[] => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : DEFAULT_BOOKMARKS;
  } catch {
    return DEFAULT_BOOKMARKS;
  }
};

export const saveBookmarks = (items: BookmarkItem[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    emitBookmarksUpdated();
  } catch (e) {
    console.error('Failed to save bookmarks:', e);
  }
};

export const addBookmark = (item: Omit<BookmarkItem, 'id' | 'createdAt'>): BookmarkItem => {
  const current = getBookmarks();
  const targetNorm = normalizeBookmarkUrl(item.url);
  const existing = current.find((b) => normalizeBookmarkUrl(b.url) === targetNorm);
  if (existing) return existing;

  const newItem: BookmarkItem = {
    ...item,
    url: item.url.trim().startsWith('http') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(item.url.trim())
      ? item.url.trim()
      : `https://${item.url.trim()}`,
    id: `bm-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    createdAt: Date.now()
  };
  const updated = [newItem, ...current];
  saveBookmarks(updated);
  return newItem;
};

export const updateBookmark = (id: string, patch: Partial<Pick<BookmarkItem, 'title' | 'url' | 'folder'>>): void => {
  const current = getBookmarks();
  const updated = current.map((b) => {
    if (b.id !== id) return b;
    const nextUrl = patch.url !== undefined ? normalizeBookmarkUrl(patch.url) || b.url : b.url;
    const nextTitle = patch.title !== undefined ? patch.title.trim() || nextUrl : b.title;
    return { ...b, ...patch, title: nextTitle, url: nextUrl };
  });
  saveBookmarks(updated);
};

export const removeBookmark = (urlOrId: string): void => {
  const current = getBookmarks();
  const targetNorm = normalizeBookmarkUrl(urlOrId);
  const updated = current.filter(
    (b) => b.id !== urlOrId && b.url !== urlOrId && normalizeBookmarkUrl(b.url) !== targetNorm
  );
  saveBookmarks(updated);
};

export const clearAllBookmarks = (): void => {
  saveBookmarks([]);
};

export const isBookmarked = (url: string): boolean => {
  if (!url || url === 'about:blank' || url.startsWith('mark://')) return false;
  const targetNorm = normalizeBookmarkUrl(url);
  const current = getBookmarks();
  return current.some((b) => b.url === url || normalizeBookmarkUrl(b.url) === targetNorm);
};
