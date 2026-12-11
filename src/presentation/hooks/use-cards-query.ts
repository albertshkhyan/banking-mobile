import { useQuery } from '@tanstack/react-query';
import { getRepos, getUseCases } from '../../core/di/factory';
import type { Card } from '../../domain/entities/card';

const CARDS_QUERY_KEY = ['cards'] as const;

export function useCardsQuery() {
  const { cardRepo } = getRepos();
  const { getCards } = getUseCases();

  return useQuery({
    queryKey: CARDS_QUERY_KEY,
    queryFn: async () => {
      const result = await getCards(cardRepo);
      if (result.ok) return result.value;
      throw new Error(result.error.message);
    },
  });
}

/** The card with `cardId`, or the first card when there is no such id (e.g. a stale link). */
export function selectCard(cards: Card[] | undefined, cardId?: string): Card | undefined {
  if (!cards?.length) return undefined;
  return cards.find((card) => card.id === cardId) ?? cards[0];
}
