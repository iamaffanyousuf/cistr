import { Chess } from 'chess.js';
import { EngineLine, UserSettings } from '../types/chess';

interface ParsedInfo {
  depth: number;
  multipv: number;
  scoreCp: number | null;
  scoreMate: number | null;
  isBound: boolean;
  nodes: number;
  nps: number;
  pv: string[];
}

function parseInfoLine(line: string): ParsedInfo | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;

  const tokens = line.split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let scoreCp: number | null = null;
  let scoreMate: number | null = null;
  let isBound = false;
  let nodes = 0;
  let nps = 0;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'depth' && tokens[i + 1]) {
      depth = parseInt(tokens[i + 1], 10) || 0;
      i++;
    } else if (t === 'multipv' && tokens[i + 1]) {
      multipv = parseInt(tokens[i + 1], 10) || 1;
      i++;
    } else if (t === 'score') {
      if (tokens[i + 1] === 'cp' && tokens[i + 2]) {
        scoreCp = parseInt(tokens[i + 2], 10);
        scoreMate = null;
        i += 2;
      } else if (tokens[i + 1] === 'mate' && tokens[i + 2]) {
        scoreMate = parseInt(tokens[i + 2], 10);
        scoreCp = null;
        i += 2;
      }
    } else if (t === 'upperbound' || t === 'lowerbound') {
      isBound = true;
    } else if (t === 'nodes' && tokens[i + 1]) {
      nodes = parseInt(tokens[i + 1], 10) || 0;
      i++;
    } else if (t === 'nps' && tokens[i + 1]) {
      nps = parseInt(tokens[i + 1], 10) || 0;
      i++;
    } else if (t === 'pv') {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (pv.length === 0) return null;
  return { depth, multipv, scoreCp, scoreMate, isBound, nodes, nps, pv };
}

export function pvUciToSan(fen: string, pvUci: string[], maxMoves = 8): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    for (let i = 0; i < Math.min(pvUci.length, maxMoves); i++) {
      const uci = pvUci[i];
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      result.push(move.san);
    }
  } catch {
    // Ignore partial invalid PV moves
  }
  return result;
}

class StockfishEngineService {
  private worker: Worker | null = null;
  private isReady = false;
  private readyPromise: Promise<void> | null = null;
  private messageListeners = new Set<(line: string) => void>();
  private currentThreads = 1;
  private currentHash = 64;
  private currentMultiPv = 1;
  private currentSkill = 20;
  private isMultiThreaded = false;

