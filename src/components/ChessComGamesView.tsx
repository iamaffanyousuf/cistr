import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FolderOpen,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArchiveTotalCountResult,
  ChessComGame,
  ChessComLifetimeStats,
  ChessComTimeClass,
  countAllChessComArchiveGames,
  fetchChessComArchiveGames,
  fetchChessComArchives,
  fetchChessComPlayerStats,
  formatArchiveMonthLabel,
  formatChessComGameDate,
  formatTimeControlLabel,
  getPlayerOutcome,
  normalizeChessComUsername,
} from '../services/chessComApi';
import { DEPTH_PRESET_CONFIG } from '../services/reviewAnalyzer';
import { AnalysisDepthPreset, GameReviewReport } from '../types/chess';

interface ChessComGamesViewProps {
  defaultUsername: string;
  defaultDepth: AnalysisDepthPreset;
  analyzedGames: GameReviewReport[];
  onAnalyzeGame: (
    pgn: string,
    depthPreset: AnalysisDepthPreset,
    preferredFlipped?: boolean
  ) => void;
  onOpenExistingReport: (game: GameReviewReport) => void;
  onOpenSettings: () => void;
}

type TimeClassFilter = 'all' | Exclude<ChessComTimeClass, 'unknown'>;

const TIME_CLASS_FILTERS: Array<{ id: TimeClassFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'rapid', label: 'Rapid' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'bullet', label: 'Bullet' },
  { id: 'daily', label: 'Daily' },
];

const INITIAL_VISIBLE_LIMIT = 40;
const VISIBLE_STEP = 40;

