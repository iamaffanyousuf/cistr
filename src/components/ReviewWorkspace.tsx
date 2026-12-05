import { Chess } from 'chess.js';
import {
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  FileUp,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Undo2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { identifyOpening, isOpeningBookPly } from '../data/openings';
import {
  classifyPlayedMove,
  computeThreatenedSquares,
  DEPTH_PRESET_CONFIG,
  formatEvalLabel,
  linesToEvalSnapshot,
  normalizeScoreCp,
  PositionEvalSnapshot,
} from '../services/reviewAnalyzer';
import { getEnginePlayLevelElo, stockfishEngine } from '../services/stockfishEngine';
import {
  AnalysisDepthPreset,
  AnalyzedMove,
  BoardArrow,
  BranchMoveEntry,
  EngineLine,
  GameReviewReport,
  MoveClassification,
  PlayVsEngineConfig,
  ReviewWorkspaceSessionState,
  SquareHighlight,
  UserSettings,
  VsEngineMoveEntry,
} from '../types/chess';
import { ChessSoundType, playChessSound } from '../utils/sound';
import { ChessBoard, PremoveMove } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { CLASSIFICATION_META, MoveBadge } from './MoveBadge';
import { Tooltip } from './Tooltip';

function resolveMoveSoundType(
  chess: Chess,
  san: string,
  hadCapture: boolean,
  hadPromotion: boolean
): ChessSoundType {
  if (chess.isCheckmate()) return 'mate';
  if (chess.isGameOver()) return 'end';
  if (chess.inCheck()) return 'check';
  if (hadPromotion) return 'promote';
  if (hadCapture) return 'capture';
  if (san.startsWith('O-')) return 'castle';
  return 'move';
}

export interface ReviewProgressState {
  active: boolean;
  done: number;
  total: number;
  statusText: string;
}

interface ReviewWorkspaceProps {
  isActive?: boolean;
  report: GameReviewReport | null;
  customFen: string | null;
  playVsEngineConfig: PlayVsEngineConfig | null;
  settings: UserSettings;
  flipped: boolean;
  arrowDrawMode: boolean;
  focusTabSignal: { tab: 'review' | 'engine'; nonce: number; resetBranch?: boolean } | null;
  reviewProgress: ReviewProgressState;
  initialSessionState?: ReviewWorkspaceSessionState | null;
  sessionHydrationSignal?: { state: ReviewWorkspaceSessionState; nonce: number } | null;
  onSessionStateChange?: (state: ReviewWorkspaceSessionState) => void;
  onClearCustomFen?: () => void;
  onCancelReview: () => void;
  onOpenImport: () => void;
  onUpdateSettings: (next: UserSettings) => void;
  onCurrentFenChange: (fen: string) => void;
  onCurrentPgnChange?: (pgn: string) => void;
  onExitPlayVsEngine: () => void;
  onResetBoard?: () => void;
  onReviewPgn?: (pgn: string, depth: AnalysisDepthPreset, preferredFlipped?: boolean) => void;
}

const SUMMARY_CLASSES: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
];

function computeMaterialAdvantage(fen: string): { whiteLead: number } {
  const placement = fen.split(' ')[0] || '';
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  let w = 0;
  let b = 0;
  for (const ch of placement) {
    const v = values[ch.toLowerCase()];
    if (!v) continue;
    if (ch === ch.toUpperCase()) w += v;
    else b += v;
  }
  return { whiteLead: w - b };
}

