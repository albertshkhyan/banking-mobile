/**
 * Payment card entity. Pure domain, no framework imports.
 */

/** Looks a card can come in; the presentation layer maps each to its colours and materials. */
export const CARD_FINISHES = [
  'classic',
  'black',
  'rose-gold',
  'gold',
  'lavender',
  'navy',
  'silver',
  'forest',
] as const;

export type CardFinish = (typeof CARD_FINISHES)[number];

export type Card = {
  id: string;
  finish: CardFinish;
  /** Last 4 digits, always safe to show. */
  last4: string;
  /** Full number, digits only; shown only when the user reveals it. */
  fullNumber: string;
  holderName: string;
  expiryMonth: number;
  expiryYear: number;
  cvv: string;
};
