import {
  BoardTheme,
  BoardThemeId,
  PieceTheme,
  PieceThemeId,
  SoundTheme,
  SoundThemeId,
} from '../types/chess';

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  walnut: {
    id: 'walnut',
    name: 'Walnut Wood',
    light: '#ead6b3',
    dark: '#ad7d52',
    coordLight: '#8c5f38',
    coordDark: '#f4e5c8',
    highlightFrom: 'rgba(245, 198, 66, 0.45)',
    highlightTo: 'rgba(245, 198, 66, 0.58)',
    woodGrain: true,
  },
  classic_green: {
    id: 'classic_green',
    name: 'Classic Green',
    light: '#ebecd0',
    dark: '#739552',
    coordLight: '#5a783d',
    coordDark: '#ebecd0',
    highlightFrom: 'rgba(246, 246, 105, 0.52)',
    highlightTo: 'rgba(186, 202, 43, 0.62)',
  },
  mahogany: {
    id: 'mahogany',
    name: 'Mahogany Wood',
    light: '#e3c49a',
    dark: '#824930',
    coordLight: '#683823',
    coordDark: '#f0d8b8',
    highlightFrom: 'rgba(247, 194, 72, 0.42)',
    highlightTo: 'rgba(247, 194, 72, 0.56)',
    woodGrain: true,
  },
  tournament_slate: {
    id: 'tournament_slate',
    name: 'Tournament Slate',
    light: '#c9cfd8',
    dark: '#576273',
    coordLight: '#424b59',
    coordDark: '#d9dfe8',
    highlightFrom: 'rgba(129, 182, 76, 0.44)',
    highlightTo: 'rgba(129, 182, 76, 0.58)',
  },
  ocean_blue: {
    id: 'ocean_blue',
    name: 'Ocean Blue',
    light: '#dee3e6',
    dark: '#4c7596',
    coordLight: '#3a5d7a',
    coordDark: '#eef2f5',
    highlightFrom: 'rgba(247, 210, 74, 0.44)',
    highlightTo: 'rgba(247, 210, 74, 0.58)',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Club',
    light: '#e0e7e1',
    dark: '#3b7355',
    coordLight: '#2b5940',
    coordDark: '#ebf2ec',
    highlightFrom: 'rgba(245, 205, 75, 0.44)',
    highlightTo: 'rgba(245, 205, 75, 0.58)',
  },
};

export const BOARD_THEME_LIST: BoardTheme[] = Object.values(BOARD_THEMES);

export const PIECE_THEMES: Record<PieceThemeId, PieceTheme> = {
  classic: {
    id: 'classic',
    name: 'Classic',
    subtitle: 'Sculpted Staunton',
  },
  classic_2: {
    id: 'classic_2',
    name: 'Classic 2',
    subtitle: 'Tournament Print',
  },
  wooden: {
    id: 'wooden',
    name: 'Wooden',
    subtitle: 'Boxwood & Rosewood',
  },
  glass: {
    id: 'glass',
    name: 'Glass',
    subtitle: 'Crystal & Obsidian',
  },
  royal_marble: {
    id: 'royal_marble',
    name: 'Marble Gold',
    subtitle: 'Carrara & Nero Onyx',
  },
};

export const PIECE_THEME_LIST: PieceTheme[] = Object.values(PIECE_THEMES);

export const SOUND_THEMES: Record<SoundThemeId, SoundTheme> = {
  melodic: {
    id: 'melodic',
    name: 'Melodic Chimes',
    subtitle: 'Warm marimba & bell tones',
  },
  velvet_piano: {
    id: 'velvet_piano',
    name: 'Velvet Piano',
    subtitle: 'Soft Rhodes & felt chords',
  },
  crystal_harp: {
    id: 'crystal_harp',
    name: 'Crystal Harp',
    subtitle: 'Airy pentatonic plucks',
  },
  classic_wood: {
    id: 'classic_wood',
    name: 'Classic Wood',
    subtitle: 'Acoustic board & chimes',
  },
};

export const SOUND_THEME_LIST: SoundTheme[] = Object.values(SOUND_THEMES);
