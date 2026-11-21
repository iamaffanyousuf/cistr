import { Chess, Square } from 'chess.js';
import { identifyOpening, isOpeningBookPly } from '../data/openings';
import {
  AnalysisDepthPreset,
  AnalyzedMove,
  ClassificationCounts,
  EngineLine,
  GameReviewReport,
  MoveClassification,
  UserSettings,
} from '../types/chess';
import { stockfishEngine } from './stockfishEngine';

export const DEPTH_PRESET_CONFIG: Record<
  AnalysisDepthPreset,
  { label: string; depth: number; interactiveDepth: number; description: string }
> = {
  fast: {
    label: 'Fast',
    depth: 10,
    interactiveDepth: 11,
    description: 'Instant tactical scan (Depth 10)',
  },
  balanced: {
    label: 'Balanced',
    depth: 13,
    interactiveDepth: 14,
    description: 'Recommended accuracy & speed (Depth 13)',
  },
  deep: {
    label: 'Deep',
    depth: 16,
    interactiveDepth: 16,
    description: 'Deep positional review (Depth 16)',
  },
  maximum: {
    label: 'Maximum',
    depth: 20,
    interactiveDepth: 19,
    description: 'Grandmaster depth analysis (Depth 20)',
  },
};

function createEmptyCounts(): ClassificationCounts {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
    forced: 0,
  };
}

/**
 * Converts centipawn score or mate-in-N (from White's perspective) into White's win probability (0..100).
 */
