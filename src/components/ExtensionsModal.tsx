import React from 'react';
import { DiaExtensionsPage } from './DiaExtensionsPage';
import { X } from 'lucide-react';

interface ExtensionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenWebStore: (url: string) => void;
  initialSelectedExtensionId?: string | null;
}

export const ExtensionsModal: React.FC<ExtensionsModalProps> = ({
  isOpen,
  onClose,
  onOpenWebStore
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 sm:p-6 select-none animate-in fade-in duration-150">
      <div className="w-full max-w-5xl h-[88vh] bg-[#0d0b0c] border border-white/[0.1] rounded-3xl shadow-2xl flex flex-col overflow-hidden relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 z-20 p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-stone-300 hover:text-white transition-all cursor-pointer shadow-md"
          title="Close extensions"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex-1 w-full h-full overflow-hidden">
          <DiaExtensionsPage
            onNavigateToUrl={(url) => {
              onOpenWebStore(url);
              onClose();
            }}
            onClose={onClose}
            isTabMode={false}
          />
        </div>
      </div>
    </div>
  );
};
