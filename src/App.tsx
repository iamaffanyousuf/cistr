import {
  ArrowLeftRight,
  BarChart2,
  Bookmark,
  BookmarkCheck,
  Check,
  FileUp,
  Grid3X3,
  Info,
  Menu,
  PenTool,
  SearchCheck,
  Settings,
  ShieldAlert,
  Swords,
  Volume2,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { AnalyzedGamesView } from './components/AnalyzedGamesView';
import { BoardEditor } from './components/BoardEditor';
import { ImportModal } from './components/ImportModal';
import { ReviewProgressState, ReviewWorkspace } from './components/ReviewWorkspace';
import { SettingsView } from './components/SettingsView';
import { Tooltip } from './components/Tooltip';
import {
  parseGameInput,
  runAutomatedGameReview,
} from './services/reviewAnalyzer';
import {
  DEFAULT_SETTINGS,
  deleteGameAnalysis,
  loadRecentGames,
  loadSavedGames,
  loadSettings,
  recordRecentAnalysis,
  saveSettings,
  toggleSaveAnalysis,
} from './services/storage';
import {
  AnalysisDepthPreset,
  AppView,
  GameReviewReport,
  UserSettings,
} from './types/chess';

export default function App() {
  const [view, setView] = useState<AppView>('review');
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [recentGames, setRecentGames] = useState<GameReviewReport[]>([]);
  const [savedGames, setSavedGames] = useState<GameReviewReport[]>([]);
  const [activeReport, setActiveReport] = useState<GameReviewReport | null>(null);
  const [customFen, setCustomFen] = useState<string | null>(null);
  const [playVsEngineConfig, setPlayVsEngineConfig] = useState<{
    active: boolean;
    humanColor: 'w' | 'b';
    startFen: string;
  } | null>(null);

  const [flipped, setFlipped] = useState(false);
  const [arrowDrawMode, setArrowDrawMode] = useState(false);
  const [currentBoardFen, setCurrentBoardFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );
  const [focusTabSignal, setFocusTabSignal] = useState<{
    tab: 'review' | 'engine';
    nonce: number;
  } | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewProgress, setReviewProgress] = useState<ReviewProgressState>({
    active: false,
    done: 0,
    total: 0,
    statusText: '',
  });

  const abortRef = useRef(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Hydrate settings & persisted analyses on boot
  useEffect(() => {
    let mounted = true;
    Promise.all([loadSettings(), loadRecentGames(), loadSavedGames()]).then(
      ([loadedSettings, loadedRecent, loadedSaved]) => {
        if (!mounted) return;
        setSettings(loadedSettings);
        setRecentGames(loadedRecent);
        setSavedGames(loadedSaved);
        if (loadedRecent.length > 0) {
          const latest = loadedRecent[0];
          setActiveReport(latest);
          const uname = loadedSettings.username.trim().toLowerCase();
          setFlipped(Boolean(uname && latest.black.toLowerCase() === uname));
        }
      }
    );
    return () => {
      mounted = false;
    };
  }, []);

  // Close menu dropdown on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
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
  }, [menuOpen]);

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
    async (rawText: string, depth: AnalysisDepthPreset) => {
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
        setActiveReport(null);
        setCustomFen(parsed.initialFen);
        setFlipped(false);
        setView('review');
        setFocusTabSignal({ tab: 'engine', nonce: Date.now() });
        return;
      }

      const uname = settings.username.trim().toLowerCase();
      setFlipped(Boolean(uname && parsed.black.toLowerCase() === uname));
      setView('review');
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
    [settings.threads, settings.hashMb, settings.username]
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
      setView('review');
      setFocusTabSignal({ tab: 'review', nonce: Date.now() });
    },
    [settings.username]
  );

  const handleAnalyzeFenFromEditor = useCallback((fen: string) => {
    setPlayVsEngineConfig(null);
    setActiveReport(null);
    setCustomFen(fen);
    setView('review');
    setFocusTabSignal({ tab: 'engine', nonce: Date.now() });
  }, []);

  const handlePlayVsStockfish = useCallback((fen: string, humanColor: 'w' | 'b') => {
    setCustomFen(null);
    setFlipped(humanColor === 'b');
    setPlayVsEngineConfig({ active: true, humanColor, startFen: fen });
    setView('review');
  }, []);

  const handleStopPlayVsEngine = useCallback(() => {
    setActiveReport(null);
    setCustomFen(currentBoardFen);
    setPlayVsEngineConfig(null);
  }, [currentBoardFen]);

  const isActiveReportSaved = Boolean(
    activeReport &&
      (activeReport.saved || savedGames.some((g) => g.id === activeReport.id))
  );

  const navItems: Array<{ id: AppView; label: string; mobileLabel: string; icon: React.ReactNode }> = [
    {
      id: 'review',
      label: 'Review',
      mobileLabel: 'Review',
      icon: <SearchCheck className="w-5 h-5" />,
    },
    {
      id: 'editor',
      label: 'Board Editor',
      mobileLabel: 'Editor',
      icon: <Grid3X3 className="w-5 h-5" />,
    },
    {
      id: 'games',
      label: 'Saved Games',
      mobileLabel: 'Games',
      icon: <Bookmark className="w-5 h-5" />,
    },
    {
      id: 'settings',
      label: 'Settings',
      mobileLabel: 'Settings',
      icon: <Settings className="w-5 h-5" />,
    },
  ];

  return (
    <div className="min-h-screen md:min-h-0 md:h-full md:max-h-full md:overflow-hidden flex flex-col bg-[#1e1c1a] text-[#edeae4]">
      {/* Top Bar: Brand + Nav Links + [Menu] */}
      <header className="sticky top-0 z-40 bg-[#1e1c1a]/95 backdrop-blur-md border-b border-white/8 shrink-0">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 md:h-12 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('review')}
            className="text-lg font-bold tracking-tight text-[#f3f0ea] whitespace-nowrap shrink-0 hover:text-[#81b64c] transition-colors"
          >
            KnightScope
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-[#f3f0ea] border-[#81b64c]'
                      : 'text-[#9c968e] border-transparent hover:text-[#edeae4]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Options Menu Button */}
          <div className="relative flex items-center gap-2 shrink-0" ref={menuRef}>
            <Tooltip label="Options menu" align="right" enabled={!menuOpen}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Options menu"
                className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                  menuOpen
                    ? 'bg-[#36332f] border-[#81b64c] text-white'
                    : 'bg-[#262421] hover:bg-[#312e2b] border-white/10 text-[#edeae4]'
                }`}
              >
                <Menu className="w-4 h-4" />
              </button>
            </Tooltip>

            {/* Dropdown Menu housing secondary controls */}
            {menuOpen && (
              <div
                role="menu"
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
                  onClick={() => {
                    setMenuOpen(false);
                    setAboutOpen(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#edeae4] hover:bg-white/6 flex items-center gap-3 transition-colors"
                >
                  <Info className="w-4 h-4 text-[#81b64c]" />
                  <span>About KnightScope</span>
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

        {view === 'review' && (
          <ReviewWorkspace
            report={activeReport}
            customFen={customFen}
            playVsEngineConfig={playVsEngineConfig}
            settings={settings}
            flipped={flipped}
            arrowDrawMode={arrowDrawMode}
            focusTabSignal={focusTabSignal}
            reviewProgress={reviewProgress}
            onCancelReview={handleCancelReview}
            onOpenImport={() => setImportOpen(true)}
            onUpdateSettings={handleUpdateSettings}
            onCurrentFenChange={setCurrentBoardFen}
            onExitPlayVsEngine={handleStopPlayVsEngine}
          />
        )}

        {view === 'editor' && (
          <BoardEditor
            themeId={settings.boardTheme}
            pieceThemeId={settings.pieceTheme}
            onAnalyzeFen={handleAnalyzeFenFromEditor}
            onPlayVsStockfish={handlePlayVsStockfish}
          />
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
              onOpenImport={() => setImportOpen(true)}
            />
          </div>
        )}

        {view === 'settings' && (
          <div className="md:flex-1 md:min-h-0 md:overflow-y-auto no-scrollbar">
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onOpenAbout={() => setAboutOpen(true)}
              onDataRestored={(data) => {
                setSettings(data.settings);
                setRecentGames(data.recentGames);
                setSavedGames(data.savedGames);
                if (!activeReport && data.recentGames.length > 0) {
                  setActiveReport(data.recentGames[0]);
                }
              }}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#1e1c1a]/95 backdrop-blur-md border-t border-white/10 pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-4 h-14">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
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
    </div>
  );
}