export function evalToWinPercent(cp: number, mate: number | null): number {
  if (mate !== null) {
    return mate > 0 ? 100 : 0;
  }
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function formatEvalLabel(cp: number | null, mate: number | null): string {
  if (mate !== null) {
    return `${mate > 0 ? '+' : '-'}M${Math.abs(mate)}`;
  }
  if (cp === null) return '0.0';
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export interface PositionEvalSnapshot {
  cp: number;
  mate: number | null;
  bestMoveUci: string;
  secondLineCp: number | null;
  depth?: number;
}

export function normalizeScoreCp(line: EngineLine | undefined): { cp: number; mate: number | null } {
  if (!line) return { cp: 0, mate: null };
  if (line.scoreMate !== null) {
    const sign = line.scoreMate > 0 ? 1 : -1;
    return { cp: sign * (10000 - Math.min(99, Math.abs(line.scoreMate)) * 10), mate: line.scoreMate };
  }
  return { cp: line.scoreCp ?? 0, mate: null };
}

export function linesToEvalSnapshot(lines: EngineLine[]): PositionEvalSnapshot | null {
  if (!lines || lines.length === 0) return null;
  const top = normalizeScoreCp(lines[0]);
  const second = lines[1] ? normalizeScoreCp(lines[1]).cp : null;
  return {
    cp: top.cp,
    mate: top.mate,
    bestMoveUci: lines[0].pv[0] || '',
    secondLineCp: second,
    depth: lines[0].depth,
  };
}

function getMaterialBalance(fen: string): { w: number; b: number } {
  const boardPart = fen.split(' ')[0] || '';
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  let w = 0;
  let b = 0;
  for (const ch of boardPart) {
    const lower = ch.toLowerCase();
    const val = values[lower];
    if (!val) continue;
    if (ch === lower) b += val;
    else w += val;
  }
  return { w, b };
}

function uciToSanSingle(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return '';
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return move ? move.san : uci;
  } catch {
    return uci;
  }
}

export function computeEffectiveWinLoss(
  before: Pick<PositionEvalSnapshot, 'cp' | 'mate'>,
  after: Pick<PositionEvalSnapshot, 'cp' | 'mate'>,
  moverIsWhite: boolean,
  isCheckmateAfter = false
): {
  winBefore: number;
  winAfter: number;
  winLoss: number;
  effectiveLoss: number;
} {
  const winBefore = moverIsWhite
    ? evalToWinPercent(before.cp, before.mate)
    : 100 - evalToWinPercent(before.cp, before.mate);
  const winAfter = moverIsWhite
    ? evalToWinPercent(after.cp, after.mate)
    : 100 - evalToWinPercent(after.cp, after.mate);
  const winLoss = Math.max(0, winBefore - winAfter);

  if (isCheckmateAfter) {
    return { winBefore, winAfter, winLoss: 0, effectiveLoss: 0 };
  }

  const moverMateBefore =
    before.mate !== null ? (moverIsWhite ? before.mate : -before.mate) : null;
  const moverMateAfter =
    after.mate !== null ? (moverIsWhite ? after.mate : -after.mate) : null;

  // Still delivering forced mate -> no real loss
  if (moverMateAfter !== null && moverMateAfter > 0) {
    return { winBefore, winAfter, winLoss, effectiveLoss: 0 };
  }

  // Already facing forced mate before AND after: don't punish natural countdown
  if (
    moverMateBefore !== null &&
    moverMateBefore < 0 &&
    moverMateAfter !== null &&
    moverMateAfter < 0
  ) {
    const shortened = Math.abs(moverMateBefore) - Math.abs(moverMateAfter);
    const effectiveLoss = shortened >= 3 ? Math.min(18, shortened * 3.5) : 0;
    return { winBefore, winAfter, winLoss, effectiveLoss };
  }

  const moverBeforeCp = moverIsWhite ? before.cp : -before.cp;
  const moverAfterCp =
    moverMateAfter !== null && moverMateAfter < 0
      ? -1800
      : moverIsWhite
      ? after.cp
      : -after.cp;

  // When still winning comfortably (+5.0 or more), trust winLoss so simplification isn't penalized
  if (moverAfterCp >= 500 && moverMateAfter === null) {
    return { winBefore, winAfter, winLoss, effectiveLoss: winLoss };
  }

  // Prevent win% saturation from masking big material drops (e.g. hanging a rook/queen at -6)
  const cpLoss = Math.max(0, moverBeforeCp - moverAfterCp);
  const cpFloor = Math.min(45, cpLoss * 0.045);
  return {
    winBefore,
    winAfter,
    winLoss,
    effectiveLoss: Math.max(winLoss, cpFloor),
  };
}

function computeMoveAccuracy(effectiveLoss: number, isBestEngineMove: boolean): number {
  if (isBestEngineMove || effectiveLoss <= 0.4) return 100;
  const raw = 102 * Math.exp(-0.064 * effectiveLoss) - 2;
  return Math.max(0, Math.min(100, raw));
}

interface AccuracySample {
  winBefore: number;
  effectiveLoss: number;
  isBest: boolean;
}

function calcPlayerAccuracy(samples: AccuracySample[]): number {
  if (samples.length === 0) return 100;
  const accs = samples.map((s) => computeMoveAccuracy(s.effectiveLoss, s.isBest));
  const n = accs.length;

  // Volatility-weighted mean: moves where the game outcome fluctuates matter more than dead positions
  const winSize = Math.max(2, Math.min(8, Math.floor(n / 2)));
  const weights = accs.map((_, i) => {
    const start = Math.max(0, i - Math.floor(winSize / 2));
    const end = Math.min(n, start + winSize);
    const slice = samples.slice(start, end);
    const mean = slice.reduce((a, b) => a + b.winBefore, 0) / slice.length;
    const variance =
      slice.reduce((a, b) => a + (b.winBefore - mean) ** 2, 0) / slice.length;
    return Math.max(0.5, Math.min(12, Math.sqrt(variance)));
  });
  const wSum = weights.reduce((a, b) => a + b, 0);
  const weightedMean = accs.reduce((a, x, i) => a + x * weights[i], 0) / wSum;

  // Floored harmonic mean ensures serious blunders are not washed out by routine moves
  const harmonicMean = n / accs.reduce((a, x) => a + 1 / Math.max(10, x), 0);

  const combined = weightedMean * 0.45 + harmonicMean * 0.55;
  return Math.round(Math.max(0, Math.min(100, combined)) * 10) / 10;
}

export function classifyPlayedMove(params: {
  fenBefore: string;
  fenAfter: string;
  uci: string;
  san: string;
  to: string;
  color: 'w' | 'b';
  ply: number;
  legalMovesCount: number;
  isBook: boolean;
  before: PositionEvalSnapshot;
  after: Pick<PositionEvalSnapshot, 'cp' | 'mate'>;
}): {
  classification: MoveClassification;
  bestMoveUci: string;
  bestMoveSan: string;
} {
  const {
    fenBefore,
    fenAfter,
    uci,
    san,
    to,
    color,
    ply,
    legalMovesCount,
    isBook,
    before,
    after,
  } = params;

  const moverIsWhite = color === 'w';
  const bestMoveUci = before.bestMoveUci || uci;
  const bestMoveSan = uciToSanSingle(fenBefore, bestMoveUci) || san;
  const isBestEngineMove = uci === bestMoveUci;

  if (isBook) {
    return { classification: 'book', bestMoveUci, bestMoveSan };
  }
  if (legalMovesCount === 1) {
    return { classification: 'forced', bestMoveUci, bestMoveSan };
  }

  const chessAfter = new Chess(fenAfter);
  const isCheckmateAfter = chessAfter.isCheckmate();

  const { winAfter, winLoss, effectiveLoss } = computeEffectiveWinLoss(
    before,
    after,
    moverIsWhite,
    isCheckmateAfter
  );

  const matBefore = getMaterialBalance(fenBefore);
  const matAfter = getMaterialBalance(fenAfter);
  const moverMatDelta = moverIsWhite ? matAfter.w - matBefore.w : matAfter.b - matBefore.b;
  const opponentMatDelta = moverIsWhite ? matAfter.b - matBefore.b : matAfter.w - matBefore.w;

  const destAttacked = chessAfter.isAttacked(to as Square, moverIsWhite ? 'b' : 'w');
  const isSacrifice =
    (moverMatDelta < opponentMatDelta || (destAttacked && !san.includes('x'))) &&
    ply >= 8 &&
    winAfter >= 48 &&
    winLoss <= 2.2;

  const secondDiff =
    before.secondLineCp !== null
      ? moverIsWhite
        ? before.cp - before.secondLineCp
        : before.secondLineCp - before.cp
      : 0;

  let classification: MoveClassification;
  if (isSacrifice && (isBestEngineMove || isCheckmateAfter || effectiveLoss <= 1.2)) {
    classification = 'brilliant';
  } else if ((isBestEngineMove || isCheckmateAfter) && secondDiff >= 150 && winAfter >= 45) {
    classification = 'great';
  } else if (isBestEngineMove || isCheckmateAfter || effectiveLoss <= 0.6) {
    classification = 'best';
  } else if (effectiveLoss <= 2.5) {
    classification = 'excellent';
  } else if (effectiveLoss <= 6.0) {
    classification = 'good';
  } else if (effectiveLoss <= 12.0) {
    classification = 'inaccuracy';
  } else if (effectiveLoss <= 22.0) {
    classification = 'mistake';
  } else {
    classification = 'blunder';
  }

  return { classification, bestMoveUci, bestMoveSan };
}

export interface ParsedImportInput {
  type: 'pgn' | 'fen';
  initialFen: string;
  white: string;
  black: string;
  result: string;
  event?: string;
  date?: string;
  pgn: string;
  moves: Array<{
    ply: number;
    moveNumber: number;
    color: 'w' | 'b';
    san: string;
    uci: string;
    from: string;
    to: string;
    fenBefore: string;
    fenAfter: string;
    legalMovesCount: number;
  }>;
}

export function parseGameInput(rawInput: string): ParsedImportInput {
  const text = rawInput.trim();
  if (!text) {
    throw new Error('Please paste a valid PGN or FEN string, or upload a file.');
  }

  // Detect FEN (single line with 6 space-separated fields or board slashes)
  const looksLikeFen =
    !text.includes('[') &&
    text.split(/\s+/).length >= 4 &&
    (text.split('/')[0] ? text.split('/').length === 8 : false);

  if (looksLikeFen) {
    const normalizedFen = text.split(/\s+/).length === 4 ? `${text} 0 1` : text;
    const chess = new Chess(normalizedFen);
    return {
      type: 'fen',
      initialFen: chess.fen(),
      white: 'White',
      black: 'Black',
      result: '*',
      pgn: `[FEN "${chess.fen()}"]\n*`,
      moves: [],
    };
  }

  const chess = new Chess();
  chess.loadPgn(text);
  const headers = chess.getHeaders();
  const verboseHistory = chess.history({ verbose: true });

  const initialFen = headers.FEN || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const replay = new Chess(initialFen);
  const moves: ParsedImportInput['moves'] = [];

  for (let i = 0; i < verboseHistory.length; i++) {
    const m = verboseHistory[i];
    const legalMovesCount = replay.moves().length;
    const fenBefore = replay.fen();
    const played = replay.move({ from: m.from, to: m.to, promotion: m.promotion });
    if (!played) break;
    const fenAfter = replay.fen();
    moves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: played.color,
      san: played.san,
      uci: `${played.from}${played.to}${played.promotion || ''}`,
      from: played.from,
      to: played.to,
      fenBefore,
      fenAfter,
      legalMovesCount,
    });
  }

  return {
    type: 'pgn',
    initialFen,
    white: headers.White || 'White',
    black: headers.Black || 'Black',
    result: headers.Result || '*',
    event: headers.Event,
    date: headers.Date,
    pgn: text,
    moves,
  };
}

