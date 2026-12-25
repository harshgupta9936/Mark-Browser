import * as pdfjsLib from 'pdfjs-dist';

export interface CachedPdfText {
  url: string;
  text: string;
  pageCount: number;
  title?: string;
  updatedAt: number;
}

const pdfCacheByTabId = new Map<string, CachedPdfText>();
const pdfCacheByUrl = new Map<string, CachedPdfText>();

function cleanUrlKey(url?: string): string {
  return (url || '').split('#')[0].trim();
}

export function isLikelyUuidOrNoiseTitle(title?: string): boolean {
  if (!title) return true;
  const t = title.trim();
  if (!t) return true;
  if (/^(pdf studio|pdf studio document|loading\.\.\.|new tab|untitled)$/i.test(t)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.pdf)?$/i.test(t)) return true;
  if (/^[0-9a-f-]{20,}$/i.test(t)) return true;
  if (/^blob:/i.test(t)) return true;
  return false;
}

export function isPdfStudioTab(tab: { url?: string; title?: string }): boolean {
  const url = (tab.url || '').toLowerCase();
  const title = (tab.title || '').toLowerCase();
  return (
    url === 'mark://pdf' ||
    url.includes('.pdf') ||
    url.includes('application/pdf') ||
    title.includes('.pdf')
  );
}

export function isPdfUrlOrTab(tab: { url?: string; title?: string }): boolean {
  const url = (tab.url || '').toLowerCase();
  return isPdfStudioTab(tab) || url.startsWith('blob:');
}

export function setCachedPdfText(tabId: string | undefined, entry: CachedPdfText): void {
  const key = cleanUrlKey(entry.url);
  if (tabId) {
    pdfCacheByTabId.set(tabId, { ...entry, url: key });
  }
  if (key) {
    pdfCacheByUrl.set(key, { ...entry, url: key });
  }
}

export function getCachedPdfText(tabId?: string, url?: string): CachedPdfText | null {
  const key = cleanUrlKey(url);
  if (tabId) {
    const byTab = pdfCacheByTabId.get(tabId);
    if (byTab && (!key || byTab.url === key)) {
      return byTab;
    }
  }
  if (key) {
    const byUrl = pdfCacheByUrl.get(key);
    if (byUrl) return byUrl;
  }
  return null;
}

export function clearCachedPdfText(tabId: string): void {
  pdfCacheByTabId.delete(tabId);
}

export async function extractFullPdfText(doc: any): Promise<{
  text: string;
  pageCount: number;
  title?: string;
}> {
  const pageCount: number = Number(doc?.numPages) || 0;
  const parts: string[] = [];

  for (let p = 1; p <= pageCount; p++) {
    try {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of tc.items as any[]) {
        const str = typeof item?.str === 'string' ? item.str : '';
        if (!str) {
          if (item?.hasEOL && currentLine.trim()) {
            lines.push(currentLine.trim());
            currentLine = '';
          }
          continue;
        }
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = str;
        } else {
          currentLine += (currentLine && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
        }
        if (item.hasEOL) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = '';
          lastY = null;
        } else {
          lastY = y;
        }
      }
      if (currentLine.trim()) lines.push(currentLine.trim());

      const pageText = lines.join('\n').trim();
      if (pageText) {
        parts.push(`--- Page ${p} of ${pageCount} ---\n${pageText}`);
      }
    } catch {
      // Skip unreadable page without failing the whole document
    }
  }

  let title: string | undefined;
  try {
    const meta = await doc.getMetadata();
    const rawMetaTitle = meta?.info?.Title;
    if (typeof rawMetaTitle === 'string' && rawMetaTitle.trim() && !isLikelyUuidOrNoiseTitle(rawMetaTitle)) {
      title = rawMetaTitle.trim().slice(0, 120);
    }
  } catch {}

  if (!title && parts.length > 0) {
    const firstLines = parts[0]
      .split('\n')
      .slice(1)
      .map((l) => l.trim())
      .filter((l) => l.length >= 6 && l.length <= 120 && !/^page\s+\d+/i.test(l));
    if (firstLines.length > 0) {
      title = firstLines[0];
    }
  }

  return {
    text: parts.join('\n\n'),
    pageCount,
    title,
  };
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function extractPdfTextFromUrl(url: string, tabId?: string): Promise<CachedPdfText | null> {
  const cached = getCachedPdfText(tabId, url);
  if (cached && cached.text.trim().length > 0) {
    return cached;
  }

  const cleanUrl = cleanUrlKey(url);
  if (!cleanUrl || cleanUrl === 'mark://pdf') return null;

  try {
    const docParams = {
      cMapUrl: './cmaps/',
      cMapPacked: true,
      standardFontDataUrl: './standard_fonts/',
    };

    let loadingTask: any;
    const isLocalPath = cleanUrl.startsWith('file:') || /^[a-zA-Z]:[/\\]/.test(cleanUrl);
    const isRemoteHttp = cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://');
    const api = window.markAPI || window.electronAPI;
    if (isLocalPath && api?.readLocalFile) {
      const result = await api.readLocalFile(cleanUrl);
      if (result.success && result.data) {
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(result.data), ...docParams });
      } else {
        loadingTask = pdfjsLib.getDocument({ url: cleanUrl, ...docParams });
      }
    } else if (isRemoteHttp && api?.fetchRemotePdf) {
      const res = await api.fetchRemotePdf(cleanUrl);
      if (res.ok && res.base64Data) {
        loadingTask = pdfjsLib.getDocument({ data: base64ToUint8Array(res.base64Data), ...docParams });
      } else {
        loadingTask = pdfjsLib.getDocument({ url: cleanUrl, ...docParams });
      }
    } else {
      loadingTask = pdfjsLib.getDocument({ url: cleanUrl, ...docParams });
    }

    const doc = await loadingTask.promise;
    const extracted = await extractFullPdfText(doc);
    const entry: CachedPdfText = {
      url: cleanUrl,
      text: extracted.text,
      pageCount: extracted.pageCount,
      title: extracted.title,
      updatedAt: Date.now(),
    };
    setCachedPdfText(tabId, entry);
    return entry;
  } catch (err) {
    console.warn('[Mark PDF Extractor] Could not extract PDF text:', err);
    return null;
  }
}
