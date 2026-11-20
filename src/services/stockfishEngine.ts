import { Chess } from 'chess.js';
import { EngineLine, UserSettings } from '../types/chess';

interface ParsedInfo {
  depth: number;
  multipv: number;
  scoreCp: number | null;
  scoreMate: number | null;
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
  return { depth, multipv, scoreCp, scoreMate, nodes, nps, pv };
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
        const linesMap = new Map<number, EngineLine>();
        let settled = false;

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
          const sorted = Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv);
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
            const whiteCp = parsed.scoreCp !== null ? parsed.scoreCp * turnMultiplier : null;
            const whiteMate = parsed.scoreMate !== null ? parsed.scoreMate * turnMultiplier : null;

            const entry: EngineLine = {
              multipv: parsed.multipv,
              depth: parsed.depth,
              scoreCp: whiteCp,
              scoreMate: whiteMate,
              pv: parsed.pv,
              pvSan: pvUciToSan(fen, parsed.pv, 8),
              nodes: parsed.nodes,
              nps: parsed.nps,
            };
            linesMap.set(parsed.multipv, entry);
            if (onProgress) {
              onProgress(Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv));
            }
          }

          if (rawLine.startsWith('bestmove ')) {
            settled = true;
            cleanup();
            const bestMoveUci = rawLine.split(/\s+/)[1] || '';
            const sorted = Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv);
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
      const linesMap = new Map<number, EngineLine>();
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
        onUpdate(
          Array.from(linesMap.values()).sort((a, b) => a.multipv - b.multipv),
          finished
        );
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
            pvSan: pvUciToSan(fen, parsed.pv, 8),
            nodes: parsed.nodes,
            nps: parsed.nps,
          });

          const countGrew = linesMap.size > prevCount;
          prevCount = linesMap.size;
          const elapsed = performance.now() - lastEmit;

          if (countGrew || elapsed >= 70 || parsed.depth >= maxDepth) {
            emitNow(false);
          } else if (emitTimer === null) {
            emitTimer = window.setTimeout(() => {
              if (!cancelled && myToken === this.searchToken) {
                emitNow(false);
              }
            }, Math.max(10, 70 - elapsed));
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
    const myToken = ++this.searchToken;

    const moveResult = await this.runSerialized(async () => {
      const canProceed = await this.ensureIdle(myToken, settings);
      if (!canProceed) {
        return null;
      }

      return new Promise<string>((resolve) => {
        let settled = false;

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
          resolve('');
        };

        this.activeCancel = cancel;

        const listener = (rawLine: string) => {
          if (settled || myToken !== this.searchToken) return;
          if (rawLine.startsWith('bestmove ')) {
            settled = true;
            cleanup();
            const best = rawLine.split(/\s+/)[1] || '';
            resolve(best === '(none)' ? '' : best);
          }
        };

        this.messageListeners.add(listener);
        const clampedSkill = Math.max(1, Math.min(20, skillLevel));
        const movetime = clampedSkill <= 5 ? 180 : clampedSkill <= 12 ? 360 : 650;
        if (this.currentMultiPv !== 1) {
          this.currentMultiPv = 1;
          this.send('setoption name MultiPV value 1');
        }
        if (this.currentSkill !== clampedSkill) {
          this.currentSkill = clampedSkill;
          this.send(`setoption name Skill Level value ${clampedSkill}`);
        }
        this.stopSent = false;
        this.searching = true;
        this.send(`position fen ${fen}`);
        this.send(`go movetime ${movetime}`);
      });
    });

    return moveResult ?? '';
  }
}

export const stockfishEngine = new StockfishEngineService();
