import {
  ArrowLeftRight,
  BarChart2,
  Bookmark,
  BookmarkCheck,
  Check,
  Compass,
  Copy,
  FileUp,
  Globe,
  Grid3X3,
  Info,
  Menu,
  Music,
  PenTool,
  SearchCheck,
  Settings,
  ShieldAlert,
  Swords,
  Volume2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { AnalyzedGamesView } from './components/AnalyzedGamesView';
import { AppTour } from './components/AppTour';
import { BoardEditor } from './components/BoardEditor';
import { ChessComGamesView } from './components/ChessComGamesView';
import { ImportModal } from './components/ImportModal';
import { ReviewProgressState, ReviewWorkspace } from './components/ReviewWorkspace';
import { SettingsView } from './components/SettingsView';
import { Tooltip } from './components/Tooltip';
import { SOUND_THEMES, SOUND_THEME_LIST } from './data/themes';
import { playChessSound } from './utils/sound';
import {
  parseGameInput,
  runAutomatedGameReview,
} from './services/reviewAnalyzer';
import {
  DEFAULT_SETTINGS,
  deleteGameAnalysis,
  loadActiveSession,
  loadActiveSessionSync,
  loadRecentGames,
  loadSavedGames,
  loadSettings,
  recordRecentAnalysis,
  saveActiveSession,
  saveSettings,
  toggleSaveAnalysis,
} from './services/storage';
import {
  ActiveWorkspaceSession,
  AnalysisDepthPreset,
  AppView,
  GameReviewReport,
  PlayVsEngineConfig,
  ReviewWorkspaceSessionState,
  UserSettings,
} from './types/chess';

const DEFAULT_WORKSPACE_STATE: ReviewWorkspaceSessionState = {
  currentPly: 0,
  activeTab: 'review',
  branchAnchorPly: null,
  branchMoves: [],
  branchCursor: 0,
  vsEngineMoves: [],
  vsEngineCursor: null,
};

const VALID_VIEWS: AppView[] = ['review', 'editor', 'chesscom', 'games', 'settings'];
const TOUR_COMPLETED_KEY = 'cistr_tour_completed_v1';

export default function App() {
  const initialSyncSessionRef = useRef<ActiveWorkspaceSession | null | undefined>(undefined);
  if (initialSyncSessionRef.current === undefined) {
    initialSyncSessionRef.current = loadActiveSessionSync();
  }
  const bootSession = initialSyncSessionRef.current;

  const [view, setView] = useState<AppView>(() =>
    bootSession?.view && VALID_VIEWS.includes(bootSession.view) ? bootSession.view : 'review'
  );
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [recentGames, setRecentGames] = useState<GameReviewReport[]>([]);
  const [savedGames, setSavedGames] = useState<GameReviewReport[]>([]);
  const [activeReport, setActiveReport] = useState<GameReviewReport | null>(
    () => bootSession?.activeReport ?? null
  );
  const [customFen, setCustomFen] = useState<string | null>(
    () => bootSession?.customFen ?? null
  );
  const [playVsEngineConfig, setPlayVsEngineConfig] = useState<PlayVsEngineConfig | null>(
    () => bootSession?.playVsEngineConfig ?? null
  );

  const [flipped, setFlipped] = useState<boolean>(() => bootSession?.flipped ?? false);
  const [workspaceState, setWorkspaceState] = useState<ReviewWorkspaceSessionState>(() =>
    bootSession
      ? {
          currentPly: bootSession.currentPly,
          activeTab: bootSession.activeTab || 'review',
          branchAnchorPly: bootSession.branchAnchorPly ?? null,
          branchMoves: Array.isArray(bootSession.branchMoves) ? bootSession.branchMoves : [],
          branchCursor: typeof bootSession.branchCursor === 'number' ? bootSession.branchCursor : 0,
          vsEngineMoves: Array.isArray(bootSession.vsEngineMoves) ? bootSession.vsEngineMoves : [],
          vsEngineCursor: bootSession.vsEngineCursor ?? null,
        }
      : DEFAULT_WORKSPACE_STATE
  );
  const [sessionHydrationSignal, setSessionHydrationSignal] = useState<{
    state: ReviewWorkspaceSessionState;
    nonce: number;
  } | null>(null);
  const [sessionReady, setSessionReady] = useState(() => Boolean(bootSession));

  const [arrowDrawMode, setArrowDrawMode] = useState(false);
  const [currentBoardFen, setCurrentBoardFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );
  const [currentGamePgn, setCurrentGamePgn] = useState('');
  const [focusTabSignal, setFocusTabSignal] = useState<{
    tab: 'review' | 'engine';
    nonce: number;
    resetBranch?: boolean;
  } | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [copiedMenuFen, setCopiedMenuFen] = useState(false);
  const [copiedMenuPgn, setCopiedMenuPgn] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewProgress, setReviewProgress] = useState<ReviewProgressState>({
    active: false,
    done: 0,
    total: 0,
    statusText: '',
  });

  const abortRef = useRef(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const currentBoardFenRef = useRef(currentBoardFen);
  currentBoardFenRef.current = currentBoardFen;
  const pendingSessionRef = useRef<ActiveWorkspaceSession | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  // Hydrate settings & persisted analyses on boot
  useEffect(() => {
    let mounted = true;
    Promise.all([
      loadSettings(),
      loadRecentGames(),
      loadSavedGames(),
      bootSession ? Promise.resolve(null) : loadActiveSession(),
    ]).then(([loadedSettings, loadedRecent, loadedSaved, idbSession]) => {
      if (!mounted) return;
      setSettings(loadedSettings);
      setRecentGames(loadedRecent);
      setSavedGames(loadedSaved);

      if (bootSession?.activeReport) {
        const savedMatch = loadedSaved.some((g) => g.id === bootSession.activeReport?.id);
        if (savedMatch !== bootSession.activeReport.saved) {
          setActiveReport((prev) => (prev ? { ...prev, saved: savedMatch } : prev));
        }
      } else if (idbSession) {
        if (VALID_VIEWS.includes(idbSession.view)) setView(idbSession.view);
        setActiveReport(idbSession.activeReport ?? null);
        setCustomFen(idbSession.customFen ?? null);
        setPlayVsEngineConfig(idbSession.playVsEngineConfig ?? null);
        setFlipped(Boolean(idbSession.flipped));
        const restoredState: ReviewWorkspaceSessionState = {
          currentPly: idbSession.currentPly || 0,
          activeTab: idbSession.activeTab || 'review',
          branchAnchorPly: idbSession.branchAnchorPly ?? null,
          branchMoves: Array.isArray(idbSession.branchMoves) ? idbSession.branchMoves : [],
          branchCursor: typeof idbSession.branchCursor === 'number' ? idbSession.branchCursor : 0,
          vsEngineMoves: Array.isArray(idbSession.vsEngineMoves) ? idbSession.vsEngineMoves : [],
          vsEngineCursor: idbSession.vsEngineCursor ?? null,
        };
        setWorkspaceState(restoredState);
        setSessionHydrationSignal({ state: restoredState, nonce: Date.now() });
      } else if (loadedRecent.length > 0) {
        const latest = loadedRecent[0];
        setActiveReport(latest);
        const uname = loadedSettings.username.trim().toLowerCase();
        setFlipped(Boolean(uname && latest.black.toLowerCase() === uname));
      }

      setSessionReady(true);

      // Show guided tour once for new users
      try {
        if (localStorage.getItem(TOUR_COMPLETED_KEY) !== '1') {
          setTourOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Debounce active workspace session persistence to avoid serializing full reports on every step
  useEffect(() => {
    if (!sessionReady) return;
    const payload: ActiveWorkspaceSession = {
      version: 1,
      view,
      activeReport,
      customFen,
      playVsEngineConfig,
      flipped,
      ...workspaceState,
      updatedAt: Date.now(),
    };
    pendingSessionRef.current = payload;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      if (pendingSessionRef.current) {
        saveActiveSession(pendingSessionRef.current);
        pendingSessionRef.current = null;
      }
    }, 350);
  }, [sessionReady, view, activeReport, customFen, playVsEngineConfig, flipped, workspaceState]);

  // Flush any pending session write immediately before tab hide/unload
  useEffect(() => {
    const flushPending = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingSessionRef.current) {
        saveActiveSession(pendingSessionRef.current);
        pendingSessionRef.current = null;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    window.addEventListener('beforeunload', flushPending);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      flushPending();
      window.removeEventListener('pagehide', flushPending);
      window.removeEventListener('beforeunload', flushPending);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Keep browser / hardware Back & Forward button switching between app tabs cleanly
  const navigateView = useCallback((nextView: AppView) => {
    setView((prev) => {
      if (prev === nextView) return prev;
      try {
        window.history.pushState({ ksView: nextView }, '');
      } catch {
        // Ignore history restrictions
      }
      return nextView;
    });
  }, []);

  useEffect(() => {
    try {
      const curr = window.history.state as { ksView?: AppView } | null;
      if (!curr?.ksView) {
        window.history.replaceState({ ksView: view }, '');
      }
    } catch {
      // Ignore history restrictions
    }
    const onPopState = (e: PopStateEvent) => {
      const st = e.state as { ksView?: AppView } | null;
      if (st?.ksView && VALID_VIEWS.includes(st.ksView)) {
        setView(st.ksView);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Close menu dropdown on outside click or Escape (disabled during guided tour so menu step stays open)
  useEffect(() => {
    if (!menuOpen || tourOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen, tourOpen]);

  // Keyboard shortcut F to flip board
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'f') {
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUpdateSettings = useCallback((next: UserSettings) => {
    setSettings(next);
    saveSettings(next).catch(() => {});
  }, []);

  const handleStartReview = useCallback(
    async (rawText: string, depth: AnalysisDepthPreset, preferredFlipped?: boolean) => {
      setImportOpen(false);
      setMenuOpen(false);
      setReviewError(null);
      setPlayVsEngineConfig(null);

      let parsed;
      try {
        parsed = parseGameInput(rawText);
      } catch (err) {
        setReviewError(err instanceof Error ? err.message : 'Invalid PGN or FEN.');
        return;
      }

      if (parsed.type === 'fen') {
        setCustomFen(parsed.initialFen);
        setFlipped(typeof preferredFlipped === 'boolean' ? preferredFlipped : false);
        navigateView('review');
        setFocusTabSignal({ tab: 'engine', nonce: Date.now() });
        return;
      }

      const uname = settings.username.trim().toLowerCase();
      setFlipped(
        typeof preferredFlipped === 'boolean'
          ? preferredFlipped
          : Boolean(uname && parsed.black.toLowerCase() === uname)
      );
      navigateView('review');
      setCustomFen(null);
      abortRef.current = false;
      setReviewProgress({
        active: true,
        done: 0,
        total: parsed.moves.length + 1,
        statusText: 'Starting Stockfish review...',
      });

      try {
        const report = await runAutomatedGameReview(
          parsed,
          depth,
          { threads: settings.threads, hashMb: settings.hashMb },
          (done, total, statusText) => {
            setReviewProgress({ active: true, done, total, statusText });
          },
          () => abortRef.current
        );

        const nextRecent = await recordRecentAnalysis(report);
        setRecentGames(nextRecent);
        setActiveReport(report);
        setFocusTabSignal({ tab: 'review', nonce: Date.now() });
      } catch (err) {
        if (!abortRef.current) {
          setReviewError(
            err instanceof Error ? err.message : 'Analysis failed. Please try again.'
          );
        }
      } finally {
        setReviewProgress({ active: false, done: 0, total: 0, statusText: '' });
      }
    },
    [settings.threads, settings.hashMb, settings.username, navigateView]
  );

  const handleCancelReview = useCallback(() => {
    abortRef.current = true;
    setReviewProgress({ active: false, done: 0, total: 0, statusText: '' });
  }, []);

  const handleToggleSave = useCallback(async (report: GameReviewReport) => {
    const res = await toggleSaveAnalysis(report);
    setSavedGames(res.savedGames);
    setRecentGames(res.recentGames);
    setActiveReport((prev) => (prev && prev.id === report.id ? { ...prev, saved: res.isSaved } : prev));
  }, []);

  const handleDeleteGame = useCallback(
    async (id: string) => {
      const res = await deleteGameAnalysis(id);
      setSavedGames(res.savedGames);
      setRecentGames(res.recentGames);
      if (activeReport?.id === id) {
        setActiveReport(res.recentGames[0] || res.savedGames[0] || null);
      }
    },
    [activeReport?.id]
  );

  const handleOpenGame = useCallback(
    (game: GameReviewReport) => {
      setPlayVsEngineConfig(null);
      setCustomFen(null);
      setActiveReport(game);
      const uname = settings.username.trim().toLowerCase();
      setFlipped(Boolean(uname && game.black.toLowerCase() === uname));
      navigateView('review');
      setFocusTabSignal({ tab: 'review', nonce: Date.now() });
    },
    [settings.username, navigateView]
  );

  const handleAnalyzeFenFromEditor = useCallback(
    (fen: string) => {
      setPlayVsEngineConfig(null);
      setCustomFen(fen);
      navigateView('review');
      setFocusTabSignal({ tab: 'engine', nonce: Date.now(), resetBranch: true });
    },
    [navigateView]
  );

  const handlePlayVsStockfish = useCallback(
    (fen: string, humanColor: 'w' | 'b') => {
      setCustomFen(null);
      setFlipped(humanColor === 'b');
      setPlayVsEngineConfig({ active: true, humanColor, startFen: fen });
      navigateView('review');
    },
    [navigateView]
  );

  const handleStopPlayVsEngine = useCallback(() => {
    setCustomFen(currentBoardFenRef.current);
    setPlayVsEngineConfig(null);
    setFocusTabSignal({ tab: 'engine', nonce: Date.now() });
  }, []);

  const handleClearCustomFen = useCallback(() => {
    setCustomFen(null);
    setFocusTabSignal({ tab: 'review', nonce: Date.now() });
  }, []);

  const handleResetFreePlay = useCallback(() => {
    setActiveReport(null);
    setCustomFen(null);
  }, []);

  const handleOpenImport = useCallback(() => setImportOpen(true), []);
  const handleOpenAbout = useCallback(() => setAboutOpen(true), []);
  const handleDataRestored = useCallback(
    (data: {
      settings: UserSettings;
      recentGames: GameReviewReport[];
      savedGames: GameReviewReport[];
    }) => {
      setSettings(data.settings);
      setRecentGames(data.recentGames);
      setSavedGames(data.savedGames);
      setActiveReport((prev) => prev || data.recentGames[0] || null);
    },
    []
  );

  const isActiveReportSaved = Boolean(
    activeReport &&
      (activeReport.saved || savedGames.some((g) => g.id === activeReport.id))
  );

  const allAnalyzedGames = useMemo(
    () => [...savedGames, ...recentGames],
    [savedGames, recentGames]
  );

  const handleOpenSettingsView = useCallback(
    () => navigateView('settings'),
    [navigateView]
  );

  const handleCloseTour = useCallback(() => {
    setTourOpen(false);
    setMenuOpen(false);
    navigateView('review');
    try {
      localStorage.setItem(TOUR_COMPLETED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, [navigateView]);

  const handleStartTour = useCallback(() => {
    setMenuOpen(false);
    navigateView('review');
    setTourOpen(true);
  }, [navigateView]);

  const handleSyncTourStep = useCallback(
    (targetView: AppView, openMenu: boolean) => {
      navigateView(targetView);
      setMenuOpen(openMenu);
    },
    [navigateView]
  );

  const navItems: Array<{
    id: AppView;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
    desktopIcon: React.ReactNode;
  }> = [
    {
      id: 'review',
      label: 'Review',
      mobileLabel: 'Review',
      icon: <SearchCheck className="w-5 h-5" />,
      desktopIcon: <SearchCheck className="w-4 h-4" />,
    },
    {
      id: 'editor',
      label: 'Board Editor',
      mobileLabel: 'Editor',
      icon: <Grid3X3 className="w-5 h-5" />,
      desktopIcon: <Grid3X3 className="w-4 h-4" />,
    },
    {
      id: 'chesscom',
      label: 'Chess.com',
      mobileLabel: 'Chess.com',
      icon: <Globe className="w-5 h-5" />,
      desktopIcon: <Globe className="w-4 h-4" />,
    },
    {
      id: 'games',
      label: 'Saved Games',
      mobileLabel: 'Saved',
      icon: <Bookmark className="w-5 h-5" />,
      desktopIcon: <Bookmark className="w-4 h-4" />,
    },
    {
      id: 'settings',
      label: 'Settings',
      mobileLabel: 'Settings',
      icon: <Settings className="w-5 h-5" />,
      desktopIcon: <Settings className="w-4 h-4" />,
    },
  ];

  return (
    <div className="min-h-screen md:min-h-0 md:h-full md:max-h-full md:overflow-hidden flex flex-col bg-[#1e1c1a] text-[#edeae4]">
      {/* Top Bar: Brand + Button Navigation + [Menu] */}
      <header className="sticky top-0 z-40 bg-[#1e1c1a]/95 backdrop-blur-md border-b border-white/8 shrink-0">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 md:gap-6">
          {/* Zone 1: Brand Icon + Wordmark */}
          <button
            type="button"
            onClick={() => navigateView('review')}
            className="inline-flex items-center gap-2.5 md:px-2.5 md:py-1.5 md:-ml-2.5 md:rounded-xl md:hover:bg-white/[0.04] text-lg md:text-xl font-bold tracking-tight text-[#f3f0ea] whitespace-nowrap shrink-0 hover:text-[#96ce5d] transition-colors"
          >
            <img
              src="/icon.png"
              alt=""
              className="w-7 h-7 md:w-8 md:h-8 rounded-lg object-cover shrink-0 shadow-sm"
            />
            <span>cistr</span>
          </button>

          {/* Zone 2: Minimal button-style primary actions on tablet & desktop */}
          <nav className="hidden md:flex items-center gap-1.5 lg:gap-2" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-tour={`nav-${item.id}`}
                  onClick={() => navigateView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`h-10 md:px-3.5 lg:px-4 rounded-xl text-[13px] lg:text-sm font-medium border transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-2 cursor-pointer ${
                    active
                      ? 'bg-[#81b64c]/16 border-[#81b64c]/45 text-[#f3f0ea] shadow-[0_1px_3px_rgba(0,0,0,0.22)]'
                      : 'bg-[#262421]/75 hover:bg-[#2f2c28] border-white/8 hover:border-white/15 text-[#b5b0a8] hover:text-[#f3f0ea]'
                  }`}
                >
                  <span
                    className={`hidden lg:inline-flex shrink-0 transition-colors ${
                      active ? 'text-[#96ce5d]' : 'text-[#8e8880]'
                    }`}
                  >
                    {item.desktopIcon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Options Menu Button */}
          <div className="relative flex items-center gap-2 shrink-0" ref={menuRef}>
            <Tooltip label="Options menu" align="right" enabled={!menuOpen}>
              <button
                type="button"
                data-tour="menu-button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Options menu"
                className={`w-9 h-9 md:w-10 md:h-10 rounded-xl border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                  menuOpen
                    ? 'bg-[#34312d] border-[#81b64c]/55 text-white'
                    : 'bg-[#262421]/85 hover:bg-[#2f2c28] border-white/10 hover:border-white/18 text-[#edeae4]'
                }`}
              >
                <Menu className="w-4 h-4 md:w-[18px] md:h-[18px]" />
              </button>
            </Tooltip>

            {/* Dropdown Menu housing secondary controls */}
            {menuOpen && (
              <div
                role="menu"
                data-tour="menu-dropdown"
                className="absolute right-0 top-12 w-64 rounded-2xl bg-[#262421] border border-white/12 shadow-2xl py-2 z-50"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setImportOpen(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center gap-3 transition-colors"
                >
                  <FileUp className="w-4 h-4 text-[#81b64c]" />
                  <span>Import PGN / FEN</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    navigator.clipboard?.writeText(currentBoardFen).catch(() => {});
                    setCopiedMenuFen(true);
                    setTimeout(() => setCopiedMenuFen(false), 1600);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-3">
                    {copiedMenuFen ? (
                      <Check className="w-4 h-4 text-[#81b64c]" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#b5b0a8]" />
                    )}
                    {copiedMenuFen ? 'Copied Position FEN' : 'Copy Current Position (FEN)'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    navigator.clipboard?.writeText(currentGamePgn).catch(() => {});
                    setCopiedMenuPgn(true);
                    setTimeout(() => setCopiedMenuPgn(false), 1600);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-3">
                    {copiedMenuPgn ? (
                      <Check className="w-4 h-4 text-[#81b64c]" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#b5b0a8]" />
                    )}
                    {copiedMenuPgn ? 'Copied Game PGN' : 'Copy Game PGN'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setFlipped((f) => !f);
                    setMenuOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <ArrowLeftRight className="w-4 h-4 text-[#b5b0a8]" />
                    Flip Board
                  </span>
                  <span className="text-[10px] font-mono text-[#7d7870]">F</span>
                </button>

                {settings.drawArrows && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setArrowDrawMode((m) => !m)}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <PenTool className="w-4 h-4 text-[#b5b0a8]" />
                      Draw Arrows Mode
                    </span>
                    {arrowDrawMode && <Check className="w-3.5 h-3.5 text-[#81b64c]" />}
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    handleUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
                  }
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <Volume2 className="w-4 h-4 text-[#b5b0a8]" />
                    Sound Effects
                  </span>
                  {settings.soundEnabled && <Check className="w-3.5 h-3.5 text-[#81b64c]" />}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const currentIdx = SOUND_THEME_LIST.findIndex(
                      (t) => t.id === (settings.soundTheme || 'melodic')
                    );
                    const nextTheme =
                      SOUND_THEME_LIST[(currentIdx + 1) % SOUND_THEME_LIST.length];
                    handleUpdateSettings({ ...settings, soundTheme: nextTheme.id });
                    playChessSound('move', settings.soundEnabled, nextTheme.id);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <Music className="w-4 h-4 text-[#b5b0a8]" />
                    Sound Theme
                  </span>
                  <span className="text-[11px] font-medium text-[#96ce5d] truncate">
                    {(SOUND_THEMES[settings.soundTheme || 'melodic'] || SOUND_THEMES.melodic).name}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    handleUpdateSettings({ ...settings, showThreats: !settings.showThreats })
                  }
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <ShieldAlert className="w-4 h-4 text-[#b5b0a8]" />
                    Show Threats
                  </span>
                  {settings.showThreats && <Check className="w-3.5 h-3.5 text-[#81b64c]" />}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    handleUpdateSettings({ ...settings, showEvalBar: !settings.showEvalBar })
                  }
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <BarChart2 className="w-4 h-4 text-[#b5b0a8]" />
                    Evaluation Bar
                  </span>
                  {settings.showEvalBar && <Check className="w-3.5 h-3.5 text-[#81b64c]" />}
                </button>

                <div className="my-1.5 border-t border-white/8" />

                {playVsEngineConfig?.active ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleStopPlayVsEngine();
                      setMenuOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-amber-300 hover:bg-white/6 flex items-center gap-3 transition-colors"
                  >
                    <Swords className="w-4 h-4" />
                    <span>Stop Play vs Engine</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handlePlayVsStockfish(currentBoardFen, flipped ? 'b' : 'w');
                      setMenuOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center gap-3 transition-colors"
                  >
                    <Swords className="w-4 h-4 text-[#81b64c]" />
                    <span>Play vs Engine from Here</span>
                  </button>
                )}

                {activeReport && !playVsEngineConfig?.active && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleToggleSave(activeReport);
                      setMenuOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      {isActiveReportSaved ? (
                        <BookmarkCheck className="w-4 h-4 text-[#81b64c]" />
                      ) : (
                        <Bookmark className="w-4 h-4 text-[#b5b0a8]" />
                      )}
                      {isActiveReportSaved ? 'Saved in Library' : 'Save Current Analysis'}
                    </span>
                  </button>
                )}

                <div className="my-1.5 border-t border-white/8" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleStartTour}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center gap-3 transition-colors"
                >
                  <Compass className="w-4 h-4 text-[#81b64c]" />
                  <span>Guide &amp; App Tour</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setAboutOpen(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center gap-3 transition-colors"
                >
                  <Info className="w-4 h-4 text-[#81b64c]" />
                  <span>About cistr</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 flex flex-col md:overflow-hidden">
        {reviewError && (
          <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 pt-3 shrink-0">
            <div className="rounded-xl bg-red-500/15 border border-red-500/35 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-red-200">
              <span>{reviewError}</span>
              <button
                type="button"
                onClick={() => setReviewError(null)}
                className="font-semibold hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className={view === 'review' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
          <ReviewWorkspace
            isActive={view === 'review'}
            report={activeReport}
            customFen={customFen}
            playVsEngineConfig={playVsEngineConfig}
            settings={settings}
            flipped={flipped}
            arrowDrawMode={arrowDrawMode}
            focusTabSignal={focusTabSignal}
            reviewProgress={reviewProgress}
            initialSessionState={workspaceState}
            sessionHydrationSignal={sessionHydrationSignal}
            onSessionStateChange={setWorkspaceState}
            onClearCustomFen={handleClearCustomFen}
            onCancelReview={handleCancelReview}
            onOpenImport={handleOpenImport}
            onUpdateSettings={handleUpdateSettings}
            onCurrentFenChange={setCurrentBoardFen}
            onCurrentPgnChange={setCurrentGamePgn}
            onExitPlayVsEngine={handleStopPlayVsEngine}
            onResetBoard={handleResetFreePlay}
            onReviewPgn={handleStartReview}
          />
        </div>

        <div className={view === 'editor' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
          <BoardEditor
            themeId={settings.boardTheme}
            pieceThemeId={settings.pieceTheme}
            onAnalyzeFen={handleAnalyzeFenFromEditor}
            onPlayVsStockfish={handlePlayVsStockfish}
          />
        </div>

        {view === 'chesscom' && (
          <div className="md:flex-1 md:min-h-0 md:overflow-y-auto no-scrollbar">
            <ChessComGamesView
              defaultUsername={settings.username}
              defaultDepth={settings.depthPreset}
              analyzedGames={allAnalyzedGames}
              onAnalyzeGame={handleStartReview}
              onOpenExistingReport={handleOpenGame}
              onOpenSettings={handleOpenSettingsView}
            />
          </div>
        )}

        {view === 'games' && (
          <div className="md:flex-1 md:min-h-0 md:overflow-y-auto no-scrollbar">
            <AnalyzedGamesView
              recentGames={recentGames}
              savedGames={savedGames}
              activeGameId={activeReport?.id}
              onOpenGame={handleOpenGame}
              onToggleSave={handleToggleSave}
              onDeleteGame={handleDeleteGame}
              onOpenImport={handleOpenImport}
            />
          </div>
        )}

        {view === 'settings' && (
          <div className="md:flex-1 md:min-h-0 md:overflow-y-auto no-scrollbar">
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onOpenAbout={handleOpenAbout}
              onStartTour={handleStartTour}
              onDataRestored={handleDataRestored}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#1e1c1a]/95 backdrop-blur-md border-t border-white/10 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-14">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tour={`nav-${item.id}`}
                onClick={() => navigateView(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#81b64c]' : 'text-[#9c968e] hover:text-[#edeae4]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-medium leading-none">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* PGN / FEN Import Modal */}
      <ImportModal
        isOpen={importOpen}
        defaultDepth={settings.depthPreset}
        username={settings.username}
        onClose={() => setImportOpen(false)}
        onStartReview={handleStartReview}
      />

      {/* About Modal */}
      <AboutModal isOpen={aboutOpen} onClose={() => setAboutOpen(false)} />

      {/* Interactive New-User Guide / Tour */}
      <AppTour
        isOpen={tourOpen}
        onClose={handleCloseTour}
        onSyncStep={handleSyncTourStep}
      />
    </div>
  );
}
