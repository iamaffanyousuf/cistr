import React, { useEffect, useRef, useState } from 'react';

interface TooltipProps {
  label: string;
  align?: 'center' | 'left' | 'right';
  side?: 'top' | 'bottom';
  enabled?: boolean;
  children: React.ReactNode;
}

export const Tooltip: React.FC<TooltipProps> = ({
  label,
  align = 'center',
  side = 'bottom',
  enabled = true,
  children,
}) => {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    if (!enabled) {
      clearTimer();
      setVisible(false);
    }
  }, [enabled]);

  useEffect(() => {
    return () => clearTimer();
  }, []);

  const hideNow = () => {
    clearTimer();
    setVisible(false);
  };

  const handleMouseEnter = () => {
    if (!enabled) return;
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) {
      return;
    }
    clearTimer();
    timerRef.current = window.setTimeout(() => setVisible(true), 180);
  };

  const alignClasses =
    align === 'left'
      ? 'left-0'
      : align === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  const caretAlignClasses =
    align === 'left'
      ? 'left-3'
      : align === 'right'
      ? 'right-3'
      : 'left-1/2 -translate-x-1/2';

  const sideClasses =
    side === 'top'
      ? `bottom-full mb-2 ${visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-1 scale-95'}`
      : `top-full mt-2 ${visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 -translate-y-1 scale-95'}`;

  const caretSideClasses =
    side === 'top'
      ? '-bottom-1 border-r border-b'
      : '-top-1 border-l border-t';

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={hideNow}
      onPointerDown={hideNow}
      onClick={hideNow}
    >
      {children}
      {enabled && (
        <div
          role="tooltip"
          aria-hidden={!visible}
          className={`pointer-events-none absolute z-50 px-2.5 py-1 rounded-lg bg-[#141311]/95 backdrop-blur-md border border-white/15 text-[11px] font-medium text-[#f3f0ea] shadow-xl whitespace-nowrap transition-all duration-100 ease-out ${alignClasses} ${sideClasses}`}
        >
          <span
            className={`absolute w-2 h-2 rotate-45 bg-[#141311] border-white/15 ${caretSideClasses} ${caretAlignClasses}`}
            aria-hidden="true"
          />
          <span className="relative">{label}</span>
        </div>
      )}
    </div>
  );
};
