import { FileUp, Play, Sparkles, X } from 'lucide-react';
import React, { useMemo, useRef, useState } from 'react';
import {
  DEPTH_PRESET_CONFIG,
  parseGameInput,
  SAMPLE_GAMES,
} from '../services/reviewAnalyzer';
import { AnalysisDepthPreset } from '../types/chess';

interface ImportModalProps {
  isOpen: boolean;
  defaultDepth: AnalysisDepthPreset;
  username: string;
  onClose: () => void;
  onStartReview: (rawText: string, depth: AnalysisDepthPreset) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  defaultDepth,
  username,
  onClose,
  onStartReview,
}) => {
  const [text, setText] = useState('');
  const [depth, setDepth] = useState<AnalysisDepthPreset>(defaultDepth);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewInfo = useMemo(() => {
    if (!text.trim()) return null;
    try {
      const parsed = parseGameInput(text);
      const userLower = username.trim().toLowerCase();
      let flipNote: string | null = null;
      if (userLower && parsed.type === 'pgn') {
        if (parsed.black.toLowerCase() === userLower) {
          flipNote = `Matched "${username}" as Black · Board will flip Black to bottom`;
        } else if (parsed.white.toLowerCase() === userLower) {
          flipNote = `Matched "${username}" as White · Board will show White at bottom`;
        }
      }
      return {
        valid: true,
        type: parsed.type,
        summary:
          parsed.type === 'fen'
            ? 'Valid FEN position detected'
            : `${parsed.white} vs ${parsed.black} · ${parsed.moves.length} half-moves`,
        flipNote,
      };
    } catch {
      return { valid: false, summary: 'Invalid PGN or FEN format', flipNote: null };
    }
  }, [text, username]);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setText(content);
      setError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      parseGameInput(text);
      setError(null);
      onStartReview(text, depth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse PGN or FEN.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import game or position"
    >
      <div className="w-full max-w-xl rounded-2xl bg-[#262421] border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8">
          <div>
            <h2 className="text-base font-semibold text-[#f3f0ea]">Import PGN or FEN</h2>
            <p className="text-xs text-[#9c968e] mt-0.5">
              Runs 100% offline using your device&apos;s Stockfish engine
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#9c968e] hover:text-white hover:bg-white/6 transition-colors"
            aria-label="Close import modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto no-scrollbar">
          {/* File upload + Quick sample buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pgn,.fen,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#312e2b] hover:bg-[#3b3733] text-xs font-medium text-[#edeae4] border border-white/10 transition-colors whitespace-nowrap"
            >
              <FileUp className="w-4 h-4 text-[#81b64c]" />
              Upload .PGN / .FEN File
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              {SAMPLE_GAMES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setText(sample.pgn);
                    setError(null);
                  }}
                  className="px-2.5 py-1.5 rounded-md bg-[#312e2b] hover:bg-[#3d3934] text-[11px] font-medium text-[#c8c3bb] transition-colors whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {/* Textarea */}
          <div>
            <label htmlFor="pgn-fen-input" className="block text-xs font-medium text-[#c8c3bb] mb-1.5">
              Paste PGN or FEN
            </label>
            <textarea
              id="pgn-fen-input"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setError(null);
              }}
              rows={6}
              placeholder={'[Event "Live Chess"]\n1. e4 c5 2. Nf3 e6 ...\n\nor paste a FEN string:\nr1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'}
              className="w-full rounded-xl bg-[#1b1917] border border-white/10 px-3.5 py-2.5 text-xs font-mono text-[#edeae4] placeholder:text-[#6f6a63] focus:outline-none focus:border-[#81b64c] resize-y"
            />
            {previewInfo && (
              <div className="mt-1.5 space-y-0.5">
                <p
                  className={`text-xs ${
                    previewInfo.valid ? 'text-[#96bc4b]' : 'text-red-400'
                  }`}
                >
                  {previewInfo.summary}
                </p>
                {previewInfo.flipNote && (
                  <p className="text-xs text-[#c8c3bb]">{previewInfo.flipNote}</p>
                )}
              </div>
            )}
            {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
          </div>

          {/* Analysis Depth Level Selector */}
          <div>
            <span className="block text-xs font-medium text-[#c8c3bb] mb-2">
              Analysis Depth Level
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(DEPTH_PRESET_CONFIG) as AnalysisDepthPreset[]).map((key) => {
                const cfg = DEPTH_PRESET_CONFIG[key];
                const active = depth === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDepth(key)}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-[#81b64c]/18 border-[#81b64c] text-white'
                        : 'bg-[#1e1c1a] border-white/8 text-[#b5b0a8] hover:bg-[#2d2a27]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{cfg.label}</span>
                      <span className="text-[11px] font-mono tabular-nums text-[#9c968e]">
                        D{cfg.depth}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#8d877f] mt-1.5">
              {DEPTH_PRESET_CONFIG[depth].description}
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/8">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-medium text-[#b5b0a8] hover:text-white hover:bg-white/6 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!text.trim() || previewInfo?.valid === false}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#91c45c] disabled:opacity-45 disabled:pointer-events-none text-xs font-semibold text-[#181614] transition-colors whitespace-nowrap"
            >
              {previewInfo?.type === 'fen' ? (
                <>
                  <Sparkles className="w-4 h-4" />
                  Analyze Position
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Start Game Review
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
