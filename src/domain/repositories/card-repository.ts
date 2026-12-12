import type { Card } from '../entities/card';
import type { Result } from '../../shared/types/result';

/**
 * Domain interface. Implemented in data layer.
 */
export type CardRepository = {
  getCards: () => Promise<Result<Card[]>>;
  /** Freezes or unfreezes a card; resolves with the card as the server now has it. */
  setCardFrozen: (cardId: string, frozen: boolean) => Promise<Result<Card>>;
};
