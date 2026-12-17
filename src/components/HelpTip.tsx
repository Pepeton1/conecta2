import React, { useEffect, useRef, useState } from 'react';

interface HelpTipProps {
  id: string;
  label: string;
  explanation: string;
  activeId: string | null;
  onActiveChange: (next: string | null) => void;
  align?: 'left' | 'center' | 'right';
}

export const HelpTip: React.FC<HelpTipProps> = ({
  id,
  label,
  explanation,
  activeId,
  onActiveChange,
  align = 'center',
}) => {
  const [hovered, setHovered] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const isPinned = activeId === id;
  const isOpen = isPinned || hovered;

  useEffect(() => {
    if (!isPinned) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onActiveChange(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onActiveChange(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isPinned, onActiveChange]);

  const posClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={rootRef}
      className="relative inline-flex items-center shrink-0"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onActiveChange(isPinned ? null : id);
        }}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-label={`Ayuda sobre ${label}`}
        aria-expanded={isOpen}
        className={`w-4 h-4 rounded-full border text-[10px] font-extrabold leading-none inline-flex items-center justify-center transition-colors cursor-pointer ${
          isOpen
            ? 'border-indigo-600 bg-indigo-600 text-white'
            : 'border-slate-300 bg-slate-100 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700'
        }`}
      >
        ?
      </button>

      {isOpen && (
        <div
          role="tooltip"
          className={`absolute bottom-full ${posClass} mb-2 z-50 w-56 sm:w-64 rounded-xl bg-slate-900 text-white px-3 py-2 text-[11px] sm:text-xs font-normal leading-relaxed shadow-xl border border-white/10 pointer-events-none animate-fade-up`}
        >
          <div className="font-bold text-amber-300 mb-0.5">{label}</div>
          <div className="text-slate-100">{explanation}</div>
        </div>
      )}
    </span>
  );
};