export const ReviewWorkspace: React.FC<ReviewWorkspaceProps> = ({
  isActive = true,
  report,
  customFen,
  playVsEngineConfig,
  settings,
  flipped,
  arrowDrawMode,
  focusTabSignal,
  reviewProgress,
  initialSessionState,
  sessionHydrationSignal,
  onSessionStateChange,
  onClearCustomFen,
  onCancelReview,
  onOpenImport,
  onUpdateSettings,
  onCurrentFenChange,
  onCurrentPgnChange,
  onExitPlayVsEngine,
  onResetBoard,
  onReviewPgn,
}) => {
  const [currentPly, setCurrentPly] = useState<number>(() => {
    if (!initialSessionState) return 0;
    const max = report ? report.moves.length : 0;
    return Math.max(0, Math.min(max, initialSessionState.currentPly));
  });
  const [activeTab, setActiveTab] = useState<'review' | 'engine'>(() => {
    if (initialSessionState?.activeTab) return initialSessionState.activeTab;
    return customFen && !report ? 'engine' : 'review';
  });
  const [autoPlay, setAutoPlay] = useState(false);
  const [copiedFen, setCopiedFen] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);

  const [branchAnchorPly, setBranchAnchorPly] = useState<number | null>(
    () => initialSessionState?.branchAnchorPly ?? null
  );
  const [branchMoves, setBranchMoves] = useState<BranchMoveEntry[]>(
    () => initialSessionState?.branchMoves ?? []
  );
  const [branchCursor, setBranchCursor] = useState<number>(
    () => initialSessionState?.branchCursor ?? 0
  );

  // Play vs Stockfish local game state
  const [vsEngineMoves, setVsEngineMoves] = useState<VsEngineMoveEntry[]>(
    () => initialSessionState?.vsEngineMoves ?? []
  );
  const [vsEngineCursor, setVsEngineCursor] = useState<number | null>(
    () => initialSessionState?.vsEngineCursor ?? null
  );
  const [engineThinking, setEngineThinking] = useState(false);
  const [queuedPremove, setQueuedPremove] = useState<PremoveMove | null>(null);

  // Live Stockfish MultiPV engine lines for current board position
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [isEngineEvaluating, setIsEngineEvaluating] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  // User-drawn arrows & square highlights
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<SquareHighlight[]>([]);

  const activeMoveRef = useRef<HTMLButtonElement | null>(null);
  const stripActiveMoveRef = useRef<HTMLButtonElement | null>(null);
  const moveListRef = useRef<HTMLDivElement | null>(null);
  const stripScrollRef = useRef<HTMLDivElement | null>(null);
  const evalCacheRef = useRef<Map<string, PositionEvalSnapshot>>(new Map());
  const linesCacheRef = useRef<Map<string, EngineLine[]>>(new Map());
  const activeBranchRef = useRef<BranchMoveEntry | null>(null);
  const prevReportIdRef = useRef<string | null>(report?.id ?? null);
  const prevCustomFenRef = useRef<string | null>(customFen);
  const prevPlayVsKeyRef = useRef<string | null>(
    playVsEngineConfig?.active
      ? `${playVsEngineConfig.humanColor}:${playVsEngineConfig.startFen}`
      : null
  );
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setIsPageVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const setBoundedEvalCache = useCallback((fenKey: string, snap: PositionEvalSnapshot) => {
    const cache = evalCacheRef.current;
    if (cache.has(fenKey)) cache.delete(fenKey);
    cache.set(fenKey, snap);
    if (cache.size > 300) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
  }, []);

  const setBoundedLinesCache = useCallback((cacheKey: string, lines: EngineLine[]) => {
    const cache = linesCacheRef.current;
    if (cache.has(cacheKey)) cache.delete(cacheKey);
    cache.set(cacheKey, lines);
    if (cache.size > 120) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
  }, []);

  useEffect(() => {
    if (focusTabSignal) {
      setActiveTab(focusTabSignal.tab);
      if (focusTabSignal.resetBranch) {
        setAutoPlay(false);
        setBranchAnchorPly(null);
        setBranchMoves([]);
        setBranchCursor(0);
        setUserArrows([]);
        setUserHighlights([]);
      }
    }
  }, [focusTabSignal]);

  // Apply async IDB session hydration if needed
  useEffect(() => {
    if (!sessionHydrationSignal) return;
    const s = sessionHydrationSignal.state;
    prevReportIdRef.current = report?.id ?? null;
    prevCustomFenRef.current = customFen;
    prevPlayVsKeyRef.current = playVsEngineConfig?.active
      ? `${playVsEngineConfig.humanColor}:${playVsEngineConfig.startFen}`
      : null;

    const max = report ? report.moves.length : 0;
    setCurrentPly(Math.max(0, Math.min(max, s.currentPly)));
    setActiveTab(s.activeTab);
    setBranchAnchorPly(s.branchAnchorPly);
    setBranchMoves(s.branchMoves);
    setBranchCursor(s.branchCursor);
    setVsEngineMoves(s.vsEngineMoves);
    setVsEngineCursor(s.vsEngineCursor);
  }, [sessionHydrationSignal]);

  // Notify parent so full workspace state persists across reloads & navigation
  useEffect(() => {
    onSessionStateChange?.({
      currentPly,
      activeTab,
      branchAnchorPly,
      branchMoves,
      branchCursor,
      vsEngineMoves,
      vsEngineCursor,
    });
  }, [
    currentPly,
    activeTab,
    branchAnchorPly,
    branchMoves,
    branchCursor,
    vsEngineMoves,
    vsEngineCursor,
    onSessionStateChange,
  ]);

  // Seed eval cache from reviewed report moves
  useEffect(() => {
    if (!report || report.moves.length === 0) return;
    const cache = evalCacheRef.current;
    cache.set(report.initialFen, {
      cp: report.moves[0].evalCpBefore,
      mate: report.moves[0].evalMateBefore,
      bestMoveUci: report.moves[0].bestMoveUci,
      secondLineCp: null,
      depth: DEPTH_PRESET_CONFIG[report.depthPreset].depth,
    });
    for (let i = 0; i < report.moves.length; i++) {
      const mv = report.moves[i];
      cache.set(mv.fenBefore, {
        cp: mv.evalCpBefore,
        mate: mv.evalMateBefore,
        bestMoveUci: mv.bestMoveUci,
        secondLineCp: null,
        depth: DEPTH_PRESET_CONFIG[report.depthPreset].depth,
      });
      cache.set(mv.fenAfter, {
        cp: mv.evalCpAfter,
        mate: mv.evalMateAfter,
        bestMoveUci: report.moves[i + 1]?.bestMoveUci || '',
        secondLineCp: null,
        depth: DEPTH_PRESET_CONFIG[report.depthPreset].depth,
      });
    }
  }, [report]);

  // Only reset relevant state when report ID, customFen, or Play vs Engine config genuinely changes
  useEffect(() => {
    const nextReportId = report?.id ?? null;
    const nextPlayVsKey = playVsEngineConfig?.active
      ? `${playVsEngineConfig.humanColor}:${playVsEngineConfig.startFen}`
      : null;

    const reportChanged = nextReportId !== prevReportIdRef.current;
    const customFenChanged = customFen !== prevCustomFenRef.current;
    const playVsChanged = nextPlayVsKey !== prevPlayVsKeyRef.current;

    if (!reportChanged && !customFenChanged && !playVsChanged) return;

    prevReportIdRef.current = nextReportId;
    prevCustomFenRef.current = customFen;
    prevPlayVsKeyRef.current = nextPlayVsKey;

    setAutoPlay(false);
    setUserArrows([]);
    setUserHighlights([]);

    if (playVsChanged) {
      setBranchAnchorPly(null);
      setBranchMoves([]);
      setBranchCursor(0);
      if (nextPlayVsKey) {
        setVsEngineMoves([]);
        setVsEngineCursor(null);
        setActiveTab('engine');
      } else {
        setEngineThinking(false);
      }
    }

    if (reportChanged) {
      setCurrentPly(0);
      setBranchAnchorPly(null);
      setBranchMoves([]);
      setBranchCursor(0);
      if (nextReportId && !customFen && !nextPlayVsKey) {
        setActiveTab('review');
      }
    }

    if (customFenChanged) {
      setBranchAnchorPly(null);
      setBranchMoves([]);
      setBranchCursor(0);
      if (customFen) {
        setActiveTab('engine');
      }
    }
  }, [report?.id, customFen, playVsEngineConfig]);

  const isPlayingEngine = Boolean(playVsEngineConfig?.active);
  const isViewingCustomFen = Boolean(customFen && (!report || activeTab === 'engine'));

  const effectiveVsCount = useMemo(() => {
    if (!isPlayingEngine) return 0;
    return vsEngineCursor === null
      ? vsEngineMoves.length
      : Math.max(0, Math.min(vsEngineMoves.length, vsEngineCursor));
  }, [isPlayingEngine, vsEngineCursor, vsEngineMoves.length]);

  const effectiveBranchCount = useMemo(() => {
    if (branchAnchorPly === null) return 0;
    return Math.max(0, Math.min(branchMoves.length, branchCursor));
  }, [branchAnchorPly, branchMoves.length, branchCursor]);

  activeBranchRef.current =
    branchAnchorPly !== null && effectiveBranchCount > 0
      ? branchMoves[effectiveBranchCount - 1] || null
      : null;

  // Compute displayed FEN
  const baseFen = useMemo(() => {
    if (isPlayingEngine && playVsEngineConfig) {
      return effectiveVsCount > 0
        ? vsEngineMoves[effectiveVsCount - 1].fenAfter
        : playVsEngineConfig.startFen;
    }
    if (branchAnchorPly !== null && effectiveBranchCount > 0) {
      return branchMoves[effectiveBranchCount - 1].fenAfter;
    }
    if (isViewingCustomFen && customFen) {
      return customFen;
    }
    if (report) {
      const targetPly = branchAnchorPly !== null ? branchAnchorPly : currentPly;
      if (targetPly === 0) return report.initialFen;
      const mv = report.moves[targetPly - 1];
      return mv ? mv.fenAfter : report.initialFen;
    }
    if (customFen) {
      return customFen;
    }
    return 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  }, [
    isPlayingEngine,
    playVsEngineConfig,
    effectiveVsCount,
    vsEngineMoves,
    branchAnchorPly,
    effectiveBranchCount,
    branchMoves,
    isViewingCustomFen,
    customFen,
    report,
    currentPly,
  ]);

  useEffect(() => {
    onCurrentFenChange(baseFen);
  }, [baseFen, onCurrentFenChange]);

  const currentGamePgn = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
    const resolveResult = (ch: Chess) => {
      if (ch.isCheckmate()) return ch.turn() === 'w' ? '0-1' : '1-0';
      if (ch.isDraw()) return '1/2-1/2';
      return '*';
    };

    try {
      if (isPlayingEngine && playVsEngineConfig) {
        const ch = new Chess(playVsEngineConfig.startFen);
        const humanName = settings.username.trim() || 'You';
        const engineName = `Stockfish 19 (Lv.${settings.enginePlayStrength})`;
        for (const mv of vsEngineMoves) {
          const res = ch.move({
            from: mv.from,
            to: mv.to,
            promotion: mv.uci.length > 4 ? mv.uci[4] : undefined,
          });
          if (!res) break;
        }
        ch.setHeader('Event', 'Play vs Stockfish');
        ch.setHeader('Date', today);
        ch.setHeader('White', playVsEngineConfig.humanColor === 'w' ? humanName : engineName);
        ch.setHeader('Black', playVsEngineConfig.humanColor === 'b' ? humanName : engineName);
        ch.setHeader('Result', resolveResult(ch));
        return ch.pgn();
      }

      if (!isViewingCustomFen && report) {
        if (branchAnchorPly !== null && effectiveBranchCount > 0) {
          const ch = new Chess(report.initialFen);
          for (const mv of report.moves.slice(0, branchAnchorPly)) {
            const res = ch.move({
              from: mv.from,
              to: mv.to,
              promotion: mv.uci.length > 4 ? mv.uci[4] : undefined,
            });
            if (!res) break;
          }
          for (const bm of branchMoves.slice(0, effectiveBranchCount)) {
            const res = ch.move({
              from: bm.from,
              to: bm.to,
              promotion: bm.uci.length > 4 ? bm.uci[4] : undefined,
            });
            if (!res) break;
          }
          ch.setHeader('Event', report.event || 'cistr Analysis');
          ch.setHeader('Date', report.date || today);
          ch.setHeader('White', report.white);
          ch.setHeader('Black', report.black);
          ch.setHeader('Result', resolveResult(ch));
          return ch.pgn();
        }
        if (report.pgn?.trim()) {
          return report.pgn.trim();
        }
      }

      const startFen = isViewingCustomFen && customFen
        ? customFen
        : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
      const ch = new Chess(startFen);
      const activeBranch =
        effectiveBranchCount > 0 ? branchMoves.slice(0, effectiveBranchCount) : branchMoves;
      for (const bm of activeBranch) {
        const res = ch.move({
          from: bm.from,
          to: bm.to,
          promotion: bm.uci.length > 4 ? bm.uci[4] : undefined,
        });
        if (!res) break;
      }
      ch.setHeader('Event', 'cistr Analysis');
      ch.setHeader('Date', today);
      ch.setHeader('White', 'White');
      ch.setHeader('Black', 'Black');
      ch.setHeader('Result', resolveResult(ch));
      return ch.pgn();
    } catch {
      return report?.pgn || '';
    }
  }, [
    isPlayingEngine,
    playVsEngineConfig,
    vsEngineMoves,
    settings.username,
    settings.enginePlayStrength,
    isViewingCustomFen,
    report,
    branchAnchorPly,
    effectiveBranchCount,
    branchMoves,
    customFen,
  ]);

  useEffect(() => {
    onCurrentPgnChange?.(currentGamePgn);
  }, [currentGamePgn, onCurrentPgnChange]);

  const currentAnalyzedMove: AnalyzedMove | null = useMemo(() => {
    if (
      !report ||
      isPlayingEngine ||
      isViewingCustomFen ||
      (branchAnchorPly !== null && effectiveBranchCount > 0)
    ) {
      return null;
    }
    const ply = branchAnchorPly !== null ? branchAnchorPly : currentPly;
    if (ply === 0) return null;
    return report.moves[ply - 1] || null;
  }, [report, isPlayingEngine, isViewingCustomFen, branchAnchorPly, effectiveBranchCount, currentPly]);

  const lastMoveHighlight = useMemo(() => {
    if (isPlayingEngine && effectiveVsCount > 0) {
      const m = vsEngineMoves[effectiveVsCount - 1];
      return { from: m.from, to: m.to };
    }
    if (branchAnchorPly !== null && effectiveBranchCount > 0) {
      const m = branchMoves[effectiveBranchCount - 1];
      return { from: m.from, to: m.to, classification: m.classification };
    }
    if (currentAnalyzedMove) {
      return {
        from: currentAnalyzedMove.from,
        to: currentAnalyzedMove.to,
        classification: currentAnalyzedMove.classification,
      };
    }
    return null;
  }, [
    isPlayingEngine,
    effectiveVsCount,
    vsEngineMoves,
    branchAnchorPly,
    effectiveBranchCount,
    branchMoves,
    currentAnalyzedMove,
  ]);

  // Dynamic Opening Name up to current ply
  const currentOpening = useMemo(() => {
    if (isPlayingEngine) {
      const sans = vsEngineMoves.slice(0, effectiveVsCount).map((m) => m.san);
      return playVsEngineConfig?.startFen.startsWith('rnbqkbnr/pppppppp')
        ? identifyOpening(sans)
        : { eco: 'Custom', name: 'Custom Position vs Stockfish', matchedPly: 0 };
    }
    if (isViewingCustomFen) {
      return { eco: 'FEN', name: 'Custom Position Analysis', matchedPly: 0 };
    }
    if (report) {
      const maxPly = branchAnchorPly !== null ? branchAnchorPly : currentPly;
      const sans = report.moves.slice(0, maxPly).map((m) => m.san);
      if (branchAnchorPly !== null && effectiveBranchCount > 0) {
        sans.push(...branchMoves.slice(0, effectiveBranchCount).map((m) => m.san));
      }
      if (report.initialFen.startsWith('rnbqkbnr/pppppppp')) {
        const matched = identifyOpening(sans);
        if (matched.matchedPly > 0) return matched;
        if (maxPly === 0 && report.openingName && report.openingName !== 'Starting Position') {
          return { eco: report.ecoCode, name: report.openingName, matchedPly: 0 };
        }
        return matched;
      }
      return { eco: 'FEN', name: 'Custom Position Analysis', matchedPly: 0 };
    }
    if (customFen) {
      return { eco: 'FEN', name: 'Custom Position Analysis', matchedPly: 0 };
    }
    if (effectiveBranchCount > 0) {
      return identifyOpening(branchMoves.slice(0, effectiveBranchCount).map((m) => m.san));
    }
    return { eco: 'A00', name: 'Starting Position', matchedPly: 0 };
  }, [
    isPlayingEngine,
    vsEngineMoves,
    effectiveVsCount,
    playVsEngineConfig,
    isViewingCustomFen,
    report,
    branchAnchorPly,
    currentPly,
    effectiveBranchCount,
    branchMoves,
    customFen,
  ]);

  const terminalPositionStatus = useMemo(() => {
    try {
      const ch = new Chess(baseFen);
      if (ch.isCheckmate()) {
        const winner = ch.turn() === 'w' ? 'Black' : 'White';
        return { text: `Checkmate · ${winner} wins`, checkmateTurn: ch.turn() };
      }
      if (ch.isStalemate()) {
        return { text: 'Draw by stalemate', checkmateTurn: null };
      }
    } catch {
      // ignore invalid fen
    }
    return null;
  }, [baseFen]);

  // Classify any unclassified branch moves whenever eval cache updates
  const classifyPendingBranchMoves = useCallback(() => {
    const cache = evalCacheRef.current;
    setBranchMoves((prev) => {
      let changed = false;
      const next = prev.map((m) => {
        if (m.isBook) {
          if (m.classification !== 'book') {
            changed = true;
            return { ...m, classification: 'book' as MoveClassification };
          }
          return m;
        }
        if (m.legalMovesCount === 1) {
          if (m.classification !== 'forced') {
            changed = true;
            return { ...m, classification: 'forced' as MoveClassification };
          }
          return m;
        }
        const before = cache.get(m.fenBefore);
        const after = cache.get(m.fenAfter);
        if (!before || !after) return m;
        if ((after.depth ?? 0) < 5 && after.mate === null) return m;

        const res = classifyPlayedMove({
          fenBefore: m.fenBefore,
          fenAfter: m.fenAfter,
          uci: m.uci,
          san: m.san,
          to: m.to,
          color: m.color,
          ply: m.ply,
          legalMovesCount: m.legalMovesCount,
          isBook: false,
          before,
          after,
        });

        if (
          m.classification !== res.classification ||
          m.bestMoveSan !== res.bestMoveSan ||
          m.evalCpAfter !== after.cp ||
          m.evalMateAfter !== after.mate
        ) {
          changed = true;
          return {
            ...m,
            classification: res.classification,
            bestMoveSan: res.bestMoveSan,
            evalCpAfter: after.cp,
            evalMateAfter: after.mate,
          };
        }
        return m;
      });
      return changed ? next : prev;
    });
  }, []);

  // Run continuous Stockfish analysis on current board position (paused when hidden, cached in LRU)
  useEffect(() => {
    if (!isActive || !isPageVisible || reviewProgress.active || isPlayingEngine) {
      setIsEngineEvaluating(false);
      return;
    }

    if (terminalPositionStatus) {
      if (terminalPositionStatus.checkmateTurn) {
        const turn = terminalPositionStatus.checkmateTurn;
        setBoundedEvalCache(baseFen, {
          cp: turn === 'w' ? -10000 : 10000,
          mate: turn === 'w' ? -1 : 1,
          bestMoveUci: '',
          secondLineCp: null,
          depth: 99,
        });
      } else {
        setBoundedEvalCache(baseFen, {
          cp: 0,
          mate: null,
          bestMoveUci: '',
          secondLineCp: null,
          depth: 99,
        });
      }
      classifyPendingBranchMoves();
      setEngineLines([]);
      setEngineError(null);
      setIsEngineEvaluating(false);
      return;
    }

    const interactiveDepth = DEPTH_PRESET_CONFIG[settings.depthPreset].interactiveDepth;
    const requestedMultiPv = activeTab === 'engine' ? 3 : 2;
    const linesCacheKey = `${baseFen}|${requestedMultiPv}|${interactiveDepth}`;
    const cachedLines =
      linesCacheRef.current.get(linesCacheKey) ||
      (requestedMultiPv < 3
        ? linesCacheRef.current.get(`${baseFen}|3|${interactiveDepth}`)
        : undefined);

    if (cachedLines && cachedLines.length > 0) {
      setEngineLines(cachedLines.slice(0, requestedMultiPv));
      setEngineError(null);
      setIsEngineEvaluating(false);
      const snap = linesToEvalSnapshot(cachedLines);
      if (snap) {
        setBoundedEvalCache(baseFen, snap);
        classifyPendingBranchMoves();
      }
      return;
    }

    let cancelFn: (() => void) | null = null;
    let active = true;

    setEngineLines([]);
    setEngineError(null);
    setIsEngineEvaluating(true);

    stockfishEngine
      .startContinuousAnalysis(
        baseFen,
        interactiveDepth,
        requestedMultiPv,
        { threads: settings.threads, hashMb: settings.hashMb },
        (lines, finished) => {
          if (!active) return;
          setEngineLines(lines);

          const snap = linesToEvalSnapshot(lines);
          if (snap) {
            setBoundedEvalCache(baseFen, snap);
            if ((snap.depth ?? 0) >= 5 || finished) {
              classifyPendingBranchMoves();
            }
          }

          if (finished) {
            if (lines.length > 0) {
              setBoundedLinesCache(linesCacheKey, lines);
            }
            setIsEngineEvaluating(false);
            // Fallback: if the user played a move before fenBefore was cached, evaluate fenBefore once now
            const currentBranch = activeBranchRef.current;
            if (
              currentBranch &&
              currentBranch.fenAfter === baseFen &&
              !currentBranch.isBook &&
              currentBranch.legalMovesCount > 1 &&
              !evalCacheRef.current.has(currentBranch.fenBefore)
            ) {
              stockfishEngine
                .evaluatePositionOnce(currentBranch.fenBefore, 10, 2, {
                  threads: settings.threads,
                  hashMb: settings.hashMb,
                })
                .then((res) => {
                  if (!active || res.lines.length === 0) return;
                  const top = normalizeScoreCp(res.lines[0]);
                  const second = res.lines[1] ? normalizeScoreCp(res.lines[1]).cp : null;
                  setBoundedEvalCache(currentBranch.fenBefore, {
                    cp: top.cp,
                    mate: top.mate,
                    bestMoveUci: res.bestMoveUci || res.lines[0].pv[0] || '',
                    secondLineCp: second,
                    depth: res.lines[0].depth,
                  });
                  classifyPendingBranchMoves();
                })
                .catch(() => {});
            }
          }
        }
      )
      .then((cleanup) => {
        if (!active) {
          cleanup();
        } else {
          cancelFn = cleanup;
        }
      })
      .catch((err) => {
        if (active) {
          setEngineError(
            err instanceof Error ? err.message : 'Stockfish engine could not start.'
          );
          setIsEngineEvaluating(false);
        }
      });

    return () => {
      active = false;
      if (cancelFn) cancelFn();
      else stockfishEngine.stop();
    };
  }, [
    isActive,
    isPageVisible,
    baseFen,
    activeTab,
    terminalPositionStatus,
    reviewProgress.active,
    isPlayingEngine,
    settings.depthPreset,
    settings.threads,
    settings.hashMb,
    classifyPendingBranchMoves,
    setBoundedEvalCache,
    setBoundedLinesCache,
  ]);

  // Handle Play vs Stockfish automatic engine move (only when viewing live end of game)
  useEffect(() => {
    if (!isPlayingEngine || !playVsEngineConfig || reviewProgress.active) return;
    if (vsEngineCursor !== null && vsEngineCursor < vsEngineMoves.length) return;
    let cancelled = false;

    const latestFen =
      vsEngineMoves.length > 0
        ? vsEngineMoves[vsEngineMoves.length - 1].fenAfter
        : playVsEngineConfig.startFen;
    const chess = new Chess(latestFen);
    if (chess.isGameOver()) return;

    const turn = chess.turn();
    if (turn !== playVsEngineConfig.humanColor) {
      setEngineThinking(true);
      const timer = setTimeout(() => {
        stockfishEngine
          .getEnginePlayMove(latestFen, settings.enginePlayStrength, {
            threads: settings.threads,
            hashMb: settings.hashMb,
          })
          .then((bestUci) => {
            if (cancelled || !bestUci || bestUci.length < 4) {
              setEngineThinking(false);
              return;
            }
            const nextChess = new Chess(latestFen);
            const mv = nextChess.move({
              from: bestUci.slice(0, 2),
              to: bestUci.slice(2, 4),
              promotion: bestUci.length > 4 ? bestUci[4] : undefined,
            });
            if (mv) {
              playChessSound(
                resolveMoveSoundType(
                  nextChess,
                  mv.san,
                  Boolean(mv.captured),
                  Boolean(mv.promotion)
                ),
                settings.soundEnabled,
                settings.soundTheme
              );
              setVsEngineMoves((prev) => [
                ...prev,
                {
                  san: mv.san,
                  uci: `${mv.from}${mv.to}${mv.promotion || ''}`,
                  from: mv.from,
                  to: mv.to,
                  fenAfter: nextChess.fen(),
                },
              ]);
              setVsEngineCursor(null);
            }
            setEngineThinking(false);
          })
          .catch(() => {
            if (!cancelled) setEngineThinking(false);
          });
      }, 320);

      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    } else {
      setEngineThinking(false);
    }
  }, [
    isPlayingEngine,
    playVsEngineConfig,
    vsEngineMoves,
    vsEngineCursor,
    reviewProgress.active,
    settings.enginePlayStrength,
    settings.threads,
    settings.hashMb,
    settings.soundEnabled,
    settings.soundTheme,
  ]);

  // Clear premove when leaving Play vs Engine or browsing past moves
  useEffect(() => {
    if (
      !isPlayingEngine ||
      !playVsEngineConfig ||
      (vsEngineCursor !== null && vsEngineCursor < vsEngineMoves.length)
    ) {
      setQueuedPremove(null);
    }
  }, [isPlayingEngine, playVsEngineConfig, vsEngineCursor, vsEngineMoves.length]);

  // Auto-play timer for reviewing game moves
  useEffect(() => {
    if (!isActive || !autoPlay || !report || branchAnchorPly !== null) return;
    if (currentPly >= report.moves.length) {
      setAutoPlay(false);
      return;
    }
    const timer = setTimeout(() => {
      const nextPly = currentPly + 1;
      const mv = report.moves[nextPly - 1];
      if (mv) {
        const ch = new Chess(mv.fenAfter);
        playChessSound(
          resolveMoveSoundType(
            ch,
            mv.san,
            mv.san.includes('x'),
            mv.san.includes('=')
          ),
          settings.soundEnabled,
          settings.soundTheme
        );
      }
      setCurrentPly(nextPly);
    }, 850);
    return () => clearTimeout(timer);
  }, [isActive, autoPlay, currentPly, report, branchAnchorPly, settings.soundEnabled, settings.soundTheme]);

  // Scroll active move inside its own containers only (never scroll page/window)
  useEffect(() => {
    const listEl = moveListRef.current;
    const activeEl = activeMoveRef.current;
    if (listEl && activeEl) {
      const elTop = activeEl.offsetTop;
      const elBottom = elTop + activeEl.offsetHeight;
      const viewTop = listEl.scrollTop;
      const viewBottom = viewTop + listEl.clientHeight;
      if (elTop < viewTop) {
        listEl.scrollTo({ top: Math.max(0, elTop - 8), behavior: 'smooth' });
      } else if (elBottom > viewBottom) {
        listEl.scrollTo({
          top: elBottom - listEl.clientHeight + 8,
          behavior: 'smooth',
        });
      }
    }

    const stripEl = stripScrollRef.current;
    const stripBtn = stripActiveMoveRef.current;
    if (stripEl && stripBtn) {
      const targetLeft =
        stripBtn.offsetLeft - stripEl.clientWidth / 2 + stripBtn.offsetWidth / 2;
      stripEl.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: 'smooth',
      });
    }
  }, [currentPly, effectiveBranchCount, effectiveVsCount]);

  const jumpToPly = useCallback(
    (ply: number) => {
      if (!report) return;
      const clamped = Math.max(0, Math.min(report.moves.length, ply));
      setAutoPlay(false);
      setBranchAnchorPly(null);
      setBranchMoves([]);
      setBranchCursor(0);
      setUserArrows([]);
      setUserHighlights([]);
      if (clamped !== currentPly && clamped > 0) {
        const mv = report.moves[clamped - 1];
        if (mv) {
          const ch = new Chess(mv.fenAfter);
          playChessSound(
            resolveMoveSoundType(
              ch,
              mv.san,
              mv.san.includes('x'),
              mv.san.includes('=')
            ),
            settings.soundEnabled,
            settings.soundTheme
          );
        }
      }
      setCurrentPly(clamped);
    },
    [report, currentPly, settings.soundEnabled, settings.soundTheme]
  );

  const handleStepPrev = useCallback(() => {
    if (isPlayingEngine) {
      if (effectiveVsCount > 0) {
        setVsEngineCursor(effectiveVsCount - 1);
      }
      return;
    }
    if (branchAnchorPly !== null && effectiveBranchCount > 0) {
      setBranchCursor(effectiveBranchCount - 1);
      return;
    }
    if (!isViewingCustomFen && report) {
      jumpToPly(currentPly - 1);
    }
  }, [
    isPlayingEngine,
    effectiveVsCount,
    branchAnchorPly,
    effectiveBranchCount,
    isViewingCustomFen,
    report,
    jumpToPly,
    currentPly,
  ]);

  const handleStepNext = useCallback(() => {
    if (isPlayingEngine) {
      if (effectiveVsCount < vsEngineMoves.length) {
        const next = effectiveVsCount + 1;
        setVsEngineCursor(next >= vsEngineMoves.length ? null : next);
      }
      return;
    }
    if (branchAnchorPly !== null && effectiveBranchCount < branchMoves.length) {
      setBranchCursor(effectiveBranchCount + 1);
      return;
    }
    if (!isViewingCustomFen && report) {
      jumpToPly(currentPly + 1);
    }
  }, [
    isPlayingEngine,
    effectiveVsCount,
    vsEngineMoves.length,
    branchAnchorPly,
    effectiveBranchCount,
    branchMoves.length,
    isViewingCustomFen,
    report,
    jumpToPly,
    currentPly,
  ]);

  const handleUndo = useCallback(() => {
    setAutoPlay(false);
    setUserArrows([]);
    setUserHighlights([]);

    if (isPlayingEngine && playVsEngineConfig) {
      if (vsEngineMoves.length === 0) return;
      stockfishEngine.stop();
      setEngineThinking(false);
      setQueuedPremove(null);
      // Undo back to human's previous turn
      setVsEngineMoves((prev) => {
        if (prev.length === 0) return prev;
        const lastFen = prev[prev.length - 1].fenAfter;
        const turnNow = new Chess(lastFen).turn();
        // If it's currently human's turn, remove engine reply + human move (2 plies if available)
        if (turnNow === playVsEngineConfig.humanColor && prev.length >= 2) {
          return prev.slice(0, -2);
        }
        return prev.slice(0, -1);
      });
      setVsEngineCursor(null);
      return;
    }

    if (branchAnchorPly !== null && effectiveBranchCount > 0) {
      const nextList = branchMoves.slice(0, Math.max(0, effectiveBranchCount - 1));
      if (nextList.length === 0) {
        setBranchAnchorPly(null);
        setBranchMoves([]);
        setBranchCursor(0);
      } else {
        setBranchMoves(nextList);
        setBranchCursor(nextList.length);
      }
      return;
    }

    if (!isViewingCustomFen && report && currentPly > 0) {
      jumpToPly(currentPly - 1);
    }
  }, [
    isPlayingEngine,
    playVsEngineConfig,
    vsEngineMoves.length,
    branchAnchorPly,
    branchMoves,
    effectiveBranchCount,
    isViewingCustomFen,
    report,
    currentPly,
    jumpToPly,
  ]);

  const handleReviewEngineGame = useCallback(() => {
    if (!playVsEngineConfig || vsEngineMoves.length === 0 || !onReviewPgn) return;
    stockfishEngine.stop();
    setEngineThinking(false);

    const chess = new Chess(playVsEngineConfig.startFen);
    const humanName = settings.username.trim() || 'You';
    const engineName = `Stockfish 19 (Lv.${settings.enginePlayStrength})`;
    const whiteName = playVsEngineConfig.humanColor === 'w' ? humanName : engineName;
    const blackName = playVsEngineConfig.humanColor === 'b' ? humanName : engineName;

    for (const mv of vsEngineMoves) {
      const res = chess.move({
        from: mv.from,
        to: mv.to,
        promotion: mv.uci.length > 4 ? mv.uci[4] : undefined,
      });
      if (!res) break;
    }

    let result = '*';
    if (chess.isCheckmate()) {
      result = chess.turn() === 'w' ? '0-1' : '1-0';
    } else if (chess.isDraw()) {
      result = '1/2-1/2';
    }

    chess.setHeader('Event', 'Play vs Stockfish');
    chess.setHeader('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'));
    chess.setHeader('White', whiteName);
    chess.setHeader('Black', blackName);
    chess.setHeader('Result', result);

    onReviewPgn(chess.pgn(), settings.depthPreset, playVsEngineConfig.humanColor === 'b');
  }, [
    playVsEngineConfig,
    vsEngineMoves,
    onReviewPgn,
    settings.username,
    settings.enginePlayStrength,
    settings.depthPreset,
  ]);

  // Keyboard navigation
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        jumpToPly(0);
      } else if (e.key === 'ArrowDown' && report) {
        e.preventDefault();
        jumpToPly(report.moves.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, handleStepPrev, handleStepNext, jumpToPly, report]);

  // Handle interactive piece movement on the board
  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
      try {
        const chess = new Chess(baseFen);
        if (isPlayingEngine && playVsEngineConfig) {
          if (chess.turn() !== playVsEngineConfig.humanColor) {
            return false;
          }
        }
        const legalMovesCount = chess.moves().length;
        const mv = chess.move({ from, to, promotion });
        if (!mv) return false;

        playChessSound(
          resolveMoveSoundType(
            chess,
            mv.san,
            Boolean(mv.captured),
            Boolean(mv.promotion)
          ),
          settings.soundEnabled,
          settings.soundTheme
        );

        setUserArrows([]);
        setUserHighlights([]);
        setAutoPlay(false);

        const fenAfter = chess.fen();
        const uci = `${mv.from}${mv.to}${mv.promotion || ''}`;

        // Save current live eval snapshot for fenBefore before navigating away
        const liveBeforeSnap = linesToEvalSnapshot(engineLines);
        if (liveBeforeSnap) {
          const prevCached = evalCacheRef.current.get(baseFen);
          if (!prevCached || (liveBeforeSnap.depth ?? 0) >= (prevCached.depth ?? 0)) {
            evalCacheRef.current.set(baseFen, liveBeforeSnap);
          }
        }

        if (isPlayingEngine) {
          setVsEngineMoves((prev) => [
            ...prev.slice(0, effectiveVsCount),
            { san: mv.san, uci, from: mv.from, to: mv.to, fenAfter },
          ]);
          setVsEngineCursor(null);
          return true;
        }

        // If user played the exact next move of the main game line, advance main line cleanly
        if (!isViewingCustomFen && report && (branchAnchorPly === null || effectiveBranchCount === 0)) {
          const nextMain = report.moves[currentPly];
          if (nextMain && nextMain.uci === uci) {
            if (branchAnchorPly !== null) {
              setBranchAnchorPly(null);
              setBranchMoves([]);
              setBranchCursor(0);
            }
            setCurrentPly(currentPly + 1);
            return true;
          }
        }

        const anchorPly = isViewingCustomFen || !report ? 0 : branchAnchorPly === null ? currentPly : branchAnchorPly;
        const priorBranch = branchAnchorPly === null ? [] : branchMoves.slice(0, effectiveBranchCount);
        const baseSans = !isViewingCustomFen && report ? report.moves.slice(0, anchorPly).map((m) => m.san) : [];
        const fullSans = [...baseSans, ...priorBranch.map((m) => m.san), mv.san];

        const startsFromStandard = !isViewingCustomFen && report
          ? report.initialFen.startsWith('rnbqkbnr/pppppppp')
          : !customFen || customFen.startsWith('rnbqkbnr/pppppppp');
        const allPriorBook = priorBranch.every((m) => m.isBook);
        const isBook =
          startsFromStandard &&
          allPriorBook &&
          fullSans.length <= 24 &&
          isOpeningBookPly(fullSans);

        const ply = fullSans.length;
        const moveNumber = Math.floor((ply - 1) / 2) + 1;

        // Immediately classify if book, forced, or both before & after evals are already cached
        let classification: MoveClassification | undefined;
        let bestMoveSan: string | undefined;
        let evalCpAfter: number | undefined;
        let evalMateAfter: number | null | undefined;

        const beforeCached = evalCacheRef.current.get(baseFen);
        const afterCached = evalCacheRef.current.get(fenAfter);
        if (isBook) {
          classification = 'book';
        } else if (legalMovesCount === 1) {
          classification = 'forced';
        } else if (beforeCached && afterCached && ((afterCached.depth ?? 0) >= 5 || afterCached.mate !== null)) {
          const classified = classifyPlayedMove({
            fenBefore: baseFen,
            fenAfter,
            uci,
            san: mv.san,
            to: mv.to,
            color: mv.color,
            ply,
            legalMovesCount,
            isBook: false,
            before: beforeCached,
            after: afterCached,
          });
          classification = classified.classification;
          bestMoveSan = classified.bestMoveSan;
          evalCpAfter = afterCached.cp;
          evalMateAfter = afterCached.mate;
        }

        const entry: BranchMoveEntry = {
          san: mv.san,
          uci,
          from: mv.from,
          to: mv.to,
          color: mv.color,
          ply,
          moveNumber,
          fenBefore: baseFen,
          fenAfter,
          legalMovesCount,
          isBook,
          classification,
          bestMoveSan,
          evalCpAfter,
          evalMateAfter,
        };

        if (branchAnchorPly === null) {
          setBranchAnchorPly(anchorPly);
          setBranchMoves([entry]);
          setBranchCursor(1);
        } else {
          const nextBranch = [...priorBranch, entry];
          setBranchMoves(nextBranch);
          setBranchCursor(nextBranch.length);
        }
        return true;
      } catch {
        return false;
      }
    },
    [
      baseFen,
      isPlayingEngine,
      playVsEngineConfig,
      effectiveVsCount,
      settings.soundEnabled,
      settings.soundTheme,
      engineLines,
      isViewingCustomFen,
      report,
      branchAnchorPly,
      currentPly,
      branchMoves,
      effectiveBranchCount,
      customFen,
    ]
  );

  // Execute queued premove immediately after Stockfish completes its reply
  useEffect(() => {
    if (!isPlayingEngine || !playVsEngineConfig || !queuedPremove) return;
    if (vsEngineCursor !== null && vsEngineCursor < vsEngineMoves.length) return;

    try {
      const ch = new Chess(baseFen);
      if (ch.isGameOver()) {
        setQueuedPremove(null);
        return;
      }
      if (ch.turn() !== playVsEngineConfig.humanColor) return;

      const pm = queuedPremove;
      const timer = window.setTimeout(() => {
        setQueuedPremove(null);
        let promo = pm.promotion;
        if (!promo) {
          const needsPromo = ch
            .moves({ square: pm.from, verbose: true })
            .some((m) => m.to === pm.to && Boolean(m.promotion));
          if (needsPromo) promo = 'q';
        }
        handleBoardMove(pm.from, pm.to, promo);
      }, 70);

      return () => window.clearTimeout(timer);
    } catch {
      setQueuedPremove(null);
    }
  }, [
    isPlayingEngine,
    playVsEngineConfig,
    queuedPremove,
    vsEngineCursor,
    vsEngineMoves.length,
    baseFen,
    handleBoardMove,
  ]);

  const canSetPremove = Boolean(
    isPlayingEngine &&
      playVsEngineConfig &&
      (vsEngineCursor === null || vsEngineCursor >= vsEngineMoves.length)
  );

  const handleChangeUserDrawings = useCallback(
    (arrows: BoardArrow[], highlights: SquareHighlight[]) => {
      setUserArrows(arrows);
      setUserHighlights(highlights);
    },
    []
  );

  // Best move arrow calculation
  const bestMoveArrow = useMemo(() => {
    if (isPlayingEngine || reviewProgress.active) return null;
    if (engineLines[0]?.pv[0] && engineLines[0].pv[0].length >= 4) {
      const uci = engineLines[0].pv[0];
      return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
    }
    return null;
  }, [isPlayingEngine, reviewProgress.active, engineLines]);

  const evalForBar = useMemo(() => {
    if (engineLines[0]) {
      return { cp: engineLines[0].scoreCp, mate: engineLines[0].scoreMate };
    }
    if (currentAnalyzedMove) {
      return { cp: currentAnalyzedMove.evalCpAfter, mate: currentAnalyzedMove.evalMateAfter };
    }
    if (terminalPositionStatus?.checkmateTurn) {
      return {
        cp: terminalPositionStatus.checkmateTurn === 'w' ? -3000 : 3000,
        mate: null,
      };
    }
    if (!isViewingCustomFen && report && report.moves.length > 0) {
      return { cp: report.moves[0].evalCpBefore, mate: report.moves[0].evalMateBefore };
    }
    return { cp: 20, mate: null };
  }, [engineLines, currentAnalyzedMove, terminalPositionStatus, isViewingCustomFen, report]);

  const threatenedSquares = useMemo(
    () => (settings.showThreats ? computeThreatenedSquares(baseFen) : []),
    [settings.showThreats, baseFen]
  );

  const material = useMemo(() => computeMaterialAdvantage(baseFen), [baseFen]);

  const vsEngineStatus = useMemo(() => {
    if (!isPlayingEngine) return null;
    const ch = new Chess(baseFen);
    if (ch.isCheckmate()) {
      const winner = ch.turn() === 'w' ? 'Black' : 'White';
      return `Checkmate · ${winner} wins`;
    }
    if (ch.isStalemate()) return 'Draw by stalemate';
    if (ch.isDraw()) return 'Draw';
    return engineThinking ? 'Stockfish is thinking...' : `${ch.turn() === 'w' ? 'White' : 'Black'} to move`;
  }, [isPlayingEngine, baseFen, engineThinking]);

  const activeDisplayReport = isViewingCustomFen ? null : report;

  const topPlayerName = flipped
    ? activeDisplayReport?.white ||
      (isPlayingEngine
        ? playVsEngineConfig?.humanColor === 'w'
          ? settings.username || 'You'
          : 'Stockfish 19'
        : 'White')
    : activeDisplayReport?.black ||
      (isPlayingEngine
        ? playVsEngineConfig?.humanColor === 'b'
          ? settings.username || 'You'
          : 'Stockfish 19'
        : 'Black');

  const bottomPlayerName = flipped
    ? activeDisplayReport?.black ||
      (isPlayingEngine
        ? playVsEngineConfig?.humanColor === 'b'
          ? settings.username || 'You'
          : 'Stockfish 19'
        : 'Black')
    : activeDisplayReport?.white ||
      (isPlayingEngine
        ? playVsEngineConfig?.humanColor === 'w'
          ? settings.username || 'You'
          : 'Stockfish 19'
        : 'White');

  const topAccuracy = flipped
    ? activeDisplayReport?.whiteAccuracy
    : activeDisplayReport?.blackAccuracy;
  const bottomAccuracy = flipped
    ? activeDisplayReport?.blackAccuracy
    : activeDisplayReport?.whiteAccuracy;

  const topLead = flipped ? material.whiteLead : -material.whiteLead;
  const bottomLead = flipped ? -material.whiteLead : material.whiteLead;

  const movePairs = useMemo(() => {
    if (!report) return [];
    const pairs: Array<{ moveNumber: number; white?: AnalyzedMove; black?: AnalyzedMove }> = [];
    for (const mv of report.moves) {
      let last = pairs[pairs.length - 1];
      if (!last || last.moveNumber !== mv.moveNumber) {
        last = { moveNumber: mv.moveNumber };
        pairs.push(last);
      }
      if (mv.color === 'w') last.white = mv;
      else last.black = mv;
    }
    return pairs;
  }, [report]);

  const pctProgress =
    reviewProgress.total > 0
      ? Math.round((reviewProgress.done / reviewProgress.total) * 100)
      : 0;

  const topTwoLines = engineLines.slice(0, 2);

  const canStepPrev = isPlayingEngine
    ? effectiveVsCount > 0
    : branchAnchorPly !== null && effectiveBranchCount > 0
    ? true
    : !isViewingCustomFen && Boolean(report && currentPly > 0);

  const canStepNext = isPlayingEngine
    ? effectiveVsCount < vsEngineMoves.length
    : branchAnchorPly !== null && effectiveBranchCount < branchMoves.length
    ? true
    : !isViewingCustomFen && Boolean(report && currentPly < report.moves.length);

  const canUndo = isPlayingEngine
    ? vsEngineMoves.length > 0
    : branchAnchorPly !== null && effectiveBranchCount > 0
    ? true
    : !isViewingCustomFen && Boolean(report && currentPly > 0);

  const showPortraitSummaryBelowBoard =
    !isPlayingEngine &&
    !reviewProgress.active &&
    Boolean(report) &&
    activeTab === 'review';

  const reviewSummaryContent = report ? (
    <>
      {currentAnalyzedMove ? (
        <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5">
              <MoveBadge classification={currentAnalyzedMove.classification} size="md" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#f3f0ea]">
                {currentAnalyzedMove.moveNumber}
                {currentAnalyzedMove.color === 'w' ? '.' : '...'}{' '}
                {currentAnalyzedMove.san} is{' '}
                <span
                  style={{
                    color: CLASSIFICATION_META[currentAnalyzedMove.classification].color,
                  }}
                >
                  {CLASSIFICATION_META[currentAnalyzedMove.classification].label}
                </span>
              </p>
              <p className="text-[11px] text-[#9c968e] mt-0.5">
                {currentAnalyzedMove.classification === 'book'
                  ? `Opening book (${currentOpening.name})`
                  : currentAnalyzedMove.bestMoveSan &&
                    currentAnalyzedMove.bestMoveSan !== currentAnalyzedMove.san
                  ? `Best was ${currentAnalyzedMove.bestMoveSan} · Eval ${formatEvalLabel(
                      currentAnalyzedMove.evalCpAfter,
                      currentAnalyzedMove.evalMateAfter
                    )}`
                  : `Top engine choice · Eval ${formatEvalLabel(
                      currentAnalyzedMove.evalCpAfter,
                      currentAnalyzedMove.evalMateAfter
                    )}`}
              </p>
            </div>
          </div>
        </div>
      ) : branchAnchorPly !== null &&
        effectiveBranchCount > 0 &&
        branchMoves[effectiveBranchCount - 1]?.classification ? (
        <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5">
              <MoveBadge
                classification={branchMoves[effectiveBranchCount - 1].classification!}
                size="md"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#f3f0ea]">
                {branchMoves[effectiveBranchCount - 1].moveNumber}
                {branchMoves[effectiveBranchCount - 1].color === 'w' ? '.' : '...'}{' '}
                {branchMoves[effectiveBranchCount - 1].san} is{' '}
                <span
                  style={{
                    color:
                      CLASSIFICATION_META[
                        branchMoves[effectiveBranchCount - 1].classification!
                      ].color,
                  }}
                >
                  {
                    CLASSIFICATION_META[
                      branchMoves[effectiveBranchCount - 1].classification!
                    ].label
                  }
                </span>
              </p>
              <p className="text-[11px] text-[#9c968e] mt-0.5">
                {branchMoves[effectiveBranchCount - 1].classification === 'book'
                  ? `Opening book (${currentOpening.name})`
                  : branchMoves[effectiveBranchCount - 1].bestMoveSan &&
                    branchMoves[effectiveBranchCount - 1].bestMoveSan !==
                      branchMoves[effectiveBranchCount - 1].san
                  ? `Best was ${branchMoves[effectiveBranchCount - 1].bestMoveSan}${
                      branchMoves[effectiveBranchCount - 1].evalCpAfter !== undefined
                        ? ` · Eval ${formatEvalLabel(
                            branchMoves[effectiveBranchCount - 1].evalCpAfter ?? null,
                            branchMoves[effectiveBranchCount - 1].evalMateAfter ?? null
                          )}`
                        : ''
                    }`
                  : `Top engine choice${
                      branchMoves[effectiveBranchCount - 1].evalCpAfter !== undefined
                        ? ` · Eval ${formatEvalLabel(
                            branchMoves[effectiveBranchCount - 1].evalCpAfter ?? null,
                            branchMoves[effectiveBranchCount - 1].evalMateAfter ?? null
                          )}`
                        : ''
                    }`}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-2.5 flex items-center justify-between">
              <span className="text-xs text-[#b5b0a8] truncate">{report.white}</span>
              <span className="text-sm font-bold tabular-nums text-[#f3f0ea]">
                {report.whiteAccuracy.toFixed(1)}%
              </span>
            </div>
            <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-2.5 flex items-center justify-between">
              <span className="text-xs text-[#b5b0a8] truncate">{report.black}</span>
              <span className="text-sm font-bold tabular-nums text-[#f3f0ea]">
                {report.blackAccuracy.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-x-3 gap-y-1 text-[11px] px-1">
            {SUMMARY_CLASSES.map((cls) => {
              const wc = report.counts.white[cls];
              const bc = report.counts.black[cls];
              if (wc === 0 && bc === 0) return null;
              return (
                <div key={cls} className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[#b5b0a8] truncate">
                    <MoveBadge classification={cls} size="sm" />
                    {CLASSIFICATION_META[cls].label}
                  </span>
                  <span className="font-mono tabular-nums text-[#edeae4]">
                    {wc}/{bc}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <EvalGraph
        moves={report.moves}
        currentPly={currentPly}
        onSelectPly={jumpToPly}
      />
    </>
  ) : null;

  return (
    <div className="w-full max-w-7xl mx-auto px-2 sm:px-4 lg:px-6 py-2 md:py-2.5 pb-24 md:pb-2.5 md:flex-1 md:h-full md:min-h-0 md:flex md:flex-col">
      {/* Automated Review Progress Bar */}
      {reviewProgress.active && (
        <div className="mb-2 rounded-xl bg-[#262421] border border-[#81b64c]/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#edeae4] truncate">
                {reviewProgress.statusText}
              </span>
              <span className="font-mono tabular-nums text-[#96bc4b] shrink-0">
                {reviewProgress.done}/{reviewProgress.total} ({pctProgress}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#181614] overflow-hidden">
              <div
                className="h-full bg-[#81b64c] transition-[width] duration-200"
                style={{ width: `${pctProgress}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReview}
            className="px-3.5 py-2 rounded-lg bg-[#312e2b] hover:bg-[#3d3934] text-xs font-medium text-[#edeae4] shrink-0 transition-colors"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[auto_minmax(255px,315px)] md:landscape:grid-cols-[auto_minmax(265px,330px)] lg:grid-cols-[auto_minmax(310px,380px)] xl:grid-cols-[auto_minmax(340px,410px)] md:grid-rows-[minmax(0,1fr)] justify-center gap-3 md:gap-4 lg:gap-5 items-start md:items-stretch md:flex-1 md:min-h-0">
        {/* LEFT COLUMN: Top 2 Engine Lines Above Board + Player Strip + Eval Bar + Chessboard + Move Slider + Portrait Summary */}
        <div
          className={`flex flex-col gap-1.5 w-full min-w-0 md:self-start ${
            showPortraitSummaryBelowBoard
              ? 'md:w-[clamp(250px,min(calc(100vw-305px),calc(100dvh-212px)),560px)] md:portrait:w-[clamp(250px,min(calc(100vw-305px),calc(100dvh-405px)),560px)] lg:w-[clamp(300px,min(calc(100vw-384px),calc(100dvh-212px)),680px)] lg:portrait:w-[clamp(300px,min(calc(100vw-384px),calc(100dvh-405px)),680px)] xl:w-[clamp(320px,min(calc(100vw-432px),calc(100dvh-212px)),760px)]'
              : !isPlayingEngine && !reviewProgress.active
              ? 'md:w-[clamp(260px,min(calc(100vw-320px),calc(100dvh-212px)),560px)] lg:w-[clamp(300px,min(calc(100vw-384px),calc(100dvh-212px)),680px)] xl:w-[clamp(320px,min(calc(100vw-432px),calc(100dvh-212px)),760px)]'
              : 'md:w-[clamp(260px,min(calc(100vw-320px),calc(100dvh-144px)),560px)] lg:w-[clamp(300px,min(calc(100vw-384px),calc(100dvh-144px)),680px)] xl:w-[clamp(320px,min(calc(100vw-432px),calc(100dvh-144px)),760px)]'
          }`}
        >
          {/* ENGINE TOP 2 LINES ABOVE THE BOARD (Fixed 2-row height so board stays rock-steady) */}
          {!isPlayingEngine && !reviewProgress.active && (
            <div className="h-[62px] rounded-xl bg-[#262421] border border-white/8 grid grid-rows-2 divide-y divide-white/6 overflow-hidden">
              {[0, 1].map((slotIdx) => {
                const line = topTwoLines[slotIdx];
                if (!line) {
                  return (
                    <div
                      key={`slot_${slotIdx}`}
                      className="h-full min-h-0 px-3 flex items-center justify-between gap-2 text-xs text-[#9c968e] overflow-hidden"
                    >
                      {slotIdx === 0 ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <Cpu className="w-3.5 h-3.5 text-[#81b64c] shrink-0" />
                            <span className={engineError ? 'text-amber-300 truncate' : 'truncate'}>
                              {terminalPositionStatus
                                ? terminalPositionStatus.text
                                : engineError
                                ? engineError
                                : isEngineEvaluating
                                ? 'Stockfish 19 calculating top 2 lines...'
                                : 'Stockfish 19 ready'}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-[11px] shrink-0">
                            {DEPTH_PRESET_CONFIG[settings.depthPreset].label}
                          </span>
                        </>
                      ) : (
                        <span className="text-[11px] text-[#6f6a63] truncate">
                          {terminalPositionStatus
                            ? 'Game over — no legal moves'
                            : engineError
                            ? 'Engine evaluation paused'
                            : isEngineEvaluating
                            ? 'Searching variation #2...'
                            : '—'}
                        </span>
                      )}
                    </div>
                  );
                }

                const scoreText = formatEvalLabel(line.scoreCp, line.scoreMate);
                const isWhiteAdv =
                  line.scoreMate !== null ? line.scoreMate > 0 : (line.scoreCp ?? 0) >= 0;

                return (
                  <button
                    key={line.multipv}
                    type="button"
                    onClick={() => {
                      const uci = line.pv[0];
                      if (uci && uci.length >= 4) {
                        handleBoardMove(
                          uci.slice(0, 2),
                          uci.slice(2, 4),
                          uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined
                        );
                      }
                    }}
                    title="Click to play engine move on board"
                    className="w-full h-full min-h-0 px-3 flex items-center gap-2.5 text-left hover:bg-white/4 transition-colors overflow-hidden"
                  >
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-bold font-mono tabular-nums shrink-0 min-w-[48px] text-center leading-none ${
                        isWhiteAdv
                          ? 'bg-[#f0ede6] text-[#1e1c1a]'
                          : 'bg-[#36332f] text-[#f3f0ea]'
                      }`}
                    >
                      {scoreText}
                    </span>
                    <span className="text-xs font-mono text-[#d8d3cb] truncate flex-1 min-w-0">
                      {line.pvSan.slice(0, 7).join(' ')}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#8d877f] shrink-0 min-w-[28px] text-right">
                      D{line.depth}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Top Player Strip */}
          <div className="h-5 flex items-center justify-between px-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-3.5 h-3.5 rounded-sm border border-white/20 shrink-0 ${
                  flipped ? 'bg-[#f3f0ea]' : 'bg-[#2a2825]'
                }`}
              />
              <span className="text-sm font-semibold text-[#edeae4] truncate">
                {topPlayerName}
              </span>
              {topLead > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#9c968e] shrink-0">
                  +{topLead}
                </span>
              )}
            </div>
            {typeof topAccuracy === 'number' && (
              <span className="text-xs font-semibold tabular-nums text-[#c8c3bb] shrink-0">
                {topAccuracy.toFixed(1)}%
              </span>
            )}
          </div>

          {/* Board + Vertical Eval Bar */}
          <div className="flex items-stretch gap-2 sm:gap-2.5">
            {settings.showEvalBar && (
              <div className="flex">
                <EvalBar
                  scoreCp={evalForBar.cp}
                  scoreMate={evalForBar.mate}
                  flipped={flipped}
                  orientation="vertical"
                />
              </div>
            )}

            <div className="flex-1 min-w-0" data-tour="board">
              <ChessBoard
                fen={baseFen}
                themeId={settings.boardTheme}
                pieceThemeId={settings.pieceTheme}
                flipped={flipped}
                interactive={!reviewProgress.active}
                animationSpeed={settings.animationSpeed}
                lastMove={lastMoveHighlight}
                bestMoveArrow={bestMoveArrow}
                showMoveFeedbackIcons={settings.showMoveFeedbackIcons !== false}
                showThreats={settings.showThreats}
                threatenedSquares={threatenedSquares}
                drawArrowsEnabled={settings.drawArrows}
                fingerSlideDrawsArrows={settings.fingerSlideDrawsArrows}
                arrowDrawMode={arrowDrawMode}
                userArrows={userArrows}
                userHighlights={userHighlights}
                onChangeUserDrawings={handleChangeUserDrawings}
                onMove={handleBoardMove}
                premoveColor={canSetPremove && playVsEngineConfig ? playVsEngineConfig.humanColor : null}
                premove={queuedPremove}
                onSetPremove={setQueuedPremove}
              />
            </div>
          </div>

          {/* Bottom Player Strip + Undo */}
          <div className="min-h-[26px] flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-3.5 h-3.5 rounded-sm border border-white/20 shrink-0 ${
                  flipped ? 'bg-[#2a2825]' : 'bg-[#f3f0ea]'
                }`}
              />
              <span className="text-sm font-semibold text-[#edeae4] truncate">
                {bottomPlayerName}
              </span>
              {bottomLead > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#9c968e] shrink-0">
                  +{bottomLead}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {typeof bottomAccuracy === 'number' && (
                <span className="text-xs font-semibold tabular-nums text-[#96bc4b] mr-0.5">
                  {bottomAccuracy.toFixed(1)}%
                </span>
              )}
              <Tooltip label={copiedFen ? 'Copied FEN!' : 'Copy current position (FEN)'} side="top" align="right">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(baseFen).catch(() => {});
                    setCopiedFen(true);
                    setTimeout(() => setCopiedFen(false), 1600);
                  }}
                  aria-label="Copy current position FEN"
                  className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-[#262421] hover:bg-[#312e2b] border border-white/10 text-[11px] font-medium text-[#d8d3cb] hover:text-white transition-colors"
                >
                  {copiedFen ? (
                    <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#81b64c]" />
                  ) : (
                    <Copy className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  )}
                  <span>{copiedFen ? 'Copied' : 'FEN'}</span>
                </button>
              </Tooltip>
              <Tooltip label={copiedPgn ? 'Copied PGN!' : 'Copy whole game (PGN)'} side="top" align="right">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(currentGamePgn).catch(() => {});
                    setCopiedPgn(true);
                    setTimeout(() => setCopiedPgn(false), 1600);
                  }}
                  aria-label="Copy game PGN"
                  className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-[#262421] hover:bg-[#312e2b] border border-white/10 text-[11px] font-medium text-[#d8d3cb] hover:text-white transition-colors"
                >
                  {copiedPgn ? (
                    <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#81b64c]" />
                  ) : (
                    <Copy className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  )}
                  <span>{copiedPgn ? 'Copied' : 'PGN'}</span>
                </button>
              </Tooltip>
              <Tooltip label="Undo move" side="top" align="right">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  aria-label="Undo move"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#262421] hover:bg-[#312e2b] border border-white/10 disabled:opacity-30 disabled:pointer-events-none text-[11px] font-medium text-[#d8d3cb] hover:text-white transition-colors"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
              </Tooltip>
            </div>
          </div>

          {/* BELOW THE BOARD: Seamless Transparent Move Slider (Left Arrow + Clickable Move Notations + Right Arrow) */}
          <div className="flex items-center gap-0.5 bg-transparent" data-tour="move-strip">
            <Tooltip label="Previous move" side="top" align="left">
              <button
                type="button"
                onClick={handleStepPrev}
                disabled={!canStepPrev}
                aria-label="Previous move"
                className="min-h-[36px] min-w-[36px] bg-transparent hover:bg-white/6 rounded-lg disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-[#d8d3cb] hover:text-white shrink-0 transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </Tooltip>

            <div
              ref={stripScrollRef}
              className="relative flex-1 min-w-0 overflow-x-auto no-scrollbar flex items-center gap-1 px-1"
            >
              {isPlayingEngine ? (
                vsEngineMoves.length === 0 ? (
                  <span className="text-xs text-[#8d877f] px-2 whitespace-nowrap">
                    Play your move on the board
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setVsEngineCursor(0)}
                      className={`px-2 py-1 text-xs font-medium bg-transparent whitespace-nowrap shrink-0 transition-colors ${
                        effectiveVsCount === 0
                          ? 'text-white font-semibold border-b-2 border-[#81b64c]'
                          : 'text-[#8d877f] hover:text-white'
                      }`}
                    >
                      Start
                    </button>
                    {vsEngineMoves.map((m, idx) => {
                      const plyIdx = idx + 1;
                      const isActive = effectiveVsCount === plyIdx;
                      return (
                        <button
                          key={`vs_${idx}`}
                          ref={isActive ? stripActiveMoveRef : null}
                          type="button"
                          onClick={() =>
                            setVsEngineCursor(
                              plyIdx >= vsEngineMoves.length ? null : plyIdx
                            )
                          }
                          className={`px-2 py-1 text-xs font-mono bg-transparent whitespace-nowrap shrink-0 transition-colors ${
                            isActive
                              ? 'text-white font-semibold border-b-2 border-[#81b64c]'
                              : 'text-[#b5b0a8] hover:text-white'
                          }`}
                        >
                          <span className="text-[#7d7870] mr-1">
                            {idx % 2 === 0
                              ? `${Math.floor(idx / 2) + 1}.`
                              : `${Math.floor(idx / 2) + 1}...`}
                          </span>
                          {m.san}
                        </button>
                      );
                    })}
                  </>
                )
              ) : !isViewingCustomFen && report && report.moves.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => jumpToPly(0)}
                    className={`px-2 py-1 text-xs font-medium bg-transparent whitespace-nowrap shrink-0 transition-colors ${
                      (branchAnchorPly === null || effectiveBranchCount === 0) && currentPly === 0
                        ? 'text-white font-semibold border-b-2 border-[#81b64c]'
                        : 'text-[#8d877f] hover:text-white'
                    }`}
                  >
                    Start
                  </button>
                  {report.moves.map((mv) => {
                    const isActive =
                      (branchAnchorPly === null || effectiveBranchCount === 0) &&
                      currentPly === mv.ply;
                    const prefix =
                      mv.color === 'w' ? `${mv.moveNumber}.` : `${mv.moveNumber}...`;
                    return (
                      <button
                        key={mv.ply}
                        ref={isActive ? stripActiveMoveRef : null}
                        type="button"
                        onClick={() => jumpToPly(mv.ply)}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-mono bg-transparent whitespace-nowrap shrink-0 transition-colors ${
                          isActive
                            ? 'text-white font-semibold border-b-2 border-[#81b64c]'
                            : 'text-[#c8c3bb] hover:text-white'
                        }`}
                      >
                        <span className="text-[#7d7870]">{prefix}</span>
                        <span>{mv.san}</span>
                        {settings.showMoveFeedbackIcons !== false && (
                          <MoveBadge classification={mv.classification} size="sm" />
                        )}
                      </button>
                    );
                  })}
                  {branchAnchorPly !== null &&
                    branchMoves.map((bm, idx) => {
                      const bPly = idx + 1;
                      const isActive = effectiveBranchCount === bPly;
                      return (
                        <button
                          key={`br_${idx}`}
                          ref={isActive ? stripActiveMoveRef : null}
                          type="button"
                          onClick={() => setBranchCursor(bPly)}
                          className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-mono bg-transparent whitespace-nowrap shrink-0 transition-colors ${
                            isActive
                              ? 'text-[#b4e080] font-semibold border-b-2 border-[#81b64c]'
                              : 'text-[#96bc4b]/75 hover:text-[#d6efc0]'
                          }`}
                        >
                          <span>{bm.san}</span>
                          {settings.showMoveFeedbackIcons !== false && bm.classification && (
                            <MoveBadge classification={bm.classification} size="sm" />
                          )}
                        </button>
                      );
                    })}
                </>
              ) : branchMoves.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setBranchCursor(0)}
                    className={`px-2 py-1 text-xs font-medium bg-transparent whitespace-nowrap shrink-0 transition-colors ${
                      effectiveBranchCount === 0
                        ? 'text-white font-semibold border-b-2 border-[#81b64c]'
                        : 'text-[#8d877f] hover:text-white'
                    }`}
                  >
                    Start
                  </button>
                  {branchMoves.map((bm, idx) => {
                    const bPly = idx + 1;
                    const isActive = effectiveBranchCount === bPly;
                    return (
                      <button
                        key={`ex_${idx}`}
                        ref={isActive ? stripActiveMoveRef : null}
                        type="button"
                        onClick={() => setBranchCursor(bPly)}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-mono bg-transparent whitespace-nowrap shrink-0 transition-colors ${
                          isActive
                            ? 'text-white font-semibold border-b-2 border-[#81b64c]'
                            : 'text-[#c8c3bb] hover:text-white'
                        }`}
                      >
                        <span className="text-[#7d7870]">
                          {idx % 2 === 0
                            ? `${Math.floor(idx / 2) + 1}.`
                            : `${Math.floor(idx / 2) + 1}...`}
                        </span>
                        <span>{bm.san}</span>
                        {settings.showMoveFeedbackIcons !== false && bm.classification && (
                          <MoveBadge classification={bm.classification} size="sm" />
                        )}
                      </button>
                    );
                  })}
                </>
              ) : (
                <span className="text-xs text-[#8d877f] px-2 whitespace-nowrap">
                  Move pieces on board or import a PGN game
                </span>
              )}
            </div>

            <Tooltip label="Next move" side="top" align="right">
              <button
                type="button"
                onClick={handleStepNext}
                disabled={!canStepNext}
                aria-label="Next move"
                className="min-h-[36px] min-w-[36px] bg-transparent hover:bg-white/6 rounded-lg disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-[#d8d3cb] hover:text-white shrink-0 transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </Tooltip>
          </div>

          {/* PORTRAIT TABLET EXTRA SPACE BELOW BOARD: Review Move Feedback, Accuracy & Eval Graph */}
          {showPortraitSummaryBelowBoard && (
            <div className="hidden md:portrait:block rounded-xl bg-[#262421] border border-white/8 p-3 space-y-2.5 max-h-[210px] overflow-y-auto no-scrollbar shrink-0">
              {reviewSummaryContent}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Opening, Report, Move List, Stockfish Lines */}
        <div
          data-tour="workspace-panel"
          className="w-full rounded-2xl bg-[#262421] border border-white/8 overflow-hidden flex flex-col md:h-full md:max-h-[calc(100dvh-70px)] xl:max-h-[min(calc(100dvh-70px),900px)] md:min-h-0"
        >
          {/* Opening & Mode Header */}
          <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#9c968e]">
                <span className="font-mono font-semibold text-[#81b64c]">
                  {currentOpening.eco}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[#edeae4] font-medium truncate">
                  {currentOpening.name}
                </span>
              </div>
              {isPlayingEngine && vsEngineStatus && (
                <p className="text-xs text-[#b4e080] mt-0.5">{vsEngineStatus}</p>
              )}
            </div>

            {!isPlayingEngine && (
              <div className="flex items-center p-0.5 rounded-lg bg-[#1b1917] shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (customFen && report) {
                      setBranchAnchorPly(null);
                      setBranchMoves([]);
                      setBranchCursor(0);
                      onClearCustomFen?.();
                    }
                    setActiveTab('review');
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    activeTab === 'review'
                      ? 'bg-[#312e2b] text-white'
                      : 'text-[#9c968e] hover:text-white'
                  }`}
                >
                  Review
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('engine')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    activeTab === 'engine'
                      ? 'bg-[#312e2b] text-white'
                      : 'text-[#9c968e] hover:text-white'
                  }`}
                >
                  Engine
                </button>
              </div>
            )}
          </div>

          {/* PLAY VS ENGINE PANEL */}
          {isPlayingEngine ? (
            <div className="p-4 space-y-4 flex-1 min-h-0 overflow-y-auto no-scrollbar">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="play-vs-engine-level"
                    className="text-xs font-medium text-[#9c968e] whitespace-nowrap"
                  >
                    Level
                  </label>
                  <select
                    id="play-vs-engine-level"
                    aria-label="Stockfish play strength level"
                    value={settings.enginePlayStrength}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        enginePlayStrength: parseInt(e.target.value, 10),
                      })
                    }
                    className="rounded-lg bg-[#1b1917] border border-white/10 px-2 py-1 text-xs font-medium text-[#edeae4] focus:outline-none focus:border-[#81b64c]"
                  >
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl} / 20 · {getEnginePlayLevelElo(lvl)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={vsEngineMoves.length === 0}
                    className="inline-flex items-center gap-1 text-xs text-[#c8c3bb] hover:text-white disabled:opacity-35"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQueuedPremove(null);
                      setVsEngineMoves([]);
                      setVsEngineCursor(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[#c8c3bb] hover:text-white"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={onExitPlayVsEngine}
                    className="text-xs font-medium text-[#81b64c] hover:underline"
                  >
                    Stop
                  </button>
                </div>
              </div>

              {queuedPremove && (
                <div className="rounded-xl bg-[#ca3431]/12 border border-[#ca3431]/35 px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-xs text-[#f4b6b4] font-medium">
                    Premove queued:{' '}
                    <span className="font-mono font-semibold text-white">
                      {queuedPremove.from} → {queuedPremove.to}
                      {queuedPremove.promotion ? `=${queuedPremove.promotion.toUpperCase()}` : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setQueuedPremove(null)}
                    className="text-xs font-semibold text-[#f4b6b4] hover:text-white shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {vsEngineMoves.length > 0 && onReviewPgn && (
                <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-2.5 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#edeae4] truncate">
                      {terminalPositionStatus
                        ? terminalPositionStatus.text
                        : `${vsEngineMoves.length} move${vsEngineMoves.length === 1 ? '' : 's'} played`}
                    </p>
                    <p className="text-[11px] text-[#8d877f] truncate">
                      Full Stockfish review ({DEPTH_PRESET_CONFIG[settings.depthPreset].label})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleReviewEngineGame}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] shrink-0 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Review Game
                  </button>
                </div>
              )}

              {vsEngineMoves.length === 0 ? (
                <p className="text-xs text-[#8d877f] py-6 text-center">
                  Make a move on the board to play against Stockfish.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
                  {vsEngineMoves.map((m, idx) => {
                    const plyIdx = idx + 1;
                    const active = effectiveVsCount === plyIdx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setVsEngineCursor(
                            plyIdx >= vsEngineMoves.length ? null : plyIdx
                          )
                        }
                        className={`px-2 py-1.5 rounded text-left flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-[#81b64c]/25 text-white font-semibold'
                            : 'bg-[#1e1c1a] text-[#edeae4] hover:bg-[#2a2724]'
                        }`}
                      >
                        <span className="text-[#7d7870]">
                          {idx % 2 === 0
                            ? `${Math.floor(idx / 2) + 1}.`
                            : `${Math.floor(idx / 2) + 1}...`}
                        </span>
                        <span>{m.san}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'engine' || !report ? (
            /* ENGINE LINES TAB (or custom FEN position analysis) */
            <div className="p-4 space-y-4 flex-1 min-h-0 overflow-y-auto no-scrollbar">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#c8c3bb] min-w-0">
                  <Cpu className="w-4 h-4 text-[#81b64c] shrink-0" />
                  <span className="truncate">
                    Stockfish 19{' '}
                    {engineLines[0]?.depth
                      ? `· Depth ${engineLines[0].depth}`
                      : isEngineEvaluating
                      ? '· Calculating...'
                      : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!report && (branchMoves.length > 0 || Boolean(customFen)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setBranchAnchorPly(null);
                        setBranchMoves([]);
                        setBranchCursor(0);
                        setUserArrows([]);
                        setUserHighlights([]);
                        onResetBoard?.();
                      }}
                      title="Reset board to starting position"
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#1b1917] hover:bg-[#2d2a27] border border-white/10 text-xs text-[#c8c3bb] hover:text-white transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                  <select
                    aria-label="Engine analysis depth level"
                    value={settings.depthPreset}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        depthPreset: e.target.value as UserSettings['depthPreset'],
                      })
                    }
                    className="rounded-lg bg-[#1b1917] border border-white/10 px-2.5 py-1.5 text-xs text-[#edeae4] focus:outline-none focus:border-[#81b64c]"
                  >
                    {Object.entries(DEPTH_PRESET_CONFIG).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label} (D{v.interactiveDepth})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Top 3 Engine Lines */}
              <div className="space-y-2">
                {engineLines.length === 0 ? (
                  <div
                    className={`rounded-xl bg-[#1e1c1a] border border-white/6 p-4 text-xs ${
                      engineError ? 'text-amber-300' : 'text-[#9c968e]'
                    }`}
                  >
                    {terminalPositionStatus
                      ? terminalPositionStatus.text
                      : engineError
                      ? engineError
                      : isEngineEvaluating
                      ? 'Evaluating position with local Stockfish engine...'
                      : 'Stockfish 19 ready'}
                  </div>
                ) : (
                  engineLines.map((line) => {
                    const scoreText = formatEvalLabel(line.scoreCp, line.scoreMate);
                    const isWhiteAdv =
                      line.scoreMate !== null ? line.scoreMate > 0 : (line.scoreCp ?? 0) >= 0;
                    return (
                      <div
                        key={line.multipv}
                        className="rounded-xl bg-[#1e1c1a] border border-white/8 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-bold font-mono tabular-nums ${
                                isWhiteAdv
                                  ? 'bg-[#f0ede6] text-[#1e1c1a]'
                                  : 'bg-[#36332f] text-[#f3f0ea]'
                              }`}
                            >
                              {scoreText}
                            </span>
                            <span className="text-[11px] text-[#8d877f] tabular-nums">
                              Line {line.multipv} · D{line.depth}
                            </span>
                          </div>
                          {line.pv[0] && (
                            <button
                              type="button"
                              onClick={() => {
                                const uci = line.pv[0];
                                if (uci.length >= 4) {
                                  handleBoardMove(
                                    uci.slice(0, 2),
                                    uci.slice(2, 4),
                                    uci.length > 4
                                      ? (uci[4] as 'q' | 'r' | 'b' | 'n')
                                      : undefined
                                  );
                                }
                              }}
                              className="text-[11px] font-medium text-[#81b64c] hover:text-[#9bd064]"
                            >
                              Play Move
                            </button>
                          )}
                        </div>
                        <p className="text-xs font-mono text-[#d8d3cb] leading-relaxed">
                          {line.pvSan.join(' ')}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {report && isViewingCustomFen && (
                <div className="rounded-xl bg-[#1e1c1a] border border-[#81b64c]/35 p-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#edeae4] truncate">
                      Inspecting custom position
                    </p>
                    <p className="text-[11px] text-[#9c968e] truncate">
                      {report.white} vs {report.black} is saved
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBranchAnchorPly(null);
                      setBranchMoves([]);
                      setBranchCursor(0);
                      onClearCustomFen?.();
                      setActiveTab('review');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] shrink-0 transition-colors"
                  >
                    Return to Game
                  </button>
                </div>
              )}

              {!report && (
                <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-4 space-y-2.5">
                  <p className="text-xs text-[#b5b0a8]">
                    Explore variations directly on the board, or import a full PGN game for move-by-move accuracy review.
                  </p>
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="w-full py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <FileUp className="w-4 h-4" />
                    Import PGN / FEN Game
                  </button>
                </div>
              )}

              {branchAnchorPly !== null && effectiveBranchCount > 0 && branchMoves[effectiveBranchCount - 1]?.classification && (
                <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-3 flex items-start gap-2.5">
                  <div className="mt-0.5">
                    <MoveBadge
                      classification={branchMoves[effectiveBranchCount - 1].classification!}
                      size="md"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#f3f0ea]">
                      {branchMoves[effectiveBranchCount - 1].moveNumber}
                      {branchMoves[effectiveBranchCount - 1].color === 'w' ? '.' : '...'}{' '}
                      {branchMoves[effectiveBranchCount - 1].san} is{' '}
                      <span
                        style={{
                          color:
                            CLASSIFICATION_META[
                              branchMoves[effectiveBranchCount - 1].classification!
                            ].color,
                        }}
                      >
                        {
                          CLASSIFICATION_META[
                            branchMoves[effectiveBranchCount - 1].classification!
                          ].label
                        }
                      </span>
                    </p>
                    <p className="text-[11px] text-[#9c968e] mt-0.5">
                      {branchMoves[effectiveBranchCount - 1].classification === 'book'
                        ? `Opening book (${currentOpening.name})`
                        : branchMoves[effectiveBranchCount - 1].bestMoveSan &&
                          branchMoves[effectiveBranchCount - 1].bestMoveSan !==
                            branchMoves[effectiveBranchCount - 1].san
                        ? `Best was ${branchMoves[effectiveBranchCount - 1].bestMoveSan}${
                            branchMoves[effectiveBranchCount - 1].evalCpAfter !== undefined
                              ? ` · Eval ${formatEvalLabel(
                                  branchMoves[effectiveBranchCount - 1].evalCpAfter ?? null,
                                  branchMoves[effectiveBranchCount - 1].evalMateAfter ?? null
                                )}`
                              : ''
                          }`
                        : `Top engine choice${
                            branchMoves[effectiveBranchCount - 1].evalCpAfter !== undefined
                              ? ` · Eval ${formatEvalLabel(
                                  branchMoves[effectiveBranchCount - 1].evalCpAfter ?? null,
                                  branchMoves[effectiveBranchCount - 1].evalMateAfter ?? null
                                )}`
                              : ''
                          }`}
                    </p>
                  </div>
                </div>
              )}

              {branchAnchorPly !== null && branchMoves.length > 0 && (
                <div className="rounded-xl bg-[#1e1c1a] border border-[#81b64c]/35 p-3 flex items-center justify-between gap-2">
                  <div className="text-xs text-[#c8c3bb] truncate">
                    {effectiveBranchCount > 0 ? 'Exploring: ' : 'Saved line: '}
                    <span className="font-mono">
                      {branchMoves
                        .slice(0, effectiveBranchCount > 0 ? effectiveBranchCount : branchMoves.length)
                        .map((m) => m.san)
                        .join(' ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBranchAnchorPly(null);
                      setBranchMoves([]);
                      setBranchCursor(0);
                    }}
                    className="text-xs font-semibold text-[#81b64c] shrink-0"
                  >
                    {effectiveBranchCount > 0 ? 'Back to Game' : 'Clear Line'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* REVIEW REPORT & MOVES TAB */
            <>
              <div className="p-3.5 space-y-3 border-b border-white/8 shrink-0 md:portrait:hidden">
                {reviewSummaryContent}
              </div>

              {branchAnchorPly !== null && branchMoves.length > 0 && (
                <div className="px-4 py-2 bg-[#81b64c]/12 border-b border-[#81b64c]/30 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs text-[#d6efc0] font-mono truncate">
                    {effectiveBranchCount > 0 ? 'Line: ' : 'Saved line: '}
                    {branchMoves
                      .slice(0, effectiveBranchCount > 0 ? effectiveBranchCount : branchMoves.length)
                      .map((m) => m.san)
                      .join(' ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBranchAnchorPly(null);
                      setBranchMoves([]);
                      setBranchCursor(0);
                    }}
                    className="text-xs font-semibold text-[#96bc4b] hover:underline shrink-0"
                  >
                    {effectiveBranchCount > 0 ? 'Return to Game' : 'Clear Line'}
                  </button>
                </div>
              )}

              {/* Scrollable 2-Column Move List */}
              <div
                ref={moveListRef}
                className="relative flex-1 overflow-y-auto no-scrollbar p-2.5 min-h-[160px] max-h-[320px] md:min-h-0 md:max-h-none"
              >
                {movePairs.length === 0 ? (
                  <p className="text-xs text-[#8d877f] text-center py-8">
                    No moves in this position. Move pieces on the board to analyze lines.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {movePairs.map((pair) => (
                      <div
                        key={pair.moveNumber}
                        className="grid grid-cols-[34px_1fr_1fr] items-center gap-1 text-xs"
                      >
                        <span className="text-[#7d7870] font-mono tabular-nums text-right pr-2 select-none">
                          {pair.moveNumber}.
                        </span>

                        {[pair.white, pair.black].map((mv, colIdx) => {
                          if (!mv) return <div key={colIdx} />;
                          const isCurrent =
                            (branchAnchorPly === null || effectiveBranchCount === 0) &&
                            currentPly === mv.ply;
                          return (
                            <button
                              key={mv.ply}
                              ref={isCurrent ? activeMoveRef : null}
                              type="button"
                              onClick={() => jumpToPly(mv.ply)}
                              className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                                isCurrent
                                  ? 'bg-[#81b64c]/25 text-white font-semibold'
                                  : 'text-[#d8d3cb] hover:bg-white/6'
                              }`}
                            >
                              <span className="font-mono truncate">{mv.san}</span>
                              {settings.showMoveFeedbackIcons !== false && (
                                <MoveBadge classification={mv.classification} size="sm" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Bottom Playback Navigation Bar */}
              <div className="p-2.5 border-t border-white/8 bg-[#22201d] grid grid-cols-5 gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => jumpToPly(0)}
                  disabled={currentPly === 0 && effectiveBranchCount === 0}
                  aria-label="First move"
                  className="min-h-[42px] rounded-lg bg-[#2e2b27] hover:bg-[#3a3631] disabled:opacity-35 flex items-center justify-center text-[#edeae4] transition-colors"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleStepPrev}
                  disabled={!canStepPrev}
                  aria-label="Previous move"
                  className="min-h-[42px] rounded-lg bg-[#2e2b27] hover:bg-[#3a3631] disabled:opacity-35 flex items-center justify-center text-[#edeae4] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (branchAnchorPly !== null) {
                      setBranchAnchorPly(null);
                      setBranchMoves([]);
                      setBranchCursor(0);
                    }
                    if (currentPly >= report.moves.length) {
                      setCurrentPly(0);
                      setAutoPlay(true);
                    } else {
                      setAutoPlay((a) => !a);
                    }
                  }}
                  aria-label={autoPlay ? 'Pause replay' : 'Auto-play moves'}
                  className="min-h-[42px] rounded-lg bg-[#2e2b27] hover:bg-[#3a3631] flex items-center justify-center text-[#81b64c] transition-colors"
                >
                  {autoPlay ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStepNext}
                  disabled={!canStepNext}
                  aria-label="Next move"
                  className="min-h-[42px] rounded-lg bg-[#2e2b27] hover:bg-[#3a3631] disabled:opacity-35 flex items-center justify-center text-[#edeae4] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToPly(report.moves.length)}
                  disabled={effectiveBranchCount > 0 || currentPly >= report.moves.length}
                  aria-label="Last move"
                  className="min-h-[42px] rounded-lg bg-[#2e2b27] hover:bg-[#3a3631] disabled:opacity-35 flex items-center justify-center text-[#edeae4] transition-colors"
                >
                  <ChevronLast className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
