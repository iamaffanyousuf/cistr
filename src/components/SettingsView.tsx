import {
  Check,
  Compass,
  Copy,
  Download,
  FileUp,
  Info,
  KeyRound,
  RotateCcw,
  Upload,
  Volume2,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import {
  BOARD_THEMES,
  BOARD_THEME_LIST,
  PIECE_THEME_LIST,
  SOUND_THEME_LIST,
} from '../data/themes';
import { DEPTH_PRESET_CONFIG } from '../services/reviewAnalyzer';
import { getEnginePlayLevelElo } from '../services/stockfishEngine';
import {
  buildBackupPayload,
  DEFAULT_SETTINGS,
  exportBackupCode,
  restoreFromBackupCode,
  restoreFromBackupPayload,
} from '../services/storage';
import {
  AnalysisDepthPreset,
  AnimationSpeed,
  GameReviewReport,
  UserSettings,
} from '../types/chess';
import { ChessSoundType, playChessSound } from '../utils/sound';
import { ChessPieceSvg } from './ChessPieces';
import { PWAInstallButton } from './PWAInstallButton';

const HASH_OPTIONS = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384];

interface SettingsViewProps {
  settings: UserSettings;
  onUpdateSettings: (next: UserSettings) => void;
  onDataRestored: (data: {
    settings: UserSettings;
    recentGames: GameReviewReport[];
    savedGames: GameReviewReport[];
  }) => void;
  onOpenAbout: () => void;
  onStartTour?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  settings,
  onUpdateSettings,
  onDataRestored,
  onOpenAbout,
  onStartTour,
}) => {
  const [backupCode, setBackupCode] = useState('');
  const [restoreCodeInput, setRestoreCodeInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [backupMessage, setBackupMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const maxHardwareThreads =
    typeof navigator !== 'undefined' ? Math.max(1, navigator.hardwareConcurrency || 4) : 4;

  const update = <K extends keyof UserSettings>(key: K, val: UserSettings[K]) => {
    onUpdateSettings({ ...settings, [key]: val });
  };

  const handleDownloadBackupFile = async () => {
    try {
      const payload = await buildBackupPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `cistr-backup-${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupMessage({ type: 'ok', text: 'Backup file downloaded.' });
    } catch {
      setBackupMessage({ type: 'err', text: 'Could not generate backup file.' });
    }
  };

  const handleUploadBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsed = JSON.parse(text);
        const restored = await restoreFromBackupPayload(parsed);
        onDataRestored(restored);
        setBackupMessage({
          type: 'ok',
          text: `Restored settings, ${restored.savedGames.length} saved games, and ${restored.recentGames.length} recent analyses.`,
        });
      } catch (err) {
        setBackupMessage({
          type: 'err',
          text: err instanceof Error ? err.message : 'Invalid backup file.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleGenerateCode = async () => {
    try {
      const code = await exportBackupCode();
      setBackupCode(code);
      setBackupMessage({ type: 'ok', text: 'Sync code generated. Copy and save it safely.' });
    } catch {
      setBackupMessage({ type: 'err', text: 'Failed to generate sync code.' });
    }
  };

  const handleCopyCode = () => {
    if (!backupCode) return;
    navigator.clipboard?.writeText(backupCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleRestoreCode = async () => {
    if (!restoreCodeInput.trim()) return;
    try {
      const restored = await restoreFromBackupCode(restoreCodeInput);
      onDataRestored(restored);
      setRestoreCodeInput('');
      setBackupMessage({
        type: 'ok',
        text: `Synced ${restored.savedGames.length} saved games and ${restored.recentGames.length} recent analyses.`,
      });
    } catch (err) {
      setBackupMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Invalid sync code.',
      });
    }
  };

  const renderToggle = (
    id: string,
    label: string,
    description: string,
    checked: boolean,
    onChange: (next: boolean) => void
  ) => (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <label htmlFor={id} className="cursor-pointer flex-1">
        <span className="block text-sm font-medium text-[#edeae4]">{label}</span>
        <span className="block text-xs text-[#9c968e] mt-0.5">{description}</span>
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
          checked ? 'bg-[#81b64c]' : 'bg-[#3b3733]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-5 sm:py-7 pb-24 md:pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#f3f0ea]">Settings</h1>
          <p className="text-xs text-[#9c968e] mt-0.5">
            Preferences, Stockfish engine resources, themes, and offline device backup
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings(DEFAULT_SETTINGS)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2c2926] hover:bg-[#383430] border border-white/8 text-xs font-medium text-[#c8c3bb] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onOpenAbout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2c2926] hover:bg-[#383430] border border-white/10 text-xs font-medium text-[#edeae4] transition-colors"
          >
            <Info className="w-3.5 h-3.5 text-[#81b64c]" />
            About
          </button>
          {onStartTour && (
            <button
              type="button"
              onClick={onStartTour}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2c2926] hover:bg-[#383430] border border-white/10 text-xs font-medium text-[#edeae4] transition-colors"
            >
              <Compass className="w-3.5 h-3.5 text-[#81b64c]" />
              Guide Tour
            </button>
          )}
        </div>
      </div>

      {/* Player Profile */}
      <section className="rounded-2xl bg-[#262421] border border-white/8 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#f3f0ea]">Player Profile</h2>
        <div>
          <label htmlFor="username-input" className="block text-xs font-medium text-[#c8c3bb] mb-1.5">
            Your Chess Username
          </label>
          <input
            id="username-input"
            type="text"
            value={settings.username}
            onChange={(e) => update('username', e.target.value)}
            placeholder="e.g. MagnusCarlsen or Hikaru"
            className="w-full max-w-md rounded-xl bg-[#1b1917] border border-white/10 px-3.5 py-2.5 text-sm text-[#edeae4] placeholder:text-[#6f6a63] focus:outline-none focus:border-[#81b64c]"
          />
          <p className="text-xs text-[#8d877f] mt-1.5">
            Used as the default username in the Chess.com section, and automatically places your pieces at the bottom when an imported PGN matches your username.
          </p>
        </div>
      </section>

      {/* Board Themes & Display */}
      <section
        data-tour="settings-themes"
        className="rounded-2xl bg-[#262421] border border-white/8 p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold text-[#f3f0ea]">Board Themes &amp; Display</h2>

        <div>
          <span className="block text-xs font-medium text-[#c8c3bb] mb-2.5">Chessboard Theme</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {BOARD_THEME_LIST.map((theme) => {
              const selected = settings.boardTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => update('boardTheme', theme.id)}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                    selected
                      ? 'bg-[#81b64c]/18 border-[#81b64c] text-white'
                      : 'bg-[#1e1c1a] border-white/8 text-[#c8c3bb] hover:bg-[#2d2a27]'
                  }`}
                >
                  <div className="w-9 h-9 rounded-md overflow-hidden grid grid-cols-2 grid-rows-2 shrink-0 ring-1 ring-white/15">
                    <div style={{ backgroundColor: theme.light }} />
                    <div style={{ backgroundColor: theme.dark }} />
                    <div style={{ backgroundColor: theme.dark }} />
                    <div style={{ backgroundColor: theme.light }} />
                  </div>
                  <span className="text-xs font-medium truncate">{theme.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-white/8">
          <span className="block text-xs font-medium text-[#c8c3bb] mb-2.5">Piece Theme</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {PIECE_THEME_LIST.map((pt) => {
              const selected = (settings.pieceTheme || 'classic') === pt.id;
              const activeBoard = BOARD_THEMES[settings.boardTheme] || BOARD_THEMES.walnut;
              return (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => update('pieceTheme', pt.id)}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                    selected
                      ? 'bg-[#81b64c]/18 border-[#81b64c] text-white'
                      : 'bg-[#1e1c1a] border-white/8 text-[#c8c3bb] hover:bg-[#2d2a27]'
                  }`}
                >
                  <div className="w-12 h-8 rounded-md overflow-hidden grid grid-cols-2 shrink-0 ring-1 ring-white/15">
                    <div
                      className="flex items-center justify-center p-0.5"
                      style={{ backgroundColor: activeBoard.dark }}
                    >
                      <ChessPieceSvg piece="wN" pieceThemeId={pt.id} />
                    </div>
                    <div
                      className="flex items-center justify-center p-0.5"
                      style={{ backgroundColor: activeBoard.light }}
                    >
                      <ChessPieceSvg piece="bK" pieceThemeId={pt.id} />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-medium truncate">{pt.name}</span>
                    <span className="block text-[10px] text-[#8d877f] truncate">{pt.subtitle}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-3 border-t border-white/8">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-medium text-[#c8c3bb]">Sound Theme</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { type: 'move', label: 'Move' },
                  { type: 'capture', label: 'Capture' },
                  { type: 'check', label: 'Check' },
                  { type: 'mate', label: 'Mate' },
                ] as Array<{ type: ChessSoundType; label: string }>
              ).map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() =>
                    playChessSound(item.type, true, settings.soundTheme || 'melodic')
                  }
                  className="px-2 py-1 rounded-md bg-[#1e1c1a] hover:bg-[#2d2a27] border border-white/8 text-[11px] font-medium text-[#b5b0a8] hover:text-white transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {SOUND_THEME_LIST.map((st) => {
              const selected = (settings.soundTheme || 'melodic') === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    update('soundTheme', st.id);
                    playChessSound('move', true, st.id);
                  }}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#81b64c]/18 border-[#81b64c] text-white'
                      : 'bg-[#1e1c1a] border-white/8 text-[#c8c3bb] hover:bg-[#2d2a27]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ring-1 ${
                      selected
                        ? 'bg-[#81b64c]/20 ring-[#81b64c]/50 text-[#96ce5d]'
                        : 'bg-[#262421] ring-white/15 text-[#9c968e]'
                    }`}
                  >
                    <Volume2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-medium truncate">{st.name}</span>
                    <span className="block text-[10px] text-[#8d877f] truncate">
                      {st.subtitle}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-white/6 pt-2 border-t border-white/8">
          {renderToggle(
            'toggle-eval-bar',
            'Show Evaluation Bar',
            'Display live Stockfish advantage bar alongside the chessboard',
            settings.showEvalBar,
            (v) => update('showEvalBar', v)
          )}
          {renderToggle(
            'toggle-move-feedback-icons',
            'Move Feedback Icons',
            'Display move quality badges (best, brilliant, blunder, etc.) on board pieces and move lists',
            settings.showMoveFeedbackIcons ?? true,
            (v) => update('showMoveFeedbackIcons', v)
          )}
          {renderToggle(
            'toggle-threats',
            'Show Threats',
            'Highlight your pieces that are currently attacked by the opponent',
            settings.showThreats,
            (v) => update('showThreats', v)
          )}
          {renderToggle(
            'toggle-sounds',
            'Move Sound Effects',
            'Play tactile audio feedback for moves, captures, checks, and castles',
            settings.soundEnabled,
            (v) => update('soundEnabled', v)
          )}
        </div>

        {/* Piece Animation Speed */}
        <div className="pt-3 border-t border-white/8">
          <span className="block text-xs font-medium text-[#c8c3bb] mb-2">Piece Animation Speed</span>
          <div className="grid grid-cols-4 gap-2 max-w-md">
            {(['instant', 'fast', 'normal', 'smooth'] as AnimationSpeed[]).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => update('animationSpeed', spd)}
                className={`py-2 px-2 rounded-lg text-xs font-medium capitalize border transition-colors ${
                  settings.animationSpeed === spd
                    ? 'bg-[#81b64c]/20 border-[#81b64c] text-white'
                    : 'bg-[#1e1c1a] border-white/8 text-[#b5b0a8] hover:bg-[#2d2a27]'
                }`}
              >
                {spd}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Arrows & Touch Controls */}
      <section className="rounded-2xl bg-[#262421] border border-white/8 p-5 space-y-2 divide-y divide-white/6">
        <h2 className="text-sm font-semibold text-[#f3f0ea] pb-2">Arrows &amp; Touch Input</h2>
        {renderToggle(
          'toggle-draw-arrows',
          'Allow Drawing Arrows',
          'Draw tactical arrows with right-click drag on desktop or finger slide on touch',
          settings.drawArrows,
          (v) => update('drawArrows', v)
        )}
        {renderToggle(
          'toggle-finger-arrows',
          'Finger Slide Draws Arrows on Touch',
          'When enabled, sliding a finger on touchscreens draws arrows and disables piece dragging (tap-select & tap-place remains active)',
          settings.fingerSlideDrawsArrows,
          (v) => update('fingerSlideDrawsArrows', v)
        )}
      </section>

      {/* Stockfish Engine Configuration */}
      <section className="rounded-2xl bg-[#262421] border border-white/8 p-5 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-[#f3f0ea]">Stockfish Engine Resources</h2>
          <p className="text-xs text-[#9c968e] mt-0.5">
            Runs locally on your device CPU &amp; memory with zero internet required
          </p>
        </div>

        {/* Default Review Speed / Depth */}
        <div>
          <span className="block text-xs font-medium text-[#c8c3bb] mb-2">Default Analysis Level</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(DEPTH_PRESET_CONFIG) as AnalysisDepthPreset[]).map((preset) => {
              const cfg = DEPTH_PRESET_CONFIG[preset];
              const active = settings.depthPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => update('depthPreset', preset)}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-[#81b64c]/20 border-[#81b64c] text-white'
                      : 'bg-[#1e1c1a] border-white/8 text-[#b5b0a8] hover:bg-[#2d2a27]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">{cfg.label}</span>
                    <span className="text-[11px] font-mono tabular-nums text-[#9c968e]">D{cfg.depth}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Threads & Strength */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-white/8">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="threads-range" className="text-xs font-medium text-[#c8c3bb]">
                Engine Threads
              </label>
              <span className="text-xs font-mono tabular-nums text-[#96bc4b]">
                {settings.threads} / {maxHardwareThreads} cores
              </span>
            </div>
            <input
              id="threads-range"
              type="range"
              min={1}
              max={maxHardwareThreads}
              step={1}
              value={Math.min(settings.threads, maxHardwareThreads)}
              onChange={(e) => update('threads', parseInt(e.target.value, 10))}
              className="w-full accent-[#81b64c]"
            />
            <p className="text-[11px] text-[#8d877f] mt-1">
              Balanced default uses half of available CPU cores for smooth UI responsiveness.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="play-strength-range" className="text-xs font-medium text-[#c8c3bb]">
                Play vs Stockfish Strength
              </label>
              <span className="text-xs font-mono tabular-nums text-[#96bc4b]">
                Level {settings.enginePlayStrength} / 20 ({getEnginePlayLevelElo(settings.enginePlayStrength)})
              </span>
            </div>
            <input
              id="play-strength-range"
              type="range"
              min={1}
              max={20}
              step={1}
              value={settings.enginePlayStrength}
              onChange={(e) => update('enginePlayStrength', parseInt(e.target.value, 10))}
              className="w-full accent-[#81b64c]"
            />
            <p className="text-[11px] text-[#8d877f] mt-1">
              Calibrated strength curve from beginner (~400) to full engine strength when playing from the Board Editor or Review board.
            </p>
          </div>
        </div>

        {/* Hash Memory Size (16 to 16384 MB) */}
        <div className="pt-2 border-t border-white/8">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#c8c3bb]">
              Hash Memory Size (16 MB – 16384 MB)
            </span>
            <span className="text-xs font-mono tabular-nums text-[#96bc4b]">
              {settings.hashMb} MB
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {HASH_OPTIONS.map((mb) => {
              const active = settings.hashMb === mb;
              return (
                <button
                  key={mb}
                  type="button"
                  onClick={() => update('hashMb', mb)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono tabular-nums border transition-colors ${
                    active
                      ? 'bg-[#81b64c]/22 border-[#81b64c] text-white'
                      : 'bg-[#1e1c1a] border-white/8 text-[#b5b0a8] hover:bg-[#2d2a27]'
                  }`}
                >
                  {mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#8d877f] mt-1.5">
            Transposition table size for caching analyzed positions. Automatically capped safely inside browser WASM memory limits to prevent tab crashes.
          </p>
        </div>
      </section>

      {/* Backup, Sync & Restore */}
      <section className="rounded-2xl bg-[#262421] border border-white/8 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#f3f0ea]">Backup, Sync &amp; Restore</h2>
          <p className="text-xs text-[#9c968e] mt-0.5">
            Export or restore your settings, saved games, and recent analyses using a backup file or portable sync code
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleDownloadBackupFile}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#312e2b] hover:bg-[#3d3934] border border-white/10 text-xs font-medium text-[#edeae4] inline-flex items-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4 text-[#81b64c]" />
            Download Backup File (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleUploadBackupFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#312e2b] hover:bg-[#3d3934] border border-white/10 text-xs font-medium text-[#edeae4] inline-flex items-center gap-2 transition-colors"
          >
            <FileUp className="w-4 h-4 text-[#81b64c]" />
            Restore from Backup File
          </button>

          <button
            type="button"
            onClick={handleGenerateCode}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] inline-flex items-center gap-2 transition-colors"
          >
            <KeyRound className="w-4 h-4" />
            Generate Sync Code
          </button>
        </div>

        {backupCode && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#c8c3bb]">Portable Backup Sync Code</span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 text-xs text-[#81b64c] hover:text-[#9bd064]"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
            </div>
            <textarea
              readOnly
              value={backupCode}
              rows={3}
              className="w-full rounded-xl bg-[#1b1917] border border-white/10 px-3 py-2 text-[11px] font-mono text-[#c8c3bb] select-all focus:outline-none"
            />
          </div>
        )}

        <div className="pt-2 border-t border-white/8 space-y-2">
          <label htmlFor="restore-code-input" className="block text-xs font-medium text-[#c8c3bb]">
            Restore from Sync Code
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="restore-code-input"
              type="text"
              value={restoreCodeInput}
              onChange={(e) => setRestoreCodeInput(e.target.value)}
              placeholder="Paste KS1:... backup code here"
              className="flex-1 min-w-0 rounded-xl bg-[#1b1917] border border-white/10 px-3.5 py-2.5 text-xs font-mono text-[#edeae4] placeholder:text-[#6f6a63] focus:outline-none focus:border-[#81b64c]"
            />
            <button
              type="button"
              onClick={handleRestoreCode}
              disabled={!restoreCodeInput.trim()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#312e2b] hover:bg-[#3d3934] disabled:opacity-40 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore Code
            </button>
          </div>
        </div>

        {backupMessage && (
          <p
            className={`text-xs ${
              backupMessage.type === 'ok' ? 'text-[#96bc4b]' : 'text-red-400'
            }`}
          >
            {backupMessage.text}
          </p>
        )}
      </section>

      {/* Install Offline / PWA */}
      <section className="rounded-2xl bg-[#262421] border border-white/8 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#f3f0ea]">Offline Installation &amp; Mobile App</h2>
          <p className="text-xs text-[#9c968e] mt-0.5">
            All engine files and storage persist offline for instant mobile and Android Capacitor use
          </p>
        </div>
        <PWAInstallButton />
      </section>
    </div>
  );
});
