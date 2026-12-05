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

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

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

/**
 * Exact Static Exchange Evaluation (SEE) on `targetSq` using legal moves in `chessState`.
 * Returns the net material gain (in pawn units) for the side currently to move in `chessState`
 * if they initiate optimal captures on `targetSq` (0 if capturing loses or breaks even).
 */
function computeSquareSeeGain(chessState: Chess, targetSq: Square): number {
  const targetPiece = chessState.get(targetSq);
  if (!targetPiece) return 0;

  const sim = new Chess(chessState.fen());
  const gains: number[] = [];

  for (let ply = 0; ply < 10; ply++) {
    const currentVictim = sim.get(targetSq);
    if (!currentVictim) break;

    const legalCaptures = sim
      .moves({ verbose: true })
      .filter((m) => m.to === targetSq && (m.flags.includes('c') || m.flags.includes('e')));

    if (legalCaptures.length === 0) break;

    // Pick cheapest attacker (prefer non-promotion / lowest piece value)
    legalCaptures.sort(
      (a, b) => (PIECE_VALUES[a.piece] ?? 99) - (PIECE_VALUES[b.piece] ?? 99)
    );
    const cheapest = legalCaptures[0];
    const promoBonus = cheapest.promotion
      ? (PIECE_VALUES[cheapest.promotion] ?? 9) - PIECE_VALUES.p
      : 0;
    gains.push((PIECE_VALUES[currentVictim.type] ?? 0) + promoBonus);

    try {
      const played = sim.move({
        from: cheapest.from,
        to: cheapest.to,
        promotion: cheapest.promotion || undefined,
      });
      if (!played) break;
    } catch {
      break;
    }
  }

  if (gains.length === 0) return 0;

  // Negamax backward pass so either side declines unfavorable captures
  for (let i = gains.length - 1; i >= 1; i--) {
    gains[i - 1] = Math.max(0, gains[i - 1] - gains[i]);
  }
  return Math.max(0, gains[0]);
}

function isTruePieceSacrifice(params: {
  fenBefore: string;
  fenAfter: string;
  chessAfter: Chess;
  to: string;
  uci: string;
  color: 'w' | 'b';
  ply: number;
  isCheckmateAfter: boolean;
  isBestEngineMove: boolean;
  winBefore: number;
  winAfter: number;
  effectiveLoss: number;
  secondDiffCp: number;
  hasSecondLine: boolean;
}): boolean {
  const {
    fenBefore,
    chessAfter,
    to,
    uci,
    color,
    ply,
    isCheckmateAfter,
    isBestEngineMove,
    winBefore,
    winAfter,
    effectiveLoss,
    secondDiffCp,
    hasSecondLine,
  } = params;

  // Chess.com Brilliant rules:
  // - Never on checkmate-in-1, forced/book moves, or early opening moves
  // - Never when already completely winning regardless (winBefore > 84%)
  // - Never when the move loses significant advantage or misses a clearly better line
  if (isCheckmateAfter || ply < 8) return false;
  if (winBefore > 84 || winAfter < 48) return false;
  if (effectiveLoss > 1.0) return false;
  if (!isBestEngineMove && effectiveLoss > 0.35) return false;

  const fromSq = uci.slice(0, 2) as Square;
  const toSq = to as Square;

  let movedPieceType: string | undefined;
  let capturedValue = 0;
  try {
    const chessBefore = new Chess(fenBefore);
    const movingPiece = chessBefore.get(fromSq);
    if (!movingPiece) return false;
    movedPieceType = movingPiece.type;

    const targetBefore = chessBefore.get(toSq);
    if (targetBefore && targetBefore.color !== color) {
      capturedValue = PIECE_VALUES[targetBefore.type] ?? 0;
    } else if (movedPieceType === 'p' && fromSq[0] !== toSq[0]) {
      // En passant
      capturedValue = 1;
    }
  } catch {
    return false;
  }

  // Pawn pushes / pawn captures are never Brilliant on Chess.com
  // (unless promoting to a piece that immediately sacrifices, handled only for non-pawn pieces here)
  if (movedPieceType === 'p') return false;

  // 1. Direct piece sacrifice on destination square `to` (e.g. Bxh7+, Nxf7, Rxf6, Nd5!)
  if (movedPieceType !== 'k') {
    if (hasSecondLine && secondDiffCp < 35) return false;
    const seeLossOnDest = computeSquareSeeGain(chessAfter, toSq);
    const netSacrifice = seeLossOnDest - capturedValue;
    if (netSacrifice >= 2) {
      return true;
    }
  }

  // 2. Indirect / counter-attack sacrifice: leaving another non-pawn piece (N/B/R/Q)
  // hanging at a real net loss while playing a much stronger tactical move (+0.60+ over 2nd best)
  if (hasSecondLine && secondDiffCp < 60) return false;
  if (winAfter < 50) return false;

  const board = chessAfter.board();
  const oppColor = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sqPiece = board[r][f];
      if (
        sqPiece &&
        sqPiece.color === color &&
        sqPiece.type !== 'p' &&
        sqPiece.type !== 'k' &&
        sqPiece.square !== toSq
      ) {
        if (!chessAfter.isAttacked(sqPiece.square, oppColor)) continue;
        const seeLoss = computeSquareSeeGain(chessAfter, sqPiece.square);
        if (seeLoss - capturedValue >= 2) {
          return true;
        }
      }
    }
  }

  return false;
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

  // Still delivering forced mate -> no win-probability loss (Chess.com calls longer mates Best/Excellent)
  if (moverMateAfter !== null && moverMateAfter > 0) {
    return { winBefore, winAfter, winLoss: 0, effectiveLoss: 0 };
  }

  // Already facing forced mate before AND after: don't punish natural countdown
  if (
    moverMateBefore !== null &&
    moverMateBefore < 0 &&
    moverMateAfter !== null &&
    moverMateAfter < 0
  ) {
    const shortened = Math.abs(moverMateBefore) - Math.abs(moverMateAfter);
    const effectiveLoss = shortened >= 4 ? Math.min(12, shortened * 2.5) : 0;
    return { winBefore, winAfter, winLoss, effectiveLoss };
  }

  // Chess.com expected-points / win-percentage loss directly drives both classification and accuracy
  return {
    winBefore,
    winAfter,
    winLoss,
    effectiveLoss: winLoss,
  };
}

