import type { Card } from '../entities/card';
import type { CardRepository } from '../repositories/card-repository';
import type { Result } from '../../shared/types/result';

export type GetCards = (repo: CardRepository) => Promise<Result<Card[]>>;

export function createGetCards(): GetCards {
  return async (repo) => repo.getCards();
}
