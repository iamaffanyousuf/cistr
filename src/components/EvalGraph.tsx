import React from 'react';
import { evalToWinPercent } from '../services/reviewAnalyzer';
import { AnalyzedMove } from '../types/chess';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const EvalGraph: React.FC<EvalGraphProps> = React.memo(({ moves, currentPly, onSelectPly }) => {
  const width = 320;
  const height = 64;

  const { points, maxPly, lineCoords, areaCoords } = React.useMemo(() => {
    if (moves.length === 0) {
      return {
        points: [] as Array<{ ply: number; pct: number; classification?: string }>,
        maxPly: 1,
        lineCoords: '',
        areaCoords: '',
      };
    }
    const pts: Array<{ ply: number; pct: number; classification?: string }> = [
      { ply: 0, pct: evalToWinPercent(moves[0].evalCpBefore, moves[0].evalMateBefore) },
      ...moves.map((m) => ({
        ply: m.ply,
        pct: evalToWinPercent(m.evalCpAfter, m.evalMateAfter),
        classification: m.classification,
      })),
    ];
    const max = Math.max(1, pts.length - 1);
    const coords = pts
      .map((p) => `${((p.ply / max) * width).toFixed(1)},${(height - (p.pct / 100) * height).toFixed(1)}`)
      .join(' ');
    return {
      points: pts,
      maxPly: max,
      lineCoords: coords,
      areaCoords: `0,${height} ${coords} ${width},${height}`,
    };
  }, [moves]);

  if (points.length === 0) return null;

  const toX = (ply: number) => (ply / maxPly) * width;
  const toY = (pct: number) => height - (pct / 100) * height;

  const activeX = toX(Math.min(currentPly, maxPly));
  const activePoint = points[Math.min(currentPly, maxPly)];

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetPly = Math.round(relX * maxPly);
    onSelectPly(targetPly);
  };

  return (
    <div className="w-full rounded-lg bg-[#24221f] border border-white/8 p-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-14 cursor-pointer block overflow-visible"
        onClick={handleSvgClick}
        role="img"
        aria-label="Game evaluation chart"
      >
        {/* Black background half and midline */}
        <rect x="0" y="0" width={width} height={height} rx="4" fill="#1e1c1a" />
        <polygon points={areaCoords} fill="#e8e4dc" opacity="0.88" />
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="#81b64c" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="3 3" />
        <polyline
          points={lineCoords}
          fill="none"
          stroke="#96bc4b"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />

        {/* Highlight blunders/mistakes/brilliants */}
        {points.map((p) => {
          if (p.classification === 'blunder') {
            return <circle key={p.ply} cx={toX(p.ply)} cy={toY(p.pct)} r="2.6" fill="#ca3431" />;
          }
          if (p.classification === 'brilliant') {
            return <circle key={p.ply} cx={toX(p.ply)} cy={toY(p.pct)} r="2.6" fill="#1baca6" />;
          }
          return null;
        })}

        {/* Active cursor line & dot */}
        <line
          x1={activeX}
          y1="0"
          x2={activeX}
          y2={height}
          stroke="#81b64c"
          strokeWidth="1.5"
        />
        {activePoint && (
          <circle
            cx={activeX}
            cy={toY(activePoint.pct)}
            r="3.5"
            fill="#81b64c"
            stroke="#1e1c1a"
            strokeWidth="1.5"
          />
        )}
      </svg>
    </div>
  );
});
