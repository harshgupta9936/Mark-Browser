import React, { useState } from 'react';
import { X, Trash2, Check, Clock, AlertTriangle } from 'lucide-react';
import { ClearBrowsingDataOptions } from '../types/browser';

interface ClearBrowsingDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCleared?: () => void;
}

export const ClearBrowsingDataModal: React.FC<ClearBrowsingDataModalProps> = ({
  isOpen,
  onClose,
  onCleared
}) => {
  const [timeRange, setTimeRange] = useState<ClearBrowsingDataOptions['timeRange']>('1h');
  const [clearHistory, setClearHistory] = useState(true);
  const [clearCookies, setClearCookies] = useState(true);
  const [clearCache, setClearCache] = useState(true);
  const [clearDownloads, setClearDownloads] = useState(false);
  const [keepLogins, setKeepLogins] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    setStatusMsg(null);
    try {
      if (window.electronAPI?.clearBrowsingData) {
        const deletePromise = window.electronAPI.clearBrowsingData({
          timeRange,
          history: clearHistory,
          cookies: clearCookies,
          cache: clearCache,
          downloads: clearDownloads,
          keepLogins
        });
        const timeoutPromise = new Promise((resolve) => setTimeout(resolve, 5000));
        await Promise.race([deletePromise, timeoutPromise]);
      }
      setStatusMsg('Browsing data deleted successfully');
      setTimeout(() => {
        setIsDeleting(false);
        onCleared?.();
        onClose();
      }, 600);
    } catch (e: any) {
      setIsDeleting(false);
      setStatusMsg('Failed to delete: ' + (e.message || 'Unknown error'));
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-150 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#18181b] border border-white/10 rounded-2xl p-6 shadow-2xl text-stone-200 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-red-500/15 text-red-400">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Delete browsing data</h2>
              <p className="text-xs text-stone-400">Clear your local browsing footprint</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Time Range Pills */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-stone-400">Time range</label>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: '15m', label: 'Last 15 min' },
              { id: '1h', label: 'Last hour' },
              { id: '24h', label: 'Last 24 hours' },
              { id: '7d', label: 'Last 7 days' },
              { id: '4w', label: 'Last 4 weeks' },
              { id: 'all', label: 'All time' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTimeRange(t.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  timeRange === t.id
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-white/[0.05] text-stone-300 hover:bg-white/[0.1] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Options List */}
        <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-3.5 space-y-3 text-xs">
          {/* Browsing History */}
          <label className="flex items-start space-x-3 cursor-pointer group">
            <input
              type="checkbox"
              checked={clearHistory}
              onChange={(e) => setClearHistory(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-purple-500 bg-stone-800 border-white/20 cursor-pointer"
            />
            <div className="flex-1">
              <span className="font-medium text-stone-100 group-hover:text-white">Browsing history</span>
              <p className="text-[11px] text-stone-400 mt-0.5">Clears pages and searches from Mark History</p>
            </div>
          </label>

          {/* Cookies & Site Data */}
          <label className="flex items-start space-x-3 cursor-pointer group">
            <input
              type="checkbox"
              checked={clearCookies}
              onChange={(e) => setClearCookies(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-purple-500 bg-stone-800 border-white/20 cursor-pointer"
            />
            <div className="flex-1">
              <span className="font-medium text-stone-100 group-hover:text-white">Cookies and other site data</span>
              <p className="text-[11px] text-stone-400 mt-0.5">
                {keepLogins
                  ? 'Clears non-login & tracking cookies (keeps YouTube, Google & active logins)'
                  : 'Signs you out of all sites and clears local storage'}
              </p>
            </div>
          </label>

          {/* Keep Active Site Logins & Saved Passwords */}
          <label className="flex items-start space-x-3 cursor-pointer group pt-1 border-t border-white/[0.06]">
            <input
              type="checkbox"
              checked={keepLogins}
              onChange={(e) => setKeepLogins(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-emerald-500 bg-stone-800 border-white/20 cursor-pointer"
            />
            <div className="flex-1">
              <span className="font-medium text-emerald-300 group-hover:text-emerald-200">
                Keep active site logins (YouTube, Google & saved passwords)
              </span>
              <p className="text-[11px] text-stone-400 mt-0.5">
                Prevents signing out of Gmail/YouTube & signed-in sites. Saved passwords are always preserved.
              </p>
            </div>
          </label>

          {/* Cached Images & Files */}
          <label className="flex items-start space-x-3 cursor-pointer group">
            <input
              type="checkbox"
              checked={clearCache}
              onChange={(e) => setClearCache(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-purple-500 bg-stone-800 border-white/20 cursor-pointer"
            />
            <div className="flex-1">
              <span className="font-medium text-stone-100 group-hover:text-white">Cached images and files</span>
              <p className="text-[11px] text-stone-400 mt-0.5">Frees up disk space and forces fresh page reloads</p>
            </div>
          </label>

          {/* Download History */}
          <label className="flex items-start space-x-3 cursor-pointer group">
            <input
              type="checkbox"
              checked={clearDownloads}
              onChange={(e) => setClearDownloads(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-purple-500 bg-stone-800 border-white/20 cursor-pointer"
            />
            <div className="flex-1">
              <span className="font-medium text-stone-100 group-hover:text-white">Download history</span>
              <p className="text-[11px] text-stone-400 mt-0.5">Clears the download list (downloaded files stay on disk)</p>
            </div>
          </label>
        </div>

        {statusMsg && (
          <div className="text-xs text-center text-emerald-400 font-medium py-1 animate-pulse">
            {statusMsg}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end space-x-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="px-4 py-2 rounded-xl text-xs font-medium text-stone-300 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={isDeleting || (!clearHistory && !clearCookies && !clearCache && !clearDownloads)}
            className="px-4 py-2 rounded-xl text-xs font-medium bg-red-600 hover:bg-red-500 text-white shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
          >
            {isDeleting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Deleting...</span>
              </>
            ) : (
              <span>Delete data</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
