import React from 'react';
import { evalToWinPercent, formatEvalLabel } from '../services/reviewAnalyzer';

interface EvalBarProps {
  scoreCp: number | null;
  scoreMate: number | null;
  flipped: boolean;
  orientation?: 'vertical' | 'horizontal';
}

export const EvalBar: React.FC<EvalBarProps> = React.memo(({
  scoreCp,
  scoreMate,
  flipped,
  orientation = 'vertical',
}) => {
  const whitePct = evalToWinPercent(scoreCp ?? 0, scoreMate);
  const label = formatEvalLabel(scoreCp, scoreMate);
  const whiteWinning = whitePct >= 50;

  const compactVerticalLabel = (() => {
    if (scoreMate !== null) {
      return `${scoreMate > 0 ? '+' : '-'}M${Math.abs(scoreMate)}`;
    }
    if (scoreCp !== null && Math.abs(scoreCp) >= 1000) {
      const whole = Math.round(scoreCp / 100);
      return `${whole > 0 ? '+' : ''}${whole}`;
    }
    return label;
  })();

  if (orientation === 'horizontal') {
    return (
      <div
        className="relative w-full h-4 rounded overflow-hidden bg-[#2b2926] border border-white/10 flex items-center select-none"
        aria-label={`Evaluation ${label}`}
      >
        <div
          className="h-full bg-[#f0ede6] transition-[width] duration-300 ease-out"
          style={{ width: `${flipped ? 100 - whitePct : whitePct}%` }}
        />
        <span
          className={`absolute right-2 text-[10px] font-bold tabular-nums leading-none ${
            (flipped ? !whiteWinning : whiteWinning) ? 'text-[#edeae4]' : 'text-[#1e1c1a]'
          }`}
        >
          {label}
        </span>
      </div>
    );
  }

  // Vertical bar: default White at bottom, Black at top. If flipped, Black at bottom, White at top.
  const bottomWhite = !flipped;
  const whiteHeight = `${whitePct}%`;

  return (
    <div
      className="relative w-[18px] sm:w-[22px] h-full min-h-[220px] rounded overflow-hidden bg-[#2b2926] border border-white/10 flex flex-col justify-between select-none shrink-0"
      aria-label={`Evaluation ${label}`}
    >
      {/* White bar anchored at bottom when unflipped, top when flipped */}
      <div
        className={`absolute left-0 right-0 bg-[#f0ede6] transition-[height] duration-300 ease-out ${
          bottomWhite ? 'bottom-0' : 'top-0'
        }`}
        style={{ height: whiteHeight }}
      />

      {/* Top label (shown when Black is winning or flipped White is winning) */}
      <span
        className={`relative z-10 w-full text-center text-[8px] sm:text-[9px] font-bold tabular-nums tracking-tighter leading-none pt-1.5 ${
          bottomWhite
            ? whiteWinning
              ? 'opacity-0'
              : 'text-[#edeae4]'
            : whiteWinning
            ? 'text-[#1e1c1a]'
            : 'opacity-0'
        }`}
      >
        {compactVerticalLabel}
      </span>

      {/* Bottom label */}
      <span
        className={`relative z-10 w-full text-center text-[8px] sm:text-[9px] font-bold tabular-nums tracking-tighter leading-none pb-1.5 ${
          bottomWhite
            ? whiteWinning
              ? 'text-[#1e1c1a]'
              : 'opacity-0'
            : whiteWinning
            ? 'opacity-0'
            : 'text-[#edeae4]'
        }`}
      >
        {compactVerticalLabel}
      </span>
    </div>
  );
});
