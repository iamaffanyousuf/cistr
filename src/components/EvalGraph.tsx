import React from 'react';
import { evalToWinPercent } from '../services/reviewAnalyzer';
import { AnalyzedMove } from '../types/chess';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({ moves, currentPly, onSelectPly }) => {
  if (moves.length === 0) return null;

  const width = 320;
  const height = 64;

  // Build points: ply 0 + every move's evalAfter
  const points: Array<{ ply: number; pct: number; classification?: string }> = [
    { ply: 0, pct: evalToWinPercent(moves[0].evalCpBefore, moves[0].evalMateBefore) },
    ...moves.map((m) => ({
      ply: m.ply,
      pct: evalToWinPercent(m.evalCpAfter, m.evalMateAfter),
      classification: m.classification,
    })),
  ];

  const maxPly = Math.max(1, points.length - 1);
  const toX = (ply: number) => (ply / maxPly) * width;
  const toY = (pct: number) => height - (pct / 100) * height;

  const lineCoords = points.map((p) => `${toX(p.ply).toFixed(1)},${toY(p.pct).toFixed(1)}`).join(' ');
  const areaCoords = `0,${height} ${lineCoords} ${width},${height}`;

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
};
