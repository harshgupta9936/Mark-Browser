import React, { useState, useEffect, useRef } from 'react';
import { X, Smile, Edit2, RotateCcw } from 'lucide-react';

export interface TabCustomizeModalState {
  isOpen: boolean;
  mode: 'rename' | 'icon';
  tabId: string;
  initialValue: string;
  fallbackTitle?: string;
}

interface TabCustomizeModalProps {
  state: TabCustomizeModalState;
  onClose: () => void;
  onSave: (tabId: string, mode: 'rename' | 'icon', value: string) => void;
}

const QUICK_ICONS = [
  '⭐', '🚀', '📄', '💼', '📌', '⚡', '🎵', '🎬',
  '📚', '💡', '🔥', '🛡️', '🌐', '💻', '🧠', '🎨'
];

export const TabCustomizeModal: React.FC<TabCustomizeModalProps> = ({
  state,
  onClose,
  onSave
}) => {
  const [value, setValue] = useState(state.initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.isOpen) {
      setValue(state.initialValue);
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [state.isOpen, state.initialValue, state.tabId, state.mode]);

  useEffect(() => {
    if (!state.isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.isOpen, onClose]);

  if (!state.isOpen) return null;

  const isRename = state.mode === 'rename';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(state.tabId, state.mode, value.trim());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-[#18181b] border border-white/10 rounded-2xl p-5 shadow-2xl text-stone-200 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
          <div className="flex items-center space-x-2">
            {isRename ? (
              <Edit2 className="h-4 w-4 text-purple-400" />
            ) : (
              <Smile className="h-4 w-4 text-amber-400" />
            )}
            <span className="text-sm font-semibold text-white">
              {isRename ? 'Rename Tab' : 'Change Tab Icon'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-stone-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isRename && (
            <div className="grid grid-cols-8 gap-1.5">
              {QUICK_ICONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onSave(state.tabId, 'icon', emoji);
                    onClose();
                  }}
                  className={`h-9 rounded-xl flex items-center justify-center text-base border transition-all cursor-pointer ${
                    value === emoji
                      ? 'bg-purple-500/20 border-purple-400/50 scale-105'
                      : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.06]'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] text-stone-400 block">
              {isRename ? 'Custom title' : 'Or enter any emoji / symbol'}
            </label>
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={isRename ? (state.fallbackTitle || 'Enter tab title...') : 'e.g. ⭐ or 📁'}
              className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 focus:border-purple-400/60 focus:outline-none text-xs text-white placeholder-stone-500"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => {
                onSave(state.tabId, state.mode, '');
                onClose();
              }}
              className="px-3 py-1.5 rounded-xl text-xs text-stone-400 hover:text-white hover:bg-white/[0.06] flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset default</span>
            </button>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl text-xs text-stone-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl text-xs font-medium bg-purple-600 hover:bg-purple-500 text-white shadow-md transition-colors cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
