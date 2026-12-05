import { Chess, Square } from 'chess.js';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { BOARD_THEMES } from '../data/themes';
import {
  AnimationSpeed,
  ArrowColor,
  BoardArrow,
  BoardThemeId,
  MoveClassification,
  PieceThemeId,
  SquareHighlight,
} from '../types/chess';
import { ChessPieceSvg, PieceCode } from './ChessPieces';
import { MoveBadge } from './MoveBadge';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

const ANIMATION_MS: Record<AnimationSpeed, number> = {
  instant: 0,
  fast: 90,
  normal: 170,
  smooth: 280,
};

const ARROW_COLORS: Record<ArrowColor, string> = {
  green: '#81b64c',
  amber: '#f5a623',
  red: '#dc3e3a',
  blue: '#4299e1',
};

export interface PremoveMove {
  from: Square;
  to: Square;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

export interface ChessBoardProps {
  fen: string;
  themeId: BoardThemeId;
  pieceThemeId?: PieceThemeId;
  flipped?: boolean;
  interactive?: boolean;
  animationSpeed?: AnimationSpeed;
  lastMove?: { from: string; to: string; classification?: MoveClassification } | null;
  bestMoveArrow?: { from: string; to: string } | null;
  showMoveFeedbackIcons?: boolean;
  showThreats?: boolean;
  threatenedSquares?: Square[];
  drawArrowsEnabled?: boolean;
  fingerSlideDrawsArrows?: boolean;
  arrowDrawMode?: boolean;
  userArrows?: BoardArrow[];
  userHighlights?: SquareHighlight[];
  onChangeUserDrawings?: (arrows: BoardArrow[], highlights: SquareHighlight[]) => void;
  onMove?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean;
  premoveColor?: 'w' | 'b' | null;
  premove?: PremoveMove | null;
  onSetPremove?: (premove: PremoveMove | null) => void;
  // Optional editor override: when provided, tapping/clicking squares calls onEditorSquareClick directly and disables chess.js move validation
  editorMode?: boolean;
  onEditorSquareClick?: (square: Square) => void;
}

function getSquareFromPoint(
  clientX: number,
  clientY: number,
  boardEl: HTMLDivElement | null,
  flipped: boolean
): Square | null {
  if (!boardEl) return null;
  const rect = boardEl.getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
    return null;
  }
  const relX = (clientX - rect.left) / rect.width;
  const relY = (clientY - rect.top) / rect.height;
  const col = Math.min(7, Math.max(0, Math.floor(relX * 8)));
  const row = Math.min(7, Math.max(0, Math.floor(relY * 8)));

  const fileIdx = flipped ? 7 - col : col;
  const rankIdx = flipped ? 7 - row : row;
  return `${FILES[fileIdx]}${RANKS[rankIdx]}` as Square;
}

function squareToCoords(sq: string, flipped: boolean): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function isKnightDelta(from: string, to: string): boolean {
  const f1 = FILES.indexOf(from[0] as (typeof FILES)[number]);
  const r1 = RANKS.indexOf(from[1] as (typeof RANKS)[number]);
  const f2 = FILES.indexOf(to[0] as (typeof FILES)[number]);
  const r2 = RANKS.indexOf(to[1] as (typeof RANKS)[number]);
  if (f1 < 0 || r1 < 0 || f2 < 0 || r2 < 0) return false;
  const df = Math.abs(f2 - f1);
  const dr = Math.abs(r2 - r1);
  return (df === 2 && dr === 1) || (df === 1 && dr === 2);
}

function parseBoardPieces(fen: string): Map<Square, PieceCode> {
  const map = new Map<Square, PieceCode>();
  const placement = fen.split(' ')[0] || '';
  const rows = placement.split('/');
  for (let r = 0; r < Math.min(8, rows.length); r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        f += parseInt(ch, 10);
      } else if (f < 8) {
        const isWhite = ch === ch.toUpperCase();
        const type = ch.toUpperCase();
        const sq = `${FILES[f]}${RANKS[r]}` as Square;
        map.set(sq, `${isWhite ? 'w' : 'b'}${type}` as PieceCode);
        f++;
      }
    }
  }
  return map;
}

