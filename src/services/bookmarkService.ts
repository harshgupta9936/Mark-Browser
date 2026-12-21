export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  folder?: string;
  createdAt: number;
}

const STORAGE_KEY = 'mark_browser_bookmarks';

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  { id: 'bm-1', title: 'YouTube', url: 'https://www.youtube.com', createdAt: Date.now() },
  { id: 'bm-2', title: 'GitHub', url: 'https://github.com', createdAt: Date.now() },
  { id: 'bm-3', title: 'Reddit', url: 'https://www.reddit.com', createdAt: Date.now() },
  { id: 'bm-4', title: 'Wikipedia', url: 'https://www.wikipedia.org', createdAt: Date.now() }
];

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
  } catch (e) {
    console.error('Failed to save bookmarks:', e);
  }
};

export const addBookmark = (item: Omit<BookmarkItem, 'id' | 'createdAt'>): BookmarkItem => {
  const current = getBookmarks();
  const existing = current.find((b) => b.url === item.url);
  if (existing) return existing;

  const newItem: BookmarkItem = {
    ...item,
    id: `bm-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    createdAt: Date.now()
  };
  const updated = [newItem, ...current];
  saveBookmarks(updated);
  return newItem;
};

export const removeBookmark = (urlOrId: string): void => {
  const current = getBookmarks();
  const updated = current.filter((b) => b.id !== urlOrId && b.url !== urlOrId);
  saveBookmarks(updated);
};

export const isBookmarked = (url: string): boolean => {
  if (!url || url === 'about:blank') return false;
  const current = getBookmarks();
  return current.some((b) => b.url === url);
};
