import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Compass,
  Cpu,
  Globe,
  Grid3X3,
  Menu,
  SearchCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AppView } from '../types/chess';

interface TourStep {
  id: string;
  view: AppView;
  openMenu?: boolean;
  title: string;
  description: string;
  tip?: string;
  targetSelector?: string;
  icon: React.ReactNode;
  highlights?: Array<{ label: string; detail: string }>;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    view: 'review',
    openMenu: false,
    title: 'Welcome to cistr',
    description:
      'Your offline-first Stockfish 19 chess studio for accuracy reviews, live engine lines, custom puzzles, and Chess.com game analysis.',
    icon: (
      <img
        src="/icon.png"
        alt=""
        className="w-7 h-7 rounded-lg object-cover shrink-0"
      />
    ),
    highlights: [
      {
        label: '100% Local Stockfish 19',
        detail: 'Runs directly on your device with zero internet required for analysis or play.',
      },
      {
        label: 'Move-by-Move Accuracy Review',
        detail: 'Evaluates games, classifies moves, and plots advantage swings.',
      },
      {
        label: 'Private Device Storage',
        detail: 'Saved games, themes, and settings stay local with optional sync backups.',
      },
    ],
  },
  {
    id: 'board',
    view: 'review',
    openMenu: false,
    title: 'Interactive Chessboard & Arrows',
    description:
      'Move pieces freely to test variations. Right-click drag (or enable Draw Arrows Mode from the menu on touch) to draw tactical arrows, including L-shaped knight arrows.',
    tip: 'When playing against Stockfish, you can also queue premoves before the engine replies.',
    targetSelector: '[data-tour="board"]',
    icon: <SearchCheck className="w-4 h-4 text-[#96ce5d]" />,
  },
  {
    id: 'move-strip',
    view: 'review',
    openMenu: false,
    title: 'Move Strip & Quick Tools',
    description:
      'Step backward or forward through moves with the arrow buttons or keyboard, tap any notation to jump straight there, or copy FEN/PGN and undo above the strip.',
    targetSelector: '[data-tour="move-strip"]',
    icon: <ArrowRight className="w-4 h-4 text-[#96ce5d]" />,
  },
  {
    id: 'workspace',
    view: 'review',
    openMenu: false,
    title: 'Review Report & Live Engine',
    description:
      'Switch between Review (accuracy scores, eval graph, and move badges) and Engine (top 3 Stockfish 19 lines, depth presets, and one-click move playback).',
    targetSelector: '[data-tour="workspace-panel"]',
    icon: <Cpu className="w-4 h-4 text-[#96ce5d]" />,
  },
  {
    id: 'menu',
    view: 'review',
    openMenu: true,
    title: 'Options Menu & Quick Controls',
    description:
      'Here you can import a PGN or FEN, copy FEN/PGN, flip the board, toggle arrows, threats, and melodic sound themes, or launch Play vs Engine from the current position.',
    targetSelector: '[data-tour="menu-dropdown"]',
    icon: <Menu className="w-4 h-4 text-[#96ce5d]" />,
  },
  {
    id: 'editor',
    view: 'editor',
    openMenu: false,
    title: 'Board Editor',
    description:
      'Place or clear any piece, set castling rights and side to move, check position legality, and send your custom setup straight to Stockfish analysis or Play vs Engine.',
    targetSelector: '[data-tour="editor-palette"]',
    icon: <Grid3X3 className="w-4 h-4 text-[#96ce5d]" />,
  },
  {
    id: 'chesscom',
    view: 'chesscom',
    openMenu: false,
    title: 'Chess.com Games & Lifetime Stats',
    description:
      'Enter any Chess.com username (or auto-load your default username from Settings) to inspect lifetime game counts and ratings, browse archives, and review any game in one tap.',
    targetSelector: '[data-tour="chesscom-search"]',
    icon: <Globe className="w-4 h-4 text-[#96ce5d]" />,
  },
  {
    id: 'games',
    view: 'games',
    openMenu: false,
    title: 'Saved & Recent Games',
    description:
      'Keep favorite reviewed games permanently in Saved Analyses and revisit your last 5 analyzed games anytime—all stored privately on your device with PGN export.',
    targetSelector: '[data-tour="games-library"]',
    icon: <Bookmark className="w-4 h-4 text-[#96ce5d]" />,
  },
  {
    id: 'settings',
    view: 'settings',
    openMenu: false,
    title: 'Themes, Audio & Engine Settings',
    description:
      'Customize board, piece, and melodic sound themes, calibrate Stockfish threads, hash memory, and playing Elo (1–20), and export or restore offline backups.',
    tip: 'You can replay this guide anytime from the options menu or the top of Settings.',
    targetSelector: '[data-tour="settings-themes"]',
    icon: <SlidersHorizontal className="w-4 h-4 text-[#96ce5d]" />,
  },
];

