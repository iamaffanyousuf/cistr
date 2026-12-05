export type ChessComTimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'unknown';

export interface ChessComPlayerSide {
  username: string;
  rating: number;
  result: string;
}

export interface ChessComGame {
  uuid: string;
  url: string;
  pgn: string;
  endTime: number;
  timeControl: string;
  timeClass: ChessComTimeClass;
  rated: boolean;
  rules: string;
  white: ChessComPlayerSide;
  black: ChessComPlayerSide;
  openingName: string;
  accuracies?: {
    white?: number;
    black?: number;
  };
}

export interface ChessComModeStats {
  games: number;
  win: number;
  loss: number;
  draw: number;
  rating: number | null;
}

export interface ChessComLifetimeStats {
  totalGames: number;
  totalWins: number;
  totalLosses: number;
  totalDraws: number;
  rapid: ChessComModeStats;
  blitz: ChessComModeStats;
  bullet: ChessComModeStats;
  daily: ChessComModeStats;
  chess960: ChessComModeStats;
}

export interface ArchiveTotalCountResult {
  totalGames: number;
  standardGames: number;
  monthsCount: number;
}

interface RawChessComSide {
  username?: string;
  rating?: number;
  result?: string;
}

interface RawChessComGame {
  uuid?: string;
  url?: string;
  pgn?: string;
  end_time?: number;
  time_control?: string;
  time_class?: string;
  rated?: boolean;
  rules?: string;
  white?: RawChessComSide;
  black?: RawChessComSide;
  accuracies?: {
    white?: number;
    black?: number;
  };
}

const ARCHIVES_CACHE_MAX = 25;
const GAMES_CACHE_MAX = 25;
const STATS_CACHE_MAX = 25;
const ARCHIVE_COUNT_CACHE_MAX = 300;

const archivesCache = new Map<string, string[]>();
const monthlyGamesCache = new Map<string, ChessComGame[]>();
const statsCache = new Map<string, ChessComLifetimeStats>();
const archiveCountCache = new Map<string, { total: number; standard: number }>();

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V, max: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= max) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, value);
}

export function normalizeChessComUsername(username: string): string {
  return username.trim().toLowerCase();
}

function extractPgnHeader(pgn: string, header: string): string {
  const regex = new RegExp(`^\\[${header}\\s+"([^"]*)"\\]`, 'mi');
  const match = pgn.match(regex);
  return match?.[1]?.trim() || '';
}

export function extractOpeningFromPgn(pgn: string): string {
  const openingHeader = extractPgnHeader(pgn, 'Opening');
  if (openingHeader && openingHeader !== '?') {
    return openingHeader;
  }

  const ecoUrl = extractPgnHeader(pgn, 'ECOUrl');
  if (ecoUrl) {
    const parts = ecoUrl.split('/openings/');
    const slug = parts[1] || '';
    if (slug) {
      const cleaned = decodeURIComponent(slug)
        .replace(/[-_]+/g, ' ')
        .replace(/\b\d+\.{1,3}\b.*$/g, '')
        .trim();
      if (cleaned) return cleaned;
    }
  }

  const eco = extractPgnHeader(pgn, 'ECO');
  return eco && eco !== '?' ? `ECO ${eco}` : '';
}

function normalizeTimeClass(raw?: string): ChessComTimeClass {
  if (raw === 'bullet' || raw === 'blitz' || raw === 'rapid' || raw === 'daily') {
    return raw;
  }
  return 'unknown';
}

