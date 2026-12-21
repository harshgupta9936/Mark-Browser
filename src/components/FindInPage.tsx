import React, { useState, useEffect, useRef } from 'react';
import { Search, ChevronUp, ChevronDown, X } from 'lucide-react';

interface FindInPageProps {
  isOpen: boolean;
  onClose: () => void;
  webviewEl?: any;
}

export const FindInPage: React.FC<FindInPageProps> = ({
  isOpen,
  onClose
}) => {
  const [searchText, setSearchText] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [totalMatches, setTotalMatches] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 50);
      const syncRect = () => {
        if (barRef.current) {
          const r = barRef.current.getBoundingClientRect();
          window.markAPI?.setOverlayOpen?.('find-in-page', true, {
            x: Math.max(0, r.left),
            y: Math.max(0, r.top),
            width: r.width,
            height: r.height,
            radius: 12
          });
        }
      };
      const raf = requestAnimationFrame(syncRect);
      const ro = new ResizeObserver(syncRect);
      if (barRef.current) ro.observe(barRef.current);
      return () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        window.markAPI?.setOverlayOpen?.('find-in-page', false);
      };
    } else {
      setSearchText('');
      setMatchIndex(0);
      setTotalMatches(0);
      window.markAPI?.setOverlayOpen?.('find-in-page', false);
      window.markAPI?.stopFindInPage?.();
    }
  }, [isOpen]);

  // Listen to found-in-page results from Rust child webview
  useEffect(() => {
    const unsub = window.markAPI?.onFoundInPage?.((res) => {
      setMatchIndex(res.activeMatchOrdinal || 0);
      setTotalMatches(res.numberOfMatches || 0);
    });
    return () => {
      unsub?.();
    };
  }, []);

  const executeSearch = (text: string, forward = true, findNext = false) => {
    if (!text.trim()) {
      window.markAPI?.stopFindInPage?.();
      setMatchIndex(0);
      setTotalMatches(0);
      return;
    }
    window.markAPI?.findInPage?.(text, { forward, findNext });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setSearchText(text);
    executeSearch(text, true, false);
  };

  const handleNext = () => {
    executeSearch(searchText, true, true);
  };

  const handlePrev = () => {
    executeSearch(searchText, false, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        handlePrev();
      } else {
        handleNext();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      ref={barRef}
      className="fixed top-12 right-5 z-50 flex items-center bg-[#1c1917] border border-white/15 rounded-xl shadow-2xl px-3 py-1.5 text-stone-200 space-x-1.5 animate-in fade-in duration-100 select-none"
    >
      <Search className="h-3.5 w-3.5 text-stone-400 shrink-0 ml-0.5" />
      <input
        ref={inputRef}
        type="text"
        value={searchText}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        placeholder="Find in page..."
        className="w-40 bg-transparent text-xs text-white placeholder-stone-500 focus:outline-none"
      />

      {/* Match Count */}
      <span className="text-[11px] font-mono text-stone-400 px-1.5 min-w-[36px] text-center select-none">
        {searchText ? `${matchIndex}/${totalMatches}` : ''}
      </span>

      {/* Navigation Buttons */}
      <button
        type="button"
        onClick={handlePrev}
        disabled={!totalMatches}
        className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
        title="Previous match (Shift+Enter)"
      >
        <ChevronUp className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={handleNext}
        disabled={!totalMatches}
        className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
        title="Next match (Enter)"
      >
        <ChevronDown className="h-3.5 w-3.5" />
      </button>

      <div className="w-[1px] h-3.5 bg-white/10 mx-0.5" />

      {/* Close Button */}
      <button
        type="button"
        onClick={onClose}
        className="p-1 rounded hover:bg-white/10 text-stone-400 hover:text-white transition-colors cursor-pointer"
        title="Close (Esc)"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
