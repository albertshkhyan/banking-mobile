import { Pressable, ScrollView, StyleSheet } from 'react-native';

import type { Card } from '../../../../domain/entities/card';
import { Spacing } from '../../../../shared/config/theme';
import { CARD_FINISH_STYLES } from '../card-finishes';
import { DebitCreditFlipCard } from '../debit-credit-flip-card';

export interface CardListFallbackProps {
  cards: Card[];
  onSelect: (card: Card) => void;
}

/** If WebGL or the model can't load: the 2D cards in a list, each in its finish. */
export function CardListFallback({ cards, onSelect }: CardListFallbackProps) {
  return (
    <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
      {cards.map((card) => {
        const style = CARD_FINISH_STYLES[card.finish];
        return (
          <Pressable
            key={card.id}
            onPress={() => onSelect(card)}
            accessibilityRole="button"
            accessibilityLabel={`${style.label} card ending in ${card.last4}, ${card.holderName}${card.status === 'frozen' ? ', frozen' : ''}`}
          >
            <DebitCreditFlipCard data={card} gradient={style.gradient} ink={style.ink.printed} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
    gap: Spacing.lg,
  },
});
