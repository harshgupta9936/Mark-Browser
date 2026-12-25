import React, { useState, useEffect, useRef } from 'react';
import {
  Download,
  X,
  FolderOpen,
  ExternalLink,
  Trash2,
  Pause,
  Play,
  RotateCcw,
  Search,
  FileText,
  FileCode,
  FileArchive,
  FileAudio,
  FileVideo,
  FileImage,
  File,
  Copy,
  Check
} from 'lucide-react';
import { DownloadItemInfo } from '../types/browser';

export function formatDownloadBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const val = bytes / Math.pow(k, i);
  if (i === 0) return `${Math.round(val)} B`;
  if (i >= 3) return `${val.toFixed(2)} ${sizes[i]}`;
  return `${val.toFixed(1)} ${sizes[i]}`;
}

export function calcDownloadPercent(receivedBytes: number, totalBytes: number): number {
  if (!totalBytes || totalBytes <= 0) return 0;
  return Math.min(99.99, Math.max(0, Math.floor((receivedBytes / totalBytes) * 10000) / 100));
}

export function formatDownloadEta(receivedBytes: number, totalBytes: number, speed: number): string {
  if (!totalBytes || totalBytes <= 0 || !speed || speed <= 0 || receivedBytes >= totalBytes) return '';
  const remainingSec = Math.ceil((totalBytes - receivedBytes) / speed);
  if (!Number.isFinite(remainingSec) || remainingSec <= 0 || remainingSec > 86400 * 7) return '';
  if (remainingSec < 60) return `~${remainingSec}s left`;
  const totalMin = Math.floor(remainingSec / 60);
  if (totalMin < 10) {
    const sec = remainingSec % 60;
    return sec > 0 ? `~${totalMin}m ${sec}s left` : `~${totalMin}m left`;
  }
  if (totalMin < 60) return `~${totalMin}m left`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `~${hours}h ${mins}m left` : `~${hours}h left`;
}

const STALL_THRESHOLD_MS = 5000;
const STALL_ELAPSED_DISPLAY_MS = 15000;

interface DownloadsManagerContentProps {
  active?: boolean;
  onCountsChange?: (activeCount: number, historyCount: number) => void;
  embedded?: boolean;
}

