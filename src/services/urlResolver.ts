const COMMON_SHORTCUTS: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  yt: 'https://www.youtube.com',
  google: 'https://www.google.com',
  github: 'https://github.com',
  gh: 'https://github.com',
  reddit: 'https://www.reddit.com',
  twitter: 'https://x.com',
  x: 'https://x.com',
  gmail: 'https://mail.google.com',
  'g mail': 'https://mail.google.com',
  mail: 'https://mail.google.com',
  'google mail': 'https://mail.google.com',
  drive: 'https://drive.google.com',
  'google drive': 'https://drive.google.com',
  maps: 'https://maps.google.com',
  'google maps': 'https://maps.google.com',
  docs: 'https://docs.google.com',
  'google docs': 'https://docs.google.com',
  chatgpt: 'https://chatgpt.com',
  claude: 'https://claude.ai',
  netflix: 'https://www.netflix.com',
  amazon: 'https://www.amazon.com',
  instagram: 'https://www.instagram.com',
  ig: 'https://www.instagram.com',
  wikipedia: 'https://www.wikipedia.org',
  wiki: 'https://www.wikipedia.org',
  twitch: 'https://www.twitch.tv',
  spotify: 'https://open.spotify.com',
  linkedin: 'https://www.linkedin.com',
  facebook: 'https://www.facebook.com',
  fb: 'https://www.facebook.com',
  discord: 'https://discord.com',
  hackernews: 'https://news.ycombinator.com',
  hn: 'https://news.ycombinator.com'
};

export function resolveNavigationUrl(input: string, searchEngine = 'google'): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();

  // 1. Direct match with common sites
  if (COMMON_SHORTCUTS[lower]) {
    return COMMON_SHORTCUTS[lower];
  }

  // 2. File and internal schemes
  if (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('mark://') ||
    trimmed.startsWith('about:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('chrome://')
  ) {
    return trimmed;
  }

  // 3. Windows local drive paths (e.g. C:\Users\... or C:/Users/...)
  if (/^[a-zA-Z]:[\\/]/.test(trimmed)) {
    const normalized = trimmed.replace(/\\/g, '/');
    return `file:///${normalized}`;
  }

  // 4. Already has web protocol
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  // 5. Localhost (with optional port or path)
  if (
    lower === 'localhost' ||
    lower.startsWith('localhost:') ||
    lower.startsWith('localhost/')
  ) {
    return `http://${trimmed}`;
  }

  // 6. IPv4 address (with optional port or path) -> default HTTP
  const ipv4Regex = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/;
  if (ipv4Regex.test(trimmed) && !trimmed.includes(' ')) {
    return `http://${trimmed}`;
  }

  // 7. Typical domain pattern (with optional port or path, e.g. site.com, example.com:8443/app)
  const domainRegex = /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d+)?(\/.*)?$/;
  if (domainRegex.test(trimmed) && !trimmed.includes(' ')) {
    return `https://${trimmed}`;
  }

  // 8. Standard search engine query
  if (searchEngine === 'duckduckgo') {
    return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
  } else if (searchEngine === 'bing') {
    return `https://www.bing.com/search?q=${encodeURIComponent(trimmed)}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}
