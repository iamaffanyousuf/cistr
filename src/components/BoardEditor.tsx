import { Chess, Square } from 'chess.js';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Cpu,
  Eraser,
  Play,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { BoardThemeId, PieceThemeId } from '../types/chess';
import { ChessBoard } from './ChessBoard';
import { ChessPieceSvg, PieceCode } from './ChessPieces';
import { Tooltip } from './Tooltip';

const EMPTY_BOARD_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const WHITE_PIECES: PieceCode[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'];
const BLACK_PIECES: PieceCode[] = ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function fenToGrid(fen: string): (PieceCode | null)[][] {
  const grid: (PieceCode | null)[][] = Array.from({ length: 8 }, () =>
    Array<PieceCode | null>(8).fill(null)
  );
  const placement = fen.split(' ')[0] || '8/8/8/8/8/8/8/8';
  const rows = placement.split('/');
  for (let r = 0; r < Math.min(8, rows.length); r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        f += parseInt(ch, 10);
      } else if (f < 8) {
        const isWhite = ch === ch.toUpperCase();
        grid[r][f] = `${isWhite ? 'w' : 'b'}${ch.toUpperCase()}` as PieceCode;
        f++;
      }
    }
  }
  return grid;
}

function gridToPlacement(grid: (PieceCode | null)[][]): string {
  return grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          const ch = cell[1];
          out += cell[0] === 'w' ? ch.toUpperCase() : ch.toLowerCase();
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join('/');
}

interface BoardEditorProps {
  themeId: BoardThemeId;
  pieceThemeId: PieceThemeId;
  onAnalyzeFen: (fen: string) => void;
  onPlayVsStockfish: (fen: string, humanColor: 'w' | 'b') => void;
}

