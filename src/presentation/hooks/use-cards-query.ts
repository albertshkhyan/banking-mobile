import { queryOptions, useQuery } from '@tanstack/react-query';
import { getRepos, getUseCases } from '../../core/di/factory';
import type { Card } from '../../domain/entities/card';
import { CACHE_MAX_AGE_MS } from '../../core/providers/query-persistence';
import { CARDS_QUERY_KEY } from '../../shared/lib/query-keys';

/**
 * The cards query. It is the one query persisted between launches (see query-persistence.ts),
 * so it must stay in memory at least as long as the persisted copy is valid.
 */
export function cardsQueryOptions() {
  const { cardRepo } = getRepos();
  const { getCards } = getUseCases();
  return queryOptions({
    queryKey: CARDS_QUERY_KEY,
    queryFn: async () => {
      const result = await getCards(cardRepo);
      if (result.ok) return result.value;
      throw new Error(result.error.message);
    },
    gcTime: CACHE_MAX_AGE_MS,
  });
}

export function useCardsQuery() {
  return useQuery(cardsQueryOptions());
}

/** The card with `cardId`, or the first card when there is no such id (e.g. a stale link). */
export function selectCard(cards: Card[] | undefined, cardId?: string): Card | undefined {
  if (!cards?.length) return undefined;
  return cards.find((card) => card.id === cardId) ?? cards[0];
}