export async function runAutomatedGameReview(
  parsed: ParsedImportInput,
  depthPreset: AnalysisDepthPreset,
  settings: Pick<UserSettings, 'threads' | 'hashMb'>,
  onProgress: (done: number, total: number, statusText: string) => void,
  shouldAbort: () => boolean
): Promise<GameReviewReport> {
  const depth = DEPTH_PRESET_CONFIG[depthPreset].depth;
  const totalPositions = parsed.moves.length + 1;

  const evaluatePosition = async (fen: string) => {
    try {
      const ch = new Chess(fen);
      if (ch.isCheckmate()) {
        const turn = ch.turn();
        return {
          cp: turn === 'w' ? -10000 : 10000,
          mate: turn === 'w' ? -1 : 1,
          bestMoveUci: '',
          secondLineCp: null,
          isCheckmate: true,
        };
      }
      if (ch.isDraw()) {
        return {
          cp: 0,
          mate: null,
          bestMoveUci: '',
          secondLineCp: null,
          isCheckmate: false,
        };
      }
    } catch {
      // Fall back to engine evaluation
    }

    const res = await stockfishEngine.evaluatePositionOnce(fen, depth, 2, settings);
    const top = normalizeScoreCp(res.lines[0]);
    const second = res.lines[1] ? normalizeScoreCp(res.lines[1]).cp : null;
    return {
      cp: top.cp,
      mate: top.mate,
      bestMoveUci: res.bestMoveUci,
      secondLineCp: second,
      isCheckmate: false,
    };
  };

  // Evaluate every position (starting position + after each move) with MultiPV=2
  const evals: Array<{
    cp: number;
    mate: number | null;
    bestMoveUci: string;
    secondLineCp: number | null;
    isCheckmate: boolean;
  }> = [];

  onProgress(0, totalPositions, 'Initializing Stockfish engine...');
  await stockfishEngine.init(settings);

  // Evaluate initial position
  evals.push(await evaluatePosition(parsed.initialFen));

  if (shouldAbort()) {
    throw new Error('Analysis cancelled.');
  }

  onProgress(1, totalPositions, 'Evaluating opening moves...');

  for (let i = 0; i < parsed.moves.length; i++) {
    if (shouldAbort()) {
      throw new Error('Analysis cancelled.');
    }
    const mv = parsed.moves[i];
    evals.push(await evaluatePosition(mv.fenAfter));
    onProgress(i + 2, totalPositions, `Analyzing move ${mv.moveNumber}${mv.color === 'w' ? '.' : '...'} ${mv.san}`);
  }

  const sanSequence: string[] = [];
  const analyzedMoves: AnalyzedMove[] = [];
  const whiteCounts = createEmptyCounts();
  const blackCounts = createEmptyCounts();
  const whiteSamples: AccuracySample[] = [];
  const blackSamples: AccuracySample[] = [];
  const whiteAllSamples: AccuracySample[] = [];
  const blackAllSamples: AccuracySample[] = [];

  const isStandardStart =
    parsed.initialFen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');

  let finalOpeningName = isStandardStart ? 'Starting Position' : 'Custom Position';
  let finalEcoCode = 'A00';
  let stillInBook = isStandardStart;

  for (let i = 0; i < parsed.moves.length; i++) {
    const mv = parsed.moves[i];
    sanSequence.push(mv.san);

    const before = evals[i];
    const after = evals[i + 1];

    const moverIsWhite = mv.color === 'w';
    const { winBefore, effectiveLoss } = computeEffectiveWinLoss(
      before,
      after,
      moverIsWhite,
      after.isCheckmate
    );
    const cpLoss = after.isCheckmate
      ? 0
      : Math.max(0, moverIsWhite ? before.cp - after.cp : after.cp - before.cp);

    // Opening matching
    let isBook = false;
    let moveOpeningName: string | undefined;
    let moveEco: string | undefined;
    if (isStandardStart && i < 24) {
      const opening = identifyOpening(sanSequence);
      if (opening.matchedPly > 0) {
        finalOpeningName = opening.name;
        finalEcoCode = opening.eco;
        moveOpeningName = opening.name;
        moveEco = opening.eco;
      }
      if (stillInBook && isOpeningBookPly(sanSequence)) {
        isBook = true;
      } else {
        stillInBook = false;
      }
    }

    const { classification, bestMoveUci, bestMoveSan } = classifyPlayedMove({
      fenBefore: mv.fenBefore,
      fenAfter: mv.fenAfter,
      uci: mv.uci,
      san: mv.san,
      to: mv.to,
      color: mv.color,
      ply: mv.ply,
      legalMovesCount: mv.legalMovesCount,
      isBook,
      before,
      after,
    });

    const sample: AccuracySample = {
      winBefore,
      effectiveLoss: isBook || mv.legalMovesCount === 1 ? 0 : effectiveLoss,
      isBest:
        isBook ||
        mv.legalMovesCount === 1 ||
        after.isCheckmate ||
        mv.uci === (before.bestMoveUci || mv.uci),
    };

    if (moverIsWhite) {
      whiteAllSamples.push(sample);
      if (!isBook && mv.legalMovesCount > 1) whiteSamples.push(sample);
      whiteCounts[classification]++;
    } else {
      blackAllSamples.push(sample);
      if (!isBook && mv.legalMovesCount > 1) blackSamples.push(sample);
      blackCounts[classification]++;
    }

    analyzedMoves.push({
      ply: mv.ply,
      moveNumber: mv.moveNumber,
      color: mv.color,
      san: mv.san,
      uci: mv.uci,
      from: mv.from,
      to: mv.to,
      fenBefore: mv.fenBefore,
      fenAfter: mv.fenAfter,
      evalCpBefore: before.cp,
      evalMateBefore: before.mate,
      evalCpAfter: after.cp,
      evalMateAfter: after.mate,
      bestMoveUci,
      bestMoveSan,
      cpLoss,
      classification,
      isBook,
      openingName: moveOpeningName,
      ecoCode: moveEco,
    });
  }

  const now = Date.now();
  const title = `${parsed.white} vs ${parsed.black}`;

  const whiteAccuracy = calcPlayerAccuracy(
    whiteSamples.length > 0 ? whiteSamples : whiteAllSamples
  );
  const blackAccuracy = calcPlayerAccuracy(
    blackSamples.length > 0 ? blackSamples : blackAllSamples
  );

  return {
    id: `game_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    white: parsed.white,
    black: parsed.black,
    result: parsed.result,
    event: parsed.event,
    date: parsed.date,
    pgn: parsed.pgn,
    initialFen: parsed.initialFen,
    createdAt: now,
    updatedAt: now,
    saved: false,
    depthPreset,
    whiteAccuracy,
    blackAccuracy,
    openingName: finalOpeningName,
    ecoCode: finalEcoCode,
    moves: analyzedMoves,
    counts: {
      white: whiteCounts,
      black: blackCounts,
    },
  };
}

/**
 * Computes squares where the side-to-move's pieces are attacked by the opponent (or undefended & threatened).
 */
export function computeThreatenedSquares(fen: string): Square[] {
  try {
    const chess = new Chess(fen);
    const turn = chess.turn();
    const opponent = turn === 'w' ? 'b' : 'w';
    const board = chess.board();
    const threatened: Square[] = [];

    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = board[r][f];
        if (piece && piece.color === turn && piece.type !== 'k') {
          const sq = piece.square;
          if (chess.isAttacked(sq, opponent)) {
            threatened.push(sq);
          }
        }
      }
    }
    return threatened;
  } catch {
    return [];
  }
}

export const SAMPLE_GAMES: Array<{ label: string; pgn: string }> = [
  {
    label: 'Sicilian Taimanov Classic',
    pgn: `[Event "Master Showcase"]
[Site "Offline Archive"]
[Date "2024.05.12"]
[White "Kasparov, Garry"]
[Black "Karpov, Anatoly"]
[Result "1-0"]

1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nb5 d6 6. c4 Nf6 7. N1c3 a6 8. Na3 d5 9. cxd5 exd5 10. exd5 Nb4 11. Be2 Bc5 12. O-O O-O 13. Bf3 Bf5 14. Bg5 Re8 15. Qd2 b5 16. Rad1 Nd3 17. Nab1 h6 18. Bh4 b4 19. Na4 Bd6 20. Bg3 Rc8 21. b3 g5 22. Bxd6 Qxd6 23. g3 Nd7 24. Bg2 Qf6 25. a3 a5 26. axb4 axb4 27. Qa2 Bg6 28. d6 g4 29. Qd2 Kg7 30. f3 Qxd6 31. fxg4 Qd4+ 32. Kh1 Nf6 33. Rf4 Ne4 34. Qxd3 Nf2+ 35. Rxf2 Bxd3 36. Rfd2 Qe3 37. Rxd3 Rc1 38. Nb2 Qf2 39. Nd2 Rxd1+ 40. Nxd1 Re1+ 1-0`,
  },
  {
    label: 'The Opera Game (Morphy)',
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    label: 'Ruy Lopez Marshall',
    pgn: `[Event "Grandmaster Rapid"]
[Date "2025.02.18"]
[White "Carlsen, Magnus"]
[Black "Nakamura, Hikaru"]
[Result "1/2-1/2"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 O-O 8. c3 d5 9. exd5 Nxd5 10. Nxe5 Nxe5 11. Rxe5 c6 12. d4 Bd6 13. Re1 Qh4 14. g3 Qh3 15. Be3 Bg4 16. Qd3 Rae8 17. Nd2 Re6 18. a4 bxa4 19. Rxa4 f5 20. Qf1 Qh5 21. f4 Rfe8 22. Bf2 Rxe1 23. Bxe1 g5 24. fxg5 Qxg5 25. Rxa6 Qe7 26. Bf2 Qb7 27. Bxd5+ cxd5 28. Rxd6 Qxb2 1/2-1/2`,
  },
];
