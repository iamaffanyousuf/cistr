import LZString from 'lz-string';
import {
  ActiveWorkspaceSession,
  GameReviewReport,
  UserSettings,
} from '../types/chess';

const DB_NAME = 'knightscope_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv_store';

const KEY_SETTINGS = 'settings_v1';
const KEY_RECENT = 'recent_games_v1';
const KEY_SAVED = 'saved_games_v1';
const KEY_ACTIVE_SESSION = 'active_session_v1';

const MAX_RECENT_ANALYSES = 5;

export function getBalancedThreadDefault(): number {
  if (typeof navigator === 'undefined') return 1;
  const cores = navigator.hardwareConcurrency || 4;
  return Math.max(1, Math.min(2, Math.floor(cores / 2)));
}

export const DEFAULT_SETTINGS: UserSettings = {
  username: '',
  boardTheme: 'walnut',
  pieceTheme: 'classic',
  showThreats: false,
  showEvalBar: true,
  showMoveFeedbackIcons: true,
  threads: getBalancedThreadDefault(),
  hashMb: 64,
  animationSpeed: 'normal',
  drawArrows: true,
  fingerSlideDrawsArrows: false,
  soundEnabled: true,
  soundTheme: 'melodic',
  depthPreset: 'balanced',
  enginePlayStrength: 12,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(`ks_${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
}

async function idbSet<T>(key: string, value: T, preSerializedJson?: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage
  }
  try {
    localStorage.setItem(`ks_${key}`, preSerializedJson ?? JSON.stringify(value));
  } catch {
    // Ignore quota errors in fallback mirror
  }
}

export async function loadSettings(): Promise<UserSettings> {
  const stored = await idbGet<Partial<UserSettings>>(KEY_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...(stored || {}),
  };
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  await idbSet(KEY_SETTINGS, settings);
}

export async function loadRecentGames(): Promise<GameReviewReport[]> {
  const list = await idbGet<GameReviewReport[]>(KEY_RECENT);
  return Array.isArray(list) ? list : [];
}

export async function loadSavedGames(): Promise<GameReviewReport[]> {
  const list = await idbGet<GameReviewReport[]>(KEY_SAVED);
  return Array.isArray(list) ? list : [];
}

export async function recordRecentAnalysis(report: GameReviewReport): Promise<GameReviewReport[]> {
  const existing = await loadRecentGames();
  const filtered = existing.filter((g) => g.id !== report.id);
  const next = [report, ...filtered].slice(0, MAX_RECENT_ANALYSES);
  await idbSet(KEY_RECENT, next);
  return next;
}

export async function toggleSaveAnalysis(report: GameReviewReport): Promise<{
  savedGames: GameReviewReport[];
  recentGames: GameReviewReport[];
  isSaved: boolean;
}> {
  const saved = await loadSavedGames();
  const recent = await loadRecentGames();
  const existsIdx = saved.findIndex((g) => g.id === report.id);

  let nextSaved: GameReviewReport[];
  let isSaved: boolean;

  if (existsIdx >= 0) {
    nextSaved = saved.filter((g) => g.id !== report.id);
    isSaved = false;
  } else {
    const updatedReport: GameReviewReport = {
      ...report,
      saved: true,
      updatedAt: Date.now(),
    };
    nextSaved = [updatedReport, ...saved];
    isSaved = true;
  }

  const nextRecent = recent.map((g) => (g.id === report.id ? { ...g, saved: isSaved } : g));

  await idbSet(KEY_SAVED, nextSaved);
  await idbSet(KEY_RECENT, nextRecent);

  return { savedGames: nextSaved, recentGames: nextRecent, isSaved };
}

export async function deleteGameAnalysis(id: string): Promise<{
  savedGames: GameReviewReport[];
  recentGames: GameReviewReport[];
}> {
  const saved = (await loadSavedGames()).filter((g) => g.id !== id);
  const recent = (await loadRecentGames()).filter((g) => g.id !== id);
  await idbSet(KEY_SAVED, saved);
  await idbSet(KEY_RECENT, recent);
  return { savedGames: saved, recentGames: recent };
}

export interface BackupPayload {
  version: 1;
  exportedAt: number;
  settings: UserSettings;
  recentGames: GameReviewReport[];
  savedGames: GameReviewReport[];
}

export async function buildBackupPayload(): Promise<BackupPayload> {
  const [settings, recentGames, savedGames] = await Promise.all([
    loadSettings(),
    loadRecentGames(),
    loadSavedGames(),
  ]);
  return {
    version: 1,
    exportedAt: Date.now(),
    settings,
    recentGames,
    savedGames,
  };
}

export async function exportBackupCode(): Promise<string> {
  const payload = await buildBackupPayload();
  const json = JSON.stringify(payload);
  const compressed = LZString.compressToEncodedURIComponent(json);
  return `KS1:${compressed}`;
}

export async function restoreFromBackupPayload(rawPayload: unknown): Promise<{
  settings: UserSettings;
  recentGames: GameReviewReport[];
  savedGames: GameReviewReport[];
}> {
  if (!rawPayload || typeof rawPayload !== 'object') {
    throw new Error('Invalid backup format.');
  }
  const data = rawPayload as Partial<BackupPayload>;
  if (data.version !== 1) {
    throw new Error('Unsupported backup version.');
  }

  const mergedSettings: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...(data.settings || {}),
  };

  const currentRecent = await loadRecentGames();
  const currentSaved = await loadSavedGames();

  const mergeLists = (incoming: GameReviewReport[] = [], existing: GameReviewReport[], limit?: number) => {
    const map = new Map<string, GameReviewReport>();
    for (const item of [...incoming, ...existing]) {
      if (item && item.id) {
        const prev = map.get(item.id);
        if (!prev || (item.updatedAt || 0) > (prev.updatedAt || 0)) {
          map.set(item.id, item);
        }
      }
    }
    const sorted = Array.from(map.values()).sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
    return limit ? sorted.slice(0, limit) : sorted;
  };

  const nextRecent = mergeLists(Array.isArray(data.recentGames) ? data.recentGames : [], currentRecent, MAX_RECENT_ANALYSES);
  const nextSaved = mergeLists(Array.isArray(data.savedGames) ? data.savedGames : [], currentSaved);

  await Promise.all([
    idbSet(KEY_SETTINGS, mergedSettings),
    idbSet(KEY_RECENT, nextRecent),
    idbSet(KEY_SAVED, nextSaved),
  ]);

  return {
    settings: mergedSettings,
    recentGames: nextRecent,
    savedGames: nextSaved,
  };
}

export async function restoreFromBackupCode(code: string): Promise<{
  settings: UserSettings;
  recentGames: GameReviewReport[];
  savedGames: GameReviewReport[];
}> {
  const trimmed = code.trim();
  if (!trimmed.startsWith('KS1:')) {
    throw new Error('Backup code must begin with "KS1:".');
  }
  const encoded = trimmed.slice(4);
  const json = LZString.decompressFromEncodedURIComponent(encoded);
  if (!json) {
    throw new Error('Could not decode backup code. Check that the entire code was pasted.');
  }
  const parsed = JSON.parse(json);
  return restoreFromBackupPayload(parsed);
}

function isValidActiveSession(raw: unknown): raw is ActiveWorkspaceSession {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<ActiveWorkspaceSession>;
  return s.version === 1 && typeof s.currentPly === 'number';
}

export function loadActiveSessionSync(): ActiveWorkspaceSession | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`ks_${KEY_ACTIVE_SESSION}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidActiveSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function loadActiveSession(): Promise<ActiveWorkspaceSession | null> {
  const syncSession = loadActiveSessionSync();
  const idbSession = await idbGet<ActiveWorkspaceSession>(KEY_ACTIVE_SESSION);
  if (syncSession && idbSession && isValidActiveSession(idbSession)) {
    return (idbSession.updatedAt || 0) > (syncSession.updatedAt || 0)
      ? idbSession
      : syncSession;
  }
  if (syncSession) return syncSession;
  return isValidActiveSession(idbSession) ? idbSession : null;
}

export function saveActiveSession(session: ActiveWorkspaceSession): void {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(session);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`ks_${KEY_ACTIVE_SESSION}`, serialized);
    }
  } catch {
    // Ignore quota errors; IndexedDB write below still persists
  }
  void idbSet(KEY_ACTIVE_SESSION, session, serialized);
}
