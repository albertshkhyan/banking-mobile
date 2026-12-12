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

/**
 * Whether the card can be used. A frozen card declines every payment until it is unfrozen; its
 * details stay visible. The server owns this value: the app shows what the server last confirmed.
 */
export type CardStatus = 'active' | 'frozen';

export type Card = {
  id: string;
  finish: CardFinish;
  /** Last 4 digits, always safe to show. */
  last4: string;
  /**
   * Full number, digits only; shown only when the user reveals it. Empty while a cached copy of
   * the card refreshes: secrets are never written to the on-device cache (see redactCardSecrets).
   */
  fullNumber: string;
  holderName: string;
  expiryMonth: number;
  expiryYear: number;
  /** Security code. Empty while a cached copy refreshes, like `fullNumber`. */
  cvv: string;
  status: CardStatus;
};

/** The card without its secrets: what may be cached on the device between launches. */
export function redactCardSecrets(card: Card): Card {
  return { ...card, fullNumber: '', cvv: '' };
}
