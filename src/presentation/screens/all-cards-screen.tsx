import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import type { Card } from '../../domain/entities/card';
import { Spacing } from '../../shared/config/theme';
import { Button, ThemedText, ThemedView } from '../../shared/ui';
import { CardCarousel3D, CardPlaceholder, CardsScreenHeader } from '../components/cards';
import { useCardsQuery } from '../hooks/use-cards-query';

const SCREEN_PADDING = 24;

/**
 * Every card, as 3D models on a vertical wheel in one canvas. Swiping turns the wheel; the
 * button makes the card in front the active one and returns to the Cards tab.
 */
export function AllCardsScreen() {
  const router = useRouter();
  const { cardId } = useLocalSearchParams<{ cardId?: string }>();
  const cardsQuery = useCardsQuery();
  const cards = cardsQuery.data;

  const select = useCallback(
    (card: Card) => router.navigate({ pathname: '/(tabs)/cards', params: { cardId: card.id } }),
    [router]
  );

  return (
    <SafeAreaView style={styles.wrapper} edges={['top', 'bottom']}>
      <ThemedView style={styles.container}>
        <View style={styles.header}>
          <CardsScreenHeader title="All cards" />
        </View>
        {cardsQuery.isError ? (
          <View style={styles.message}>
            <ThemedText type="subtitle" style={styles.messageText}>
              {cardsQuery.error.message}
            </ThemedText>
            <Button title="Try again" variant="link" onPress={() => cardsQuery.refetch()} />
          </View>
        ) : cards?.length ? (
          <CardCarousel3D cards={cards} featuredId={cardId} onSelect={select} />
        ) : (
          <View style={styles.loading}>
            <CardPlaceholder />
          </View>
        )}
      </ThemedView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
  container: { flex: 1 },
  header: { paddingHorizontal: SCREEN_PADDING },
  loading: { flex: 1, justifyContent: 'center', paddingHorizontal: SCREEN_PADDING },
  message: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SCREEN_PADDING,
    gap: Spacing.md,
  },
  messageText: { textAlign: 'center' },
});
