import React, { useState, useEffect, useRef } from 'react';
import { X, Smile, Edit2, RotateCcw, Upload } from 'lucide-react';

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

function isImageIconValue(val: string): boolean {
  return /^(data:image\/|https?:\/\/)/i.test(val.trim());
}

async function fileToCompactIconDataUrl(file: File): Promise<string> {
  if (file.type === 'image/svg+xml' && file.size <= 150 * 1024) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read SVG file'));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        try {
          const size = 64;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(src);
            return;
          }
          ctx.clearRect(0, 0, size, size);
          const ratio = Math.min(size / (img.width || size), size / (img.height || size));
          const drawW = (img.width || size) * ratio;
          const drawH = (img.height || size) * ratio;
          const dx = (size - drawW) / 2;
          const dy = (size - drawH) / 2;
          ctx.drawImage(img, dx, dy, drawW, drawH);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(src);
        }
      };
      img.onerror = () => reject(new Error('Unsupported image format'));
      img.src = src;
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export const TabCustomizeModal: React.FC<TabCustomizeModalProps> = ({
  state,
  onClose,
  onSave
}) => {
  const [value, setValue] = useState(state.initialValue);
  const [uploadError, setUploadError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.isOpen) {
      setValue(state.initialValue);
      setUploadError('');
      if (state.mode === 'rename' || !isImageIconValue(state.initialValue)) {
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 20);
      }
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
  const isUploadedImg = !isRename && isImageIconValue(value);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|svg|ico|gif)$/i.test(file.name)) {
      setUploadError('Please pick an image file (PNG, JPG, WebP, SVG, or ICO).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image must be under 5 MB.');
      return;
    }
    try {
      setUploadError('');
      const dataUrl = await fileToCompactIconDataUrl(file);
      setValue(dataUrl);
    } catch (err: any) {
      setUploadError(err?.message || 'Could not load image.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(state.tabId, state.mode, value.trim());
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none mark-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-[#18181b] border border-white/10 rounded-2xl p-5 shadow-2xl text-stone-200 space-y-4 mark-modal-pop"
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
            <>
              {/* Upload Custom Image Icon */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                <div className="w-11 h-11 rounded-xl bg-black/40 border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                  {isUploadedImg ? (
                    <img src={value} alt="Custom icon preview" className="w-7 h-7 object-contain rounded-sm" />
                  ) : value ? (
                    <span className="text-xl">{value}</span>
                  ) : (
                    <Upload className="h-4 w-4 text-stone-500" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium text-white">Upload custom icon</div>
                  <div className="text-[10.5px] text-stone-400">PNG, JPG, WebP, SVG, or ICO</div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/40 text-purple-200 text-xs font-medium transition-colors cursor-pointer shrink-0"
                >
                  Choose
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.ico"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
              {uploadError && (
                <p className="text-[11px] text-rose-400 -mt-2">{uploadError}</p>
              )}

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
            </>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] text-stone-400 block">
              {isRename ? 'Custom title' : 'Or enter an emoji / symbol'}
            </label>
            <input
              ref={inputRef}
              type="text"
              value={isUploadedImg ? '' : value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={
                isRename
                  ? (state.fallbackTitle || 'Enter tab title...')
                  : isUploadedImg
                  ? 'Custom image selected (click Save)'
                  : 'e.g. ⭐ or 📁'
              }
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
