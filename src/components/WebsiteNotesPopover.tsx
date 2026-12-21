import React, { useEffect, useRef, useState } from 'react';
import { StickyNote, X, Trash2, Copy, Check } from 'lucide-react';

const NOTES_STORAGE_KEY = 'mark_site_notes';

function getHostKey(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function loadAllNotes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSiteNote(host: string, text: string) {
  if (!host) return;
  try {
    const all = loadAllNotes();
    if (text.trim()) {
      all[host] = text;
    } else {
      delete all[host];
    }
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(all));
  } catch {}
}

interface WebsiteNotesPopoverProps {
  isOpen: boolean;
  currentUrl: string;
  onClose: () => void;
  anchorRect?: { left: number; top: number };
}

export const WebsiteNotesPopover: React.FC<WebsiteNotesPopoverProps> = ({
  isOpen,
  currentUrl,
  onClose,
  anchorRect,
}) => {
  const host = getHostKey(currentUrl);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      window.markAPI?.setOverlayOpen?.('site-notes', false);
      return;
    }
    const all = loadAllNotes();
    setNote(host ? all[host] || '' : '');

    const syncRect = () => {
      if (!cardRef.current) return;
      const r = cardRef.current.getBoundingClientRect();
      window.markAPI?.setOverlayOpen?.('site-notes', true, {
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        radius: 16,
      });
    };
    const raf = requestAnimationFrame(syncRect);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncRect) : null;
    if (cardRef.current && ro) ro.observe(cardRef.current);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.markAPI?.setOverlayOpen?.('site-notes', false);
    };
  }, [isOpen, host]);

  if (!isOpen) return null;

  const handleChange = (val: string) => {
    setNote(val);
    saveSiteNote(host, val);
  };

  const handleClear = () => {
    setNote('');
    saveSiteNote(host, '');
  };

  const handleCopy = () => {
    if (!note) return;
    window.markAPI?.copyText?.(note);
    try {
      navigator.clipboard?.writeText(note)?.catch?.(() => {});
    } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const leftPos = Math.max(12, Math.min(anchorRect?.left ?? window.innerWidth - 340, window.innerWidth - 340));
  const topPos = Math.max(42, anchorRect?.top ?? 42);

  return (
    <>
      <div className="fixed inset-0 z-40" onPointerDown={onClose} />
      <div
        ref={cardRef}
        style={{ left: `${leftPos}px`, top: `${topPos}px` }}
        className="fixed z-50 w-80 bg-[#191618] border border-white/[0.1] rounded-2xl shadow-2xl p-3.5 text-xs text-stone-200 space-y-2.5 select-none animate-in fade-in duration-100"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
          <div className="flex items-center space-x-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-300 shrink-0">
              <StickyNote className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-white">Site Notes</div>
              <div className="text-[10px] text-stone-400 truncate">{host || 'Browser Note'}</div>
            </div>
          </div>
          <div className="flex items-center space-x-1">
            {note && (
              <>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                  title="Copy note"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="p-1 rounded-lg text-stone-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  title="Clear note"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              title="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <textarea
          value={note}
          onChange={(e) => handleChange(e.target.value)}
          placeholder={`Write quick notes for ${host || 'this page'}... (auto-saved locally)`}
          rows={6}
          autoFocus
          className="w-full bg-black/30 border border-white/[0.08] focus:border-amber-400/50 rounded-xl p-2.5 text-xs text-stone-100 placeholder-stone-500 focus:outline-none resize-none select-text leading-relaxed"
        />

        <div className="flex items-center justify-between text-[10px] text-stone-500">
          <span>Auto-saved per website</span>
          <span>{note.length} chars</span>
        </div>
      </div>
    </>
  );
};
