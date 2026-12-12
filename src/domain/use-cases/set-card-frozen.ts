import type { Card } from '../entities/card';
import type { CardRepository } from '../repositories/card-repository';
import type { Result } from '../../shared/types/result';

export type SetCardFrozen = (repo: CardRepository, cardId: string, frozen: boolean) => Promise<Result<Card>>;

/** Freeze (frozen = true) or unfreeze a card. The returned card carries the status the server confirmed. */
export function createSetCardFrozen(): SetCardFrozen {
  return async (repo, cardId, frozen) => repo.setCardFrozen(cardId, frozen);
}