function getPremoveTargets(
  piecesMap: Map<Square, PieceCode>,
  from: Square,
  color: 'w' | 'b'
): Set<Square> {
  const targets = new Set<Square>();
  const piece = piecesMap.get(from);
  if (!piece || piece[0] !== color) return targets;

  const fIdx = FILES.indexOf(from[0] as (typeof FILES)[number]);
  const rIdx = RANKS.indexOf(from[1] as (typeof RANKS)[number]);
  if (fIdx < 0 || rIdx < 0) return targets;

  const addIfInBounds = (f: number, r: number) => {
    if (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const sq = `${FILES[f]}${RANKS[r]}` as Square;
      if (sq !== from) targets.add(sq);
    }
  };

  const addRays = (dirs: Array<[number, number]>) => {
    for (const [df, dr] of dirs) {
      for (let step = 1; step < 8; step++) {
        const nf = fIdx + df * step;
        const nr = rIdx + dr * step;
        if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8) break;
        addIfInBounds(nf, nr);
      }
    }
  };

  const type = piece[1];
  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRankIdx = color === 'w' ? 6 : 1;
    addIfInBounds(fIdx, rIdx + dir);
    if (rIdx === startRankIdx) addIfInBounds(fIdx, rIdx + dir * 2);
    addIfInBounds(fIdx - 1, rIdx + dir);
    addIfInBounds(fIdx + 1, rIdx + dir);
  } else if (type === 'N') {
    for (const [df, dr] of [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ]) {
      addIfInBounds(fIdx + df, rIdx + dr);
    }
  } else if (type === 'B') {
    addRays([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
  } else if (type === 'R') {
    addRays([[-1, 0], [1, 0], [0, -1], [0, 1]]);
  } else if (type === 'Q') {
    addRays([
      [-1, -1], [-1, 1], [1, -1], [1, 1],
      [-1, 0], [1, 0], [0, -1], [0, 1],
    ]);
  } else if (type === 'K') {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df !== 0 || dr !== 0) addIfInBounds(fIdx + df, rIdx + dr);
      }
    }
    if (color === 'w' && from === 'e1') {
      if (piecesMap.get('h1') === 'wR') targets.add('g1');
      if (piecesMap.get('a1') === 'wR') targets.add('c1');
    } else if (color === 'b' && from === 'e8') {
      if (piecesMap.get('h8') === 'bR') targets.add('g8');
      if (piecesMap.get('a8') === 'bR') targets.add('c8');
    }
  }

  return targets;
}

