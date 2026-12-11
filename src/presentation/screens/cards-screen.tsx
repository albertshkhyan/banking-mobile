import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, ThemedText, ThemedView } from '../../shared/ui';
import {
  CardActionPills,
  CardPlaceholder,
  CardStatusCard,
  CardsScreenHeader,
  CardTransactions,
  CopyNumberCard,
  DebitCreditCard3D,
  type CardTransactionItem,
} from '../components/cards';
import { Spacing } from '../../shared/config/theme';
import { Reveal } from '../../shared/motion';
import { selectCard, useCardsQuery } from '../hooks/use-cards-query';

const SCREEN_PADDING = 24;

const SAMPLE_TRANSACTIONS: CardTransactionItem[] = [
  { id: '1', title: 'Starbucks Coffee', subtitle: 'Today, 10:30 AM', amount: -8.5, icon: 'cafe-outline' },
  { id: '2', title: 'Salary Deposit', subtitle: 'Yesterday', amount: 5250, icon: 'card-outline' },
  { id: '3', title: 'Amazon Purchase', subtitle: 'Feb 12', amount: -156.42, icon: 'bag-outline' },
  { id: '4', title: 'Netflix Subscription', subtitle: 'Feb 11', amount: -15.99, icon: 'tv-outline' },
];

/**
 * The active card (GET /cards; `cardId` picks one, else the first) with its status, number,
 * actions and transactions. "All cards" opens the wheel of every card to pick another.
 */
export function CardsScreen() {
  const router = useRouter();
  const { cardId } = useLocalSearchParams<{ cardId?: string }>();
  const cardsQuery = useCardsQuery();
  const card = selectCard(cardsQuery.data, cardId);
  const [cardActive, setCardActive] = useState(true);

  const openAllCards = () =>
    router.push(card ? { pathname: '/all-cards', params: { cardId: card.id } } : '/all-cards');

  return (
    <SafeAreaView style={styles.wrapper} edges={['top']}>
      <ThemedView style={styles.container}>
        <CardsScreenHeader action={{ label: 'All cards', onPress: openAllCards }} />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {cardsQuery.isError ? (
            <View style={styles.message}>
              <ThemedText type="subtitle" style={styles.messageText}>
                {cardsQuery.error.message}
              </ThemedText>
              <Button title="Try again" variant="link" onPress={() => cardsQuery.refetch()} />
            </View>
          ) : !card ? (
            <View style={styles.cardSection}>
              <CardPlaceholder />
            </View>
          ) : (
            <>
              <View style={styles.cardSection}>
                {/* Keyed by card: picking another card on the wheel remounts it in its own finish. */}
                <DebitCreditCard3D key={card.id} data={card} finish={card.finish} bleed={SCREEN_PADDING} />
              </View>
              {/* Everything below the 3D card enters in order; the card has its own presentation. */}
              <Reveal index={0} style={styles.actionsRow}>
                <CardStatusCard active={cardActive} onToggle={setCardActive} />
                <View style={styles.actionsGap} />
                <CopyNumberCard cardNumber={card.fullNumber} disabled={!card.fullNumber} />
              </Reveal>
              <Reveal index={1} style={styles.pillsSection}>
                <CardActionPills />
              </Reveal>
              <Reveal index={2} style={styles.transactionsSection}>
                <CardTransactions transactions={SAMPLE_TRANSACTIONS} revealIndex={3} />
              </Reveal>
            </>
          )}
        </ScrollView>
      </ThemedView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
  container: { flex: 1, paddingHorizontal: SCREEN_PADDING },
  // Full-width scroll view (padding moved inside), so it doesn't clip the 3D card's bleed when it turns.
  scroll: { flex: 1, marginHorizontal: -SCREEN_PADDING },
  scrollContent: { paddingHorizontal: SCREEN_PADDING, paddingBottom: Spacing.xxl },
  // The 3D stage already adds vertical room around the card.
  cardSection: { width: '100%', marginTop: Spacing.sm },
  message: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.md },
  messageText: { textAlign: 'center' },
  actionsRow: {
    flexDirection: 'row',
    marginTop: Spacing.xl,
    width: '100%',
  },
  actionsGap: { width: Spacing.md },
  pillsSection: { marginTop: Spacing.xl, width: '100%' },
  transactionsSection: { marginTop: Spacing.xl, width: '100%' },
});
