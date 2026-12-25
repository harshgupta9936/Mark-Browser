import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, Search, ClipboardPaste } from 'lucide-react';

interface SelectionContextMenuProps {
  onSearchSelection: (query: string) => void;
}

type EditableEl = HTMLInputElement | HTMLTextAreaElement;

interface MenuState {
  isOpen: boolean;
  x: number;
  y: number;
  text: string;
  isEditable: boolean;
  clipboardText: string;
  clipboardChecked: boolean;
}

function isEditableTextControl(target: EventTarget | null): target is EditableEl {
  if (target instanceof HTMLTextAreaElement) {
    return !target.disabled && !target.readOnly;
  }
  if (target instanceof HTMLInputElement) {
    const blocked = new Set(['checkbox', 'radio', 'range', 'file', 'button', 'submit', 'reset', 'color', 'date', 'time']);
    return !target.disabled && !target.readOnly && !blocked.has((target.type || 'text').toLowerCase());
  }
  return false;
}

function getSelectedText(target: EventTarget | null): string {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    const start = target.selectionStart;
    const end = target.selectionEnd;
    if (typeof start === 'number' && typeof end === 'number' && end > start) {
      return target.value.slice(start, end).trim();
    }
    return '';
  }
  try {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) {
      return sel.toString().trim();
    }
  } catch {}
  return '';
}

async function readSystemClipboard(): Promise<string> {
  const api = window.markAPI || window.electronAPI;
  if (api?.readClipboardText) {
    try {
      const txt = await api.readClipboardText();
      if (typeof txt === 'string') return txt;
    } catch {}
  }
  try {
    if (navigator.clipboard?.readText) {
      return (await navigator.clipboard.readText()) || '';
    }
  } catch {}
  return '';
}

function insertTextIntoEditable(el: EditableEl, text: string, selStart: number | null, selEnd: number | null) {
  el.focus();
  const cur = el.value;
  const start = typeof selStart === 'number' ? selStart : cur.length;
  const end = typeof selEnd === 'number' ? selEnd : start;
  const nextVal = cur.slice(0, start) + text + cur.slice(end);
  const nextCaret = start + text.length;

  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) {
    setter.call(el, nextVal);
  } else {
    el.value = nextVal;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  try {
    el.setSelectionRange(nextCaret, nextCaret);
  } catch {}
}