function computeMoveAccuracy(effectiveLoss: number, isBestEngineMove: boolean): number {
  if (isBestEngineMove || effectiveLoss <= 0.2) return 100;
  // Standard Chess.com / Lichess calibrated win-loss -> move accuracy curve
  const raw = 103.1668 * Math.exp(-0.04354 * effectiveLoss) - 3.1669;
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

  // Volatility-weighted mean: sharp tactical phases count more than quiet opening/endgame moves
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

  // Floored harmonic mean ensures blunders still impact total accuracy meaningfully
  const harmonicMean = n / accs.reduce((a, x) => a + 1 / Math.max(10, x), 0);

  const combined = weightedMean * 0.5 + harmonicMean * 0.5;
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

  const { winBefore, winAfter, effectiveLoss } = computeEffectiveWinLoss(
    before,
    after,
    moverIsWhite,
    isCheckmateAfter
  );

  const hasSecondLine = before.secondLineCp !== null;
  const secondDiffCp =
    before.secondLineCp !== null
      ? moverIsWhite
        ? before.cp - before.secondLineCp
        : before.secondLineCp - before.cp
      : 0;

  // Win% difference between 1st and 2nd best engine move (for Great Move detection)
  let secondWinDiff = 0;
  if (before.secondLineCp !== null) {
    const winSecond = moverIsWhite
      ? evalToWinPercent(before.secondLineCp, null)
      : 100 - evalToWinPercent(before.secondLineCp, null);
    secondWinDiff = Math.max(0, winBefore - winSecond);
  }

  const isBrilliant = isTruePieceSacrifice({
    fenBefore,
    fenAfter,
    chessAfter,
    to,
    uci,
    color,
    ply,
    isCheckmateAfter,
    isBestEngineMove,
    winBefore,
    winAfter,
    effectiveLoss,
    secondDiffCp,
    hasSecondLine,
  });

  // Chess.com Expected-Points / Win% Classification Thresholds
  let classification: MoveClassification;
  if (isBrilliant) {
    classification = 'brilliant';
  } else if (
    (isBestEngineMove || isCheckmateAfter) &&
    hasSecondLine &&
    secondWinDiff >= 12 &&
    winBefore < 90 &&
    winAfter >= 45
  ) {
    classification = 'great';
  } else if (isBestEngineMove || isCheckmateAfter || effectiveLoss <= 0.25) {
    classification = 'best';
  } else if (effectiveLoss <= 2.0) {
    classification = 'excellent';
  } else if (effectiveLoss <= 5.0) {
    classification = 'good';
  } else if (effectiveLoss <= 10.0) {
    classification = 'inaccuracy';
  } else if (effectiveLoss <= 20.0) {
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

  type EvalEntry = {
    cp: number;
    mate: number | null;
    bestMoveUci: string;
    secondLineCp: number | null;
    isCheckmate: boolean;
  };

  // Evaluate from the final position backwards to the start so Stockfish's transposition table
  // already holds child (fenAfter) evaluations when evaluating parent (fenBefore) positions.
  const evals: EvalEntry[] = new Array(totalPositions);

  onProgress(0, totalPositions, 'Initializing Stockfish engine...');
  await stockfishEngine.init(settings);

  let evaluatedCount = 0;
  for (let i = parsed.moves.length - 1; i >= 0; i--) {
    if (shouldAbort()) {
      throw new Error('Analysis cancelled.');
    }
    const mv = parsed.moves[i];
    evals[i + 1] = await evaluatePosition(mv.fenAfter);
    evaluatedCount++;
    onProgress(
      evaluatedCount,
      totalPositions,
      `Analyzing move ${mv.moveNumber}${mv.color === 'w' ? '.' : '...'} ${mv.san}`
    );
  }

  if (shouldAbort()) {
    throw new Error('Analysis cancelled.');
  }

  evals[0] = await evaluatePosition(parsed.initialFen);
  evaluatedCount++;
  onProgress(evaluatedCount, totalPositions, 'Finalizing accuracy & classifications...');

  const sanSequence: string[] = [];
  const analyzedMoves: AnalyzedMove[] = [];
  const whiteCounts = createEmptyCounts();
  const blackCounts = createEmptyCounts();
  const whiteSamples: AccuracySample[] = [];
  const blackSamples: AccuracySample[] = [];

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

    // Include book moves as 100% accurate moves (matching Chess.com accuracy aggregation)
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
      whiteSamples.push(sample);
      whiteCounts[classification]++;
    } else {
      blackSamples.push(sample);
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

  const whiteAccuracy = calcPlayerAccuracy(whiteSamples);
  const blackAccuracy = calcPlayerAccuracy(blackSamples);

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
