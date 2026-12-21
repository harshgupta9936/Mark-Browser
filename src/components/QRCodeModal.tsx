import React, { useState } from 'react';
import { X, Copy, Check, QrCode as QrIcon, ExternalLink } from 'lucide-react';

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  url: string;
  title?: string;
}

export const QRCodeModal: React.FC<QRCodeModalProps> = ({
  isOpen,
  onClose,
  url,
  title
}) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !url) return null;

  const handleCopy = () => {
    if (window.markAPI?.copyText) {
      window.markAPI.copyText(url);
    } else {
      navigator.clipboard?.writeText(url)?.catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Generate Google Charts QR code or fallback to standard data API
  const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(url)}`;

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-150 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-[#18181b] border border-white/10 rounded-2xl p-6 shadow-2xl text-stone-200 space-y-5 flex flex-col items-center text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="w-full flex items-center justify-between pb-2 border-b border-white/[0.08]">
          <div className="flex items-center space-x-2">
            <QrIcon className="h-4 w-4 text-purple-400" />
            <span className="text-sm font-semibold text-white">Scan QR Code</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-white hover:bg-white/[0.08] rounded-lg transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* QR Code Container */}
        <div className="p-4 bg-white rounded-2xl shadow-inner flex items-center justify-center">
          <img
            src={qrApiUrl}
            alt="Page QR Code"
            className="w-52 h-52 object-contain rounded-lg"
            loading="lazy"
          />
        </div>

        {/* Page Title & URL */}
        <div className="w-full space-y-1">
          <p className="text-xs font-semibold text-white truncate max-w-full px-2" title={title || url}>
            {title || url}
          </p>
          <p className="text-[11px] text-stone-400 truncate max-w-full px-2 font-mono" title={url}>
            {url}
          </p>
        </div>

        {/* Copy Link Button */}
        <button
          onClick={handleCopy}
          className="w-full py-2.5 px-4 bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium rounded-xl transition-all flex items-center justify-center space-x-2 shadow-lg"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-white" />
              <span>Copied Link!</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-white" />
              <span>Copy Link</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