export const BoardEditor: React.FC<BoardEditorProps> = React.memo(({
  themeId,
  pieceThemeId,
  onAnalyzeFen,
  onPlayVsStockfish,
}) => {
  const [grid, setGrid] = useState<(PieceCode | null)[][]>(() => fenToGrid(EMPTY_BOARD_FEN));
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [castling, setCastling] = useState({ K: false, Q: false, k: false, q: false });
  const [flipped, setFlipped] = useState(false);
  const [activeBrush, setActiveBrush] = useState<PieceCode | 'erase'>('wQ');
  const [fenInput, setFenInput] = useState('');
  const [fenError, setFenError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const legalCastling = useMemo(
    () => ({
      K: grid[7][4] === 'wK' && grid[7][7] === 'wR',
      Q: grid[7][4] === 'wK' && grid[7][0] === 'wR',
      k: grid[0][4] === 'bK' && grid[0][7] === 'bR',
      q: grid[0][4] === 'bK' && grid[0][0] === 'bR',
    }),
    [grid]
  );

  const effectiveCastling = useMemo(
    () => ({
      K: castling.K && legalCastling.K,
      Q: castling.Q && legalCastling.Q,
      k: castling.k && legalCastling.k,
      q: castling.q && legalCastling.q,
    }),
    [castling, legalCastling]
  );

  const currentFen = useMemo(() => {
    const placement = gridToPlacement(grid);
    const castlingStr =
      `${effectiveCastling.K ? 'K' : ''}${effectiveCastling.Q ? 'Q' : ''}${effectiveCastling.k ? 'k' : ''}${effectiveCastling.q ? 'q' : ''}` ||
      '-';
    return `${placement} ${turn} ${castlingStr} - 0 1`;
  }, [grid, turn, effectiveCastling]);

  const validation = useMemo(() => {
    let wkPos: [number, number] | null = null;
    let bkPos: [number, number] | null = null;
    let wk = 0;
    let bk = 0;

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = grid[r][f];
        if (!piece) continue;
        if (piece[1] === 'P' && (r === 0 || r === 7)) {
          return {
            valid: false,
            message: 'Pawns cannot be placed on rank 1 or rank 8',
          };
        }
        if (piece === 'wK') {
          wk++;
          wkPos = [r, f];
        } else if (piece === 'bK') {
          bk++;
          bkPos = [r, f];
        }
      }
    }

    if (wk !== 1 || bk !== 1 || !wkPos || !bkPos) {
      return {
        valid: false,
        message: 'Place 1 White King and 1 Black King to analyze or play',
      };
    }

    if (Math.abs(wkPos[0] - bkPos[0]) <= 1 && Math.abs(wkPos[1] - bkPos[1]) <= 1) {
      return {
        valid: false,
        message: 'Kings cannot be adjacent to each other',
      };
    }

    try {
      const c = new Chess(currentFen);
      const nonMovingColor = turn === 'w' ? 'b' : 'w';
      const nonMovingKingSq = c.findPiece({ type: 'k', color: nonMovingColor })[0];
      if (nonMovingKingSq && c.isAttacked(nonMovingKingSq, turn)) {
        return {
          valid: false,
          message: `${nonMovingColor === 'w' ? 'White' : 'Black'} King is in check on ${turn === 'w' ? 'White' : 'Black'}'s turn — switch Side to Move`,
        };
      }
      return { valid: true, message: 'Legal position ready' };
    } catch {
      return {
        valid: false,
        message: 'Needs 1 White King, 1 Black King, and valid pawn ranks',
      };
    }
  }, [grid, currentFen, turn]);

  const handleSquareClick = (sq: Square) => {
    const fIdx = FILES.indexOf(sq[0]);
    const rIdx = RANKS.indexOf(sq[1]);
    if (fIdx < 0 || rIdx < 0) return;

    setGrid((prev) => {
      const next = prev.map((row) => [...row]);
      if (activeBrush === 'erase') {
        next[rIdx][fIdx] = null;
      } else {
        next[rIdx][fIdx] = next[rIdx][fIdx] === activeBrush ? null : activeBrush;
      }
      return next;
    });
  };

  const handleResetToStart = () => {
    setGrid(fenToGrid(STANDARD_START_FEN));
    setTurn('w');
    setCastling({ K: true, Q: true, k: true, q: true });
    setFenError(null);
  };

  const handleClearBoard = () => {
    setGrid(fenToGrid(EMPTY_BOARD_FEN));
    setTurn('w');
    setCastling({ K: false, Q: false, k: false, q: false });
    setFenError(null);
  };

  const handleLoadFen = () => {
    const trimmed = fenInput.trim();
    if (!trimmed) return;
    try {
      const normalized = trimmed.split(/\s+/).length === 4 ? `${trimmed} 0 1` : trimmed;
      const c = new Chess(normalized);
      const loaded = c.fen();
      const parts = loaded.split(' ');
      setGrid(fenToGrid(loaded));
      setTurn(parts[1] === 'b' ? 'b' : 'w');
      const cast = parts[2] || '-';
      setCastling({
        K: cast.includes('K'),
        Q: cast.includes('Q'),
        k: cast.includes('k'),
        q: cast.includes('q'),
      });
      setFenError(null);
    } catch {
      setFenError('Invalid FEN string.');
    }
  };

  const handleCopyFen = () => {
    navigator.clipboard?.writeText(currentFen).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-2.5 sm:px-5 pt-2 pb-20 md:pb-3 md:flex-1 md:h-full md:min-h-0 md:flex md:flex-col">
      {/* Slim separated toolbar right below header */}
      <div className="w-full flex items-center justify-between gap-2 pb-2 shrink-0">
        <div className="flex items-center gap-2">
          <Tooltip label="Flip board" align="left">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              aria-label="Flip board"
              className="w-8 h-8 rounded-lg bg-[#262421] hover:bg-[#35322e] border border-white/8 text-[#d8d3cb] hover:text-white flex items-center justify-center transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip label="Starting position" align="center">
            <button
              type="button"
              onClick={handleResetToStart}
              aria-label="Starting position"
              className="w-8 h-8 rounded-lg bg-[#262421] hover:bg-[#35322e] border border-white/8 text-[#d8d3cb] hover:text-white flex items-center justify-center transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip label="Clear board" align="center">
            <button
              type="button"
              onClick={handleClearBoard}
              aria-label="Clear board"
              className="w-8 h-8 rounded-lg bg-[#262421] hover:bg-[#35322e] border border-white/8 text-[#c8c3bb] hover:text-red-300 flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        </div>

        <div className="flex items-center gap-2">
          <Tooltip
            label={validation.valid ? 'Analyze position with Stockfish' : validation.message}
            align="right"
          >
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onAnalyzeFen(currentFen)}
              aria-label="Analyze position"
              className="h-8 px-2.5 sm:px-3 rounded-lg bg-[#81b64c] hover:bg-[#91c45c] disabled:opacity-35 disabled:pointer-events-none text-xs font-semibold text-[#181614] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span>Analyze</span>
            </button>
          </Tooltip>

          <Tooltip
            label={validation.valid ? 'Play vs Stockfish from here' : validation.message}
            align="right"
          >
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onPlayVsStockfish(currentFen, flipped ? 'b' : 'w')}
              aria-label="Play vs Stockfish"
              className="h-8 px-2.5 sm:px-3 rounded-lg bg-[#262421] hover:bg-[#35322e] disabled:opacity-35 disabled:pointer-events-none border border-white/8 text-xs font-medium text-[#81b64c] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" />
              <span className="hidden sm:inline">Play</span>
            </button>
          </Tooltip>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[auto_minmax(270px,340px)] lg:grid-cols-[auto_minmax(320px,380px)] md:grid-rows-[minmax(0,1fr)] justify-center gap-3 md:gap-4 lg:gap-6 items-start md:items-stretch md:flex-1 md:min-h-0">
        {/* Left: Board constrained to fit cleanly in tablet & PC viewport heights */}
        <div className="w-full md:self-start md:w-[clamp(260px,min(calc(100vw-320px),calc(100dvh-118px)),560px)] lg:w-[clamp(300px,min(calc(100vw-420px),calc(100dvh-118px)),660px)]">
          <ChessBoard
            fen={currentFen}
            themeId={themeId}
            pieceThemeId={pieceThemeId}
            flipped={flipped}
            interactive={false}
            editorMode={true}
            onEditorSquareClick={handleSquareClick}
          />
        </div>

        {/* Right / Below Board: Compact Piece Palette first so it fits inside viewport */}
        <div
          data-tour="editor-palette"
          className="w-full rounded-2xl bg-[#262421] border border-white/8 p-3 sm:p-4 space-y-3.5 md:max-h-[calc(100dvh-118px)] md:min-h-0 md:overflow-y-auto no-scrollbar"
        >
          {/* Piece Palette */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-7 gap-1.5">
              {WHITE_PIECES.map((pc) => {
                const selected = activeBrush === pc;
                return (
                  <button
                    key={pc}
                    type="button"
                    onClick={() => setActiveBrush(pc)}
                    title={`White ${pc[1]}`}
                    aria-label={`Select White ${pc[1]}`}
                    className={`aspect-square rounded-lg p-1 flex items-center justify-center transition-colors border ${
                      selected
                        ? 'bg-[#81b64c]/25 border-[#81b64c]'
                        : 'bg-[#312e2b] border-white/8 hover:bg-[#3b3733]'
                    }`}
                  >
                    <ChessPieceSvg piece={pc} pieceThemeId={pieceThemeId} />
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setActiveBrush('erase')}
                title="Eraser tool (remove pieces)"
                aria-label="Eraser tool"
                className={`aspect-square rounded-lg flex items-center justify-center border transition-colors ${
                  activeBrush === 'erase'
                    ? 'bg-red-500/20 border-red-400 text-red-200'
                    : 'bg-[#312e2b] border-white/8 text-[#c8c3bb] hover:bg-[#3b3733]'
                }`}
              >
                <Eraser className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {BLACK_PIECES.map((pc) => {
                const selected = activeBrush === pc;
                return (
                  <button
                    key={pc}
                    type="button"
                    onClick={() => setActiveBrush(pc)}
                    title={`Black ${pc[1]}`}
                    aria-label={`Select Black ${pc[1]}`}
                    className={`aspect-square rounded-lg p-1 flex items-center justify-center transition-colors border ${
                      selected
                        ? 'bg-[#81b64c]/25 border-[#81b64c]'
                        : 'bg-[#312e2b] border-white/8 hover:bg-[#3b3733]'
                    }`}
                  >
                    <ChessPieceSvg piece={pc} pieceThemeId={pieceThemeId} />
                  </button>
                );
              })}
              <div className="flex items-center justify-center text-[10px] font-mono text-[#8d877f] select-none">
                {activeBrush === 'erase' ? 'DEL' : activeBrush}
              </div>
            </div>
          </div>

          <p
            className={`text-[11px] ${
              validation.valid ? 'text-[#96bc4b]' : 'text-amber-400'
            }`}
          >
            {validation.message}
          </p>

          {/* Turn & Castling */}
          <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-white/8">
            <div>
              <span className="block text-[11px] font-medium text-[#b5b0a8] mb-1.5">
                Side to Move
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#1b1917]">
                <button
                  type="button"
                  onClick={() => setTurn('w')}
                  className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    turn === 'w' ? 'bg-[#36332f] text-white' : 'text-[#9c968e] hover:text-white'
                  }`}
                >
                  White
                </button>
                <button
                  type="button"
                  onClick={() => setTurn('b')}
                  className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    turn === 'b' ? 'bg-[#36332f] text-white' : 'text-[#9c968e] hover:text-white'
                  }`}
                >
                  Black
                </button>
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-medium text-[#b5b0a8] mb-1.5">
                Castling Rights
              </span>
              <div className="grid grid-cols-4 gap-1">
                {(['K', 'Q', 'k', 'q'] as const).map((right) => {
                  const enabled = effectiveCastling[right];
                  const canCastle = legalCastling[right];
                  return (
                    <button
                      key={right}
                      type="button"
                      disabled={!canCastle}
                      onClick={() => setCastling((c) => ({ ...c, [right]: !c[right] }))}
                      className={`min-h-[34px] rounded-lg text-xs font-mono font-semibold border transition-colors disabled:opacity-30 disabled:pointer-events-none ${
                        enabled
                          ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#b4e080]'
                          : 'bg-[#1b1917] border-white/8 text-[#7d7870]'
                      }`}
                    >
                      {right}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* FEN Display & Loader */}
          <div className="pt-2.5 border-t border-white/8 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#b5b0a8]">FEN</span>
              <button
                type="button"
                onClick={handleCopyFen}
                className="inline-flex items-center gap-1 text-[11px] text-[#81b64c] hover:text-[#9bd064]"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy FEN'}
              </button>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-[#1b1917] border border-white/8 text-[11px] font-mono text-[#c8c3bb] break-all select-all">
              {currentFen}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={fenInput}
                onChange={(e) => {
                  setFenInput(e.target.value);
                  setFenError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleLoadFen();
                }}
                placeholder="Paste FEN to load..."
                className="flex-1 min-w-0 rounded-lg bg-[#1b1917] border border-white/10 px-3 py-1.5 text-xs font-mono text-[#edeae4] placeholder:text-[#6f6a63] focus:outline-none focus:border-[#81b64c]"
              />
              <button
                type="button"
                onClick={handleLoadFen}
                className="px-3 py-1.5 rounded-lg bg-[#312e2b] hover:bg-[#3d3934] text-xs font-medium text-white transition-colors whitespace-nowrap"
              >
                Load
              </button>
            </div>
            {fenError && <p className="text-xs text-red-400">{fenError}</p>}
          </div>

          {/* Primary Actions */}
          <div className="pt-2.5 border-t border-white/8 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onAnalyzeFen(currentFen)}
              className="w-full py-2.5 px-3 rounded-xl bg-[#81b64c] hover:bg-[#91c45c] disabled:opacity-35 disabled:pointer-events-none text-xs font-semibold text-[#181614] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Cpu className="w-4 h-4 shrink-0" />
              <span>Analyze Position</span>
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => onPlayVsStockfish(currentFen, flipped ? 'b' : 'w')}
              className="w-full py-2.5 px-3 rounded-xl bg-[#312e2b] hover:bg-[#3b3733] disabled:opacity-35 disabled:pointer-events-none border border-white/8 text-xs font-semibold text-[#edeae4] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-3.5 h-3.5 text-[#81b64c] fill-current shrink-0" />
              <span>Play vs Stockfish</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
