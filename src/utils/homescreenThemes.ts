export interface HomescreenThemePreset {
  id: string;
  name: string;
  bg: string;
  card: string;
  accent: string;
  accentSecondary: string;
  text: string;
  muted: string;
}

export const HOMESCREEN_THEMES: HomescreenThemePreset[] = [
  {
    id: 'stock',
    name: 'Stock (Original)',
    bg: '#1e1c1d',
    card: '#272425',
    accent: '#343030',
    accentSecondary: '#443e3e',
    text: '#e7e5e4',
    muted: '#78716c'
  },
  {
    id: 'obsidian',
    name: 'Midnight Obsidian',
    bg: '#1e1c1d',
    card: '#272425',
    accent: '#a855f7',
    accentSecondary: '#6366f1',
    text: '#f5f5f4',
    muted: '#a8a29e'
  },
  {
    id: 'aurora',
    name: 'Aurora Violet',
    bg: '#120f20',
    card: '#1b1730',
    accent: '#c084fc',
    accentSecondary: '#38bdf8',
    text: '#f5f3ff',
    muted: '#a5b4fc'
  },
  {
    id: 'ocean',
    name: 'Deep Ocean',
    bg: '#0b1524',
    card: '#132238',
    accent: '#38bdf8',
    accentSecondary: '#2dd4bf',
    text: '#f0f9ff',
    muted: '#94a3b8'
  },
  {
    id: 'emerald',
    name: 'Emerald Forest',
    bg: '#0b1914',
    card: '#12271f',
    accent: '#10b981',
    accentSecondary: '#34d399',
    text: '#ecfdf5',
    muted: '#86efac'
  },
  {
    id: 'crimson',
    name: 'Crimson Ember',
    bg: '#1c1013',
    card: '#29171c',
    accent: '#f43f5e',
    accentSecondary: '#fb923c',
    text: '#fff1f2',
    muted: '#fda4af'
  },
  {
    id: 'solar',
    name: 'Solar Amber',
    bg: '#1b160d',
    card: '#271f13',
    accent: '#f59e0b',
    accentSecondary: '#fde047',
    text: '#fffbeb',
    muted: '#fcd34d'
  },
  {
    id: 'nordic',
    name: 'Nordic Slate',
    bg: '#121822',
    card: '#1b2433',
    accent: '#818cf8',
    accentSecondary: '#60a5fa',
    text: '#f8fafc',
    muted: '#94a3b8'
  },
  {
    id: 'cyber',
    name: 'Cyber Neon',
    bg: '#120a24',
    card: '#1d1138',
    accent: '#e879f9',
    accentSecondary: '#22d3ee',
    text: '#fdf4ff',
    muted: '#c4b5fd'
  },
  {
    id: 'espresso',
    name: 'Warm Espresso',
    bg: '#1b1410',
    card: '#281d17',
    accent: '#d97706',
    accentSecondary: '#fbbf24',
    text: '#fef3c7',
    muted: '#d6d3d1'
  },
  {
    id: 'oled',
    name: 'True OLED Pitch',
    bg: '#000000',
    card: '#121215',
    accent: '#a78bfa',
    accentSecondary: '#e4e4e7',
    text: '#fafafa',
    muted: '#a1a1aa'
  }
];

export interface HomescreenPrefs {
  themeId: string;
  customBg: string;
  customAccent: string;
  bgStyle: 'glow' | 'mesh' | 'grid' | 'solid';
  showClock: boolean;
  greetingText: string;
  showQuickLinks: boolean;
  cardSurface: 'solid' | 'glass';
}

export const DEFAULT_HOMESCREEN_PREFS: HomescreenPrefs = {
  themeId: 'stock',
  customBg: '#1e1c1d',
  customAccent: '#a855f7',
  bgStyle: 'solid',
  showClock: false,
  greetingText: '',
  showQuickLinks: false,
  cardSurface: 'solid'
};

export function loadHomescreenPrefs(): HomescreenPrefs {
  try {
    const raw = localStorage.getItem('mark_homescreen_prefs');
    if (raw) {
      return { ...DEFAULT_HOMESCREEN_PREFS, ...JSON.parse(raw) };
    }
  } catch {}
  return DEFAULT_HOMESCREEN_PREFS;
}

export function saveHomescreenPrefs(prefs: HomescreenPrefs) {
  try {
    localStorage.setItem('mark_homescreen_prefs', JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent('mark-homescreen-prefs-updated', { detail: prefs }));
  } catch {}
}

export function resolveHomescreenColors(prefs: HomescreenPrefs): HomescreenThemePreset {
  if (prefs.themeId === 'custom') {
    return {
      id: 'custom',
      name: 'Custom Theme',
      bg: prefs.customBg || '#1e1c1d',
      card: 'rgba(255,255,255,0.06)',
      accent: prefs.customAccent || '#a855f7',
      accentSecondary: prefs.customAccent || '#6366f1',
      text: '#f5f5f4',
      muted: '#a8a29e'
    };
  }
  return HOMESCREEN_THEMES.find((t) => t.id === prefs.themeId) || HOMESCREEN_THEMES[0];
}
