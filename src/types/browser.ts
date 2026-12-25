export interface Tab {
  id: string;
  url: string;
  title: string;
  favicon?: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isPinned?: boolean;
  openerTabId?: string;
  hasBeenOpened?: boolean;
  isMuted?: boolean;
  isAtHomePage?: boolean;
  zoom?: number;
  customTitle?: string;
  customIcon?: string;
  extractedText?: string;
  summary?: string;
  themeColor?: string;
  isSleeping?: boolean;
  lastActive: number;
}

export interface BrowserPrefs {
  passwordAutosave: boolean;
  generalAutofill: boolean;
  autoDarkMode: boolean;
  tabSleepingEnabled: boolean;
  updateRepo: string;
}

export interface UpdateCheckResult {
  status: 'up_to_date' | 'update_available' | 'not_configured' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseUrl?: string;
  notes?: string;
  error?: string;
}

export interface AllSitePrefsData {
  zoomByHost: Record<string, number>;
  permissionsByOrigin: Record<string, Record<string, string>>;
}

export interface ChatSource {
  tabId: string;
  title: string;
  url: string;
  excerpt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  sources?: ChatSource[];
  isThinking?: boolean;
}

export type OmnibarMode = 'all' | 'navigate' | 'ai' | 'chat-tabs';

export type AiProviderId =
  | 'demo'
  | 'gemini'
  | 'openai'
  | 'claude'
  | 'grok'
  | 'deepseek'
  | 'groq'
  | 'mistral'
  | 'perplexity'
  | 'openrouter'
  | 'together'
  | 'cohere'
  | 'ollama'
  | 'lmstudio'
  | 'custom';

export interface AiConfig {
  provider: AiProviderId;
  apiKeys: Record<string, string>;
  models: Record<string, string>;
  baseUrls: Record<string, string>;
  maxCharsPerTab: number;
  temperature: number;
  systemPrompt: string;
}

export interface AiChatRequestPayload {
  provider: string;
  kind?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  systemPrompt?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  temperature?: number;
  maxTokens?: number;
}

export interface AiChatResult {
  ok: boolean;
  content?: string;
  error?: string;
  provider?: string;
  model?: string;
  latencyMs?: number;
}

export interface AppSettings {
  aiProvider: AiProviderId;
  geminiApiKey: string;
  openaiApiKey: string;
  claudeApiKey: string;
  ollamaEndpoint: string;
  searchEngine: 'google' | 'duckduckgo' | 'bing';
  theme: 'liquid-glass' | 'oled' | 'minimal';
}

export interface DownloadItemInfo {
  id: string;
  fileName: string;
  receivedBytes: number;
  totalBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted' | 'paused';
  isPaused: boolean;
  speed: number;
  savePath: string;
  url: string;
  startTime?: number;
  completedAt?: number;
  fileExists?: boolean;
  canResume?: boolean;
}

export interface ExtensionItem {
  id: string;
  name: string;
  version: string;
  description?: string;
  path?: string;
  enabled: boolean;
  hasPopup?: boolean;
  popupPath?: string;
  hasOptions?: boolean;
  optionsPath?: string;
  newTabOverride?: string;
  permissions?: string[];
  homepageUrl?: string;
  allowInIncognito?: boolean;
  allowFileAccess?: boolean;
  commands?: { name: string; shortcut: string; description: string }[];
}

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  favicon?: string;
  timestamp: number;
}

export interface ClosePromptInfo {
  count: number;
  items: DownloadItemInfo[];
}

export interface ClearBrowsingDataOptions {
  timeRange: '15m' | '1h' | '24h' | '7d' | '4w' | 'all';
  history: boolean;
  cookies: boolean;
  cache: boolean;
  downloads: boolean;
  keepLogins?: boolean;
}

export interface DownloadsData {
  active: DownloadItemInfo[];
  history: DownloadItemInfo[];
}

