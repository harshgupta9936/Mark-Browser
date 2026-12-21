import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  PictureInPicture2,
  Music,
  X
} from 'lucide-react';

interface MediaInfo {
  tabId?: string;
  hasMedia: boolean;
  isPlaying: boolean;
  title: string;
  artist: string;
  artwork: string;
  currentTime: number;
  duration: number;
  domain: string;
}

interface NowPlayingPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onTriggerPiP?: () => void;
  activeTabId?: string;
}

const formatTime = (secs: number) => {
  if (isNaN(secs) || secs < 0) return '0:00';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const MEDIA_EXTRACTOR_SCRIPT = `
  (() => {
    try {
      const isYt = window.location.hostname.includes('youtube.com');
      const ytMainVideo = isYt ? document.querySelector('video.html5-main-video, .html5-video-player video') : null;
      const mediaElements = Array.from(document.querySelectorAll('video, audio'));
      
      if (!ytMainVideo && mediaElements.length === 0) return null;

      const el = ytMainVideo ||
                 mediaElements.find(m => !m.paused && !m.ended && m.currentTime > 0) ||
                 mediaElements.find(m => !m.paused) ||
                 mediaElements.find(m => m.duration > 0) ||
                 mediaElements[0];

      if (!el) return null;

      let title = document.title || 'Playing Media';
      title = title.replace(/\\s*-\\s*YouTube$/i, '').trim();

      let artist = window.location.hostname.replace(/^www\\./, '');
      let artwork = '';

      if (navigator.mediaSession && navigator.mediaSession.metadata) {
        const meta = navigator.mediaSession.metadata;
        if (meta.title) title = meta.title;
        if (meta.artist) artist = meta.artist;
        if (meta.artwork && meta.artwork.length > 0) {
          artwork = meta.artwork[meta.artwork.length - 1].src;
        }
      }

      if (isYt) {
        const ytTitle = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1, .ytp-title-link, ytd-watch-metadata #title yt-formatted-string')?.textContent?.trim();
        if (ytTitle) title = ytTitle;

        const ytChannel = document.querySelector('#channel-name #text, #upload-info #channel-name a, .ytd-channel-name yt-formatted-string, ytd-channel-name a')?.textContent?.trim();
        if (ytChannel) artist = ytChannel;

        const urlParams = new URLSearchParams(window.location.search);
        const vId = urlParams.get('v');
        if (vId && !artwork) {
          artwork = 'https://img.youtube.com/vi/' + vId + '/hqdefault.jpg';
        }
      }

      if (!artwork && el.poster) {
        artwork = el.poster;
      }
      if (!artwork) {
        const metaImg = document.querySelector('meta[property="og:image"]')?.getAttribute('content');
        if (metaImg) artwork = metaImg;
      }

      return {
        hasMedia: true,
        isPlaying: !el.paused && !el.ended,
        title: title || 'Playing Media',
        artist: artist || window.location.hostname,
        artwork: artwork || '',
        currentTime: el.currentTime || 0,
        duration: el.duration && !isNaN(el.duration) && isFinite(el.duration) ? el.duration : 0,
        domain: window.location.hostname.replace(/^www\\./, '')
      };
    } catch (err) {
      return null;
    }
  })()
`;

export const NowPlayingPopover: React.FC<NowPlayingPopoverProps> = ({
  isOpen,
  onClose,
  onTriggerPiP,
  activeTabId
}) => {
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekTime, setSeekTime] = useState(0);
  const popoverRef = useRef<HTMLDivElement>(null);
  const currentMediaTabIdRef = useRef<string | null>(null);

  // Keep native child webview visible behind NowPlayingPopover using its exact rect
  useEffect(() => {
    if (!isOpen) {
      window.markAPI?.setOverlayOpen?.('now-playing', false);
      return;
    }
    const syncRect = () => {
      if (popoverRef.current) {
        const r = popoverRef.current.getBoundingClientRect();
        window.markAPI?.setOverlayOpen?.('now-playing', true, {
          x: Math.max(0, r.left),
          y: Math.max(0, r.top),
          width: r.width,
          height: r.height,
          radius: 16
        });
      }
    };
    const raf = requestAnimationFrame(syncRect);
    const ro = new ResizeObserver(syncRect);
    if (popoverRef.current) ro.observe(popoverRef.current);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [isOpen, Boolean(mediaInfo)]);

  useEffect(() => {
    return () => {
      window.markAPI?.setOverlayOpen?.('now-playing', false);
    };
  }, []);

  // Helper to safely execute a script on the media-bearing child webview via Rust
  const executeOnMediaWebview = (code: string) => {
    const tid = currentMediaTabIdRef.current || activeTabId || '';
    if (tid && window.markAPI?.controlMedia) {
      window.markAPI.controlMedia(tid, code);
    }
    return Promise.resolve(null);
  };

  const fetchMediaState = async () => {
    try {
      if (window.markAPI?.queryMedia) {
        const res = await window.markAPI.queryMedia();
        if (res && res.hasMedia) {
          currentMediaTabIdRef.current = res.tabId || null;
          setMediaInfo(res);
          if (!isSeeking) setSeekTime(res.currentTime || 0);
          return;
        }
      }
      setMediaInfo(null);
      currentMediaTabIdRef.current = null;
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    fetchMediaState();
    const interval = setInterval(fetchMediaState, 800);
    return () => clearInterval(interval);
  }, [isOpen, isSeeking, activeTabId]);

  // Click outside listener (works across both UI shell and live child WebView2 pages)
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const unsubGlobal = window.markAPI?.onGlobalPointerDown?.(onClose);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      unsubGlobal?.();
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  const handleTogglePlay = async () => {
    await executeOnMediaWebview(`
      (() => {
        const isYt = window.location.hostname.includes('youtube.com');
        const ytMain = isYt ? document.querySelector('video.html5-main-video, .html5-video-player video') : null;
        const el = ytMain ||
                   Array.from(document.querySelectorAll('video, audio')).find(m => !m.paused) ||
                   document.querySelector('video, audio');
        if (!el) return;
        if (el.paused) el.play(); else el.pause();
      })()
    `);
    fetchMediaState();
  };

  const handleSeekRelative = async (delta: number) => {
    await executeOnMediaWebview(`
      ((delta) => {
        const isYt = window.location.hostname.includes('youtube.com');
        const ytMain = isYt ? document.querySelector('video.html5-main-video, .html5-video-player video') : null;
        const el = ytMain ||
                   Array.from(document.querySelectorAll('video, audio')).find(m => !m.paused) ||
                   document.querySelector('video, audio');
        if (!el) return;
        el.currentTime = Math.max(0, Math.min(el.duration || 999999, el.currentTime + delta));
      })(${delta})
    `);
    fetchMediaState();
  };

  const handleSeekCommit = async (newTime: number) => {
    setIsSeeking(false);
    await executeOnMediaWebview(`
      ((target) => {
        const isYt = window.location.hostname.includes('youtube.com');
        const ytMain = isYt ? document.querySelector('video.html5-main-video, .html5-video-player video') : null;
        const el = ytMain ||
                   Array.from(document.querySelectorAll('video, audio')).find(m => !m.paused) ||
                   document.querySelector('video, audio');
        if (!el) return;
        el.currentTime = target;
      })(${newTime})
    `);
    fetchMediaState();
  };

  const handlePiP = async () => {
    const tid = currentMediaTabIdRef.current || activeTabId;
    if (window.markAPI?.triggerPiP) {
      window.markAPI.triggerPiP(tid);
      onClose();
    } else if (onTriggerPiP) {
      onTriggerPiP();
    }
  };

  if (!isOpen) return null;

  const currentSeconds = isSeeking ? seekTime : (mediaInfo?.currentTime || 0);
  const totalSeconds = mediaInfo?.duration || 0;
  const progressPercent = totalSeconds > 0 ? (currentSeconds / totalSeconds) * 100 : 0;
  const isYouTube = mediaInfo?.domain?.includes('youtube.com');

  return (
    <div
      ref={popoverRef}
      className="absolute right-0 top-9 w-96 bg-[#181618]/95 backdrop-blur-2xl border border-white/[0.1] rounded-2xl shadow-2xl p-4 text-white z-50 select-none animate-in fade-in duration-100 app-no-drag"
      style={{
        boxShadow: '0 20px 40px -15px rgba(0,0,0,0.8), 0 0 1px 1px rgba(255,255,255,0.08)'
      }}
    >
      {mediaInfo ? (
        <div className="flex flex-col space-y-3.5">
          {/* Top Row: Thumbnail + Info & Main Action Button */}
          <div className="flex items-start space-x-3.5">
            {/* Media Artwork Thumbnail */}
            <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-stone-900 border border-white/[0.08] shrink-0 shadow-md flex items-center justify-center group">
              {mediaInfo.artwork ? (
                <img
                  src={mediaInfo.artwork}
                  alt={mediaInfo.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-purple-900/40 via-stone-900 to-stone-950 text-stone-500">
                  <Music className="h-8 w-8 text-purple-400/80 mb-1" />
                  <span className="text-[10px] text-stone-400">Media</span>
                </div>
              )}
            </div>

            {/* Title, Artist, Origin & Play Button */}
            <div className="flex-1 min-w-0 flex flex-col justify-between h-24 py-0.5">
              <div>
                {/* Domain & Source Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 text-[11px] text-stone-400 truncate">
                    {isYouTube ? (
                      <svg className="w-3.5 h-3.5 text-red-500 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                      </svg>
                    ) : (
                      <Music className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    )}
                    <span className="truncate font-medium">{mediaInfo.domain || 'Media'}</span>
                  </div>

                  {/* Header actions: PiP button & Close button */}
                  <div className="flex items-center space-x-1">
                    <button
                      onClick={handlePiP}
                      className="p-1 rounded-md hover:bg-white/[0.08] text-stone-400 hover:text-white transition-colors cursor-pointer"
                      title="Picture in Picture"
                    >
                      <PictureInPicture2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={onClose}
                      className="p-1 rounded-md hover:bg-white/[0.08] text-stone-400 hover:text-white transition-colors cursor-pointer"
                      title="Close"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Video / Audio Title */}
                <h4
                  className="text-xs font-semibold text-stone-100 truncate mt-1 leading-snug"
                  title={mediaInfo.title}
                >
                  {mediaInfo.title}
                </h4>

                {/* Artist / Channel */}
                {mediaInfo.artist && (
                  <p className="text-[11px] text-stone-400 truncate mt-0.5">
                    {mediaInfo.artist}
                  </p>
                )}
              </div>

              {/* Big Circular Play / Pause Button matching Brave screenshot */}
              <div className="flex items-center justify-end">
                <button
                  onClick={handleTogglePlay}
                  className="w-10 h-10 rounded-full bg-[#a8c7fa] hover:bg-[#c2e7ff] text-[#041e49] flex items-center justify-center transition-transform active:scale-95 shadow-md cursor-pointer"
                  title={mediaInfo.isPlaying ? 'Pause' : 'Play'}
                >
                  {mediaInfo.isPlaying ? (
                    <Pause className="h-5 w-5 fill-current" />
                  ) : (
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Row: Scrubber Bar & Seek Controls */}
          <div className="pt-1 flex flex-col space-y-2">
            {/* Scrubber Timeline */}
            <div className="space-y-1">
              <div className="relative flex items-center group cursor-pointer">
                <input
                  type="range"
                  min="0"
                  max={totalSeconds || 100}
                  step="0.5"
                  value={currentSeconds}
                  disabled={totalSeconds === 0}
                  onMouseDown={() => setIsSeeking(true)}
                  onTouchStart={() => setIsSeeking(true)}
                  onChange={(e) => setSeekTime(parseFloat(e.target.value))}
                  onMouseUp={(e) => handleSeekCommit(parseFloat((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => handleSeekCommit(parseFloat((e.target as HTMLInputElement).value))}
                  className="w-full h-1.5 bg-stone-700/60 rounded-lg appearance-none cursor-pointer accent-[#a8c7fa] focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, #a8c7fa ${progressPercent}%, rgba(80, 80, 80, 0.4) ${progressPercent}%)`
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-stone-400 font-mono">
                <span>{formatTime(currentSeconds)}</span>
                <span>{formatTime(totalSeconds)}</span>
              </div>
            </div>

            {/* Bottom Controls: -10s rewind & +10s forward */}
            <div className="flex items-center justify-center space-x-6 pt-0.5">
              <button
                onClick={() => handleSeekRelative(-10)}
                className="relative p-2 rounded-full hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors group cursor-pointer"
                title="Rewind 10 seconds"
              >
                <RotateCcw className="h-4 w-4" />
                <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold mt-0.5 group-hover:scale-105">
                  10
                </span>
              </button>

              <button
                onClick={() => handleSeekRelative(10)}
                className="relative p-2 rounded-full hover:bg-white/[0.08] text-stone-300 hover:text-white transition-colors group cursor-pointer"
                title="Fast forward 10 seconds"
              >
                <RotateCw className="h-4 w-4" />
                <span className="absolute inset-0 flex items-center justify-center text-[8px] font-bold mt-0.5 group-hover:scale-105">
                  10
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Empty State */
        <div className="flex flex-col items-center justify-center py-6 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-purple-400">
            <Music className="h-6 w-6" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-stone-200">No media playing</h4>
            <p className="text-[11px] text-stone-400 max-w-xs mt-1">
              Play a video or music in any tab (like YouTube) and controls will appear here instantly.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
