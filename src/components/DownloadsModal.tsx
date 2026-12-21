import React, { useState, useEffect } from 'react';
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
  CheckCircle2,
  AlertCircle,
  Copy,
  Check
} from 'lucide-react';
import { DownloadItemInfo } from '../types/browser';

interface DownloadsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DownloadsModal: React.FC<DownloadsModalProps> = ({ isOpen, onClose }) => {
  const [activeDownloads, setActiveDownloads] = useState<DownloadItemInfo[]>([]);
  const [downloadHistory, setDownloadHistory] = useState<DownloadItemInfo[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'active' | 'completed'>('all');
  const [urlInput, setUrlInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sortActiveList = (list: DownloadItemInfo[]) =>
    [...list].sort((a, b) => (b.startTime || 0) - (a.startTime || 0) || b.id.localeCompare(a.id));

  const fetchDownloads = async () => {
    if (window.electronAPI?.getDownloads) {
      try {
        const data = await window.electronAPI.getDownloads();
        setActiveDownloads(sortActiveList(data.active || []));
        setDownloadHistory(data.history || []);
      } catch (err) {
        console.error('Failed to get downloads:', err);
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDownloads();
    }
  }, [isOpen]);

  // Listen to live download progress & completion events
  useEffect(() => {
    if (!window.electronAPI) return;

    const unsubProgress = window.electronAPI.onDownloadProgress?.((progressItem) => {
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
      setActiveDownloads((prev) => prev.filter((d) => d.id !== completedItem.id));
      setDownloadHistory((prev) => {
        const filtered = prev.filter((d) => d.id !== completedItem.id);
        return [completedItem, ...filtered];
      });
    });

    return () => {
      if (unsubProgress) unsubProgress();
      if (unsubComplete) unsubComplete();
    };
  }, []);

  // Keyboard shortcut Esc to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Actions (state updates arrive via push events — no racing fetchDownloads() calls)
  const handlePause = async (id: string) => {
    if (window.electronAPI?.pauseDownload) {
      await window.electronAPI.pauseDownload(id);
    }
  };

  const handleResume = async (id: string) => {
    if (window.electronAPI?.resumeDownload) {
      await window.electronAPI.resumeDownload(id);
    }
  };

  const handleCancel = async (id: string) => {
    if (window.electronAPI?.cancelDownload) {
      await window.electronAPI.cancelDownload(id);
    }
  };

  const handleOpenFile = async (savePath: string) => {
    if (window.electronAPI?.openDownloadedFile) {
      await window.electronAPI.openDownloadedFile(savePath);
    }
  };

  const handleShowInFolder = async (savePath: string) => {
    if (window.electronAPI?.showDownloadedItemInFolder) {
      await window.electronAPI.showDownloadedItemInFolder(savePath);
    }
  };

  const handleOpenFolder = async () => {
    if (window.electronAPI?.openDownloadsFolder) {
      await window.electronAPI.openDownloadsFolder();
    }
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

  // Helpers
  const formatBytes = (bytes: number) => {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const formatSpeed = (bytesPerSec: number) => {
    if (!bytesPerSec || bytesPerSec <= 0) return '';
    return `${formatBytes(bytesPerSec)}/s`;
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
    if (['pdf'].includes(ext)) {
      return <FileText className="h-5 w-5 text-red-400" />;
    }
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
      return <FileArchive className="h-5 w-5 text-amber-400" />;
    }
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
      return <FileImage className="h-5 w-5 text-purple-400" />;
    }
    if (['mp4', 'mkv', 'avi', 'mov', 'webm'].includes(ext)) {
      return <FileVideo className="h-5 w-5 text-rose-400" />;
    }
    if (['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) {
      return <FileAudio className="h-5 w-5 text-emerald-400" />;
    }
    if (['js', 'ts', 'jsx', 'tsx', 'html', 'css', 'json', 'py', 'cpp', 'c', 'rs', 'go'].includes(ext)) {
      return <FileCode className="h-5 w-5 text-sky-400" />;
    }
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 select-none animate-in fade-in duration-150">
      <div className="w-full max-w-2xl max-h-[85vh] bg-[#171414] border border-white/[0.08] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-stone-200">
        {/* Top Header */}
        <div className="h-14 px-4 border-b border-white/[0.06] flex items-center justify-between bg-[#1b1818]">
          <div className="flex items-center space-x-3">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Download className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm font-semibold text-white">Downloads</h2>
                {activeDownloads.length > 0 && (
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded-full font-medium animate-pulse">
                    {activeDownloads.length} active
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-400">Manage active downloads and file history</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleOpenFolder}
              className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-stone-300 hover:text-white border border-white/[0.06] text-xs font-medium transition-colors cursor-pointer"
              title="Open Downloads Folder in File Explorer"
            >
              <FolderOpen className="h-3.5 w-3.5 text-emerald-400" />
              <span>Open Folder</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="p-3 border-b border-white/[0.06] bg-[#141212] flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Search box */}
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
                className="absolute right-2.5 top-2.5 text-stone-500 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center space-x-1 bg-[#1e1b1b] p-0.5 rounded-lg border border-white/[0.06]">
            <button
              onClick={() => setFilterType('all')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                filterType === 'all'
                  ? 'bg-white/[0.12] text-white shadow-sm'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              All ({activeDownloads.length + downloadHistory.length})
            </button>
            <button
              onClick={() => setFilterType('active')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                filterType === 'active'
                  ? 'bg-emerald-500/20 text-emerald-300 shadow-sm'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              Active ({activeDownloads.length})
            </button>
            <button
              onClick={() => setFilterType('completed')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                filterType === 'completed'
                  ? 'bg-white/[0.12] text-white shadow-sm'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              Completed ({downloadHistory.length})
            </button>
          </div>

          {/* Clear History Button */}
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
          className="px-3 py-2 border-b border-white/[0.06] bg-[#121010] flex items-center gap-2 text-xs"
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

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {totalFilteredCount === 0 ? (
            <div className="py-16 text-center text-stone-500 flex flex-col items-center">
              <Download className="h-10 w-10 text-stone-600 mb-3" />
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
              {/* Section 1: Active Downloads */}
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
                      const percent =
                        item.totalBytes > 0
                          ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
                          : 0;

                      return (
                        <div
                          key={item.id}
                          className="bg-[#1c1919] border border-white/[0.08] hover:border-emerald-500/40 rounded-xl p-3 shadow-md transition-all space-y-2.5"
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

                            {/* Control buttons */}
                            <div className="flex items-center space-x-1 flex-shrink-0">
                              {item.isPaused ? (
                                <button
                                  onClick={() => handleResume(item.id)}
                                  className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition-colors"
                                  title="Resume Download"
                                >
                                  <Play className="h-3.5 w-3.5" />
                                </button>
                              ) : (
                                <button
                                  onClick={() => handlePause(item.id)}
                                  className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-stone-300 hover:text-white border border-white/[0.08] transition-colors"
                                  title="Pause Download"
                                >
                                  <Pause className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleCancel(item.id)}
                                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-stone-400 hover:text-rose-300 border border-white/[0.08] transition-colors"
                                title="Cancel Download"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Progress bar */}
                          <div className="space-y-1">
                            <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
                              {item.totalBytes > 0 ? (
                                <div
                                  className={`h-full transition-all duration-300 rounded-full ${
                                    item.isPaused
                                      ? 'bg-amber-400'
                                      : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                                  }`}
                                  style={{ width: `${percent}%` }}
                                />
                              ) : (
                                <div
                                  className={`h-full w-2/5 rounded-full ${
                                    item.isPaused
                                      ? 'bg-amber-400'
                                      : 'bg-gradient-to-r from-emerald-500 to-teal-400 animate-pulse'
                                  }`}
                                />
                              )}
                            </div>

                            <div className="flex items-center justify-between text-[10px] text-stone-400">
                              <div className="flex items-center space-x-2">
                                <span>
                                  {formatBytes(item.receivedBytes)}
                                  {item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)}` : ''}
                                </span>
                                {item.speed > 0 && !item.isPaused && (
                                  <>
                                    <span>•</span>
                                    <span className="text-emerald-400">{formatSpeed(item.speed)}</span>
                                  </>
                                )}
                              </div>
                              <span className="font-medium">
                                {item.isPaused ? (
                                  <span className="text-amber-400">Paused</span>
                                ) : item.totalBytes > 0 ? (
                                  `${percent}%`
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

              {/* Section 2: Completed Downloads */}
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
                              <div className="flex items-center space-x-2">
                                <h3
                                  className={`text-xs font-medium truncate ${
                                    exists ? 'text-stone-200 group-hover:text-white' : 'text-stone-500 line-through'
                                  }`}
                                  title={item.fileName}
                                >
                                  {item.fileName}
                                </h3>
                              </div>
                              <div className="flex items-center space-x-2 text-[10px] text-stone-500 mt-0.5">
                                <span>{formatBytes(item.totalBytes || item.receivedBytes)}</span>
                                <span>•</span>
                                <span>{formatTime(item.completedAt || item.startTime)}</span>
                                {!isComplete ? (
                                  <>
                                    <span>•</span>
                                    <span className="text-rose-400/80 capitalize">{item.state}</span>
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

                          {/* Actions */}
                          <div className="flex items-center space-x-1.5 flex-shrink-0">
                            {/* Retry Failed / Cancelled Download */}
                            {!isComplete && item.url && /^https?:\/\//i.test(item.url) && (
                              <button
                                onClick={async () => {
                                  const api = window.markAPI || window.electronAPI;
                                  await api?.startDownload?.(item.url);
                                  await handleRemoveHistoryItem(item.id);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-amber-200 border border-amber-500/30 text-xs font-medium transition-colors flex items-center space-x-1 cursor-pointer"
                                title="Retry download"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Retry</span>
                              </button>
                            )}

                            {/* Open File Button */}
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

                            {/* Show in Folder Button */}
                            <button
                              onClick={() => handleShowInFolder(item.savePath)}
                              className="p-1.5 rounded-lg hover:bg-white/[0.08] text-stone-400 hover:text-white border border-transparent hover:border-white/[0.06] transition-colors cursor-pointer"
                              title="Show in Folder"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                            </button>

                            {/* Copy URL Button */}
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

                            {/* Remove from history */}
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

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-white/[0.06] bg-[#141212] flex items-center justify-between text-[11px] text-stone-500">
          <span>Files are saved to your Downloads folder</span>
          <span className="text-[10px] text-stone-600 font-mono">Mark Browser Downloads</span>
        </div>
      </div>
    </div>
  );
};