declare global {
  interface Window {
    ipc?: {
      postMessage: (message: string) => void;
    };
    markAPI?: {
      platform: string;
      isIncognito?: boolean;
      isAppMode?: boolean;
      appUrl?: string;
      appTitle?: string;
      initialUrl?: string;
      webviewPreloadPath?: string;
      minimize: () => void;
      maximize: () => void;
      close: () => void;
      forceClose?: () => void;
      isMaximized: () => Promise<boolean>;
      onShortcut: (callback: (action: string) => void) => () => void;
      onWindowStateChange: (callback: (state: { isMaximized: boolean }) => void) => () => void;
      onClosePromptRequest?: (callback: (info: ClosePromptInfo) => void) => () => void;
      onOpenNewTab: (callback: (url: string) => void) => () => void;
      onNavigateBack?: (callback: () => void) => () => void;
      onNavigateForward?: (callback: () => void) => () => void;
      getShieldsStatus: () => Promise<{ isEnabled: boolean; blockingLevel?: 'aggressive' | 'standard' | 'allow'; totalBlocked: number }>;
      toggleShields: (enable: boolean) => void;
      setShieldsLevel?: (level: 'aggressive' | 'standard' | 'allow') => void;
      onShieldsUpdate: (callback: (stats: {
        totalBlocked: number;
        isEnabled?: boolean;
        blockingLevel?: 'aggressive' | 'standard' | 'allow';
        isYouTubeShieldEnabled?: boolean;
        blockThirdPartyCookies?: boolean;
        blockFingerprinting?: boolean;
        upgradeHttps?: boolean;
        sendDnt?: boolean;
        sendGpc?: boolean;
        excludedSites?: string[];
        lastBlockedUrl?: string;
      }) => void) => () => void;
      getShieldsConfig?: () => Promise<{
        isEnabled: boolean;
        blockingLevel?: 'aggressive' | 'standard' | 'allow';
        isYouTubeShieldEnabled?: boolean;
        blockThirdPartyCookies?: boolean;
        blockFingerprinting?: boolean;
        upgradeHttps?: boolean;
        sendDnt?: boolean;
        sendGpc?: boolean;
        totalBlocked: number;
        excludedSites: string[];
      }>;
      setShieldsConfig?: (config: {
        isEnabled?: boolean;
        blockingLevel?: 'aggressive' | 'standard' | 'allow';
        isYouTubeShieldEnabled?: boolean;
        blockThirdPartyCookies?: boolean;
        blockFingerprinting?: boolean;
        upgradeHttps?: boolean;
        sendDnt?: boolean;
        sendGpc?: boolean;
        excludedSites?: string[];
      }) => Promise<{ success: boolean }>;
      addShieldExclusion?: (site: string) => Promise<{ success: boolean; excludedSites?: string[] }>;
      removeShieldExclusion?: (site: string) => Promise<{ success: boolean; excludedSites?: string[] }>;
      openIncognito?: () => void;
      getExtensions?: () => Promise<ExtensionItem[]>;
      getNewTabOverrideUrl?: () => Promise<string | null>;
      toggleExtension?: (id: string, enable: boolean) => Promise<{ success: boolean; enabled?: boolean; error?: string }>;
      setExtensionOption?: (id: string, option: 'allowInIncognito' | 'allowFileAccess', enable: boolean) => Promise<{ success: boolean; enabled?: boolean; error?: string }>;
      openExtensionPopup?: (id: string) => Promise<{ success: boolean; error?: string }>;
      notifyTabActivated?: (guestWebContentsId: number) => void;
      openExtensionOptions?: (id: string) => Promise<{ success: boolean; error?: string }>;
      showExtensionInFolder?: (id: string) => Promise<{ success: boolean; error?: string }>;
      loadExtension?: (path: string) => Promise<{ success: boolean; name?: string; id?: string; error?: string } & Partial<ExtensionItem>>;
      installExtensionFromStore?: (idOrUrl: string) => Promise<{ success: boolean; name?: string; id?: string; error?: string } & Partial<ExtensionItem>>;
      openExtensionFolderDialog?: () => Promise<string | null>;
      removeExtension?: (id: string) => Promise<{ success: boolean; error?: string }>;
      setExtensionShortcut?: (extId: string, command: string, shortcut: string) => Promise<boolean>;
      onExtensionsUpdate?: (callback: (list: ExtensionItem[]) => void) => () => void;
      openFileDialog?: (filterType?: 'pdf' | 'all') => Promise<string | null>;
      readLocalFile?: (filePath: string) => Promise<{ success: boolean; data?: number[]; error?: string }>;
      getPathForFile?: (file: any) => string;
      copyText?: (text: string) => void;
      findInPage?: (text: string, options?: { forward?: boolean; findNext?: boolean }) => void;
      stopFindInPage?: () => void;
      onFoundInPage?: (callback: (result: { activeMatchOrdinal: number; numberOfMatches: number }) => void) => () => void;
      queryMedia?: () => Promise<any>;
      onMediaAudioChanged?: (callback: (hasPlaying: boolean) => void) => () => void;
      extractTabsText?: (
        tabIds: string[],
        script: string
      ) => Promise<Record<string, { title?: string; url?: string; description?: string; headings?: string[]; text?: string }>>;
      getAskSavePath?: () => Promise<boolean>;
      setAskSavePath?: (ask: boolean) => void;
      getBrowserPrefs?: () => Promise<BrowserPrefs>;
      setBrowserPrefs?: (prefs: Partial<BrowserPrefs>) => void;
      getAllSitePrefs?: () => Promise<AllSitePrefsData>;
      resetSiteZoom?: (host: string) => void;
      clearAllSitePermissions?: () => void;
      checkForUpdates?: (repo: string) => Promise<UpdateCheckResult>;
      onTabSleepChanged?: (callback: (tabId: string, isSleeping: boolean) => void) => () => void;
      controlMedia?: (tabId: string, script: string) => void;
      triggerPiP?: (tabId?: string) => void;
      
      // Downloads API
      getDownloads?: () => Promise<DownloadsData>;
      startDownload?: (url: string) => Promise<boolean>;
      savePdfDownload?: (
        fileName: string,
        base64Data: string
      ) => Promise<{ ok: boolean; cancelled?: boolean; fileName?: string; savePath?: string; error?: string }>;
      fetchRemotePdf?: (
        url: string
      ) => Promise<{ ok: boolean; base64Data?: string; fileName?: string; error?: string }>;
      pauseDownload?: (id: string) => Promise<boolean>;
      resumeDownload?: (id: string) => Promise<boolean>;
      resumeHistoryDownload?: (id: string, forceRestart?: boolean) => Promise<boolean>;
      cancelDownload?: (id: string) => Promise<boolean>;
      openDownloadedFile?: (filePath: string) => Promise<string>;
      showDownloadedItemInFolder?: (filePath: string) => Promise<boolean>;
      openDownloadsFolder?: () => Promise<string>;
      clearDownloadHistory?: () => Promise<boolean>;
      removeDownloadHistoryItem?: (id: string) => Promise<boolean>;
      onDownloadProgress?: (callback: (data: DownloadItemInfo) => void) => () => void;
      onDownloadComplete?: (callback: (data: DownloadItemInfo) => void) => () => void;
      onDownloadTabStarted?: (callback: (tabId: string) => void) => () => void;

      // Browsing History API
      getHistory?: () => Promise<HistoryItem[]>;
      addHistoryItem?: (item: Omit<HistoryItem, 'id' | 'timestamp'>) => Promise<boolean>;
      removeHistoryItem?: (id: string) => Promise<boolean>;
      clearHistory?: () => Promise<boolean>;
      clearBrowsingData?: (options: ClearBrowsingDataOptions) => Promise<{ success: boolean; error?: string }>;

      // Native Chromium Multi-WebView Tab Controls
      setContentBounds?: (bounds: { x: number; y: number; width: number; height: number }) => void;
      setContentVisible?: (visible: boolean) => void;
      setLayout?: (panes: {
        tabId: string;
        url: string;
        x: number;
        y: number;
        width: number;
        height: number;
        visible: boolean;
        focused: boolean;
      }[]) => void;
      setOverlayOpen?: (
        key: string,
        isOpen: boolean,
        rect?:
          | { x: number; y: number; width: number; height: number; radius?: number }
          | { x: number; y: number; width: number; height: number; radius?: number }[]
      ) => void;
      navigateTab?: (tabId: string, url: string) => void;
      switchTab?: (tabId: string, url?: string) => void;
      closeTab?: (tabId: string) => void;
      setTabMuted?: (tabId: string, muted: boolean) => void;
      goBack?: (tabId?: string) => void;
      goForward?: (tabId?: string) => void;
      reload?: (tabId?: string) => void;
      setFocusedTab?: (tabId: string) => void;
      onTabUpdate?: (callback: (tabId: string, updates: Partial<Tab>) => void) => () => void;
      onTabFocus?: (callback: (tabId: string) => void) => () => void;
      onReturnToHome?: (callback: (tabId: string) => void) => () => void;
      onCloseTab?: (callback: (tabId: string) => void) => () => void;
      onGlobalPointerDown?: (callback: () => void) => () => void;
      onSearchSelection?: (callback: (text: string) => void) => () => void;
      readClipboardText?: () => Promise<string>;

      // PWA / App Launcher, Print, Zoom, Site Permissions, Default Browser, Crash Recovery
      installPageAsApp?: (data: { url: string; title: string; icon?: string }) => Promise<{ success: boolean; error?: string }>;
      printPage?: (tabId?: string) => void;
      savePageAsPdf?: (tabId?: string) => void;
      setZoom?: (tabId: string, zoom: number) => void;
      zoomDelta?: (tabId: string, delta: number) => void;
      getSiteInfo?: (url: string) => Promise<{
        url: string;
        host: string;
        origin: string;
        isHttps: boolean;
        isInternal: boolean;
        certValid: boolean;
        zoom: number;
        permissions: {
          camera: 'ask' | 'allow' | 'deny';
          microphone: 'ask' | 'allow' | 'deny';
          geolocation: 'ask' | 'allow' | 'deny';
          notifications: 'ask' | 'allow' | 'deny';
          clipboard: 'ask' | 'allow' | 'deny';
        };
      } | null>;
      setSitePermission?: (
        url: string,
        kind: 'camera' | 'microphone' | 'geolocation' | 'notifications' | 'clipboard',
        state: 'ask' | 'allow' | 'deny'
      ) => Promise<boolean>;
      getDefaultBrowserStatus?: () => Promise<{ isDefault: boolean }>;
      setDefaultBrowser?: () => Promise<{ success: boolean }>;
      getCrashRecovery?: () => Promise<{
        clean_exit: boolean;
        tabs: Tab[];
        active_tab_id?: string | null;
        updated_at: number;
      } | null>;
      saveSessionTabs?: (tabs: Tab[], activeTabId?: string | null) => void;
      dismissCrashRecovery?: () => void;

      // Native AI Proxy & Secure Local Config
      getAiConfig?: () => Promise<AiConfig | null>;
      saveAiConfig?: (config: AiConfig) => Promise<boolean>;
      aiChat?: (payload: AiChatRequestPayload) => Promise<AiChatResult>;
    };
    electronAPI?: Window['markAPI'];
  }
}