export function formatArchiveMonthLabel(archiveUrl: string): string {
  const match = archiveUrl.match(/\/(\d{4})\/(\d{2})\/?$/);
  if (!match) return archiveUrl;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return `${match[1]}-${match[2]}`;
  }
  try {
    const d = new Date(Date.UTC(year, month - 1, 1));
    return d.toLocaleDateString(undefined, {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return `${match[1]}-${match[2]}`;
  }
}

export function formatTimeControlLabel(timeControl: string): string {
  if (!timeControl) return 'Unknown';
  if (timeControl.includes('/')) {
    const parts = timeControl.split('/');
    const sec = parseInt(parts[1] || '0', 10);
    if (Number.isFinite(sec) && sec > 0) {
      const days = Math.round(sec / 86400);
      return days === 1 ? '1 day' : `${days} days`;
    }
    return 'Daily';
  }

  const [baseStr, incStr] = timeControl.split('+');
  const baseSec = parseInt(baseStr || '0', 10);
  const incSec = parseInt(incStr || '0', 10);

  if (!Number.isFinite(baseSec) || baseSec <= 0) return timeControl;

  const baseMin = baseSec >= 60 && baseSec % 60 === 0 ? `${baseSec / 60}` : baseSec >= 60 ? `${(baseSec / 60).toFixed(1)}` : `${baseSec}s`;

  if (Number.isFinite(incSec) && incSec > 0) {
    return `${baseMin} | ${incSec}`;
  }
  return baseSec >= 60 ? `${baseMin} min` : `${baseSec} sec`;
}

export function formatChessComGameDate(endTimeSec: number): string {
  if (!endTimeSec) return '';
  try {
    return new Date(endTimeSec * 1000).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

const LOSS_RESULTS = new Set([
  'checkmated',
  'timeout',
  'resigned',
  'abandoned',
  'lose',
  'kingofthehill',
  'threecheck',
  'bughousepartnerlose',
]);

const DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);

export function getPlayerOutcome(
  game: ChessComGame,
  searchedUsername: string
): { outcome: 'win' | 'loss' | 'draw'; label: string; playerColor: 'w' | 'b' } {
  const norm = normalizeChessComUsername(searchedUsername);
  const isBlack = normalizeChessComUsername(game.black.username) === norm;
  const playerColor: 'w' | 'b' = isBlack ? 'b' : 'w';
  const myResult = (isBlack ? game.black.result : game.white.result).toLowerCase();
  const oppResult = (isBlack ? game.white.result : game.black.result).toLowerCase();

  if (myResult === 'win') {
    return { outcome: 'win', label: 'Win', playerColor };
  }
  if (DRAW_RESULTS.has(myResult) || DRAW_RESULTS.has(oppResult)) {
    return { outcome: 'draw', label: 'Draw', playerColor };
  }
  if (LOSS_RESULTS.has(myResult) || oppResult === 'win') {
    return { outcome: 'loss', label: 'Loss', playerColor };
  }
  return { outcome: 'draw', label: 'Draw', playerColor };
}

async function fetchChessComJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  if (res.status === 404) {
    throw new Error('Chess.com player not found. Check the username spelling and try again.');
  }
  if (res.status === 429) {
    throw new Error('Chess.com rate limit reached. Please wait a few seconds and retry.');
  }
  if (!res.ok) {
    throw new Error(`Chess.com API error (${res.status}). Please try again.`);
  }
  return (await res.json()) as T;
}

export async function fetchChessComArchives(
  username: string,
  options?: { signal?: AbortSignal; forceRefresh?: boolean }
): Promise<string[]> {
  const normalized = normalizeChessComUsername(username);
  if (!normalized) {
    throw new Error('Please enter a Chess.com username.');
  }

  if (!options?.forceRefresh) {
    const cached = archivesCache.get(normalized);
    if (cached) return cached;
  }

  const url = `https://api.chess.com/pub/player/${encodeURIComponent(normalized)}/games/archives`;
  const data = await fetchChessComJson<{ archives?: string[] }>(url, options?.signal);
  const archives = Array.isArray(data.archives) ? [...data.archives].reverse() : [];
  setBoundedCache(archivesCache, normalized, archives, ARCHIVES_CACHE_MAX);
  return archives;
}

export async function fetchChessComArchiveGames(
  archiveUrl: string,
  options?: { signal?: AbortSignal; forceRefresh?: boolean }
): Promise<ChessComGame[]> {
  if (!archiveUrl) return [];

  if (!options?.forceRefresh) {
    const cached = monthlyGamesCache.get(archiveUrl);
    if (cached) return cached;
  }

  const data = await fetchChessComJson<{ games?: RawChessComGame[] }>(archiveUrl, options?.signal);
  const rawGames = Array.isArray(data.games) ? data.games : [];

  const parsed: ChessComGame[] = [];
  for (let i = 0; i < rawGames.length; i++) {
    const g = rawGames[i];
    if (g.rules && g.rules !== 'chess') continue;
    if (typeof g.pgn !== 'string' || !g.pgn.trim()) continue;

    parsed.push({
      uuid: g.uuid || g.url || `${archiveUrl}_${i}`,
      url: g.url || '',
      pgn: g.pgn,
      endTime: typeof g.end_time === 'number' ? g.end_time : 0,
      timeControl: g.time_control || '',
      timeClass: normalizeTimeClass(g.time_class),
      rated: Boolean(g.rated),
      rules: g.rules || 'chess',
      white: {
        username: g.white?.username || 'White',
        rating: typeof g.white?.rating === 'number' ? g.white.rating : 0,
        result: g.white?.result || '',
      },
      black: {
        username: g.black?.username || 'Black',
        rating: typeof g.black?.rating === 'number' ? g.black.rating : 0,
        result: g.black?.result || '',
      },
      openingName: extractOpeningFromPgn(g.pgn),
      accuracies: g.accuracies
        ? {
            white: typeof g.accuracies.white === 'number' ? g.accuracies.white : undefined,
            black: typeof g.accuracies.black === 'number' ? g.accuracies.black : undefined,
          }
        : undefined,
    });
  }

  parsed.sort((a, b) => b.endTime - a.endTime);
  setBoundedCache(monthlyGamesCache, archiveUrl, parsed, GAMES_CACHE_MAX);
  setBoundedCache(
    archiveCountCache,
    archiveUrl,
    { total: rawGames.length, standard: parsed.length },
    ARCHIVE_COUNT_CACHE_MAX
  );
  return parsed;
}

interface RawChessComModeStats {
  last?: { rating?: number };
  record?: { win?: number; loss?: number; draw?: number };
}

interface RawChessComPlayerStats {
  chess_rapid?: RawChessComModeStats;
  chess_blitz?: RawChessComModeStats;
  chess_bullet?: RawChessComModeStats;
  chess_daily?: RawChessComModeStats;
  chess960_daily?: RawChessComModeStats;
}

function parseModeStats(raw?: RawChessComModeStats): ChessComModeStats {
  const win = typeof raw?.record?.win === 'number' ? Math.max(0, raw.record.win) : 0;
  const loss = typeof raw?.record?.loss === 'number' ? Math.max(0, raw.record.loss) : 0;
  const draw = typeof raw?.record?.draw === 'number' ? Math.max(0, raw.record.draw) : 0;
  const rating = typeof raw?.last?.rating === 'number' ? raw.last.rating : null;
  return {
    games: win + loss + draw,
    win,
    loss,
    draw,
    rating,
  };
}

export async function fetchChessComPlayerStats(
  username: string,
  options?: { signal?: AbortSignal; forceRefresh?: boolean }
): Promise<ChessComLifetimeStats> {
  const normalized = normalizeChessComUsername(username);
  if (!normalized) {
    throw new Error('Please enter a Chess.com username.');
  }

  if (!options?.forceRefresh) {
    const cached = statsCache.get(normalized);
    if (cached) return cached;
  }

  const url = `https://api.chess.com/pub/player/${encodeURIComponent(normalized)}/stats`;
  const data = await fetchChessComJson<RawChessComPlayerStats>(url, options?.signal);

  const rapid = parseModeStats(data.chess_rapid);
  const blitz = parseModeStats(data.chess_blitz);
  const bullet = parseModeStats(data.chess_bullet);
  const daily = parseModeStats(data.chess_daily);
  const chess960 = parseModeStats(data.chess960_daily);

  const modes = [rapid, blitz, bullet, daily, chess960];
  const stats: ChessComLifetimeStats = {
    totalGames: modes.reduce((acc, m) => acc + m.games, 0),
    totalWins: modes.reduce((acc, m) => acc + m.win, 0),
    totalLosses: modes.reduce((acc, m) => acc + m.loss, 0),
    totalDraws: modes.reduce((acc, m) => acc + m.draw, 0),
    rapid,
    blitz,
    bullet,
    daily,
    chess960,
  };

  setBoundedCache(statsCache, normalized, stats, STATS_CACHE_MAX);
  return stats;
}

export async function countAllChessComArchiveGames(
  archiveUrls: string[],
  options?: {
    signal?: AbortSignal;
    forceRefresh?: boolean;
    onProgress?: (doneMonths: number, totalMonths: number, totalAll: number, totalStandard: number) => void;
  }
): Promise<ArchiveTotalCountResult> {
  const totalMonths = archiveUrls.length;
  if (totalMonths === 0) {
    return { totalGames: 0, standardGames: 0, monthsCount: 0 };
  }

  let totalGames = 0;
  let standardGames = 0;
  let doneMonths = 0;
  const BATCH_SIZE = 3;

  for (let i = 0; i < totalMonths; i += BATCH_SIZE) {
    if (options?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const batch = archiveUrls.slice(i, i + BATCH_SIZE);
    let fetchedAnyFromNetwork = false;

    const results = await Promise.all(
      batch.map(async (url) => {
        if (!options?.forceRefresh) {
          const cachedCount = archiveCountCache.get(url);
          if (cachedCount) return cachedCount;
        }
        fetchedAnyFromNetwork = true;
        const data = await fetchChessComJson<{ games?: RawChessComGame[] }>(url, options?.signal);
        const rawGames = Array.isArray(data.games) ? data.games : [];
        let standard = 0;
        for (let j = 0; j < rawGames.length; j++) {
          const g = rawGames[j];
          if ((!g.rules || g.rules === 'chess') && typeof g.pgn === 'string' && g.pgn.trim()) {
            standard++;
          }
        }
        const entry = { total: rawGames.length, standard };
        setBoundedCache(archiveCountCache, url, entry, ARCHIVE_COUNT_CACHE_MAX);
        return entry;
      })
    );

    for (const r of results) {
      totalGames += r.total;
      standardGames += r.standard;
      doneMonths++;
    }

    options?.onProgress?.(doneMonths, totalMonths, totalGames, standardGames);

    if (fetchedAnyFromNetwork && i + BATCH_SIZE < totalMonths) {
      await new Promise((resolve) => setTimeout(resolve, 90));
    }
  }

  return {
    totalGames,
    standardGames,
    monthsCount: totalMonths,
  };
}

