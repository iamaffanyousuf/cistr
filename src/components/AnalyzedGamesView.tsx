import { Bookmark, BookmarkCheck, Download, FolderOpen, Trash2 } from 'lucide-react';
import React from 'react';
import { GameReviewReport } from '../types/chess';

interface AnalyzedGamesViewProps {
  recentGames: GameReviewReport[];
  savedGames: GameReviewReport[];
  activeGameId?: string;
  onOpenGame: (game: GameReviewReport) => void;
  onToggleSave: (game: GameReviewReport) => void;
  onDeleteGame: (id: string) => void;
  onOpenImport: () => void;
}

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const AnalyzedGamesView: React.FC<AnalyzedGamesViewProps> = React.memo(({
  recentGames,
  savedGames,
  activeGameId,
  onOpenGame,
  onToggleSave,
  onDeleteGame,
  onOpenImport,
}) => {
  const handleDownloadPgn = (game: GameReviewReport) => {
    const blob = new Blob([game.pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${game.white}_vs_${game.black}.pgn`.replace(/\s+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderGameRow = (game: GameReviewReport, isSavedSection: boolean) => {
    const isActive = game.id === activeGameId;
    const isSaved = game.saved || savedGames.some((s) => s.id === game.id);

    return (
      <div
        key={`${isSavedSection ? 'saved' : 'recent'}_${game.id}`}
        className={`rounded-xl bg-[#262421] border transition-colors p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isActive ? 'border-[#81b64c]' : 'border-white/8 hover:border-white/15'
        }`}
      >
        <div
          onClick={() => onOpenGame(game)}
          className="flex-1 min-w-0 cursor-pointer space-y-1"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f3f0ea] truncate">
            <span className="truncate">{game.white}</span>
            <span className="text-[#8d877f] font-normal">vs</span>
            <span className="truncate">{game.black}</span>
            <span className="text-xs font-mono text-[#9c968e] ml-1">{game.result}</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#9c968e]">
            <span className="text-[#c8c3bb]">{game.openingName}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              W {game.whiteAccuracy.toFixed(1)}% / B {game.blackAccuracy.toFixed(1)}%
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{game.moves.length} plies</span>
            <span aria-hidden="true">·</span>
            <span>{formatDate(game.createdAt)}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenGame(game)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] inline-flex items-center gap-1.5 transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Review
          </button>
          <button
            type="button"
            onClick={() => onToggleSave(game)}
            title={isSaved ? 'Remove from Saved' : 'Save analysis'}
            aria-label={isSaved ? 'Remove from Saved' : 'Save analysis'}
            className={`min-h-[38px] min-w-[38px] rounded-lg border flex items-center justify-center transition-colors ${
              isSaved
                ? 'bg-[#81b64c]/20 border-[#81b64c] text-[#96bc4b]'
                : 'bg-[#312e2b] border-white/8 text-[#b5b0a8] hover:text-white'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPgn(game)}
            title="Download PGN"
            aria-label="Download PGN"
            className="min-h-[38px] min-w-[38px] rounded-lg bg-[#312e2b] border border-white/8 text-[#b5b0a8] hover:text-white flex items-center justify-center transition-colors"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteGame(game.id)}
            title="Delete analysis"
            aria-label="Delete analysis"
            className="min-h-[38px] min-w-[38px] rounded-lg bg-[#312e2b] border border-white/8 text-[#b5b0a8] hover:text-red-400 flex items-center justify-center transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 sm:py-7 pb-24 md:pb-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#f3f0ea]">Analyzed Games</h1>
          <p className="text-xs text-[#9c968e] mt-0.5">
            Automatically stores your last 5 game reviews plus all saved analyses locally on device
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenImport}
          className="px-4 py-2.5 rounded-xl bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] transition-colors"
        >
          Import New Game
        </button>
      </div>

      {/* Saved Analyses Section */}
      <section className="space-y-3" data-tour="games-library">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#edeae4]">
            Saved Analyses ({savedGames.length})
          </h2>
        </div>

        {savedGames.length === 0 ? (
          <div className="rounded-xl bg-[#262421] border border-white/8 p-6 text-center">
            <p className="text-sm text-[#b5b0a8]">No saved games yet</p>
            <p className="text-xs text-[#8d877f] mt-1">
              Click the bookmark icon on any reviewed game to keep it permanently in Saved Analyses.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {savedGames.map((g) => renderGameRow(g, true))}
          </div>
        )}
      </section>

      {/* Last 5 Recent Analyses */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#edeae4]">
            Recent Analyses (Last 5)
          </h2>
        </div>

        {recentGames.length === 0 ? (
          <div className="rounded-xl bg-[#262421] border border-white/8 p-6 text-center">
            <p className="text-sm text-[#b5b0a8]">No recent analyses recorded</p>
            <p className="text-xs text-[#8d877f] mt-1">
              Import a PGN game to generate an automated Stockfish review.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentGames.map((g) => renderGameRow(g, false))}
          </div>
        )}
      </section>
    </div>
  );
});
