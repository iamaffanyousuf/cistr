export type BoardThemeId =
  | 'walnut'
  | 'classic_green'
  | 'tournament_slate'
  | 'mahogany'
  | 'ocean_blue'
  | 'emerald';

export type PieceThemeId =
  | 'classic'
  | 'classic_2'
  | 'wooden'
  | 'glass'
  | 'royal_marble';

export type SoundThemeId =
  | 'melodic'
  | 'velvet_piano'
  | 'crystal_harp'
  | 'classic_wood';

export type AnalysisDepthPreset = 'fast' | 'balanced' | 'deep' | 'maximum';

export type AnimationSpeed = 'instant' | 'fast' | 'normal' | 'smooth';

export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'forced';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  coordLight: string;
  coordDark: string;
  highlightFrom: string;
  highlightTo: string;
  woodGrain?: boolean;
}

export interface PieceTheme {
  id: PieceThemeId;
  name: string;
  subtitle: string;
}

export interface SoundTheme {
  id: SoundThemeId;
  name: string;
  subtitle: string;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  scoreCp: number | null;
  scoreMate: number | null;
  pv: string[];
  pvSan: string[];
  nodes: number;
  nps: number;
}

export interface AnalyzedMove {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalCpBefore: number;
  evalMateBefore: number | null;
  evalCpAfter: number;
  evalMateAfter: number | null;
  bestMoveUci: string;
  bestMoveSan: string;
  cpLoss: number;
  classification: MoveClassification;
  isBook: boolean;
  openingName?: string;
  ecoCode?: string;
}

export type ClassificationCounts = Record<MoveClassification, number>;

export interface GameReviewReport {
  id: string;
  title: string;
  white: string;
  black: string;
  result: string;
  event?: string;
  date?: string;
  pgn: string;
  initialFen: string;
  createdAt: number;
  updatedAt: number;
  saved: boolean;
  depthPreset: AnalysisDepthPreset;
  whiteAccuracy: number;
  blackAccuracy: number;
  openingName: string;
  ecoCode: string;
  moves: AnalyzedMove[];
  counts: {
    white: ClassificationCounts;
    black: ClassificationCounts;
  };
}

export interface UserSettings {
  username: string;
  boardTheme: BoardThemeId;
  pieceTheme: PieceThemeId;
  showThreats: boolean;
  showEvalBar: boolean;
  showMoveFeedbackIcons: boolean;
  threads: number;
  hashMb: number;
  animationSpeed: AnimationSpeed;
  drawArrows: boolean;
  fingerSlideDrawsArrows: boolean;
  soundEnabled: boolean;
  soundTheme: SoundThemeId;
  depthPreset: AnalysisDepthPreset;
  enginePlayStrength: number; // 1..20 Stockfish Skill Level
}

export type ArrowColor = 'green' | 'amber' | 'red' | 'blue';

export interface BoardArrow {
  from: string;
  to: string;
  color: ArrowColor;
}

export interface SquareHighlight {
  square: string;
  color: ArrowColor;
}

export type AppView = 'review' | 'editor' | 'chesscom' | 'games' | 'settings';

export interface BranchMoveEntry {
  san: string;
  uci: string;
  from: string;
  to: string;
  color: 'w' | 'b';
  ply: number;
  moveNumber: number;
  fenBefore: string;
  fenAfter: string;
  legalMovesCount: number;
  isBook: boolean;
  classification?: MoveClassification;
  bestMoveSan?: string;
  evalCpAfter?: number;
  evalMateAfter?: number | null;
}

export interface VsEngineMoveEntry {
  san: string;
  uci: string;
  from: string;
  to: string;
  fenAfter: string;
}

export interface PlayVsEngineConfig {
  active: boolean;
  humanColor: 'w' | 'b';
  startFen: string;
}

export interface ReviewWorkspaceSessionState {
  currentPly: number;
  activeTab: 'review' | 'engine';
  branchAnchorPly: number | null;
  branchMoves: BranchMoveEntry[];
  branchCursor: number;
  vsEngineMoves: VsEngineMoveEntry[];
  vsEngineCursor: number | null;
}

export interface ActiveWorkspaceSession extends ReviewWorkspaceSessionState {
  version: 1;
  view: AppView;
  activeReport: GameReviewReport | null;
  customFen: string | null;
  playVsEngineConfig: PlayVsEngineConfig | null;
  flipped: boolean;
  updatedAt: number;
}
