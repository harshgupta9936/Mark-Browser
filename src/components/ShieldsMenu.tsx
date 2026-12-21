import React, { useState, useEffect } from 'react';
import { Shield, ShieldCheck, ShieldAlert, Zap, Globe, Check, Lock } from 'lucide-react';

export const ShieldsMenu: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [blockedCount, setBlockedCount] = useState(0);

  useEffect(() => {
    // 1. Fetch initial status from main process
    if (window.electronAPI?.getShieldsStatus) {
      window.electronAPI.getShieldsStatus().then((status) => {
        setIsEnabled(status.isEnabled);
        setBlockedCount(status.totalBlocked);
      });
    }

    // 2. Listen to real-time blocked ads
    if (window.electronAPI?.onShieldsUpdate) {
      const unsubscribe = window.electronAPI.onShieldsUpdate((stats) => {
        setBlockedCount(stats.totalBlocked);
      });
      return () => unsubscribe();
    }
  }, []);

  const handleToggle = () => {
    const next = !isEnabled;
    setIsEnabled(next);
    window.electronAPI?.toggleShields(next);
  };

  const estTimeSaved = (blockedCount * 0.08).toFixed(1);
  const estDataSaved = (blockedCount * 0.15).toFixed(1);

  return (
    <div className="relative">
      {/* Blended TopBar Shield Button (Clean, subtle & non-flashy) */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center space-x-1.5 px-2 py-1 rounded hover:bg-white/[0.08] text-stone-400 hover:text-stone-200 transition-colors mr-1 app-no-drag"
        style={{ WebkitAppRegion: 'no-drag' } as any}
        title="Mark Shields (Built-in Ad & Tracker Blocker)"
      >
        <Shield className={`h-3.5 w-3.5 ${isEnabled ? 'text-stone-300' : 'text-stone-500'}`} />
        {blockedCount > 0 && (
          <span className="text-[10px] text-stone-400 font-mono">{blockedCount}</span>
        )}
      </button>

      {/* Floating Brave Shields Popover */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          <div className="absolute right-0 top-8 w-72 bg-[#1a1717] border border-white/[0.08] rounded-2xl p-4 shadow-2xl z-50 text-xs space-y-4 animate-in fade-in zoom-in-95 duration-150 select-text">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center space-x-2">
                <div className={`p-1.5 rounded-lg ${isEnabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-stone-800 text-stone-400'}`}>
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-stone-100 text-xs flex items-center space-x-1.5">
                    <span>Mark Shields</span>
                    {isEnabled && (
                      <span className="text-[9px] uppercase px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Active
                      </span>
                    )}
                  </h3>
                  <p className="text-[10px] text-stone-400">EasyList & uBlock Origin Engine</p>
                </div>
              </div>
            </div>

            {/* Main Toggle Switch */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.04]">
              <div>
                <p className="font-medium text-stone-200 text-xs">Trackers & Ads Blocking</p>
                <p className="text-[10px] text-stone-400">
                  {isEnabled ? 'Blocking ads, popups & trackers' : 'Shields are disabled'}
                </p>
              </div>

              {/* iOS / Brave style toggle switch */}
              <button
                type="button"
                onClick={handleToggle}
                className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                  isEnabled ? 'bg-emerald-500 justify-end' : 'bg-stone-700 justify-start'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-white shadow-md transform transition-transform" />
              </button>
            </div>

            {/* Live Stats Grid */}
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.04] space-y-0.5">
                <p className="text-base font-bold text-emerald-400 font-mono">{blockedCount}</p>
                <p className="text-[10px] text-stone-400">Ads Blocked</p>
              </div>

              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.04] space-y-0.5">
                <p className="text-base font-bold text-sky-400 font-mono">{estTimeSaved}s</p>
                <p className="text-[10px] text-stone-400">Time Saved</p>
              </div>
            </div>

            <div className="p-2 rounded-lg bg-black/20 text-[10px] text-stone-400 flex items-center space-x-1.5 border border-white/[0.03]">
              <Zap className="h-3 w-3 text-amber-400 flex-shrink-0" />
              <span>Est. {estDataSaved} MB bandwidth saved across tabs</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
