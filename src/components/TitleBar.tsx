import React, { useState, useEffect } from 'react';
import { Minus, Square, X, Sparkles, Settings as SettingsIcon, Layers } from 'lucide-react';

interface TitleBarProps {
  onOpenSettings: () => void;
  onToggleChatWithTabs: () => void;
  isChatOpen: boolean;
  activeTabsCount: number;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  onOpenSettings,
  onToggleChatWithTabs,
  isChatOpen,
  activeTabsCount
}) => {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (window.electronAPI) {
      window.electronAPI.isMaximized().then(setIsMaximized);
      const unsubscribe = window.electronAPI.onWindowStateChange((state) => {
        setIsMaximized(state.isMaximized);
      });
      return () => unsubscribe();
    }
  }, []);

  const handleMinimize = () => window.electronAPI?.minimize();
  const handleMaximize = () => {
    window.electronAPI?.maximize();
    setIsMaximized(!isMaximized);
  };
  const handleClose = () => window.electronAPI?.close();

  return (
    <header className="h-10 w-full flex items-center justify-between px-3 bg-[#0c0d12]/90 backdrop-blur-md border-b border-white/[0.06] text-xs text-slate-300 app-drag-region z-50">
      {/* Left: App Logo & Brand */}
      <div className="flex items-center space-x-2.5 app-no-drag">
        <div className="flex items-center space-x-1.5 font-semibold text-slate-100 tracking-wide">
          <div className="h-4 w-4 rounded-md bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-sm shadow-purple-500/20">
            <span className="text-[10px] font-black text-white">M</span>
          </div>
          <span className="text-sm font-bold bg-gradient-to-r from-slate-100 via-slate-200 to-slate-400 bg-clip-text text-transparent">
            Mark
          </span>
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            Dia Core
          </span>
        </div>
      </div>

      {/* Center: Quick Quick-Status / Active Tabs Indicator */}
      <div className="flex items-center space-x-2 app-no-drag">
        <button
          onClick={onToggleChatWithTabs}
          className={`flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all ${
            isChatOpen
              ? 'bg-purple-600/30 text-purple-200 border border-purple-500/40 shadow-sm shadow-purple-500/20'
              : 'bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.08]'
          }`}
          title="Chat across open tabs (Ctrl+J)"
        >
          <Sparkles className="h-3.5 w-3.5 text-purple-400 animate-pulse" />
          <span>Chat with Tabs</span>
          <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] font-mono">
            {activeTabsCount}
          </span>
        </button>
      </div>

      {/* Right: Settings & Window Controls */}
      <div className="flex items-center space-x-1 app-no-drag">
        <button
          onClick={onOpenSettings}
          className="p-1.5 hover:bg-white/[0.08] text-slate-400 hover:text-slate-200 rounded-md transition-colors mr-1"
          title="Settings & AI Keys"
        >
          <SettingsIcon className="h-3.5 w-3.5" />
        </button>

        {/* Windows 11 Native-Style Buttons */}
        <button
          onClick={handleMinimize}
          className="h-8 w-9 flex items-center justify-center hover:bg-white/[0.08] text-slate-400 hover:text-slate-100 transition-colors rounded-sm"
          title="Minimize"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={handleMaximize}
          className="h-8 w-9 flex items-center justify-center hover:bg-white/[0.08] text-slate-400 hover:text-slate-100 transition-colors rounded-sm"
          title="Maximize"
        >
          <Square className="h-3 w-3" />
        </button>
        <button
          onClick={handleClose}
          className="h-8 w-9 flex items-center justify-center hover:bg-red-500 hover:text-white text-slate-400 transition-colors rounded-sm"
          title="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
};
