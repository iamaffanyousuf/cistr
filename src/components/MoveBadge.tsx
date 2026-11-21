import React from 'react';
import { MoveClassification } from '../types/chess';

export interface ClassificationMeta {
  label: string;
  symbol: string;
  color: string;
  bgColor: string;
  textColor: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    color: '#1baca6',
    bgColor: '#1baca6',
    textColor: '#ffffff',
  },
  great: {
    label: 'Great',
    symbol: '!',
    color: '#5c8bb0',
    bgColor: '#5c8bb0',
    textColor: '#ffffff',
  },
  best: {
    label: 'Best',
    symbol: '★',
    color: '#96bc4b',
    bgColor: '#81b64c',
    textColor: '#ffffff',
  },
  excellent: {
    label: 'Excellent',
    symbol: '✓',
    color: '#96bc4b',
    bgColor: '#96bc4b',
    textColor: '#1e1c1a',
  },
  good: {
    label: 'Good',
    symbol: '•',
    color: '#88a86b',
    bgColor: '#75915b',
    textColor: '#ffffff',
  },
  book: {
    label: 'Book',
    symbol: 'B',
    color: '#c29b6c',
    bgColor: '#a8845a',
    textColor: '#ffffff',
  },
  forced: {
    label: 'Forced',
    symbol: '→',
    color: '#95918a',
    bgColor: '#78746d',
    textColor: '#ffffff',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#f7c045',
    bgColor: '#e5a92b',
    textColor: '#1e1c1a',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    color: '#e6912c',
    bgColor: '#e68422',
    textColor: '#ffffff',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    color: '#ca3431',
    bgColor: '#ca3431',
    textColor: '#ffffff',
  },
};

interface MoveBadgeProps {
  classification: MoveClassification;
  size?: 'sm' | 'md';
}

export const MoveBadge: React.FC<MoveBadgeProps> = React.memo(({ classification, size = 'sm' }) => {
  const meta = CLASSIFICATION_META[classification];
  const dim = size === 'sm' ? 'w-4 h-4 text-[9px]' : 'w-5 h-5 text-[10px]';

  return (
    <span
      title={meta.label}
      aria-label={meta.label}
      className={`inline-flex items-center justify-center rounded-full font-bold leading-none select-none shrink-0 shadow-sm ${dim}`}
      style={{ backgroundColor: meta.bgColor, color: meta.textColor }}
    >
      {classification === 'book' ? (
        <svg viewBox="0 0 16 16" className="w-2.5 h-2.5" fill="currentColor" aria-hidden="true">
          <path d="M3 2.5A1.5 1.5 0 0 1 4.5 1H13v12.5a1 1 0 0 1-1 1H4.5A1.5 1.5 0 0 1 3 13V2.5zm1.5-.5a.5.5 0 0 0-.5.5V12h8V2H4.5z" />
        </svg>
      ) : classification === 'best' ? (
        <svg viewBox="0 0 16 16" className="w-2.5 h-2.5" fill="currentColor" aria-hidden="true">
          <path d="M8 1.4l2 4.1 4.5.6-3.3 3.2.8 4.5L8 11.7l-4 2.1.8-4.5L1.5 6.1 6 5.5z" />
        </svg>
      ) : classification === 'excellent' ? (
        <svg viewBox="0 0 16 16" className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3.5 8.5l3 3 6-6.5" />
        </svg>
      ) : (
        meta.symbol
      )}
    </span>
  );
});
