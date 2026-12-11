import type { Card } from '../entities/card';
import type { Result } from '../../shared/types/result';

/**
 * Domain interface. Implemented in data layer.
 */
export type CardRepository = {
  getCards: () => Promise<Result<Card[]>>;
};