  // Strict serialization token, mutex & search tracking to eliminate stale bestmove race conditions
  private searchToken = 0;
  private searching = false;
  private stopSent = false;
  private bestmoveWaiters: Array<() => void> = [];
  private idleWaiters: Array<() => void> = [];
  private activeCancel: (() => void) | null = null;
  private transitionQueue: Promise<void> = Promise.resolve();

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.transitionQueue.then(fn, fn);
    this.transitionQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  public async init(settings?: Pick<UserSettings, 'threads' | 'hashMb'>): Promise<void> {
    if (this.worker && this.isReady) {
      if (settings) {
        this.applyOptions(settings.threads, settings.hashMb);
      }
      return;
    }

    if (this.readyPromise) {
      await this.readyPromise;
      if (settings) {
        this.applyOptions(settings.threads, settings.hashMb);
      }
      return;
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let initTimer: number | null = null;
      const clearInitTimer = () => {
        if (initTimer !== null && typeof window !== 'undefined') {
          window.clearTimeout(initTimer);
          initTimer = null;
        }
      };

      const failInit = (message: string) => {
        clearInitTimer();
        this.isReady = false;
        this.readyPromise = null;
        this.searching = false;
        this.stopSent = false;
        if (this.worker) {
          this.worker.terminate();
          this.worker = null;
        }
        const bmWaiters = this.bestmoveWaiters.splice(0, this.bestmoveWaiters.length);
        bmWaiters.forEach((w) => w());
        const idWaiters = this.idleWaiters.splice(0, this.idleWaiters.length);
        idWaiters.forEach((w) => w());
        reject(new Error(message));
      };

      try {
        const canMultiThread =
          typeof window !== 'undefined' &&
          Boolean((window as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated) &&
          typeof SharedArrayBuffer !== 'undefined';

        this.isMultiThreaded = canMultiThread;
        const scriptUrl = canMultiThread
          ? '/engine/stockfish-19-lite.js'
          : '/engine/stockfish-19-lite-single.js';

        const worker = new Worker(scriptUrl);
        this.worker = worker;

        if (typeof window !== 'undefined') {
          initTimer = window.setTimeout(() => {
            if (!this.isReady) {
              failInit('Stockfish engine timed out while initializing.');
            }
          }, 15000);
        }

        const onMessage = (e: MessageEvent) => {
          const line = typeof e.data === 'string' ? e.data : String(e.data || '');

          if (line.startsWith('bestmove ')) {
            this.searching = false;
            this.stopSent = false;
            const bmWaiters = this.bestmoveWaiters.splice(0, this.bestmoveWaiters.length);
            bmWaiters.forEach((w) => w());
          }

          this.messageListeners.forEach((cb) => cb(line));

          if (line === 'uciok' || line.includes('uciok')) {
            this.send('isready');
          } else if (line === 'readyok' || line.includes('readyok')) {
            if (!this.isReady) {
              clearInitTimer();
              this.isReady = true;
              if (settings) {
                this.applyOptions(settings.threads, settings.hashMb);
              }
              resolve();
            }
            const waiters = this.idleWaiters.splice(0, this.idleWaiters.length);
            waiters.forEach((w) => w());
          }
        };

        const handlePostInitCrash = () => {
          this.isReady = false;
          this.readyPromise = null;
          this.searching = false;
          this.stopSent = false;
          if (this.worker) {
            this.worker.terminate();
            this.worker = null;
          }
          if (this.activeCancel) {
            this.activeCancel();
            this.activeCancel = null;
          }
          const bmWaiters = this.bestmoveWaiters.splice(0, this.bestmoveWaiters.length);
          bmWaiters.forEach((w) => w());
          const waiters = this.idleWaiters.splice(0, this.idleWaiters.length);
          waiters.forEach((w) => w());
        };

        worker.onmessage = onMessage;
        worker.onerror = (err) => {
          err.preventDefault?.();
          if (!this.isReady) {
            if (this.isMultiThreaded) {
              this.isMultiThreaded = false;
              worker.terminate();
              this.worker = new Worker('/engine/stockfish-19-lite-single.js');
              this.worker.onmessage = onMessage;
              this.worker.onerror = (e2) => {
                e2.preventDefault?.();
                if (!this.isReady) {
                  const msg =
                    e2 instanceof ErrorEvent && e2.message
                      ? e2.message
                      : 'Stockfish engine failed to load.';
                  failInit(msg);
                } else {
                  handlePostInitCrash();
                }
              };
              this.send('uci');
              return;
            }
            const msg =
              err instanceof ErrorEvent && err.message
                ? err.message
                : 'Stockfish engine failed to load.';
            failInit(msg);
          } else {
            handlePostInitCrash();
          }
        };

        this.send('uci');
      } catch (err) {
        failInit(err instanceof Error ? err.message : 'Stockfish worker failed to start.');
      }
    });

    return this.readyPromise;
  }

  private send(cmd: string): void {
    if (this.worker) {
      this.worker.postMessage(cmd);
    }
  }

  private async ensureIdle(
    myToken: number,
    settings?: Pick<UserSettings, 'threads' | 'hashMb'>
  ): Promise<boolean> {
    if (myToken !== this.searchToken) {
      return false;
    }

    await this.init(settings);
    if (myToken !== this.searchToken) {
      return false;
    }

    if (this.activeCancel) {
      this.activeCancel();
      this.activeCancel = null;
    }

    // 1. Wait for any in-flight search's bestmove BEFORE attaching a new listener or sending position/go
    if (this.searching) {
      if (!this.stopSent) {
        this.stopSent = true;
        this.send('stop');
      }
      await new Promise<void>((resolve) => {
        if (!this.searching) {
          resolve();
          return;
        }
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          window.clearTimeout(timeout);
          resolve();
        };
        const timeout = window.setTimeout(() => {
          this.searching = false;
          this.stopSent = false;
          finish();
        }, 1200);
        this.bestmoveWaiters.push(finish);
      });
    }

