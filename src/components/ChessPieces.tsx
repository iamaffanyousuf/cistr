import React, { useId } from 'react';
import { PieceThemeId } from '../types/chess';

export type PieceCode =
  | 'wK'
  | 'wQ'
  | 'wR'
  | 'wB'
  | 'wN'
  | 'wP'
  | 'bK'
  | 'bQ'
  | 'bR'
  | 'bB'
  | 'bN'
  | 'bP';

interface SidePalette {
  gradTop: string;
  gradMid: string;
  gradBot: string;
  stroke: string;
  strokeWidth: number;
  detail: string;
  detailOpacity: number;
  eye: string;
  specular: string;
  specularOpacity: number;
  rimHighlight: string;
  rimOpacity: number;
  fillOpacity: number;
  dropShadow: string;
}

interface PieceThemeSpec {
  white: SidePalette;
  black: SidePalette;
  glassSheen?: boolean;
  woodGrain?: boolean;
  goldTrim?: boolean;
}

const PIECE_THEME_SPECS: Record<PieceThemeId, PieceThemeSpec> = {
  classic: {
    white: {
      gradTop: '#ffffff',
      gradMid: '#f2ede1',
      gradBot: '#d7cfbe',
      stroke: '#2b2824',
      strokeWidth: 1.55,
      detail: '#2b2824',
      detailOpacity: 0.42,
      eye: '#25221e',
      specular: '#ffffff',
      specularOpacity: 0.65,
      rimHighlight: '#ffffff',
      rimOpacity: 0.55,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 1.6px 1.8px rgba(0, 0, 0, 0.32))',
    },
    black: {
      gradTop: '#57534d',
      gradMid: '#302d2a',
      gradBot: '#151412',
      stroke: '#0b0a09',
      strokeWidth: 1.55,
      detail: '#d9d3c7',
      detailOpacity: 0.68,
      eye: '#f2ede1',
      specular: '#9a948a',
      specularOpacity: 0.42,
      rimHighlight: '#b0a99e',
      rimOpacity: 0.28,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 1.8px 2px rgba(0, 0, 0, 0.5))',
    },
  },
  classic_2: {
    white: {
      gradTop: '#fffdf7',
      gradMid: '#f7f3e6',
      gradBot: '#e4decb',
      stroke: '#161513',
      strokeWidth: 1.65,
      detail: '#161513',
      detailOpacity: 0.72,
      eye: '#161513',
      specular: '#ffffff',
      specularOpacity: 0.5,
      rimHighlight: '#ffffff',
      rimOpacity: 0.4,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 1.4px 1.4px rgba(0, 0, 0, 0.28))',
    },
    black: {
      gradTop: '#45423f',
      gradMid: '#232120',
      gradBot: '#100f0e',
      stroke: '#090808',
      strokeWidth: 1.65,
      detail: '#ebe6dc',
      detailOpacity: 0.85,
      eye: '#f7f3e6',
      specular: '#858079',
      specularOpacity: 0.35,
      rimHighlight: '#c7c1b7',
      rimOpacity: 0.34,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 1.6px 1.8px rgba(0, 0, 0, 0.48))',
    },
  },
  wooden: {
    woodGrain: true,
    white: {
      gradTop: '#fae6be',
      gradMid: '#e5be7c',
      gradBot: '#be8a45',
      stroke: '#4e3114',
      strokeWidth: 1.5,
      detail: '#633f1b',
      detailOpacity: 0.58,
      eye: '#3e240c',
      specular: '#fff5de',
      specularOpacity: 0.58,
      rimHighlight: '#fff6e3',
      rimOpacity: 0.45,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 1.8px 2px rgba(25, 14, 5, 0.4))',
    },
    black: {
      gradTop: '#804c31',
      gradMid: '#4e2918',
      gradBot: '#241007',
      stroke: '#140804',
      strokeWidth: 1.5,
      detail: '#d9a473',
      detailOpacity: 0.72,
      eye: '#f4d3aa',
      specular: '#c78c5d',
      specularOpacity: 0.42,
      rimHighlight: '#d49a6a',
      rimOpacity: 0.3,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 2px 2.2px rgba(0, 0, 0, 0.52))',
    },
  },
  glass: {
    glassSheen: true,
    white: {
      gradTop: '#ffffff',
      gradMid: '#dceeff',
      gradBot: '#9dc4e6',
      stroke: '#446685',
      strokeWidth: 1.35,
      detail: '#466a8c',
      detailOpacity: 0.58,
      eye: '#2d4b69',
      specular: '#ffffff',
      specularOpacity: 0.85,
      rimHighlight: '#ffffff',
      rimOpacity: 0.78,
      fillOpacity: 0.9,
      dropShadow: 'drop-shadow(0 2px 2.4px rgba(15, 32, 54, 0.36))',
    },
    black: {
      gradTop: '#6480a6',
      gradMid: '#2a3a54',
      gradBot: '#0f1624',
      stroke: '#0a0f1a',
      strokeWidth: 1.4,
      detail: '#b8dcff',
      detailOpacity: 0.76,
      eye: '#e1f1ff',
      specular: '#b8dcff',
      specularOpacity: 0.55,
      rimHighlight: '#96c4f5',
      rimOpacity: 0.48,
      fillOpacity: 0.94,
      dropShadow: 'drop-shadow(0 2px 2.6px rgba(0, 0, 0, 0.52))',
    },
  },
  royal_marble: {
    goldTrim: true,
    white: {
      gradTop: '#ffffff',
      gradMid: '#ece8df',
      gradBot: '#cdc6b8',
      stroke: '#40382e',
      strokeWidth: 1.5,
      detail: '#b38b39',
      detailOpacity: 0.88,
      eye: '#383026',
      specular: '#ffffff',
      specularOpacity: 0.72,
      rimHighlight: '#ffffff',
      rimOpacity: 0.58,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 1.7px 2px rgba(0, 0, 0, 0.35))',
    },
    black: {
      gradTop: '#47454c',
      gradMid: '#232126',
      gradBot: '#0d0c0f',
      stroke: '#070608',
      strokeWidth: 1.5,
      detail: '#e0bc66',
      detailOpacity: 0.88,
      eye: '#f3d587',
      specular: '#9d98a6',
      specularOpacity: 0.4,
      rimHighlight: '#d9b764',
      rimOpacity: 0.34,
      fillOpacity: 1,
      dropShadow: 'drop-shadow(0 2px 2.2px rgba(0, 0, 0, 0.55))',
    },
  },
};

