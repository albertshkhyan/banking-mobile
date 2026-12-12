import { useMutation, useQueryClient } from '@tanstack/react-query';

import { getRepos, getUseCases } from '../../core/di/factory';
import type { Card } from '../../domain/entities/card';
import { CARDS_QUERY_KEY } from '../../shared/lib/query-keys';

export interface SetCardFrozenVariables {
  cardId: string;
  frozen: boolean;
}

/**
 * Freezes or unfreezes a card. Not optimistic: the cards query takes the status from the server's
 * answer, so whatever shows the status (the ice, the "Frozen" label) follows what the server
 * confirmed. While it runs, `variables` says which card and which way, for in-progress states.
 */
export function useCardFreezeMutation() {
  const queryClient = useQueryClient();
  const { cardRepo } = getRepos();
  const { setCardFrozen } = getUseCases();

  return useMutation({
    mutationKey: ['cards', 'set-frozen'],
    mutationFn: async ({ cardId, frozen }: SetCardFrozenVariables) => {
      const result = await setCardFrozen(cardRepo, cardId, frozen);
      if (result.ok) return result.value;
      throw new Error(result.error.message);
    },
    onSuccess: (confirmed) => {
      queryClient.setQueryData<Card[]>(CARDS_QUERY_KEY, (cards) =>
        cards?.map((card) => (card.id === confirmed.id ? { ...card, status: confirmed.status } : card))
      );
    },
  });
}
