import React, { useState, useEffect } from 'react';
import { Download, X, FolderOpen, ExternalLink } from 'lucide-react';
import { DownloadsManagerContent } from './DownloadsManagerContent';

interface DownloadsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenFullDownloads?: () => void;
}

export const DownloadsModal: React.FC<DownloadsModalProps> = ({
  isOpen,
  onClose,
  onOpenFullDownloads
}) => {
  const [activeCount, setActiveCount] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 select-none mark-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-[#171414] border border-white/[0.08] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-stone-200 mark-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="h-14 px-4 border-b border-white/[0.06] flex items-center justify-between bg-[#1b1818] shrink-0">
          <div className="flex items-center space-x-3">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Download className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm font-semibold text-white">Downloads</h2>
                {activeCount > 0 && (
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded-full font-medium animate-pulse">
                    {activeCount} active
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-400">Manage active downloads and file history</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {onOpenFullDownloads && (
              <button
                onClick={() => {
                  onClose();
                  onOpenFullDownloads();
                }}
                className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-stone-300 hover:text-white border border-white/[0.06] text-xs font-medium transition-colors cursor-pointer"
                title="Open full Downloads page in Settings"
              >
                <ExternalLink className="h-3.5 w-3.5 text-purple-400" />
                <span>Full View</span>
              </button>
            )}
            <button
              onClick={() => window.electronAPI?.openDownloadsFolder?.()}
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

        <DownloadsManagerContent
          active={isOpen}
          onCountsChange={(a) => setActiveCount(a)}
        />

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-white/[0.06] bg-[#141212] flex items-center justify-between text-[11px] text-stone-500 shrink-0">
          <span>Files are saved to your Downloads folder</span>
          <span className="font-mono text-stone-600">Mark Browser Downloads</span>
        </div>
      </div>
    </div>
  );
};