interface ChessPieceProps {
  piece: PieceCode;
  pieceThemeId?: PieceThemeId;
  className?: string;
}

export const ChessPieceSvg: React.FC<ChessPieceProps> = ({
  piece,
  pieceThemeId = 'classic',
  className = 'w-full h-full',
}) => {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const spec = PIECE_THEME_SPECS[pieceThemeId] || PIECE_THEME_SPECS.classic;
  const isWhite = piece[0] === 'w';
  const pal = isWhite ? spec.white : spec.black;
  const type = piece[1];

  const bodyGradId = `${uid}-body`;
  const sheenGradId = `${uid}-sheen`;
  const clipId = `${uid}-clip`;
  const bodyFill = `url(#${bodyGradId})`;

  const renderDefs = (clipShape: React.ReactNode) => (
    <defs>
      <linearGradient id={bodyGradId} x1="14%" y1="8%" x2="88%" y2="94%">
        <stop offset="0%" stopColor={pal.gradTop} stopOpacity={pal.fillOpacity} />
        <stop offset="48%" stopColor={pal.gradMid} stopOpacity={pal.fillOpacity} />
        <stop offset="100%" stopColor={pal.gradBot} stopOpacity={pal.fillOpacity} />
      </linearGradient>
      {(spec.glassSheen || spec.woodGrain) && (
        <>
          <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={spec.glassSheen ? 0.34 : 0.14} />
            <stop offset="42%" stopColor="#ffffff" stopOpacity={spec.glassSheen ? 0.08 : 0.03} />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clipId}>{clipShape}</clipPath>
        </>
      )}
    </defs>
  );

  const renderMaterialOverlay = () => {
    if (spec.glassSheen) {
      return (
        <g clipPath={`url(#${clipId})`} pointerEvents="none">
          <polygon points="4,4 28,4 14,42 4,42" fill={`url(#${sheenGradId})`} />
        </g>
      );
    }
    if (spec.woodGrain) {
      return (
        <g
          clipPath={`url(#${clipId})`}
          fill="none"
          stroke={isWhite ? '#9c6b2d' : '#160904'}
          strokeWidth="0.9"
          opacity={isWhite ? 0.16 : 0.32}
          pointerEvents="none"
        >
          <path d="M12 12c4 7 2 16-2 26" />
          <path d="M21 8c3 9 2 20-1 31" />
          <path d="M29 11c3 8 3 18 1 28" />
        </g>
      );
    }
    return null;
  };

  switch (type) {
    case 'P': {
      const mainPath =
        'M22.5 9.2c-2.3 0-4.15 1.85-4.15 4.15 0 .92.3 1.76.82 2.45-1.95 1.05-3.27 3.04-3.27 5.35 0 2.02.93 3.82 2.38 5.02-3.05 1.15-7.28 5.55-7.28 13.33h23c0-7.78-4.23-12.18-7.28-13.33 1.45-1.2 2.38-3 2.38-5.02 0-2.31-1.32-4.3-3.27-5.35.52-.69.82-1.53.82-2.45 0-2.3-1.85-4.15-4.15-4.15z';
      return (
        <svg
          viewBox="0 0 45 45"
          className={className}
          style={{ filter: pal.dropShadow }}
          aria-hidden="true"
        >
          {renderDefs(<path d={mainPath} />)}
          <path
            d={mainPath}
            fill={bodyFill}
            stroke={pal.stroke}
            strokeWidth={pal.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {renderMaterialOverlay()}
          {/* Head specular crescent */}
          <path
            d="M20.2 11.4c.7-.6 1.8-.8 2.6-.5"
            fill="none"
            stroke={pal.specular}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity={pal.specularOpacity}
          />
          {/* Collar & base sculptural bands */}
          <path
            d="M17.6 25.8c2.8.85 7 .85 9.8 0"
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          />
          <path
            d="M13.8 36.6h17.4"
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          />
        </svg>
      );
    }

    case 'R': {
      const clipShape = (
        <>
          <path d="M9.5 39h26v-3.2h-26V39z" />
          <path d="M12.2 35.8v-3.8h20.6v3.8H12.2z" />
          <path d="M11.5 14.2V9.2h4v2.2h4.8V9.2h4.4v2.2h4.8V9.2h4v5l-2.6 2.8H14.1l-2.6-2.8z" />
          <path d="M30.9 17v12.5H14.1V17h16.8z" />
          <path d="M30.9 29.5l1.9 2.5H12.2l1.9-2.5h16.8z" />
        </>
      );
      return (
        <svg
          viewBox="0 0 45 45"
          className={className}
          style={{ filter: pal.dropShadow }}
          aria-hidden="true"
        >
          {renderDefs(clipShape)}
          <g
            fill={bodyFill}
            stroke={pal.stroke}
            strokeWidth={pal.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9.5 39h26v-3.2h-26V39z" />
            <path d="M12.2 35.8v-3.8h20.6v3.8H12.2z" />
            <path d="M30.9 29.5l1.9 2.5H12.2l1.9-2.5" />
            <path d="M30.9 17v12.5H14.1V17" />
            <path d="M33.5 14.2l-2.6 2.8H14.1l-2.6-2.8" />
            <path d="M11.5 14.2V9.2h4v2.2h4.8V9.2h4.4v2.2h4.8V9.2h4v5" />
          </g>
          {renderMaterialOverlay()}
          {/* Crisp inner masonry lines */}
          <g
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          >
            <path d="M12.5 14.3h20" />
            <path d="M15 17.1h15" />
            <path d="M15 29.5h15" />
            <path d="M13 35.7h19" />
          </g>
          {/* Left turret rim highlight */}
          <path
            d="M15.8 18.6v9.2"
            fill="none"
            stroke={pal.rimHighlight}
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity={pal.rimOpacity}
          />
        </svg>
      );
    }

    case 'N': {
      const clipShape = (
        <>
          <path d="M22 9.8c10.5 1 16.5 8.1 16 29.2H14.8c0-9 9.8-6.4 7.8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3" />
        </>
      );
      return (
        <svg
          viewBox="0 0 45 45"
          className={className}
          style={{ filter: pal.dropShadow }}
          aria-hidden="true"
        >
          {renderDefs(clipShape)}
          <g
            fill={bodyFill}
            stroke={pal.stroke}
            strokeWidth={pal.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22 9.8c10.5 1 16.5 8.1 16 29.2H14.8c0-9 9.8-6.4 7.8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          </g>
          {renderMaterialOverlay()}
          {/* Nostril & Eye */}
          <circle cx="9.2" cy="25.6" r="0.75" fill={pal.eye} opacity="0.82" />
          <ellipse
            cx="15.2"
            cy="15.5"
            rx="1.25"
            ry="1"
            transform="rotate(-24 15.2 15.5)"
            fill={pal.eye}
          />
          {/* Flowing mane contour & sculpted base */}
          <path
            d="M27.6 13.6c4.2 3.4 6.2 9.8 6.1 21.8"
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          />
          <path
            d="M31 15.8c2.7 3.2 4.2 8.2 4.3 15.5"
            fill="none"
            stroke={pal.rimHighlight}
            strokeWidth="1"
            strokeLinecap="round"
            opacity={pal.rimOpacity}
          />
          <path
            d="M15.8 36.7h21.2"
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          />
        </svg>
      );
    }

    case 'B': {
      const clipShape = (
        <>
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.4" />
        </>
      );
      return (
        <svg
          viewBox="0 0 45 45"
          className={className}
          style={{ filter: pal.dropShadow }}
          aria-hidden="true"
        >
          {renderDefs(clipShape)}
          <g
            fill={bodyFill}
            stroke={pal.stroke}
            strokeWidth={pal.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.4" />
          </g>
          {renderMaterialOverlay()}
          {/* Crisp Bishop miter cross & collar engravings */}
          <g
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          >
            <path d="M17.8 26.2h9.4" />
            <path d="M15.4 30h14.2" />
            <path d="M22.5 15.6v4.8" />
            <path d="M20.2 18h4.6" />
          </g>
          {/* Specular brow rim on left side of miter */}
          <path
            d="M17.3 19.6c.4-3.1 2-5.4 4-6.7"
            fill="none"
            stroke={pal.rimHighlight}
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity={pal.rimOpacity}
          />
        </svg>
      );
    }

    case 'Q': {
      const clipShape = (
        <>
          <circle cx="6.2" cy="12" r="2.1" />
          <circle cx="14" cy="9" r="2.1" />
          <circle cx="22.5" cy="7.8" r="2.1" />
          <circle cx="31" cy="9" r="2.1" />
          <circle cx="38.8" cy="12" r="2.1" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.4-12.3L31 24.8l-.3-13.9-5.2 13.4-3-14.3-3 14.3-5.2-13.4L14 24.8 6.6 13.7 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
        </>
      );
      return (
        <svg
          viewBox="0 0 45 45"
          className={className}
          style={{ filter: pal.dropShadow }}
          aria-hidden="true"
        >
          {renderDefs(clipShape)}
          <g
            fill={bodyFill}
            stroke={pal.stroke}
            strokeWidth={pal.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="6.2" cy="12" r="2.1" />
            <circle cx="14" cy="9" r="2.1" />
            <circle cx="22.5" cy="7.8" r="2.1" />
            <circle cx="31" cy="9" r="2.1" />
            <circle cx="38.8" cy="12" r="2.1" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.4-12.3L31 24.8l-.3-13.9-5.2 13.4-3-14.3-3 14.3-5.2-13.4L14 24.8 6.6 13.7 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          </g>
          {renderMaterialOverlay()}
          {/* Refined coronet & pedestal engraving lines */}
          <g
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          >
            <path d="M11.5 29.8c4-1 18-1 22 0" />
            <path d="M12.2 33.4c6-1 14.6-1 20.6 0" />
            <path d="M11.2 36.3c6.5-.9 16.1-.9 22.6 0" />
          </g>
          {spec.goldTrim && (
            <g fill={pal.detail} opacity={0.9}>
              <circle cx="14" cy="9" r="0.9" />
              <circle cx="22.5" cy="7.8" r="0.95" />
              <circle cx="31" cy="9" r="0.9" />
            </g>
          )}
        </svg>
      );
    }

    case 'K':
    default: {
      const clipShape = (
        <>
          <path d="M22.5 24.5s4.5-7.3 3-10.3c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.3 3 10.3" />
          <path d="M11.5 37c5.5 3.4 15.5 3.4 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
        </>
      );
      return (
        <svg
          viewBox="0 0 45 45"
          className={className}
          style={{ filter: pal.dropShadow }}
          aria-hidden="true"
        >
          {renderDefs(clipShape)}
          {/* Royal cross finial */}
          <path
            d="M22.5 11.7V5.8M19.8 8h5.4"
            fill="none"
            stroke={pal.stroke}
            strokeWidth={pal.strokeWidth + 0.35}
            strokeLinecap="round"
          />
          {spec.goldTrim && (
            <path
              d="M22.5 11.2V6.1M20.1 8h4.8"
              fill="none"
              stroke={pal.detail}
              strokeWidth="1"
              strokeLinecap="round"
            />
          )}
          <g
            fill={bodyFill}
            stroke={pal.stroke}
            strokeWidth={pal.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22.5 24.5s4.5-7.3 3-10.3c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.3 3 10.3" />
            <path d="M11.5 37c5.5 3.4 15.5 3.4 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          </g>
          {renderMaterialOverlay()}
          {/* Crisp crown & pedestal curved bands */}
          <g
            fill="none"
            stroke={pal.detail}
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity={pal.detailOpacity}
          >
            <path d="M11.6 30c5.5-2.9 15.3-2.9 20.8 0" />
            <path d="M11.6 33.5c5.5-2.9 15.3-2.9 20.8 0" />
            <path d="M11.6 37c5.5-2.9 15.3-2.9 20.8 0" />
          </g>
          {/* Left crown arch rim highlight */}
          <path
            d="M8.8 22.8c.4-3.1 3.3-4.8 6.4-4.2"
            fill="none"
            stroke={pal.rimHighlight}
            strokeWidth="1.05"
            strokeLinecap="round"
            opacity={pal.rimOpacity}
          />
        </svg>
      );
    }
  }
};
