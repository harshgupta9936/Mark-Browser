import React, { useEffect, useState } from 'react';
import { Download, AlertTriangle, ArrowDownToLine, Power } from 'lucide-react';
import { DownloadItemInfo } from '../types/browser';

interface DownloadExitModalProps {
  isOpen: boolean;
  initialDownloads: DownloadItemInfo[];
  onContinueDownloading: () => void;
  onQuit: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export const DownloadExitModal: React.FC<DownloadExitModalProps> = ({
  isOpen,
  initialDownloads,
  onContinueDownloading,
  onQuit,
}) => {
  const [items, setItems] = useState<DownloadItemInfo[]>(initialDownloads);

  useEffect(() => {
    setItems(initialDownloads);
  }, [initialDownloads, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const refreshActive = async () => {
      try {
        const data = await window.electronAPI?.getDownloads?.();
        if (data?.active) {
          setItems(data.active.filter((d) => d.state === 'progressing' || d.state === 'paused'));
        }
      } catch {}
    };

    const unsubProg = window.electronAPI?.onDownloadProgress?.((item) => {
      setItems((prev) => {
        const next = prev.filter((d) => d.id !== item.id);
        if (item.state === 'progressing' || item.state === 'paused') {
          next.unshift(item);
        }
        return next;
      });
    });

    const unsubDone = window.electronAPI?.onDownloadComplete?.((item) => {
      setItems((prev) => prev.filter((d) => d.id !== item.id));
    });

    refreshActive();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onContinueDownloading();
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      unsubProg?.();
      unsubDone?.();
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onContinueDownloading]);

  if (!isOpen) return null;

  const activeCount = items.length;
  const heading =
    activeCount === 1
      ? '1 download in progress'
      : activeCount > 1
        ? `${activeCount} downloads in progress`
        : 'All downloads finished';

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-150 select-none"
      onClick={onContinueDownloading}
    >
      <div
        className="w-full max-w-md bg-[#18181b] border border-white/10 rounded-2xl p-6 shadow-2xl text-stone-200 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start space-x-3 pb-3 border-b border-white/[0.08]">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-white">{heading}</h2>
            <p className="text-xs text-stone-400 mt-0.5">
              {activeCount > 0
                ? 'Closing the browser now will cancel active downloads. Do you want to continue downloading or quit?'
                : 'Your downloads have completed. You can now quit safely or return to the browser.'}
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-3 space-y-2.5 max-h-44 overflow-y-auto">
            {items.map((dl) => {
              const pct =
                dl.totalBytes > 0
                  ? Math.min(100, Math.round((dl.receivedBytes / dl.totalBytes) * 100))
                  : null;
              return (
                <div key={dl.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Download className="h-3.5 w-3.5 text-purple-400 shrink-0" />
                      <span className="font-medium text-stone-100 truncate">{dl.fileName}</span>
                    </div>
                    <span className="text-[11px] text-stone-400 shrink-0">
                      {dl.state === 'paused'
                        ? 'Paused'
                        : pct !== null
                          ? `${pct}% (${formatBytes(dl.receivedBytes)} / ${formatBytes(dl.totalBytes)})`
                          : formatBytes(dl.receivedBytes)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        dl.state === 'paused' ? 'bg-amber-400' : 'bg-purple-500'
                      }`}
                      style={{ width: `${pct !== null ? pct : 35}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-end space-x-2.5 pt-1">
          <button
            type="button"
            onClick={onContinueDownloading}
            autoFocus
            className="px-4 py-2 rounded-xl text-xs font-medium bg-purple-600 hover:bg-purple-500 text-white shadow-lg transition-all flex items-center space-x-1.5 cursor-pointer"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            <span>Continue downloading</span>
          </button>
          <button
            type="button"
            onClick={onQuit}
            className="px-4 py-2 rounded-xl text-xs font-medium bg-red-600/90 hover:bg-red-500 text-white shadow-lg transition-all flex items-center space-x-1.5 cursor-pointer"
          >
            <Power className="h-3.5 w-3.5" />
            <span>Quit</span>
          </button>
        </div>
      </div>
    </div>
  );
};
