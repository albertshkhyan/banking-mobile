import type { CardFinish } from '../../../domain/entities/card';

/**
 * How each card finish looks, in 3D (body material, printed text, label tint) and in 2D (the
 * gradient of the flip card and of the loading placeholder).
 *
 * The 3D model's base texture is the classic blue card. Every other finish draws the body as a
 * plain material in the finish's colour and lays the chip, strip and panels over it from
 * assets/models/card/card-overlay.png; the labels ("CARD HOLDER", …) come from
 * card-overlay-labels.png, white, tinted with `labelColor`. See motion/scripts/card-overlay.py.
 */
export interface CardFinishStyle {
  /** Spoken name, e.g. "Gold card ending in 8431". */
  label: string;
  /** Body colour (sRGB). Unused by 'classic', whose body is the textured gradient. */
  color: string;
  /** With the studio environment; without one the model scales it down, like the chip. */
  metalness: number;
  roughness: number;
  /** Printed text: the embossed number and the holder / expiry. */
  ink: { embossed: string; printed: string };
  /** Tint of the small labels. */
  labelColor: string;
  /** Top → bottom gradient for the 2D card and the loading placeholder. */
  gradient: readonly [string, string];
}

const LIGHT_INK = { embossed: '#E8ECF4', printed: '#FFFFFF' } as const;
const DARK_INK = { embossed: '#2A2622', printed: '#1F1B17' } as const;
const LIGHT_LABEL = '#9AA3B2';
const DARK_LABEL = '#4B4740';

export const CARD_FINISH_STYLES: Record<CardFinish, CardFinishStyle> = {
  classic: {
    label: 'Blue',
    color: '#1E3F85',
    metalness: 0,
    roughness: 1,
    ink: LIGHT_INK,
    labelColor: '#82A6BE',
    gradient: ['#1E3F85', '#2E7A8B'],
  },
  black: {
    label: 'Black',
    color: '#15171C',
    metalness: 0.75,
    roughness: 0.3,
    ink: LIGHT_INK,
    labelColor: LIGHT_LABEL,
    gradient: ['#2A2D34', '#0E1014'],
  },
  'rose-gold': {
    label: 'Rose gold',
    color: '#C78C7C',
    metalness: 0.9,
    roughness: 0.3,
    ink: DARK_INK,
    labelColor: DARK_LABEL,
    gradient: ['#E0ABA0', '#B37A6A'],
  },
  gold: {
    label: 'Gold',
    color: '#D1A64B',
    metalness: 0.95,
    roughness: 0.28,
    ink: DARK_INK,
    labelColor: DARK_LABEL,
    gradient: ['#E9C56E', '#B98E33'],
  },
  lavender: {
    label: 'Lavender',
    color: '#B9A7E0',
    metalness: 0.1,
    roughness: 0.5,
    ink: DARK_INK,
    labelColor: DARK_LABEL,
    gradient: ['#CDBFEC', '#9F8BCC'],
  },
  navy: {
    label: 'Navy',
    color: '#152A5C',
    metalness: 0.35,
    roughness: 0.45,
    ink: LIGHT_INK,
    labelColor: LIGHT_LABEL,
    gradient: ['#213E7E', '#0F1F45'],
  },
  silver: {
    label: 'Silver',
    color: '#C9CDD4',
    metalness: 0.95,
    roughness: 0.3,
    ink: DARK_INK,
    labelColor: DARK_LABEL,
    gradient: ['#E3E6EB', '#AEB4BE'],
  },
  forest: {
    label: 'Forest',
    color: '#1F4D3A',
    metalness: 0.3,
    roughness: 0.5,
    ink: LIGHT_INK,
    labelColor: LIGHT_LABEL,
    gradient: ['#2C6A50', '#153527'],
  },
};