export const SelectionContextMenu: React.FC<SelectionContextMenuProps> = ({
  onSearchSelection,
}) => {
  const [menu, setMenu] = useState<MenuState>({
    isOpen: false,
    x: 0,
    y: 0,
    text: '',
    isEditable: false,
    clipboardText: '',
    clipboardChecked: false,
  });
  const menuRef = useRef<HTMLDivElement>(null);
  const editableTargetRef = useRef<EditableEl | null>(null);
  const editableSelRef = useRef<{ start: number | null; end: number | null }>({ start: null, end: null });
  const openSeqRef = useRef(0);

  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) {
        return;
      }
      const editable = isEditableTextControl(e.target);
      const selected = getSelectedText(e.target);
      if (!selected && !editable) {
        setMenu((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      if (editable) {
        const el = e.target as EditableEl;
        editableTargetRef.current = el;
        editableSelRef.current = { start: el.selectionStart, end: el.selectionEnd };
      } else {
        editableTargetRef.current = null;
        editableSelRef.current = { start: null, end: null };
      }

      const seq = ++openSeqRef.current;
      setMenu({
        isOpen: true,
        x: e.clientX,
        y: e.clientY,
        text: selected,
        isEditable: editable,
        clipboardText: '',
        clipboardChecked: !editable,
      });

      if (editable) {
        readSystemClipboard().then((clip) => {
          if (openSeqRef.current !== seq) return;
          setMenu((prev) => ({
            ...prev,
            clipboardText: clip,
            clipboardChecked: true,
          }));
        });
      }
    };

    const close = () => {
      openSeqRef.current++;
      setMenu((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        close();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const unsubGlobal = window.markAPI?.onGlobalPointerDown?.(close);

    window.addEventListener('contextmenu', handleContextMenu, true);
    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);

    return () => {
      unsubGlobal?.();
      window.removeEventListener('contextmenu', handleContextMenu, true);
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);

  useLayoutEffect(() => {
    if (!menu.isOpen) {
      window.markAPI?.setOverlayOpen?.('selection-context-menu', false);
      return;
    }
    const el = menuRef.current;
    if (!el) return;
    const rawW = el.offsetWidth || 196;
    const rawH = el.offsetHeight || 110;
    const clampedX = Math.max(8, Math.min(menu.x, window.innerWidth - rawW - 8));
    const clampedY = Math.max(8, Math.min(menu.y, window.innerHeight - rawH - 8));
    el.style.left = `${clampedX}px`;
    el.style.top = `${clampedY}px`;
    const r = el.getBoundingClientRect();
    window.markAPI?.setOverlayOpen?.('selection-context-menu', true, {
      x: Math.max(0, r.left),
      y: Math.max(0, r.top),
      width: r.width,
      height: r.height,
      radius: 12,
    });
  }, [menu.isOpen, menu.x, menu.y, menu.text, menu.isEditable, menu.clipboardChecked]);

  if (!menu.isOpen) return null;

  const hasSelection = Boolean(menu.text);
  const canPaste = menu.isEditable && menu.clipboardChecked && menu.clipboardText.length > 0;
  const preview = menu.text.length > 24 ? `${menu.text.slice(0, 24)}…` : menu.text;

  const handleCopy = async () => {
    const text = menu.text;
    setMenu((prev) => ({ ...prev, isOpen: false }));
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {}
    }
  };

  const handlePaste = () => {
    if (!canPaste || !editableTargetRef.current) return;
    const target = editableTargetRef.current;
    const text = menu.clipboardText;
    const { start, end } = editableSelRef.current;
    setMenu((prev) => ({ ...prev, isOpen: false }));
    insertTextIntoEditable(target, text, start, end);
  };

  const handleSearch = () => {
    const text = menu.text;
    setMenu((prev) => ({ ...prev, isOpen: false }));
    onSearchSelection(text);
  };

  return (
    <div
      ref={menuRef}
      style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
      className="fixed z-[10050] min-w-[200px] max-w-[260px] bg-[#1a181c]/95 backdrop-blur-xl border border-white/[0.12] rounded-xl shadow-2xl p-1.5 text-xs text-stone-200 select-none space-y-0.5 mark-modal-pop"
      onContextMenu={(e) => e.preventDefault()}
    >
      {hasSelection && (
        <button
          type="button"
          onClick={handleCopy}
          className="w-full px-2.5 py-2 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.1] text-stone-200 hover:text-white transition-colors cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5 text-purple-300 shrink-0" />
          <span className="font-medium">Copy</span>
        </button>
      )}

      {menu.isEditable && (
        <button
          type="button"
          onClick={handlePaste}
          disabled={!canPaste}
          className={`w-full px-2.5 py-2 rounded-lg flex items-center space-x-2.5 transition-colors ${
            canPaste
              ? 'hover:bg-white/[0.1] text-stone-200 hover:text-white cursor-pointer'
              : 'text-stone-500 opacity-55 cursor-not-allowed'
          }`}
          title={canPaste ? 'Paste from clipboard' : 'Clipboard is empty'}
        >
          <ClipboardPaste className={`h-3.5 w-3.5 shrink-0 ${canPaste ? 'text-emerald-400' : 'text-stone-600'}`} />
          <span className="font-medium">Paste</span>
        </button>
      )}

      {hasSelection && (
        <button
          type="button"
          onClick={handleSearch}
          className="w-full px-2.5 py-2 rounded-lg flex items-center space-x-2.5 hover:bg-white/[0.1] text-stone-200 hover:text-white transition-colors cursor-pointer"
          title={`Search web for "${menu.text}"`}
        >
          <Search className="h-3.5 w-3.5 text-sky-400 shrink-0" />
          <span className="truncate flex-1 text-left">
            Web search <span className="text-stone-400">&ldquo;{preview}&rdquo;</span>
          </span>
        </button>
      )}
    </div>
  );
};