export const ChessComGamesView: React.FC<ChessComGamesViewProps> = React.memo(({
  defaultUsername,
  defaultDepth,
  analyzedGames,
  onAnalyzeGame,
  onOpenExistingReport,
  onOpenSettings,
}) => {
  const [usernameInput, setUsernameInput] = useState(defaultUsername);
  const [activeUsername, setActiveUsername] = useState(defaultUsername.trim());
  const [archives, setArchives] = useState<string[]>([]);
  const [selectedArchive, setSelectedArchive] = useState<string>('');
  const [games, setGames] = useState<ChessComGame[]>([]);
  const [timeFilter, setTimeFilter] = useState<TimeClassFilter>('all');
  const [depthPreset, setDepthPreset] = useState<AnalysisDepthPreset>(defaultDepth);
  const [loadingArchives, setLoadingArchives] = useState(false);
  const [loadingGames, setLoadingGames] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedGameId, setCopiedGameId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_VISIBLE_LIMIT);
  const [lifetimeStats, setLifetimeStats] = useState<ChessComLifetimeStats | null>(null);
  const [showLifetimePanel, setShowLifetimePanel] = useState(false);
  const [exactArchiveTotal, setExactArchiveTotal] = useState<ArchiveTotalCountResult | null>(null);
  const [countingArchives, setCountingArchives] = useState(false);
  const [archiveCountProgress, setArchiveCountProgress] = useState<{
    done: number;
    total: number;
    runningTotal: number;
  } | null>(null);
  const [archiveCountError, setArchiveCountError] = useState<string | null>(null);

  const userEditedInputRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const countAbortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDepthPreset(defaultDepth);
  }, [defaultDepth]);

  useEffect(() => {
    if (!userEditedInputRef.current) {
      setUsernameInput(defaultUsername);
      if (!activeUsername && defaultUsername.trim()) {
        setActiveUsername(defaultUsername.trim());
      }
    }
  }, [defaultUsername, activeUsername]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      countAbortRef.current?.abort();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const loadArchiveMonth = useCallback(
    async (archiveUrl: string, signal: AbortSignal, forceRefresh = false) => {
      setLoadingGames(true);
      setErrorMsg(null);
      try {
        const fetched = await fetchChessComArchiveGames(archiveUrl, { signal, forceRefresh });
        if (signal.aborted) return;
        setGames(fetched);
        setVisibleLimit(INITIAL_VISIBLE_LIMIT);
      } catch (err) {
        if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setGames([]);
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load monthly games.');
      } finally {
        if (!signal.aborted) {
          setLoadingGames(false);
        }
      }
    },
    []
  );

  const loadPlayer = useCallback(
    async (usernameToLoad: string, forceRefresh = false) => {
      const trimmed = usernameToLoad.trim();
      if (!trimmed) {
        setErrorMsg('Enter a Chess.com username to fetch games.');
        return;
      }

      abortRef.current?.abort();
      countAbortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setActiveUsername(trimmed);
      setLoadingArchives(true);
      setLoadingGames(false);
      setErrorMsg(null);
      setTimeFilter('all');
      setVisibleLimit(INITIAL_VISIBLE_LIMIT);
      setLifetimeStats(null);
      setExactArchiveTotal(null);
      setCountingArchives(false);
      setArchiveCountProgress(null);
      setArchiveCountError(null);

      try {
        const [archivesResult, statsResult] = await Promise.allSettled([
          fetchChessComArchives(trimmed, {
            signal: controller.signal,
            forceRefresh,
          }),
          fetchChessComPlayerStats(trimmed, {
            signal: controller.signal,
            forceRefresh,
          }),
        ]);
        if (controller.signal.aborted) return;

        if (archivesResult.status === 'rejected') {
          throw archivesResult.reason;
        }

        if (statsResult.status === 'fulfilled') {
          setLifetimeStats(statsResult.value);
        }

        const list = archivesResult.value;
        setArchives(list);
        if (list.length === 0) {
          setSelectedArchive('');
          setGames([]);
          setLoadingArchives(false);
          return;
        }

        // Load newest month; if it only contains variant/non-standard games, check previous month once
        let chosenArchive = list[0];
        setLoadingGames(true);
        let fetched = await fetchChessComArchiveGames(chosenArchive, {
          signal: controller.signal,
          forceRefresh,
        });
        if (controller.signal.aborted) return;

        if (fetched.length === 0 && list.length > 1) {
          const prevArchive = list[1];
          const prevFetched = await fetchChessComArchiveGames(prevArchive, {
            signal: controller.signal,
            forceRefresh,
          });
          if (controller.signal.aborted) return;
          if (prevFetched.length > 0) {
            chosenArchive = prevArchive;
            fetched = prevFetched;
          }
        }

        setSelectedArchive(chosenArchive);
        setGames(fetched);
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setArchives([]);
        setSelectedArchive('');
        setGames([]);
        setLifetimeStats(null);
        setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Chess.com.');
      } finally {
        if (!controller.signal.aborted) {
          setLoadingArchives(false);
          setLoadingGames(false);
        }
      }
    },
    []
  );

  // Auto-load on mount when defaultUsername is configured
  const initialAutoLoadedRef = useRef(false);
  useEffect(() => {
    const initial = defaultUsername.trim();
    if (initial && !initialAutoLoadedRef.current) {
      initialAutoLoadedRef.current = true;
      void loadPlayer(initial);
    }
  }, [defaultUsername, loadPlayer]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadPlayer(usernameInput, false);
  };

  const handleRefresh = () => {
    const target = usernameInput.trim() || activeUsername;
    if (!target) return;
    void loadPlayer(target, true);
  };

  const handleArchiveChange = (archiveUrl: string) => {
    setSelectedArchive(archiveUrl);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    void loadArchiveMonth(archiveUrl, controller.signal, false);
  };

  const handleCopyPgn = (game: ChessComGame) => {
    navigator.clipboard?.writeText(game.pgn).catch(() => {});
    setCopiedGameId(game.uuid);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedGameId(null);
    }, 1800);
  };

  const handleCountAllArchives = useCallback(async () => {
    if (archives.length === 0) return;
    if (countingArchives) {
      countAbortRef.current?.abort();
      setCountingArchives(false);
      return;
    }

    countAbortRef.current?.abort();
    const controller = new AbortController();
    countAbortRef.current = controller;

    setCountingArchives(true);
    setArchiveCountError(null);
    setArchiveCountProgress({ done: 0, total: archives.length, runningTotal: 0 });

    try {
      const res = await countAllChessComArchiveGames(archives, {
        signal: controller.signal,
        onProgress: (done, total, totalAll) => {
          if (!controller.signal.aborted) {
            setArchiveCountProgress({ done, total, runningTotal: totalAll });
          }
        },
      });
      if (!controller.signal.aborted) {
        setExactArchiveTotal(res);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setArchiveCountError(
        err instanceof Error ? err.message : 'Could not count all archive months.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setCountingArchives(false);
      }
    }
  }, [archives, countingArchives]);

  const timeClassCounts = useMemo(() => {
    const counts: Record<TimeClassFilter, number> = {
      all: games.length,
      rapid: 0,
      blitz: 0,
      bullet: 0,
      daily: 0,
    };
    for (const g of games) {
      if (g.timeClass === 'rapid' || g.timeClass === 'blitz' || g.timeClass === 'bullet' || g.timeClass === 'daily') {
        counts[g.timeClass] += 1;
      }
    }
    return counts;
  }, [games]);

  const filteredGames = useMemo(() => {
    if (timeFilter === 'all') return games;
    return games.filter((g) => g.timeClass === timeFilter);
  }, [games, timeFilter]);

  const visibleGames = useMemo(
    () => filteredGames.slice(0, visibleLimit),
    [filteredGames, visibleLimit]
  );

  // Index existing local reports by normalized PGN snippet / exact match to spot already-analyzed games quickly
  const analyzedByPgn = useMemo(() => {
    const map = new Map<string, GameReviewReport>();
    for (const report of analyzedGames) {
      const key = report.pgn.trim();
      if (key && !map.has(key)) {
        map.set(key, report);
      }
    }
    return map;
  }, [analyzedGames]);

  const isLoading = loadingArchives || loadingGames;
  const activeNorm = normalizeChessComUsername(activeUsername);

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-7 pb-24 md:pb-10 space-y-6">
      {/* Page Title */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#f3f0ea]">Chess.com Games</h1>
          <p className="text-xs text-[#9c968e] mt-0.5">
            Look up any public Chess.com player and run Stockfish review directly in cistr
          </p>
        </div>

        {defaultUsername.trim() ? (
          <div className="text-xs text-[#9c968e]">
            Default username:{' '}
            <button
              type="button"
              onClick={() => {
                userEditedInputRef.current = false;
                setUsernameInput(defaultUsername);
                void loadPlayer(defaultUsername, false);
              }}
              className="text-[#c8c3bb] hover:text-[#81b64c] font-medium transition-colors"
            >
              {defaultUsername.trim()}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-xs text-[#9c968e] hover:text-[#edeae4] transition-colors whitespace-nowrap"
          >
            Set default username in Settings
          </button>
        )}
      </div>

      {/* Search & Filter Panel */}
      <section
        data-tour="chesscom-search"
        className="rounded-2xl bg-[#262421] border border-white/8 p-4 sm:p-5 space-y-4"
      >
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#8d877f] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => {
                userEditedInputRef.current = true;
                setUsernameInput(e.target.value);
              }}
              placeholder="Enter Chess.com username (e.g. Hikaru, MagnusCarlsen)"
              aria-label="Chess.com username"
              className="w-full min-h-[44px] rounded-xl bg-[#1b1917] border border-white/10 pl-10 pr-3.5 py-2 text-sm text-[#edeae4] placeholder:text-[#6f6a63] focus:outline-none focus:border-[#81b64c]"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={isLoading || !usernameInput.trim()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#81b64c] hover:bg-[#91c45c] disabled:opacity-40 text-xs font-semibold text-[#181614] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              {loadingArchives ? 'Searching...' : 'Load Games'}
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading || (!usernameInput.trim() && !activeUsername)}
              title="Refresh games from Chess.com"
              aria-label="Refresh games from Chess.com"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#312e2b] hover:bg-[#3d3934] disabled:opacity-40 border border-white/10 text-[#edeae4] flex items-center justify-center transition-colors shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </form>

        {/* Controls Bar: Month + Time Control Filter + Review Depth */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-white/8">
          <div className="flex flex-wrap items-center gap-2.5">
            {archives.length > 0 && (
              <div className="flex items-center gap-2">
                <label htmlFor="chesscom-month-select" className="text-xs text-[#9c968e] whitespace-nowrap">
                  Month
                </label>
                <select
                  id="chesscom-month-select"
                  value={selectedArchive}
                  onChange={(e) => handleArchiveChange(e.target.value)}
                  disabled={isLoading}
                  className="min-h-[38px] rounded-lg bg-[#1b1917] border border-white/10 px-3 py-1.5 text-xs font-medium text-[#edeae4] focus:outline-none focus:border-[#81b64c]"
                >
                  {archives.map((url) => (
                    <option key={url} value={url}>
                      {formatArchiveMonthLabel(url)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Time Class Segmented Filter */}
            <div
              className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#1b1917] border border-white/8"
              role="group"
              aria-label="Time control filter"
            >
              {TIME_CLASS_FILTERS.map((f) => {
                const active = timeFilter === f.id;
                const count = timeClassCounts[f.id];
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setTimeFilter(f.id);
                      setVisibleLimit(INITIAL_VISIBLE_LIMIT);
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'bg-[#312e2b] text-[#f3f0ea]'
                        : 'text-[#9c968e] hover:text-[#edeae4]'
                    }`}
                  >
                    {f.label}
                    {games.length > 0 ? ` (${count})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Analysis Depth Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-[#9c968e] whitespace-nowrap">Review Depth</span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#1b1917] border border-white/8">
              {(Object.keys(DEPTH_PRESET_CONFIG) as AnalysisDepthPreset[]).map((preset) => {
                const cfg = DEPTH_PRESET_CONFIG[preset];
                const active = depthPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDepthPreset(preset)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#81b64c] text-[#181614] font-semibold'
                        : 'text-[#9c968e] hover:text-[#edeae4]'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Lifetime Games Played Summary & Expandable Breakdown */}
        {!loadingArchives && !errorMsg && activeUsername && (lifetimeStats || archives.length > 0) && (
          <div className="pt-3 border-t border-white/8 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#9c968e] tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-[#edeae4] font-medium">
                  <BarChart3 className="w-3.5 h-3.5 text-[#81b64c]" />
                  Lifetime Games Played:
                  <span className="font-semibold text-[#f3f0ea]">
                    {exactArchiveTotal
                      ? exactArchiveTotal.totalGames.toLocaleString()
                      : lifetimeStats
                        ? lifetimeStats.totalGames.toLocaleString()
                        : '—'}
                  </span>
                </span>
                {lifetimeStats && lifetimeStats.totalGames > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      <span className="text-[#81b64c]">{lifetimeStats.totalWins.toLocaleString()}W</span>
                      {' / '}
                      <span className="text-[#e06c65]">{lifetimeStats.totalLosses.toLocaleString()}L</span>
                      {' / '}
                      <span>{lifetimeStats.totalDraws.toLocaleString()}D</span>
                    </span>
                  </>
                )}
                {archives.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{archives.length} active months</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowLifetimePanel((prev) => !prev)}
                aria-expanded={showLifetimePanel}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1b1917] hover:bg-[#312e2b] border border-white/8 text-xs font-medium text-[#c8c3bb] hover:text-[#f3f0ea] transition-colors whitespace-nowrap shrink-0"
              >
                {showLifetimePanel ? 'Hide Lifetime Details' : 'Lifetime Details'}
                {showLifetimePanel ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showLifetimePanel && (
              <div className="pt-2 space-y-3">
                {lifetimeStats && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        { label: 'Rapid', stats: lifetimeStats.rapid },
                        { label: 'Blitz', stats: lifetimeStats.blitz },
                        { label: 'Bullet', stats: lifetimeStats.bullet },
                        { label: 'Daily', stats: lifetimeStats.daily },
                      ] as const
                    ).map((mode) => (
                      <div
                        key={mode.label}
                        className="rounded-xl bg-[#1b1917] border border-white/6 px-3 py-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#c8c3bb]">{mode.label}</span>
                          {mode.stats.rating !== null && (
                            <span className="font-mono tabular-nums text-[#81b64c] font-semibold">
                              {mode.stats.rating}
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-[#f3f0ea] tabular-nums">
                          {mode.stats.games.toLocaleString()} games
                        </div>
                        <div className="text-[11px] text-[#8d877f] tabular-nums">
                          {mode.stats.win.toLocaleString()}W · {mode.stats.loss.toLocaleString()}L ·{' '}
                          {mode.stats.draw.toLocaleString()}D
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {archives.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 text-xs">
                    <div className="text-[#9c968e] tabular-nums">
                      {exactArchiveTotal ? (
                        <span>
                          Exact archive scan:{' '}
                          <span className="text-[#f3f0ea] font-semibold">
                            {exactArchiveTotal.totalGames.toLocaleString()} total games
                          </span>{' '}
                          ({exactArchiveTotal.standardGames.toLocaleString()} standard chess with PGN across{' '}
                          {exactArchiveTotal.monthsCount} months)
                        </span>
                      ) : countingArchives && archiveCountProgress ? (
                        <span>
                          Scanning monthly archives ({archiveCountProgress.done}/{archiveCountProgress.total} months ·{' '}
                          {archiveCountProgress.runningTotal.toLocaleString()} games found)...
                        </span>
                      ) : (
                        <span>
                          Profile stats include rated games. Scan all {archives.length} archive months to count unrated and variant games too.
                        </span>
                      )}
                      {archiveCountError && (
                        <span className="block text-red-300 mt-1">{archiveCountError}</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCountAllArchives()}
                      className="px-3 py-1.5 rounded-lg bg-[#312e2b] hover:bg-[#3d3934] border border-white/10 text-xs font-medium text-[#edeae4] transition-colors whitespace-nowrap shrink-0"
                    >
                      {countingArchives
                        ? 'Stop Scan'
                        : exactArchiveTotal
                          ? 'Rescan Archives'
                          : 'Count All Archived Games'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Error State */}
      {errorMsg && (
        <div className="rounded-xl bg-[#2a1f1d] border border-red-400/25 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-red-300">{errorMsg}</p>
          <button
            type="button"
            onClick={handleRefresh}
            className="px-3 py-1.5 rounded-lg bg-[#312e2b] hover:bg-[#3d3934] text-xs font-medium text-[#edeae4] transition-colors whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="space-y-2.5" aria-busy="true" aria-label="Loading Chess.com games">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-xl bg-[#262421] border border-white/8 p-4 animate-pulse flex items-center justify-between gap-4"
            >
              <div className="space-y-2 flex-1">
                <div className="h-4 w-56 bg-white/10 rounded" />
                <div className="h-3 w-72 bg-white/6 rounded" />
              </div>
              <div className="h-9 w-24 bg-white/10 rounded-lg shrink-0" />
            </div>
          ))}
        </div>
      )}

      {/* Empty States */}
      {!isLoading && !errorMsg && !activeUsername && (
        <div className="rounded-xl bg-[#262421] border border-white/8 p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[#edeae4]">Enter a Chess.com username to browse games</p>
          <p className="text-xs text-[#9c968e] max-w-md mx-auto">
            Retrieve your recent standard chess games directly from Chess.com and analyze any game with local Stockfish move-by-move review.
          </p>
        </div>
      )}

      {!isLoading && !errorMsg && activeUsername && archives.length === 0 && (
        <div className="rounded-xl bg-[#262421] border border-white/8 p-8 text-center space-y-1.5">
          <p className="text-sm font-medium text-[#edeae4]">
            No public Chess.com archives found for {activeUsername}
          </p>
          <p className="text-xs text-[#9c968e]">
            This player has not completed any public games on Chess.com yet.
          </p>
        </div>
      )}

      {!isLoading && !errorMsg && activeUsername && archives.length > 0 && filteredGames.length === 0 && (
        <div className="rounded-xl bg-[#262421] border border-white/8 p-8 text-center space-y-1.5">
          <p className="text-sm font-medium text-[#edeae4]">
            No {timeFilter === 'all' ? 'standard chess' : timeFilter} games found in{' '}
            {formatArchiveMonthLabel(selectedArchive)}
          </p>
          <p className="text-xs text-[#9c968e]">
            Try choosing another month from the selector or switching the time control filter to All.
          </p>
        </div>
      )}

      {/* Games List */}
      {!isLoading && visibleGames.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between text-xs text-[#9c968e]">
            <span>
              Showing <span className="text-[#edeae4] font-medium tabular-nums">{visibleGames.length}</span> of{' '}
              <span className="tabular-nums">{filteredGames.length}</span> games for{' '}
              <span className="text-[#edeae4] font-medium">{activeUsername}</span>
            </span>
            {selectedArchive && (
              <span>{formatArchiveMonthLabel(selectedArchive)}</span>
            )}
          </div>

          <div className="space-y-2.5">
            {visibleGames.map((game) => {
              const { outcome, label: outcomeLabel, playerColor } = getPlayerOutcome(
                game,
                activeUsername
              );
              const existingReport = analyzedByPgn.get(game.pgn.trim());
              const playerAccuracy =
                playerColor === 'w' ? game.accuracies?.white : game.accuracies?.black;
              const isWhiteSearched = normalizeChessComUsername(game.white.username) === activeNorm;
              const isBlackSearched = normalizeChessComUsername(game.black.username) === activeNorm;
              const isCopied = copiedGameId === game.uuid;

              const outcomeColorClass =
                outcome === 'win'
                  ? 'text-[#81b64c]'
                  : outcome === 'loss'
                    ? 'text-[#e06c65]'
                    : 'text-[#c8c3bb]';

              return (
                <div
                  key={game.uuid}
                  className="rounded-xl bg-[#262421] border border-white/8 hover:border-white/15 transition-colors p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex-1 min-w-0 space-y-1.5">
                    {/* Players Row */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span
                        className={`truncate max-w-[180px] sm:max-w-[220px] ${
                          isWhiteSearched ? 'font-semibold text-[#f3f0ea]' : 'font-medium text-[#d5d0c8]'
                        }`}
                      >
                        {game.white.username}
                      </span>
                      {game.white.rating > 0 && (
                        <span className="text-xs font-mono tabular-nums text-[#8d877f]">
                          ({game.white.rating})
                        </span>
                      )}
                      <span className="text-xs text-[#8d877f]">vs</span>
                      <span
                        className={`truncate max-w-[180px] sm:max-w-[220px] ${
                          isBlackSearched ? 'font-semibold text-[#f3f0ea]' : 'font-medium text-[#d5d0c8]'
                        }`}
                      >
                        {game.black.username}
                      </span>
                      {game.black.rating > 0 && (
                        <span className="text-xs font-mono tabular-nums text-[#8d877f]">
                          ({game.black.rating})
                        </span>
                      )}
                    </div>

                    {/* Unboxed Metadata Row (Zero-Pill Rule) */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9c968e] tabular-nums">
                      <span className={`font-semibold ${outcomeColorClass}`}>
                        {outcomeLabel} ({playerColor === 'w' ? 'White' : 'Black'})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">
                        {game.timeClass === 'unknown' ? 'Standard' : game.timeClass}{' '}
                        {formatTimeControlLabel(game.timeControl)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{game.rated ? 'Rated' : 'Casual'}</span>
                      {game.openingName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#c8c3bb] truncate max-w-[260px]">
                            {game.openingName}
                          </span>
                        </>
                      )}
                      {typeof playerAccuracy === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Chess.com Acc {playerAccuracy.toFixed(1)}%</span>
                        </>
                      )}
                      {game.endTime > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatChessComGameDate(game.endTime)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {existingReport && (
                      <button
                        type="button"
                        onClick={() => onOpenExistingReport(existingReport)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#312e2b] hover:bg-[#3d3934] border border-white/10 text-xs font-medium text-[#edeae4] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        title="Open previously analyzed review"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-[#81b64c]" />
                        Open Review
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onAnalyzeGame(game.pgn, depthPreset, playerColor === 'b')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Analyze
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyPgn(game)}
                      title={isCopied ? 'PGN copied' : 'Copy game PGN'}
                      aria-label={isCopied ? 'PGN copied' : 'Copy game PGN'}
                      className="min-h-[38px] min-w-[38px] rounded-lg bg-[#312e2b] hover:bg-[#3d3934] border border-white/8 text-[#b5b0a8] hover:text-white flex items-center justify-center transition-colors shrink-0"
                    >
                      {isCopied ? (
                        <Check className="w-4 h-4 text-[#81b64c]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>

                    {game.url && (
                      <a
                        href={game.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="View on Chess.com"
                        aria-label="View game on Chess.com"
                        className="min-h-[38px] min-w-[38px] rounded-lg bg-[#312e2b] hover:bg-[#3d3934] border border-white/8 text-[#b5b0a8] hover:text-white flex items-center justify-center transition-colors shrink-0"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {filteredGames.length > visibleLimit && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + VISIBLE_STEP)}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#262421] hover:bg-[#312e2b] border border-white/10 text-xs font-medium text-[#edeae4] transition-colors whitespace-nowrap"
              >
                Show {Math.min(VISIBLE_STEP, filteredGames.length - visibleLimit)} more games (
                {filteredGames.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
});