export const DownloadsManagerContent: React.FC<DownloadsManagerContentProps> = ({
  active = true,
  onCountsChange,
  embedded = false
}) => {
  const [activeDownloads, setActiveDownloads] = useState<DownloadItemInfo[]>([]);
  const [downloadHistory, setDownloadHistory] = useState<DownloadItemInfo[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'active' | 'completed'>('all');
  const [urlInput, setUrlInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const lastByteProgressRef = useRef<Map<string, { bytes: number; timestamp: number }>>(new Map());

  const recordByteProgress = (items: DownloadItemInfo[]) => {
    const now = Date.now();
    const map = lastByteProgressRef.current;
    for (const item of items) {
      const prev = map.get(item.id);
      if (!prev || item.receivedBytes > prev.bytes || item.isPaused) {
        map.set(item.id, { bytes: item.receivedBytes, timestamp: now });
      }
    }
  };

  const sortActiveList = (list: DownloadItemInfo[]) =>
    [...list].sort((a, b) => (b.startTime || 0) - (a.startTime || 0) || b.id.localeCompare(a.id));

  const fetchDownloads = async () => {
    if (window.electronAPI?.getDownloads) {
      try {
        const data = await window.electronAPI.getDownloads();
        const activeList = sortActiveList(data.active || []);
        recordByteProgress(activeList);
        setActiveDownloads(activeList);
        setDownloadHistory(data.history || []);
      } catch (err) {
        console.error('Failed to get downloads:', err);
      }
    }
  };

  useEffect(() => {
    if (active) {
      fetchDownloads();
    }
  }, [active]);

  useEffect(() => {
    onCountsChange?.(activeDownloads.length, downloadHistory.length);
  }, [activeDownloads.length, downloadHistory.length, onCountsChange]);

  const hasUnpausedActive = activeDownloads.some((d) => !d.isPaused);
  useEffect(() => {
    if (!active || !hasUnpausedActive) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, hasUnpausedActive]);

  useEffect(() => {
    if (!window.electronAPI) return;

    const unsubProgress = window.electronAPI.onDownloadProgress?.((progressItem) => {
      recordByteProgress([progressItem]);
      setDownloadHistory((prev) =>
        prev.some((d) => d.id === progressItem.id)
          ? prev.filter((d) => d.id !== progressItem.id)
          : prev
      );
      setActiveDownloads((prev) => {
        const index = prev.findIndex((d) => d.id === progressItem.id);
        if (index >= 0) {
          const updated = [...prev];
          updated[index] = progressItem;
          return updated;
        }
        return sortActiveList([progressItem, ...prev]);
      });
    });

    const unsubComplete = window.electronAPI.onDownloadComplete?.((completedItem) => {
      lastByteProgressRef.current.delete(completedItem.id);
      setActiveDownloads((prev) => prev.filter((d) => d.id !== completedItem.id));
      setDownloadHistory((prev) => {
        const filtered = prev.filter((d) => d.id !== completedItem.id);
        return [completedItem, ...filtered];
      });
    });

    return () => {
      unsubProgress?.();
      unsubComplete?.();
    };
  }, []);

  const handlePause = async (id: string) => {
    await window.electronAPI?.pauseDownload?.(id);
  };

  const handleResume = async (id: string) => {
    const item = activeDownloads.find((d) => d.id === id);
    if (item) {
      lastByteProgressRef.current.set(id, { bytes: item.receivedBytes, timestamp: Date.now() });
      setNowTick(Date.now());
    }
    await window.electronAPI?.resumeDownload?.(id);
  };

  const handleCancel = async (id: string) => {
    lastByteProgressRef.current.delete(id);
    await window.electronAPI?.cancelDownload?.(id);
  };

  const handleResumeHistory = async (item: DownloadItemInfo, forceRestart = false) => {
    const api = window.markAPI || window.electronAPI;
    if (api?.resumeHistoryDownload) {
      lastByteProgressRef.current.set(item.id, {
        bytes: forceRestart ? 0 : item.receivedBytes,
        timestamp: Date.now()
      });
      setNowTick(Date.now());
      await api.resumeHistoryDownload(item.id, forceRestart);
      return;
    }
    await api?.startDownload?.(item.url);
    await handleRemoveHistoryItem(item.id);
  };

  const handleOpenFile = async (savePath: string) => {
    await window.electronAPI?.openDownloadedFile?.(savePath);
  };

  const handleShowInFolder = async (savePath: string) => {
    await window.electronAPI?.showDownloadedItemInFolder?.(savePath);
  };

  const handleOpenFolder = async () => {
    await window.electronAPI?.openDownloadsFolder?.();
  };

  const handleClearHistory = async () => {
    if (window.electronAPI?.clearDownloadHistory) {
      await window.electronAPI.clearDownloadHistory();
      setDownloadHistory([]);
    }
  };

  const handleRemoveHistoryItem = async (id: string) => {
    if (window.electronAPI?.removeDownloadHistoryItem) {
      await window.electronAPI.removeDownloadHistoryItem(id);
      setDownloadHistory((prev) => prev.filter((d) => d.id !== id));
    }
  };

  const handleCopyUrl = (id: string, url: string) => {
    if (!url) return;
    const api = window.markAPI || window.electronAPI;
    api?.copyText?.(url);
    try {
      navigator.clipboard?.writeText(url)?.catch?.(() => {});
    } catch {}
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleStartUrlDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    const api = window.markAPI || window.electronAPI;
    await api?.startDownload?.(trimmed);
    setUrlInput('');
  };

  const formatBytes = formatDownloadBytes;

  const formatSpeed = (bytesPerSec: number) => {
    if (!bytesPerSec || bytesPerSec <= 0) return '';
    return `${formatDownloadBytes(bytesPerSec)}/s`;
  };

  const formatTime = (timestamp?: number) => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (isToday) return `Today at ${timeStr}`;
    return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeStr}`;
  };

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    if (['pdf'].includes(ext)) return <FileText className="h-5 w-5 text-red-400" />;
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return <FileArchive className="h-5 w-5 text-amber-400" />;
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) return <FileImage className="h-5 w-5 text-purple-400" />;
    if (['mp4', 'mkv', 'avi', 'mov', 'webm'].includes(ext)) return <FileVideo className="h-5 w-5 text-rose-400" />;
    if (['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) return <FileAudio className="h-5 w-5 text-emerald-400" />;
    if (['js', 'ts', 'jsx', 'tsx', 'html', 'css', 'json', 'py', 'cpp', 'c', 'rs', 'go'].includes(ext)) return <FileCode className="h-5 w-5 text-sky-400" />;
    return <File className="h-5 w-5 text-stone-400" />;
  };

  const q = searchQuery.toLowerCase().trim();
  const filteredActive = activeDownloads.filter(
    (d) => d.fileName.toLowerCase().includes(q) || (d.url && d.url.toLowerCase().includes(q))
  );
  const filteredHistory = downloadHistory.filter(
    (d) => d.fileName.toLowerCase().includes(q) || (d.url && d.url.toLowerCase().includes(q))
  );

  const showActive = filterType === 'all' || filterType === 'active';
  const showCompleted = filterType === 'all' || filterType === 'completed';
  const totalFilteredCount =
    (showActive ? filteredActive.length : 0) + (showCompleted ? filteredHistory.length : 0);

  return (
    <div className={embedded ? 'flex flex-col rounded-2xl border border-white/[0.08] bg-[#17151f] overflow-hidden' : 'flex-1 flex flex-col min-h-0 overflow-hidden'}>
      {/* Search & Filter Bar */}
      <div className="p-3 border-b border-white/[0.06] bg-[#141212]/90 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search downloads..."
            className="w-full bg-[#1e1b1b] border border-white/[0.08] focus:border-emerald-500/50 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-stone-500 focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2.5 text-stone-500 hover:text-white cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center space-x-1 bg-[#1e1b1b] p-0.5 rounded-lg border border-white/[0.06]">
          <button
            onClick={() => setFilterType('all')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              filterType === 'all' ? 'bg-white/[0.12] text-white shadow-sm' : 'text-stone-400 hover:text-white'
            }`}
          >
            All ({activeDownloads.length + downloadHistory.length})
          </button>
          <button
            onClick={() => setFilterType('active')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              filterType === 'active' ? 'bg-emerald-500/20 text-emerald-300 shadow-sm' : 'text-stone-400 hover:text-white'
            }`}
          >
            Active ({activeDownloads.length})
          </button>
          <button
            onClick={() => setFilterType('completed')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              filterType === 'completed' ? 'bg-white/[0.12] text-white shadow-sm' : 'text-stone-400 hover:text-white'
            }`}
          >
            Completed ({downloadHistory.length})
          </button>
        </div>

        {downloadHistory.length > 0 && (
          <button
            onClick={handleClearHistory}
            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-stone-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors text-[11px] cursor-pointer"
            title="Clear download history"
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {/* Direct URL Download Bar */}
      <form
        onSubmit={handleStartUrlDownload}
        className="px-3 py-2 border-b border-white/[0.06] bg-[#121010]/80 flex items-center gap-2 text-xs"
      >
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="Paste direct download link (https://...)..."
          className="flex-1 bg-[#1e1b1b] border border-white/[0.08] focus:border-emerald-500/50 rounded-lg px-3 py-1.5 text-xs text-white placeholder-stone-500 focus:outline-none transition-colors"
        />
        <button
          type="submit"
          disabled={!urlInput.trim()}
          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition-colors flex items-center space-x-1.5 cursor-pointer disabled:cursor-default shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download</span>
        </button>
      </form>

      {/* Downloads List */}
      <div className={embedded ? 'p-4 space-y-4' : 'flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar'}>
        {totalFilteredCount === 0 ? (
          <div className="py-12 text-center text-stone-500 flex flex-col items-center">
            <Download className="h-9 w-9 text-stone-600 mb-3" />
            <p className="text-sm font-medium text-stone-400">
              {searchQuery ? 'No matching downloads' : 'No downloads yet'}
            </p>
            <p className="text-xs text-stone-600 mt-1 max-w-xs">
              {searchQuery
                ? 'Try a different search query or clear the filter.'
                : 'Files you download while browsing will show up here.'}
            </p>
            {!searchQuery && (
              <button
                onClick={handleOpenFolder}
                className="mt-4 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-stone-300 hover:text-white text-xs flex items-center space-x-1.5 border border-white/[0.08] transition-colors cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5 text-emerald-400" />
                <span>Open Downloads Folder</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {showActive && filteredActive.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider flex items-center space-x-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                    <span>Downloading ({filteredActive.length})</span>
                  </span>
                </div>

                <div className="space-y-2">
                  {filteredActive.map((item) => {
                    const percent = calcDownloadPercent(item.receivedBytes, item.totalBytes);
                    const lastProgress = lastByteProgressRef.current.get(item.id);
                    const stalledMs =
                      !item.isPaused && lastProgress ? Math.max(0, nowTick - lastProgress.timestamp) : 0;
                    const isStalled = !item.isPaused && stalledMs >= STALL_THRESHOLD_MS;
                    const stalledSecs = Math.floor(stalledMs / 1000);
                    const eta = !isStalled && !item.isPaused
                      ? formatDownloadEta(item.receivedBytes, item.totalBytes, item.speed)
                      : '';
                    const stallLabel =
                      item.receivedBytes > 0
                        ? stalledMs >= STALL_ELAPSED_DISPLAY_MS
                          ? `Reconnecting… (${stalledSecs}s)`
                          : 'Reconnecting…'
                        : stalledMs >= STALL_ELAPSED_DISPLAY_MS
                          ? `Waiting for server… (${stalledSecs}s)`
                          : 'Waiting for server…';

                    return (
                      <div
                        key={item.id}
                        className={`bg-[#1c1919] border rounded-xl p-3 shadow-md transition-all space-y-2.5 ${
                          isStalled
                            ? 'border-amber-500/35 hover:border-amber-500/50'
                            : 'border-white/[0.08] hover:border-emerald-500/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start space-x-3 overflow-hidden">
                            <div className="p-2 rounded-lg bg-white/[0.04] border border-white/[0.06] flex-shrink-0">
                              {getFileIcon(item.fileName)}
                            </div>
                            <div className="overflow-hidden">
                              <h3 className="text-xs font-semibold text-white truncate" title={item.fileName}>
                                {item.fileName}
                              </h3>
                              <p className="text-[10px] text-stone-400 truncate mt-0.5" title={item.url}>
                                {item.url}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1 flex-shrink-0">
                            {item.isPaused ? (
                              <button
                                onClick={() => handleResume(item.id)}
                                className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition-colors cursor-pointer"
                                title="Resume Download"
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <button
                                onClick={() => handlePause(item.id)}
                                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-stone-300 hover:text-white border border-white/[0.08] transition-colors cursor-pointer"
                                title="Pause Download"
                              >
                                <Pause className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => handleCancel(item.id)}
                              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-stone-400 hover:text-rose-300 border border-white/[0.08] transition-colors cursor-pointer"
                              title="Cancel Download"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                            {item.totalBytes > 0 ? (
                              <div
                                className={`h-full transition-all duration-300 rounded-full ${
                                  item.isPaused
                                    ? 'bg-amber-400'
                                    : isStalled
                                      ? 'bg-amber-400/80 animate-pulse'
                                      : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                                }`}
                                style={{ width: `${percent}%` }}
                              />
                            ) : (
                              <div
                                className={`h-full w-2/5 rounded-full ${
                                  item.isPaused
                                    ? 'bg-amber-400'
                                    : isStalled
                                      ? 'bg-amber-400/80 animate-pulse'
                                      : 'bg-gradient-to-r from-emerald-500 to-teal-400 animate-pulse'
                                }`}
                              />
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[10px] text-stone-400 tabular-nums">
                            <div className="flex items-center space-x-2 min-w-0 truncate">
                              <span>
                                {formatBytes(item.receivedBytes)}
                                {item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)}` : ''}
                              </span>
                              {!item.isPaused && isStalled ? (
                                <>
                                  <span>•</span>
                                  <span className="text-amber-400">{stallLabel}</span>
                                </>
                              ) : item.speed > 0 && !item.isPaused ? (
                                <>
                                  <span>•</span>
                                  <span className="text-emerald-400">{formatSpeed(item.speed)}</span>
                                  {eta && (
                                    <>
                                      <span>•</span>
                                      <span className="text-stone-400">{eta}</span>
                                    </>
                                  )}
                                </>
                              ) : null}
                            </div>
                            <span className="font-medium shrink-0">
                              {item.isPaused ? (
                                <span className="text-amber-400">Paused</span>
                              ) : item.totalBytes > 0 ? (
                                <span className={isStalled ? 'text-amber-300' : 'text-stone-200'}>
                                  {percent.toFixed(2)}%
                                </span>
                              ) : isStalled ? (
                                <span className="text-amber-400">Stalled</span>
                              ) : (
                                <span className="text-emerald-400">Downloading…</span>
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {showCompleted && filteredHistory.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider">
                    Completed ({filteredHistory.length})
                  </span>
                </div>

                <div className="space-y-2">
                  {filteredHistory.map((item) => {
                    const isComplete = item.state === 'completed';
                    const exists = item.fileExists !== false;

                    return (
                      <div
                        key={item.id}
                        className="bg-[#1c1919] border border-white/[0.06] hover:border-white/[0.14] rounded-xl p-3 shadow-sm transition-all flex items-center justify-between gap-3 group"
                      >
                        <div className="flex items-center space-x-3 overflow-hidden min-w-0">
                          <div className="p-2 rounded-lg bg-white/[0.04] border border-white/[0.06] flex-shrink-0">
                            {getFileIcon(item.fileName)}
                          </div>
                          <div className="overflow-hidden min-w-0">
                            <h3
                              className={`text-xs font-medium truncate ${
                                exists ? 'text-stone-200 group-hover:text-white' : 'text-stone-500 line-through'
                              }`}
                              title={item.fileName}
                            >
                              {item.fileName}
                            </h3>
                            <div className="flex items-center space-x-2 text-[10px] text-stone-500 mt-0.5 tabular-nums">
                              <span>
                                {!isComplete && item.canResume && item.receivedBytes > 0
                                  ? `${formatBytes(item.receivedBytes)}${item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)}` : ''}`
                                  : formatBytes(item.totalBytes || item.receivedBytes)}
                              </span>
                              <span>•</span>
                              <span>{formatTime(item.completedAt || item.startTime)}</span>
                              {!isComplete ? (
                                <>
                                  <span>•</span>
                                  <span className={item.canResume ? 'text-amber-400/90' : 'text-rose-400/80 capitalize'}>
                                    {item.canResume ? 'Interrupted (resumable)' : item.state}
                                  </span>
                                </>
                              ) : !exists && (
                                <>
                                  <span>•</span>
                                  <span className="text-rose-400/80">Deleted or moved</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center space-x-1.5 flex-shrink-0">
                          {!isComplete && item.url && /^https?:\/\//i.test(item.url) && (
                            item.canResume ? (
                              <>
                                <button
                                  onClick={() => handleResumeHistory(item, false)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 text-xs font-medium transition-colors flex items-center space-x-1 cursor-pointer"
                                  title="Resume from saved progress (restarts from 0 if the server doesn't support resuming)"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                  <span>Resume</span>
                                </button>
                                <button
                                  onClick={() => handleResumeHistory(item, true)}
                                  className="p-1.5 rounded-lg hover:bg-amber-500/15 text-stone-400 hover:text-amber-300 border border-transparent hover:border-amber-500/30 transition-colors cursor-pointer"
                                  title="Restart download from scratch"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => handleResumeHistory(item, false)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 border border-amber-500/30 text-xs font-medium transition-colors flex items-center space-x-1 cursor-pointer"
                                title="Retry download (resumes automatically if partial data is found)"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Retry</span>
                              </button>
                            )
                          )}

                          {exists && (
                            <button
                              onClick={() => handleOpenFile(item.savePath)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-emerald-500/20 text-stone-300 hover:text-emerald-300 border border-white/[0.06] text-xs font-medium transition-colors flex items-center space-x-1 cursor-pointer"
                              title="Open file"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>Open</span>
                            </button>
                          )}

                          <button
                            onClick={() => handleShowInFolder(item.savePath)}
                            className="p-1.5 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white border border-transparent hover:border-white/[0.06] transition-colors cursor-pointer"
                            title="Show in Folder"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>

                          {item.url && (
                            <button
                              onClick={() => handleCopyUrl(item.id, item.url)}
                              className="p-1.5 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white border border-transparent hover:border-white/[0.06] transition-colors cursor-pointer"
                              title="Copy download link"
                            >
                              {copiedId === item.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}

                          <button
                            onClick={() => handleRemoveHistoryItem(item.id)}
                            className="p-1.5 rounded-lg hover:bg-rose-500/10 text-stone-500 hover:text-rose-400 transition-colors cursor-pointer"
                            title="Remove from history"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
