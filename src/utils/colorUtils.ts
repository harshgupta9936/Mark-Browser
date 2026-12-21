/**
 * Utility functions for color calculations and theme adaptations
 */

// In-memory cache of domain theme colors for microsecond-instant adaptation
const domainColorCache = new Map<string, string>([
  ['youtube.com', '#0f0f0f'],
  ['www.youtube.com', '#0f0f0f'],
  ['m.youtube.com', '#0f0f0f'],
  ['music.youtube.com', '#030303'],
  ['moviesmod.cc', '#222529'],
  ['moviesmod.vip', '#222529'],
  ['moviesmod.fr', '#222529'],
  ['modlist.in', '#222529'],
  ['wikipedia.org', '#ffffff'],
  ['en.wikipedia.org', '#ffffff'],
  ['google.com', '#ffffff'],
  ['www.google.com', '#ffffff'],
  ['reddit.com', '#0e1113'],
  ['twitter.com', '#000000'],
  ['x.com', '#000000'],
  ['netflix.com', '#141414'],
  ['spotify.com', '#121212']
]);

/**
 * Returns cached or predicted theme color for a URL instantly (0ms) before network load
 */
export function getCachedOrPredictedSiteColor(url?: string): string | null {
  if (!url || url === 'about:blank' || url.startsWith('mark://')) return '#1e1c1d';
  try {
    let hostname = '';
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const u = new URL(url);
      hostname = u.hostname.toLowerCase();
    } else {
      hostname = url.split('/')[0].split(':')[0].toLowerCase();
    }

    if (domainColorCache.has(hostname)) {
      return domainColorCache.get(hostname)!;
    }

    for (const [domain, color] of domainColorCache.entries()) {
      if (hostname.endsWith(domain)) {
        return color;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Saves a live detected theme color for a host/URL to memory cache
 */
export function saveSiteColorToCache(urlOrHost: string, color: string) {
  if (!urlOrHost || !color) return;
  try {
    let host = urlOrHost.toLowerCase().trim();
    if (host.startsWith('http://') || host.startsWith('https://')) {
      host = new URL(host).hostname.toLowerCase();
    }
    domainColorCache.set(host, color);
    const root = host.replace(/^www\./, '');
    domainColorCache.set(root, color);
  } catch {}
}

/**
 * Determines if a given CSS color (hex, rgb, rgba, or named) is perceived as light.
 * Uses the standard HSP (Hue-Saturation-Perception) model.
 */
export function isColorLight(color?: string | null): boolean {
  if (!color) return false;
  const trimmed = color.trim().toLowerCase();

  let r = 0;
  let g = 0;
  let b = 0;

  if (trimmed === 'white') return true;
  if (trimmed === 'black' || trimmed === 'transparent') return false;

  if (trimmed.startsWith('#')) {
    const hex = trimmed.replace('#', '');
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else if (hex.length >= 6) {
      r = parseInt(hex.substring(0, 2), 16);
      g = parseInt(hex.substring(2, 4), 16);
      b = parseInt(hex.substring(4, 6), 16);
    }
  } else if (trimmed.startsWith('rgb')) {
    const parts = trimmed.match(/\d+/g);
    if (parts && parts.length >= 3) {
      r = parseInt(parts[0], 10);
      g = parseInt(parts[1], 10);
      b = parseInt(parts[2], 10);
    }
  } else {
    return false;
  }

  // HSP equation: sqrt(0.299*R^2 + 0.587*G^2 + 0.114*B^2)
  const hsp = Math.sqrt(0.299 * (r * r) + 0.587 * (g * g) + 0.114 * (b * b));
  return hsp > 155;
}