export const ChessBoard: React.FC<ChessBoardProps> = React.memo(({
  fen,
  themeId,
  pieceThemeId = 'classic',
  flipped = false,
  interactive = true,
  animationSpeed = 'normal',
  lastMove = null,
  bestMoveArrow = null,
  showMoveFeedbackIcons = true,
  showThreats = false,
  threatenedSquares = [],
  drawArrowsEnabled = true,
  fingerSlideDrawsArrows = false,
  arrowDrawMode = false,
  userArrows = [],
  userHighlights = [],
  onChangeUserDrawings,
  onMove,
  premoveColor = null,
  premove = null,
  onSetPremove,
  editorMode = false,
  onEditorSquareClick,
}) => {
  const theme = BOARD_THEMES[themeId] || BOARD_THEMES.walnut;
  const boardRef = useRef<HTMLDivElement | null>(null);

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: 'w' | 'b';
    isPremove?: boolean;
  } | null>(null);

  // Dragging piece state (mouse/pointer drag when NOT in arrow draw mode)
  const [dragPiece, setDragPiece] = useState<{
    from: Square;
    piece: PieceCode;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);

  // Drawing arrow preview state
  const [drawingArrow, setDrawingArrow] = useState<{
    from: Square;
    to: Square;
    color: ArrowColor;
  } | null>(null);

  const pointerOriginRef = useRef<{
    square: Square;
    x: number;
    y: number;
    mode: 'arrow' | 'piece';
    color: ArrowColor;
  } | null>(null);

  const piecesMap = useMemo(() => parseBoardPieces(fen), [fen]);

  const chessInstance = useMemo(() => {
    if (editorMode) return null;
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen, editorMode]);

  const kingInCheckSquare = useMemo(() => {
    if (!chessInstance || !chessInstance.inCheck()) return null;
    const turn = chessInstance.turn();
    const targetPiece: PieceCode = `${turn}K`;
    for (const [sq, pc] of piecesMap.entries()) {
      if (pc === targetPiece) return sq;
    }
    return null;
  }, [chessInstance, piecesMap]);

  const isPremoveTurn = Boolean(
    interactive &&
      !editorMode &&
      chessInstance &&
      premoveColor &&
      chessInstance.turn() !== premoveColor &&
      !chessInstance.isGameOver()
  );

  React.useEffect(() => {
    if (pendingPromotion?.isPremove && !isPremoveTurn) {
      setPendingPromotion(null);
    }
  }, [pendingPromotion, isPremoveTurn]);

  React.useEffect(() => {
    if (!selectedSquare || !chessInstance) return;
    const activeColor = isPremoveTurn ? premoveColor : chessInstance.turn();
    const pc = piecesMap.get(selectedSquare);
    if (!pc || pc[0] !== activeColor) {
      setSelectedSquare(null);
    }
  }, [fen, selectedSquare, chessInstance, isPremoveTurn, premoveColor, piecesMap]);

  const legalTargets = useMemo(() => {
    if (!chessInstance || !selectedSquare || !interactive || editorMode) return new Set<Square>();
    if (isPremoveTurn && premoveColor) {
      return getPremoveTargets(piecesMap, selectedSquare, premoveColor);
    }
    try {
      const moves = chessInstance.moves({ square: selectedSquare, verbose: true });
      return new Set(moves.map((m) => m.to as Square));
    } catch {
      return new Set<Square>();
    }
  }, [chessInstance, selectedSquare, interactive, editorMode, isPremoveTurn, premoveColor, piecesMap]);

  const threatenedSet = useMemo(
    () => new Set<Square>(showThreats ? threatenedSquares : []),
    [showThreats, threatenedSquares]
  );

  const attemptMove = useCallback(
    (from: Square, to: Square) => {
      if (!chessInstance || !interactive) return false;
      const piece = piecesMap.get(from);
      if (!piece) return false;

      if (isPremoveTurn && premoveColor) {
        if (piece[0] !== premoveColor) return false;
        const targets = getPremoveTargets(piecesMap, from, premoveColor);
        if (!targets.has(to)) return false;

        const isPromoRank =
          piece[1] === 'P' &&
          ((premoveColor === 'w' && to[1] === '8') ||
            (premoveColor === 'b' && to[1] === '1'));
        if (isPromoRank) {
          setPendingPromotion({ from, to, color: premoveColor, isPremove: true });
          setSelectedSquare(null);
          return true;
        }

        onSetPremove?.({ from, to });
        setSelectedSquare(null);
        return true;
      }

      if (!onMove) return false;
      const moves = chessInstance.moves({ square: from, verbose: true });
      const matching = moves.filter((m) => m.to === to);
      if (matching.length === 0) return false;

      const isPromo = matching.some((m) => Boolean(m.promotion));
      if (isPromo) {
        setPendingPromotion({ from, to, color: piece[0] as 'w' | 'b' });
        setSelectedSquare(null);
        return true;
      }

      const ok = onMove(from, to);
      if (ok) {
        setSelectedSquare(null);
      }
      return ok;
    },
    [chessInstance, onMove, interactive, piecesMap, isPremoveTurn, premoveColor, onSetPremove]
  );

  const toggleOrAddArrow = useCallback(
    (from: Square, to: Square, color: ArrowColor) => {
      if (!drawArrowsEnabled || !onChangeUserDrawings) return;
      if (from === to) {
        const exists = userHighlights.some((h) => h.square === from && h.color === color);
        const nextHighlights = exists
          ? userHighlights.filter((h) => !(h.square === from && h.color === color))
          : [...userHighlights.filter((h) => h.square !== from), { square: from, color }];
        onChangeUserDrawings(userArrows, nextHighlights);
      } else {
        const exists = userArrows.some((a) => a.from === from && a.to === to && a.color === color);
        const nextArrows = exists
          ? userArrows.filter((a) => !(a.from === from && a.to === to && a.color === color))
          : [...userArrows.filter((a) => !(a.from === from && a.to === to)), { from, to, color }];
        onChangeUserDrawings(nextArrows, userHighlights);
      }
    },
    [drawArrowsEnabled, onChangeUserDrawings, userArrows, userHighlights]
  );

  const clearDrawings = useCallback(() => {
    if (onChangeUserDrawings && (userArrows.length > 0 || userHighlights.length > 0)) {
      onChangeUserDrawings([], []);
    }
  }, [onChangeUserDrawings, userArrows.length, userHighlights.length]);

  const handleSquareTap = useCallback(
    (sq: Square) => {
      if (editorMode) {
        onEditorSquareClick?.(sq);
        return;
      }
      if (!interactive || !chessInstance) return;

      const clickedPiece = piecesMap.get(sq);
      const activeColor = isPremoveTurn && premoveColor ? premoveColor : chessInstance.turn();

      if (selectedSquare) {
        if (selectedSquare === sq) {
          setSelectedSquare(null);
          if (isPremoveTurn && premove?.from === sq) {
            onSetPremove?.(null);
          }
          return;
        }
        if (legalTargets.has(sq)) {
          attemptMove(selectedSquare, sq);
          return;
        }
        if (clickedPiece && clickedPiece[0] === activeColor) {
          setSelectedSquare(sq);
          return;
        }
        setSelectedSquare(null);
        if (isPremoveTurn && premove) {
          onSetPremove?.(null);
        }
        clearDrawings();
        return;
      }

      if (clickedPiece && clickedPiece[0] === activeColor) {
        setSelectedSquare(sq);
      } else {
        if (isPremoveTurn && premove) {
          onSetPremove?.(null);
        }
        clearDrawings();
      }
    },
    [
      editorMode,
      onEditorSquareClick,
      interactive,
      chessInstance,
      piecesMap,
      isPremoveTurn,
      premoveColor,
      premove,
      onSetPremove,
      selectedSquare,
      legalTargets,
      attemptMove,
      clearDrawings,
    ]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const sq = getSquareFromPoint(e.clientX, e.clientY, boardRef.current, flipped);
    if (!sq) return;

    // Editor mode uses clean tap/click placement
    if (editorMode) {
      if (e.button === 0) {
        onEditorSquareClick?.(sq);
      }
      return;
    }

    const pickArrowColor = (): ArrowColor => {
      if (e.shiftKey) return 'red';
      if (e.altKey) return 'amber';
      if (e.ctrlKey || e.metaKey) return 'blue';
      return 'green';
    };

    // Right click: cancel queued premove first if active, otherwise draw arrows/highlights
    if (e.button === 2) {
      if (premove) {
        e.preventDefault();
        onSetPremove?.(null);
        setSelectedSquare(null);
        return;
      }
      if (!drawArrowsEnabled) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const color = pickArrowColor();
      pointerOriginRef.current = { square: sq, x: e.clientX, y: e.clientY, mode: 'arrow', color };
      setDrawingArrow({ from: sq, to: sq, color });
      return;
    }

    if (e.button !== 0) return;

    const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const shouldSlideDrawArrow =
      drawArrowsEnabled && (arrowDrawMode || (isTouch && fingerSlideDrawsArrows));

    if (shouldSlideDrawArrow) {
      // Sliding fingers disables piece drag-move so only tap-select + tap-place works!
      e.currentTarget.setPointerCapture(e.pointerId);
      const color = pickArrowColor();
      pointerOriginRef.current = { square: sq, x: e.clientX, y: e.clientY, mode: 'arrow', color };
      return;
    }

    // Standard piece drag/tap handling (also allows dragging own pieces during premove turn)
    const piece = piecesMap.get(sq);
    const activeColor = isPremoveTurn && premoveColor ? premoveColor : chessInstance?.turn();
    const canDragPiece =
      interactive &&
      chessInstance &&
      piece &&
      activeColor &&
      piece[0] === activeColor &&
      !(isTouch && fingerSlideDrawsArrows);

    pointerOriginRef.current = {
      square: sq,
      x: e.clientX,
      y: e.clientY,
      mode: 'piece',
      color: 'green',
    };

    if (canDragPiece) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragPiece({
        from: sq,
        piece,
        x: e.clientX,
        y: e.clientY,
        active: false,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = pointerOriginRef.current;
    if (!origin) return;

    const movedDist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
    const currentSq = getSquareFromPoint(e.clientX, e.clientY, boardRef.current, flipped);

    if (origin.mode === 'arrow') {
      if (movedDist > 12 && currentSq) {
        setDrawingArrow({ from: origin.square, to: currentSq, color: origin.color });
      }
      return;
    }

    if (origin.mode === 'piece' && dragPiece) {
      if (movedDist > 8 || dragPiece.active) {
        setDragPiece((prev) =>
          prev
            ? {
                ...prev,
                x: e.clientX,
                y: e.clientY,
                active: true,
              }
            : null
        );
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = pointerOriginRef.current;
    pointerOriginRef.current = null;
    if (!origin) return;

    const releaseSq = getSquareFromPoint(e.clientX, e.clientY, boardRef.current, flipped);
    const movedDist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);

    if (origin.mode === 'arrow') {
      setDrawingArrow(null);
      if (e.button === 2) {
        if (releaseSq) {
          toggleOrAddArrow(origin.square, releaseSq, origin.color);
        }
        return;
      }
      // Touch/arrow-mode: if finger slid across squares, draw arrow; if tapped, perform tap-to-place!
      if (movedDist > 16 && releaseSq && releaseSq !== origin.square) {
        toggleOrAddArrow(origin.square, releaseSq, origin.color);
      } else {
        handleSquareTap(origin.square);
      }
      return;
    }

    if (origin.mode === 'piece') {
      const wasDragging = dragPiece?.active;
      const dragFrom = dragPiece?.from;
      setDragPiece(null);

      if (wasDragging && dragFrom && releaseSq && releaseSq !== dragFrom) {
        const moved = attemptMove(dragFrom, releaseSq);
        if (!moved) {
          setSelectedSquare(dragFrom);
        }
      } else {
        handleSquareTap(releaseSq || origin.square);
      }
    }
  };

  const handlePointerCancel = () => {
    pointerOriginRef.current = null;
    setDragPiece(null);
    setDrawingArrow(null);
  };

  const displayRanks = flipped ? [...RANKS].reverse() : RANKS;
  const displayFiles = flipped ? [...FILES].reverse() : FILES;

  const crowdedKnightOrigins = useMemo(() => {
    const targetsByOrigin = new Map<string, Set<string>>();
    const register = (from: string, to: string) => {
      if (from === to || !isKnightDelta(from, to)) return;
      const originPiece = piecesMap.get(from as Square);
      if (originPiece && originPiece[1] !== 'N') return;
      let targets = targetsByOrigin.get(from);
      if (!targets) {
        targets = new Set<string>();
        targetsByOrigin.set(from, targets);
      }
      targets.add(to);
    };

    for (const a of userArrows) {
      register(a.from, a.to);
    }
    if (drawingArrow && drawingArrow.from !== drawingArrow.to) {
      register(drawingArrow.from, drawingArrow.to);
    }

    const crowded = new Set<string>();
    for (const [origin, targets] of targetsByOrigin) {
      if (targets.size >= 4) {
        crowded.add(origin);
      }
    }
    return crowded;
  }, [userArrows, drawingArrow, piecesMap]);

  const allArrows: Array<{
    from: string;
    to: string;
    color: string;
    isBest?: boolean;
    isCrowdedKnight?: boolean;
  }> = [];
  if (bestMoveArrow && bestMoveArrow.from && bestMoveArrow.to && bestMoveArrow.from !== bestMoveArrow.to) {
    allArrows.push({
      from: bestMoveArrow.from,
      to: bestMoveArrow.to,
      color: '#81b64c',
      isBest: true,
    });
  }
  for (const a of userArrows) {
    const isCrowdedKnight = isKnightDelta(a.from, a.to) && crowdedKnightOrigins.has(a.from);
    allArrows.push({
      from: a.from,
      to: a.to,
      color: isCrowdedKnight ? ARROW_COLORS.red : ARROW_COLORS[a.color],
      isCrowdedKnight,
    });
  }
  if (drawingArrow && drawingArrow.from !== drawingArrow.to) {
    const isCrowdedKnight =
      isKnightDelta(drawingArrow.from, drawingArrow.to) &&
      crowdedKnightOrigins.has(drawingArrow.from);
    allArrows.push({
      from: drawingArrow.from,
      to: drawingArrow.to,
      color: isCrowdedKnight ? ARROW_COLORS.red : ARROW_COLORS[drawingArrow.color],
      isCrowdedKnight,
    });
  }

  const animDuration = `${ANIMATION_MS[animationSpeed]}ms`;

  return (
    <div className="relative w-full aspect-square select-none isolate">
      <div
        ref={boardRef}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className="relative w-full h-full grid grid-cols-8 grid-rows-8 rounded-lg overflow-hidden shadow-2xl ring-1 ring-white/10 touch-none"
      >
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const sq = `${file}${rank}` as Square;
            const fileIndex = FILES.indexOf(file);
            const rankIndex = RANKS.indexOf(rank);
            const isLight = (fileIndex + rankIndex) % 2 === 0;
            const piece = piecesMap.get(sq);

            const isSelected = selectedSquare === sq;
            const isPremoveSquare = premove?.from === sq || premove?.to === sq;
            const isLastMoveFrom = lastMove?.from === sq;
            const isLastMoveTo = lastMove?.to === sq;
            const isLegal = legalTargets.has(sq);
            const isCheck = kingInCheckSquare === sq;
            const isThreatened = threatenedSet.has(sq);
            const highlightObj = userHighlights.find((h) => h.square === sq);

            const showRankCoord = fIdx === 0;
            const showFileCoord = rIdx === 7;
            const coordColor = isLight ? theme.coordLight : theme.coordDark;

            const isBeingDragged = dragPiece?.active && dragPiece.from === sq;

            return (
              <div
                key={sq}
                data-square={sq}
                className="relative flex items-center justify-center"
                style={{
                  backgroundColor: isLight ? theme.light : theme.dark,
                  backgroundImage: theme.woodGrain
                    ? 'repeating-linear-gradient(25deg, rgba(0,0,0,0.025) 0px, rgba(0,0,0,0.025) 2px, transparent 2px, transparent 7px)'
                    : undefined,
                }}
              >
                {/* Last move highlight */}
                {(isLastMoveFrom || isLastMoveTo) && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundColor: isLastMoveTo ? theme.highlightTo : theme.highlightFrom,
                    }}
                  />
                )}

                {/* Queued premove highlight */}
                {isPremoveSquare && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: 'rgba(220, 62, 58, 0.52)' }}
                  />
                )}

                {/* Selected square highlight */}
                {isSelected && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: 'rgba(245, 198, 66, 0.56)' }}
                  />
                )}

                {/* User right-click square highlight */}
                {highlightObj && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      backgroundColor: ARROW_COLORS[highlightObj.color],
                      opacity: 0.5,
                    }}
                  />
                )}

                {/* King in check radial glow */}
                {isCheck && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(220,38,38,0.85) 0%, rgba(220,38,38,0.35) 55%, transparent 78%)',
                    }}
                  />
                )}

                {/* Threat warning indicator when Show Threats is enabled */}
                {isThreatened && (
                  <div
                    className="absolute inset-0.5 rounded-sm border-2 border-red-500/80 pointer-events-none z-10"
                    title="Piece under threat"
                  />
                )}

                {/* Coordinates */}
                {showRankCoord && (
                  <span
                    className="absolute top-0.5 left-1 text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none select-none z-10"
                    style={{ color: coordColor }}
                  >
                    {rank}
                  </span>
                )}
                {showFileCoord && (
                  <span
                    className="absolute bottom-0.5 right-1 text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none select-none z-10"
                    style={{ color: coordColor }}
                  >
                    {file}
                  </span>
                )}

                {/* Piece */}
                {piece && !isBeingDragged && (
                  <div
                    className="relative z-10 w-[86%] h-[86%] pointer-events-none"
                    style={{ transition: `transform ${animDuration} cubic-bezier(0.16, 1, 0.3, 1)` }}
                  >
                    <ChessPieceSvg piece={piece} pieceThemeId={pieceThemeId} />
                  </div>
                )}

                {/* Legal move dot or capture ring */}
                {isLegal && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    {piece ? (
                      <div className="w-[84%] h-[84%] rounded-full border-[4px] border-black/22" />
                    ) : (
                      <div className="w-[30%] h-[30%] rounded-full bg-black/22" />
                    )}
                  </div>
                )}

                {/* Move classification badge on destination square */}
                {showMoveFeedbackIcons && isLastMoveTo && lastMove?.classification && (
                  <div className="absolute -top-1 -right-1 sm:top-0.5 sm:right-0.5 z-30 pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                    <MoveBadge classification={lastMove.classification} size="md" />
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* SVG Arrow Overlay */}
        {allArrows.length > 0 && (
          <svg
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-30"
            aria-hidden="true"
          >
            {allArrows.map((arrow, idx) => {
              const p1 = squareToCoords(arrow.from, flipped);
              const p2 = squareToCoords(arrow.to, flipped);
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const absDx = Math.round(Math.abs(dx));
              const absDy = Math.round(Math.abs(dy));
              const isKnightMove =
                (absDx === 200 && absDy === 100) || (absDx === 100 && absDy === 200);

              const strokeWidth = arrow.isCrowdedKnight ? 18 : arrow.isBest ? 16 : 14;
              const headWidth = arrow.isCrowdedKnight ? 22 : arrow.isBest ? 20 : 18;
              const groupOpacity = arrow.isBest || arrow.isCrowdedKnight ? 0.88 : 0.82;

              if (isKnightMove) {
                // Draw L-shaped knight arrow: 2 squares along primary axis, then 90-degree turn into destination
                const cornerX = absDx > absDy ? p2.x : p1.x;
                const cornerY = absDx > absDy ? p1.y : p2.y;

                const u1x = Math.sign(cornerX - p1.x);
                const u1y = Math.sign(cornerY - p1.y);
                const u2x = Math.sign(p2.x - cornerX);
                const u2y = Math.sign(p2.y - cornerY);

                const startX = p1.x + u1x * 16;
                const startY = p1.y + u1y * 16;
                const tipX = p2.x - u2x * 10;
                const tipY = p2.y - u2y * 10;
                const lineEndX = tipX - u2x * 24;
                const lineEndY = tipY - u2y * 24;

                const perpX = -u2y;
                const perpY = u2x;
                const h1x = lineEndX + perpX * headWidth;
                const h1y = lineEndY + perpY * headWidth;
                const h2x = lineEndX - perpX * headWidth;
                const h2y = lineEndY - perpY * headWidth;

                return (
                  <g key={`${arrow.from}-${arrow.to}-${idx}`} opacity={groupOpacity}>
                    <path
                      d={`M ${startX} ${startY} L ${cornerX} ${cornerY} L ${lineEndX} ${lineEndY}`}
                      fill="none"
                      stroke={arrow.color}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polygon points={`${tipX},${tipY} ${h1x},${h1y} ${h2x},${h2y}`} fill={arrow.color} />
                  </g>
                );
              }

              const len = Math.hypot(dx, dy);
              if (len < 10) return null;
              const ux = dx / len;
              const uy = dy / len;

              const startX = p1.x + ux * 16;
              const startY = p1.y + uy * 16;
              const tipX = p2.x - ux * 10;
              const tipY = p2.y - uy * 10;
              const lineEndX = tipX - ux * 24;
              const lineEndY = tipY - uy * 24;

              // Arrowhead triangle
              const perpX = -uy;
              const perpY = ux;
              const h1x = lineEndX + perpX * headWidth;
              const h1y = lineEndY + perpY * headWidth;
              const h2x = lineEndX - perpX * headWidth;
              const h2y = lineEndY - perpY * headWidth;

              return (
                <g key={`${arrow.from}-${arrow.to}-${idx}`} opacity={groupOpacity}>
                  <line
                    x1={startX}
                    y1={startY}
                    x2={lineEndX}
                    y2={lineEndY}
                    stroke={arrow.color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                  />
                  <polygon points={`${tipX},${tipY} ${h1x},${h1y} ${h2x},${h2y}`} fill={arrow.color} />
                </g>
              );
            })}
          </svg>
        )}

        {/* Pawn Promotion Picker Modal */}
        {pendingPromotion && (
          <div className="absolute inset-0 z-40 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="bg-[#2c2926] border border-white/15 rounded-xl p-3 shadow-2xl">
              <p className="text-xs font-medium text-[#b5b0a8] mb-2 text-center">Choose promotion piece</p>
              <div className="flex items-center gap-2">
                {(['q', 'r', 'b', 'n'] as const).map((promo) => {
                  const code = `${pendingPromotion.color}${promo.toUpperCase()}` as PieceCode;
                  return (
                    <button
                      key={promo}
                      type="button"
                      onClick={() => {
                        const { from, to, isPremove } = pendingPromotion;
                        setPendingPromotion(null);
                        if (isPremove) {
                          onSetPremove?.({ from, to, promotion: promo });
                        } else {
                          onMove?.(from, to, promo);
                        }
                      }}
                      className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-[#383430] hover:bg-[#49443e] flex items-center justify-center p-1.5 transition-colors"
                    >
                      <ChessPieceSvg piece={code} pieceThemeId={pieceThemeId} />
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPendingPromotion(null)}
                className="mt-2 w-full py-1.5 text-xs text-[#a5a098] hover:text-white transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floating dragged piece under cursor */}
      {dragPiece?.active && (
        <div
          className="fixed pointer-events-none z-50 w-14 h-14 -translate-x-1/2 -translate-y-1/2"
          style={{ left: dragPiece.x, top: dragPiece.y }}
        >
          <ChessPieceSvg piece={dragPiece.piece} pieceThemeId={pieceThemeId} />
        </div>
      )}
    </div>
  );
});
