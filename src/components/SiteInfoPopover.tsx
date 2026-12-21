import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  AlertTriangle,
  Shield,
  Camera,
  Mic,
  MapPin,
  Bell,
  Clipboard,
  CheckCircle2,
  X
} from 'lucide-react';

export type SitePermKind = 'camera' | 'microphone' | 'geolocation' | 'notifications' | 'clipboard';
export type SitePermState = 'ask' | 'allow' | 'deny';

export interface SiteInfoData {
  url: string;
  host: string;
  origin: string;
  isHttps: boolean;
  isInternal: boolean;
  certValid: boolean;
  zoom: number;
  permissions: Record<SitePermKind, SitePermState>;
}

interface SiteInfoPopoverProps {
  isOpen: boolean;
  currentUrl: string;
  isSiteShieldActive: boolean;
  onToggleSiteShield: () => void;
  onClose: () => void;
  anchorRect?: { left: number; top: number };
}

const PERMISSION_ROWS: { key: SitePermKind; label: string; icon: React.ReactNode }[] = [
  { key: 'geolocation', label: 'Location', icon: <MapPin className="h-3.5 w-3.5 text-sky-400" /> },
  { key: 'camera', label: 'Camera', icon: <Camera className="h-3.5 w-3.5 text-purple-400" /> },
  { key: 'microphone', label: 'Microphone', icon: <Mic className="h-3.5 w-3.5 text-amber-400" /> },
  { key: 'notifications', label: 'Notifications', icon: <Bell className="h-3.5 w-3.5 text-emerald-400" /> },
  { key: 'clipboard', label: 'Clipboard', icon: <Clipboard className="h-3.5 w-3.5 text-stone-300" /> }
];

export const SiteInfoPopover: React.FC<SiteInfoPopoverProps> = ({
  isOpen,
  currentUrl,
  isSiteShieldActive,
  onToggleSiteShield,
  onClose,
  anchorRect
}) => {
  const [info, setInfo] = useState<SiteInfoData | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      window.markAPI?.setOverlayOpen?.('site-info', false);
      return;
    }

    let cancelled = false;
    const api = window.markAPI || window.electronAPI;
    api?.getSiteInfo?.(currentUrl).then((res) => {
      if (!cancelled && res) {
        setInfo(res as SiteInfoData);
      }
    });

    const syncRect = () => {
      if (!cardRef.current) return;
      const r = cardRef.current.getBoundingClientRect();
      window.markAPI?.setOverlayOpen?.('site-info', true, {
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
        radius: 16
      });
    };
    const raf = requestAnimationFrame(syncRect);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncRect) : null;
    if (cardRef.current && ro) ro.observe(cardRef.current);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.markAPI?.setOverlayOpen?.('site-info', false);
    };
  }, [isOpen, currentUrl]);

  if (!isOpen) return null;

  const isHttps = info ? info.isHttps : currentUrl.startsWith('https://');
  const isInternal = info ? info.isInternal : currentUrl.startsWith('mark:') || currentUrl.startsWith('about:');
  const certValid = info ? info.certValid : isHttps;
  const hostLabel = info?.host || (() => {
    try {
      return new URL(currentUrl).hostname;
    } catch {
      return currentUrl;
    }
  })();

  const handleSetPermission = async (kind: SitePermKind, state: SitePermState) => {
    const api = window.markAPI || window.electronAPI;
    await api?.setSitePermission?.(currentUrl, kind, state);
    setInfo((prev) =>
      prev
        ? {
            ...prev,
            permissions: { ...prev.permissions, [kind]: state }
          }
        : prev
    );
  };

  const leftPos = Math.max(12, Math.min((anchorRect?.left ?? 260), window.innerWidth - 340));
  const topPos = Math.max(42, (anchorRect?.top ?? 42));

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onPointerDown={onClose}
      />
      <div
        ref={cardRef}
        style={{ left: `${leftPos}px`, top: `${topPos}px` }}
        className="fixed z-50 w-80 bg-[#191618] border border-white/[0.1] rounded-2xl shadow-2xl p-3.5 text-xs text-stone-200 space-y-3 select-none animate-in fade-in duration-100"
      >
        {/* Site Security Header */}
        <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
          <div className="flex items-start space-x-2.5 min-w-0">
            <div
              className={`p-2 rounded-xl shrink-0 ${
                isInternal
                  ? 'bg-purple-500/15 text-purple-300'
                  : certValid
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              {certValid || isInternal ? (
                <Lock className="h-4 w-4" />
              ) : (
                <AlertTriangle className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-white truncate" title={hostLabel}>
                {hostLabel || 'Mark Browser'}
              </div>
              <div
                className={`text-[11px] flex items-center space-x-1 mt-0.5 ${
                  isInternal
                    ? 'text-purple-300'
                    : certValid
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                {isInternal ? (
                  <span>Internal Mark browser page</span>
                ) : certValid ? (
                  <>
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span>Connection is secure (TLS verified)</span>
                  </>
                ) : (
                  <span>{isHttps ? 'Certificate issue detected' : 'Connection is not secure (HTTP)'}</span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Shields quick toggle for this site */}
        {!isInternal && (
          <div className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
            <div className="flex items-center space-x-2">
              <Shield className={`h-3.5 w-3.5 ${isSiteShieldActive ? 'text-emerald-400' : 'text-stone-500'}`} />
              <div>
                <div className="font-medium text-stone-200">Mark Shields</div>
                <div className="text-[10px] text-stone-500">
                  {isSiteShieldActive ? 'Trackers & ads blocked' : 'Paused for this site'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleSiteShield}
              className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors cursor-pointer ${
                isSiteShieldActive ? 'bg-emerald-500 justify-end' : 'bg-stone-700 justify-start'
              }`}
            >
              <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
            </button>
          </div>
        )}

        {/* Per-site Hardware & Web Permissions */}
        {!isInternal && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 px-1">
              Site Permissions
            </div>
            <div className="space-y-1">
              {PERMISSION_ROWS.map((row) => {
                const currentVal: SitePermState = info?.permissions?.[row.key] || 'ask';
                return (
                  <div
                    key={row.key}
                    className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/[0.03]"
                  >
                    <div className="flex items-center space-x-2 text-stone-300">
                      {row.icon}
                      <span className="text-[11px] font-medium">{row.label}</span>
                    </div>
                    <div className="flex items-center bg-black/40 rounded-lg p-0.5 border border-white/[0.06] text-[10px]">
                      {(['ask', 'allow', 'deny'] as SitePermState[]).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => handleSetPermission(row.key, opt)}
                          className={`px-2 py-0.5 rounded-md capitalize transition-colors cursor-pointer ${
                            currentVal === opt
                              ? opt === 'allow'
                                ? 'bg-emerald-500/25 text-emerald-300 font-semibold'
                                : opt === 'deny'
                                ? 'bg-rose-500/25 text-rose-300 font-semibold'
                                : 'bg-white/[0.12] text-white font-semibold'
                              : 'text-stone-500 hover:text-stone-300'
                          }`}
                        >
                          {opt === 'deny' ? 'Block' : opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </>
  );
};