    if (myToken !== this.searchToken) {
      return false;
    }

    // 2. Yield 5ms so stockfish.js's onDoneSearching -> setTimeout(l, 1) finishes unwinding cleanly
    await new Promise<void>((resolve) => window.setTimeout(resolve, 5));

    if (myToken !== this.searchToken) {
      return false;
    }

    // 3. Final UCI isready/readyok barrier on a completely idle worker
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timeout);
        resolve();
      };
      const timeout = window.setTimeout(finish, 400);
      this.idleWaiters.push(finish);
      this.send('isready');
    });

    return myToken === this.searchToken;
  }

  public applyOptions(threads: number, hashMb: number): void {
    if (!this.worker || !this.isReady) return;

    // Clamp WASM transposition table safely to prevent 32-bit WebAssembly memory OOM in browsers/Android WebView
    const clampedHash = Math.max(16, Math.min(hashMb, 128));
    if (clampedHash !== this.currentHash) {
      this.currentHash = clampedHash;
      this.send(`setoption name Hash value ${clampedHash}`);
    }

    if (this.isMultiThreaded) {
      const maxHardware = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
      const clampedThreads = Math.max(1, Math.min(threads, maxHardware));
      if (clampedThreads !== this.currentThreads) {
        this.currentThreads = clampedThreads;
        this.send(`setoption name Threads value ${clampedThreads}`);
      }
    }
  }

  public stop(): void {
    this.searchToken++;
    if (this.activeCancel) {
      this.activeCancel();
      this.activeCancel = null;
    }
    if (this.searching && !this.stopSent) {
      this.stopSent = true;
      this.send('stop');
    }
  }

  public async evaluatePositionOnce(
    fen: string,
    depth: number,
    multiPv = 1,
    settings?: Pick<UserSettings, 'threads' | 'hashMb'>,
    onProgress?: (lines: EngineLine[]) => void
  ): Promise<{ bestMoveUci: string; lines: EngineLine[] }> {
    const myToken = ++this.searchToken;

    const searchPromise = await this.runSerialized(async () => {
      const canProceed = await this.ensureIdle(myToken, settings);
      if (!canProceed) {
        return null;
      }

      return new Promise<{ bestMoveUci: string; lines: EngineLine[] }>((resolve) => {
        const turnMultiplier = fen.split(' ')[1] === 'b' ? -1 : 1;
        const linesMap = new Map<
          number,
          {
            multipv: number;
            depth: number;
            scoreCp: number | null;
            scoreMate: number | null;
            pv: string[];
            nodes: number;
            nps: number;
          }
        >();
        let settled = false;

        const buildLines = (withSan: boolean): EngineLine[] =>
          Array.from(linesMap.values())
            .sort((a, b) => a.multipv - b.multipv)
            .map((entry) => ({
              ...entry,
              pvSan: withSan ? pvUciToSan(fen, entry.pv, 8) : [],
            }));

        const cleanup = () => {
          this.messageListeners.delete(listener);
          if (this.activeCancel === cancel) {
            this.activeCancel = null;
          }
        };

        const cancel = () => {
          if (settled) return;
          settled = true;
          cleanup();
          const sorted = buildLines(Boolean(onProgress));
          resolve({
            bestMoveUci: sorted[0]?.pv[0] || '',
            lines: sorted,
          });
        };

        this.activeCancel = cancel;

        const listener = (rawLine: string) => {
          if (settled || myToken !== this.searchToken) return;
          const parsed = parseInfoLine(rawLine);
          if (parsed && parsed.multipv <= multiPv) {
            if (parsed.isBound && linesMap.has(parsed.multipv)) {
              return;
            }
            const whiteCp = parsed.scoreCp !== null ? parsed.scoreCp * turnMultiplier : null;
            const whiteMate = parsed.scoreMate !== null ? parsed.scoreMate * turnMultiplier : null;

            linesMap.set(parsed.multipv, {
              multipv: parsed.multipv,
              depth: parsed.depth,
              scoreCp: whiteCp,
              scoreMate: whiteMate,
              pv: parsed.pv,
              nodes: parsed.nodes,
              nps: parsed.nps,
            });
            if (onProgress) {
              onProgress(buildLines(true));
            }
          }

          if (rawLine.startsWith('bestmove ')) {
            settled = true;
            cleanup();
            const bestMoveUci = rawLine.split(/\s+/)[1] || '';
            const sorted = buildLines(Boolean(onProgress));
            resolve({
              bestMoveUci: bestMoveUci === '(none)' ? '' : bestMoveUci,
              lines: sorted,
            });
          }
        };

        this.messageListeners.add(listener);
        if (this.currentMultiPv !== multiPv) {
          this.currentMultiPv = multiPv;
          this.send(`setoption name MultiPV value ${multiPv}`);
        }
        if (this.currentSkill !== 20) {
          this.currentSkill = 20;
          this.send('setoption name Skill Level value 20');
        }
        this.stopSent = false;
        this.searching = true;
        this.send(`position fen ${fen}`);
        this.send(`go depth ${depth}`);
      });
    });

    if (!searchPromise) {
      return { bestMoveUci: '', lines: [] };
    }
    return searchPromise;
  }

  public async startContinuousAnalysis(
    fen: string,
    maxDepth: number,
    multiPv: number,
    settings: Pick<UserSettings, 'threads' | 'hashMb'>,
    onUpdate: (lines: EngineLine[], finished: boolean) => void
  ): Promise<() => void> {
    const myToken = ++this.searchToken;

    return this.runSerialized(async () => {
      const canProceed = await this.ensureIdle(myToken, settings);
      if (!canProceed) {
        return () => {};
      }

      const turnMultiplier = fen.split(' ')[1] === 'b' ? -1 : 1;
      const linesMap = new Map<
        number,
        {
          multipv: number;
          depth: number;
          scoreCp: number | null;
          scoreMate: number | null;
          pv: string[];
          nodes: number;
          nps: number;
        }
      >();
      let cancelled = false;
      let lastEmit = 0;
      let prevCount = 0;
      let emitTimer: number | null = null;

      const clearEmitTimer = () => {
        if (emitTimer !== null) {
          window.clearTimeout(emitTimer);
          emitTimer = null;
        }
      };

      const emitNow = (finished: boolean) => {
        clearEmitTimer();
        lastEmit = performance.now();
        const sorted = Array.from(linesMap.values())
          .sort((a, b) => a.multipv - b.multipv)
          .map((entry) => ({
            ...entry,
            pvSan: pvUciToSan(fen, entry.pv, 8),
          }));
        onUpdate(sorted, finished);
      };

      const cleanup = () => {
        if (cancelled) return;
        cancelled = true;
        clearEmitTimer();
        this.messageListeners.delete(listener);
        if (this.activeCancel === cleanup) {
          this.activeCancel = null;
        }
        if (this.searching && !this.stopSent) {
          this.stopSent = true;
          this.send('stop');
        }
      };

      this.activeCancel = cleanup;

      const listener = (rawLine: string) => {
        if (cancelled || myToken !== this.searchToken) return;
        const parsed = parseInfoLine(rawLine);
        if (parsed && parsed.multipv <= multiPv) {
          const whiteCp = parsed.scoreCp !== null ? parsed.scoreCp * turnMultiplier : null;
          const whiteMate = parsed.scoreMate !== null ? parsed.scoreMate * turnMultiplier : null;

          linesMap.set(parsed.multipv, {
            multipv: parsed.multipv,
            depth: parsed.depth,
            scoreCp: whiteCp,
            scoreMate: whiteMate,
            pv: parsed.pv,
            nodes: parsed.nodes,
            nps: parsed.nps,
          });

          const countGrew = linesMap.size > prevCount;
          prevCount = linesMap.size;
          const elapsed = performance.now() - lastEmit;

          if (countGrew || elapsed >= 140 || parsed.depth >= maxDepth) {
            emitNow(false);
          } else if (emitTimer === null) {
            emitTimer = window.setTimeout(() => {
              if (!cancelled && myToken === this.searchToken) {
                emitNow(false);
              }
            }, Math.max(20, 140 - elapsed));
          }
        }

        if (rawLine.startsWith('bestmove ')) {
          cleanup();
          emitNow(true);
        }
      };

      this.messageListeners.add(listener);
      if (this.currentMultiPv !== multiPv) {
        this.currentMultiPv = multiPv;
        this.send(`setoption name MultiPV value ${multiPv}`);
      }
      if (this.currentSkill !== 20) {
        this.currentSkill = 20;
        this.send('setoption name Skill Level value 20');
      }
      this.stopSent = false;
      this.searching = true;
      this.send(`position fen ${fen}`);
      this.send(`go depth ${maxDepth}`);

      return cleanup;
    });
  }

  public async getEnginePlayMove(
    fen: string,
    skillLevel: number,
    settings: Pick<UserSettings, 'threads' | 'hashMb'>
  ): Promise<string> {
    let legalMoves: Array<{ from: string; to: string; promotion?: string }> = [];
    try {
      const ch = new Chess(fen);
      legalMoves = ch.moves({ verbose: true });
    } catch {
      return '';
    }

    if (legalMoves.length === 0) return '';
    if (legalMoves.length === 1) {
      const m = legalMoves[0];
      return `${m.from}${m.to}${m.promotion || ''}`;
    }

    const level = Math.max(1, Math.min(20, Math.round(skillLevel)));
    const profile = PLAY_LEVEL_PROFILES[level - 1];

    // Intentional blunder/oversight chance for beginner levels (1..5)
    if (profile.randomMoveProb > 0 && Math.random() < profile.randomMoveProb) {
      const picked = legalMoves[Math.floor(Math.random() * legalMoves.length)];
      return `${picked.from}${picked.to}${picked.promotion || ''}`;
    }

    const myToken = ++this.searchToken;
    const effectiveMultiPv = Math.max(1, Math.min(profile.multiPv, legalMoves.length));

    const moveResult = await this.runSerialized(async () => {
      const canProceed = await this.ensureIdle(myToken, settings);
      if (!canProceed) {
        return null;
      }

      return new Promise<string>((resolve) => {
        let settled = false;
        const candidatesMap = new Map<
          number,
          { moveUci: string; evalCp: number; depth: number }
        >();

        const cleanup = () => {
          this.messageListeners.delete(listener);
          if (this.activeCancel === cancel) {
            this.activeCancel = null;
          }
        };

        const pickMoveFromCandidates = (fallbackBest: string): string => {
          const candidates = Array.from(candidatesMap.values()).sort(
            (a, b) => b.evalCp - a.evalCp
          );
          if (candidates.length === 0) return fallbackBest;
          if (profile.tempCp <= 0 || candidates.length === 1) {
            return candidates[0].moveUci || fallbackBest;
          }

          const bestEval = candidates[0].evalCp;
          const pool = candidates.filter(
            (c) => bestEval - c.evalCp <= profile.maxDropCp
          );
          const activePool = pool.length > 0 ? pool : [candidates[0]];

          const weights = activePool.map((c) =>
            Math.exp(-Math.max(0, bestEval - c.evalCp) / profile.tempCp)
          );
          const totalWeight = weights.reduce((acc, w) => acc + w, 0);
          if (totalWeight <= 0) return activePool[0].moveUci || fallbackBest;

          let r = Math.random() * totalWeight;
          for (let i = 0; i < activePool.length; i++) {
            r -= weights[i];
            if (r <= 0) {
              return activePool[i].moveUci || fallbackBest;
            }
          }
          return activePool[activePool.length - 1].moveUci || fallbackBest;
        };

        const cancel = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve('');
        };

        this.activeCancel = cancel;

        const listener = (rawLine: string) => {
          if (settled || myToken !== this.searchToken) return;
          const parsed = parseInfoLine(rawLine);
          if (parsed && parsed.multipv <= effectiveMultiPv && parsed.pv[0]) {
            const evalCp =
              parsed.scoreMate !== null
                ? parsed.scoreMate > 0
                  ? 10000 - parsed.scoreMate * 10
                  : -10000 - parsed.scoreMate * 10
                : parsed.scoreCp ?? 0;
            candidatesMap.set(parsed.multipv, {
              moveUci: parsed.pv[0],
              evalCp,
              depth: parsed.depth,
            });
          }

          if (rawLine.startsWith('bestmove ')) {
            settled = true;
            cleanup();
            const best = rawLine.split(/\s+/)[1] || '';
            const fallbackBest = best === '(none)' ? '' : best;
            resolve(pickMoveFromCandidates(fallbackBest));
          }
        };

        this.messageListeners.add(listener);
        if (this.currentMultiPv !== effectiveMultiPv) {
          this.currentMultiPv = effectiveMultiPv;
          this.send(`setoption name MultiPV value ${effectiveMultiPv}`);
        }
        if (this.currentSkill !== 20) {
          this.currentSkill = 20;
          this.send('setoption name Skill Level value 20');
        }
        this.stopSent = false;
        this.searching = true;
        this.send(`position fen ${fen}`);
        if (profile.movetimeMs) {
          this.send(`go movetime ${profile.movetimeMs}`);
        } else {
          this.send(`go depth ${profile.depth}`);
        }
      });
    });

    return moveResult ?? '';
  }
}