interface SpotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function findVisibleElement(selector: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(selector);
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return null;
}

export interface AppTourProps {
  isOpen: boolean;
  onClose: () => void;
  onSyncStep: (view: AppView, openMenu: boolean) => void;
}

export const AppTour: React.FC<AppTourProps> = ({
  isOpen,
  onClose,
  onSyncStep,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [spotRect, setSpotRect] = useState<SpotRect | null>(null);
  const [cardPos, setCardPos] = useState<{ left: number; top: number; width: number } | null>(
    null
  );
  const cardRef = useRef<HTMLDivElement | null>(null);
  const maskId = useId();

  const currentStep = TOUR_STEPS[stepIdx] || TOUR_STEPS[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  // Reset to step 0 whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setStepIdx(0);
  }, [isOpen]);

  // Keep parent view and options menu synchronized with active step
  useEffect(() => {
    if (!isOpen) return;
    onSyncStep(currentStep.view, Boolean(currentStep.openMenu));
  }, [isOpen, currentStep, onSyncStep]);

  const measureAndPosition = useCallback(() => {
    if (!isOpen) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(372, vw - 24);
    const cardHeight = cardRef.current?.offsetHeight || 240;

    if (!currentStep.targetSelector) {
      setSpotRect(null);
      setCardPos({
        left: Math.max(12, Math.round((vw - width) / 2)),
        top: Math.max(16, Math.round((vh - cardHeight) / 2)),
        width,
      });
      return;
    }

    const target = findVisibleElement(currentStep.targetSelector);
    if (!target) {
      setSpotRect(null);
      setCardPos({
        left: Math.max(12, Math.round((vw - width) / 2)),
        top: Math.max(16, Math.round((vh - cardHeight) / 2)),
        width,
      });
      return;
    }

    const rect = target.getBoundingClientRect();
    const pad = 6;
    const x = Math.max(4, rect.left - pad);
    const y = Math.max(4, rect.top - pad);
    const w = Math.min(vw - x - 4, rect.width + pad * 2);
    const h = Math.min(vh - y - 4, rect.height + pad * 2);

    setSpotRect({ x, y, w, h });

    const gap = 14;
    const margin = 12;
    const clampLeft = (val: number) => Math.max(margin, Math.min(vw - width - margin, val));
    const clampTop = (val: number) => Math.max(margin, Math.min(vh - cardHeight - margin, val));

    const spaceBelow = vh - (y + h + gap) - margin;
    const spaceAbove = y - gap - margin;
    const spaceRight = vw - (x + w + gap) - margin;
    const spaceLeft = x - gap - margin;

    let left = clampLeft(x + w / 2 - width / 2);
    let top = clampTop(y + h + gap);

    if (vw >= 768) {
      if (spaceBelow >= cardHeight) {
        top = y + h + gap;
        left = clampLeft(x + w / 2 - width / 2);
      } else if (spaceAbove >= cardHeight) {
        top = y - gap - cardHeight;
        left = clampLeft(x + w / 2 - width / 2);
      } else if (spaceLeft >= width) {
        left = x - gap - width;
        top = clampTop(y + Math.min(48, Math.max(0, h / 2 - cardHeight / 2)));
      } else if (spaceRight >= width) {
        left = x + w + gap;
        top = clampTop(y + Math.min(48, Math.max(0, h / 2 - cardHeight / 2)));
      } else if (spaceBelow >= spaceAbove) {
        top = clampTop(y + h + gap);
      } else {
        top = clampTop(y - gap - cardHeight);
      }
    } else {
      if (spaceBelow >= cardHeight) {
        top = y + h + gap;
      } else if (spaceAbove >= cardHeight) {
        top = y - gap - cardHeight;
      } else if (spaceBelow >= spaceAbove) {
        top = clampTop(vh - cardHeight - margin);
      } else {
        top = margin;
      }
    }

    setCardPos({
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
    });
  }, [isOpen, currentStep]);

  // Scroll target into view when step switches (after new view/menu renders), then re-measure
  useEffect(() => {
    if (!isOpen) return;
    const scrollAndMeasure = () => {
      if (currentStep.targetSelector) {
        const target = findVisibleElement(currentStep.targetSelector);
        if (target) {
          const rect = target.getBoundingClientRect();
          if (rect.top < 12 || rect.bottom > window.innerHeight - 12) {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }
      measureAndPosition();
    };

    const rafId = requestAnimationFrame(scrollAndMeasure);
    const shortTimer = window.setTimeout(scrollAndMeasure, 70);
    const settleTimer = window.setTimeout(measureAndPosition, 260);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(shortTimer);
      window.clearTimeout(settleTimer);
    };
  }, [isOpen, stepIdx, currentStep, measureAndPosition]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    measureAndPosition();
  }, [isOpen, stepIdx, measureAndPosition]);

  useEffect(() => {
    if (!isOpen) return;
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measureAndPosition);
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [isOpen, measureAndPosition]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) {
          onClose();
        } else {
          setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
        }
      } else if (e.key === 'ArrowLeft' && !isFirst) {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isFirst, isLast, onClose]);

  if (!isOpen) return null;

  const progressPct = ((stepIdx + 1) / TOUR_STEPS.length) * 100;

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-label={`App guide step ${stepIdx + 1} of ${TOUR_STEPS.length}: ${currentStep.title}`}
    >
      {/* Dimmed backdrop with spotlight cutout; outside touches do not dismiss */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {spotRect && (
              <rect
                x={spotRect.x}
                y={spotRect.y}
                width={spotRect.w}
                height={spotRect.h}
                rx={14}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(12, 11, 10, 0.74)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Spotlight border ring */}
      {spotRect && (
        <div
          className="fixed pointer-events-none rounded-[14px] border-2 border-[#81b64c] shadow-[0_0_0_4px_rgba(129,182,76,0.18)] transition-all duration-200"
          style={{
            left: spotRect.x,
            top: spotRect.y,
            width: spotRect.w,
            height: spotRect.h,
          }}
        />
      )}

      {/* Tour Card */}
      <div
        ref={cardRef}
        style={
          cardPos
            ? {
                left: cardPos.left,
                top: cardPos.top,
                width: cardPos.width,
              }
            : {
                left: 12,
                top: 16,
                width: 340,
              }
        }
        className="fixed z-[71] rounded-2xl bg-[#262421] border border-white/12 shadow-2xl overflow-hidden transition-[left,top] duration-200"
      >
        {/* Top progress hairline */}
        <div className="h-1 w-full bg-[#1a1816]">
          <div
            className="h-full bg-[#81b64c] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Header row */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#1e1c1a] border border-white/10 flex items-center justify-center shrink-0">
                {currentStep.icon}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-mono tabular-nums text-[#9c968e]">
                  Step {stepIdx + 1} of {TOUR_STEPS.length}
                </p>
                <h2 className="text-sm sm:text-base font-semibold text-[#f3f0ea] leading-snug">
                  {currentStep.title}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close guide"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9c968e] hover:text-white hover:bg-white/6 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body copy */}
          <p className="text-xs sm:text-[13px] text-[#c8c3bb] leading-relaxed">
            {currentStep.description}
          </p>

          {/* Welcome step key highlights */}
          {currentStep.highlights && (
            <div className="divide-y divide-white/8 border-y border-white/8 py-1">
              {currentStep.highlights.map((item) => (
                <div key={item.label} className="py-2 first:pt-1.5 last:pb-1.5">
                  <p className="text-xs font-semibold text-[#f3f0ea]">{item.label}</p>
                  <p className="text-[11px] text-[#9c968e] mt-0.5 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Optional concise tip */}
          {currentStep.tip && (
            <p className="text-[11px] text-[#96ce5d] leading-relaxed">
              {currentStep.tip}
            </p>
          )}

          {/* Footer actions */}
          <div className="pt-1 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium text-[#9c968e] hover:text-white hover:bg-white/6 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isLast ? 'Close' : 'Skip tour'}
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1e1c1a] hover:bg-[#312e2b] border border-white/10 text-xs font-medium text-[#edeae4] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (isLast) {
                    onClose();
                  } else {
                    setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
                  }
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isFirst ? (
                  <>
                    <Compass className="w-3.5 h-3.5" />
                    <span>Start Tour</span>
                  </>
                ) : isLast ? (
                  <span>Finish</span>
                ) : (
                  <>
                    <span>Next</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