interface PlayLevelProfile {
  depth: number;
  movetimeMs?: number;
  multiPv: number;
  tempCp: number;
  maxDropCp: number;
  randomMoveProb: number;
  approxElo: string;
}

const PLAY_LEVEL_PROFILES: PlayLevelProfile[] = [
  { depth: 2, multiPv: 12, tempCp: 260, maxDropCp: 650, randomMoveProb: 0.28, approxElo: '~400' },
  { depth: 2, multiPv: 10, tempCp: 190, maxDropCp: 500, randomMoveProb: 0.16, approxElo: '~550' },
  { depth: 3, multiPv: 8, tempCp: 140, maxDropCp: 380, randomMoveProb: 0.09, approxElo: '~700' },
  { depth: 3, multiPv: 8, tempCp: 105, maxDropCp: 280, randomMoveProb: 0.04, approxElo: '~850' },
  { depth: 4, multiPv: 6, tempCp: 80, maxDropCp: 220, randomMoveProb: 0.01, approxElo: '~1000' },
  { depth: 4, multiPv: 6, tempCp: 62, maxDropCp: 170, randomMoveProb: 0, approxElo: '~1150' },
  { depth: 5, multiPv: 5, tempCp: 48, maxDropCp: 135, randomMoveProb: 0, approxElo: '~1250' },
  { depth: 6, multiPv: 5, tempCp: 36, maxDropCp: 105, randomMoveProb: 0, approxElo: '~1350' },
  { depth: 6, multiPv: 4, tempCp: 27, maxDropCp: 85, randomMoveProb: 0, approxElo: '~1450' },
  { depth: 7, multiPv: 4, tempCp: 20, maxDropCp: 65, randomMoveProb: 0, approxElo: '~1550' },
  { depth: 8, multiPv: 3, tempCp: 15, maxDropCp: 50, randomMoveProb: 0, approxElo: '~1700' },
  { depth: 9, multiPv: 3, tempCp: 11, maxDropCp: 38, randomMoveProb: 0, approxElo: '~1850' },
  { depth: 10, multiPv: 3, tempCp: 8, maxDropCp: 28, randomMoveProb: 0, approxElo: '~2000' },
  { depth: 11, multiPv: 2, tempCp: 5, maxDropCp: 18, randomMoveProb: 0, approxElo: '~2150' },
  { depth: 12, multiPv: 2, tempCp: 3, maxDropCp: 10, randomMoveProb: 0, approxElo: '~2300' },
  { depth: 13, multiPv: 1, tempCp: 0, maxDropCp: 0, randomMoveProb: 0, approxElo: '~2450' },
  { depth: 14, multiPv: 1, tempCp: 0, maxDropCp: 0, randomMoveProb: 0, approxElo: '~2600' },
  { depth: 15, multiPv: 1, tempCp: 0, maxDropCp: 0, randomMoveProb: 0, approxElo: '~2750' },
  { depth: 16, multiPv: 1, tempCp: 0, maxDropCp: 0, randomMoveProb: 0, approxElo: '~2900' },
  { depth: 18, movetimeMs: 850, multiPv: 1, tempCp: 0, maxDropCp: 0, randomMoveProb: 0, approxElo: 'Max' },
];

export function getEnginePlayLevelElo(level: number): string {
  const clamped = Math.max(1, Math.min(20, Math.round(level)));
  return PLAY_LEVEL_PROFILES[clamped - 1].approxElo;
}

export const stockfishEngine = new StockfishEngineService();
