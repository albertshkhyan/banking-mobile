import { View, StyleSheet } from 'react-native';

import { Card, ThemedText } from '../../../shared/ui';
import { Spacing } from '../../../shared/config/theme';
import { PressableScale, Reveal } from '../../../shared/motion';
import { TransactionRow } from './transaction-row';
import type { Transaction } from '../../../domain/entities/transaction';

export interface RecentTransactionsSectionProps {
  transactions: Transaction[];
  onViewAll: () => void;
  /** Entrance order of the section header; the rows follow one step each. */
  revealIndex?: number;
}

export function RecentTransactionsSection({
  transactions,
  onViewAll,
  revealIndex = 0,
}: RecentTransactionsSectionProps) {
  return (
    <View style={styles.section}>
      <Reveal index={revealIndex} style={styles.sectionHeader}>
        <ThemedText type="heading">Recent Transactions</ThemedText>
        <PressableScale onPress={onViewAll} accessibilityRole="link">
          <ThemedText type="link">View All</ThemedText>
        </PressableScale>
      </Reveal>
      {transactions.length === 0 ? (
        <Reveal index={revealIndex + 1}>
          <Card variant="surface" style={styles.emptyCard}>
            <ThemedText type="default" lightColor="#6B7280" darkColor="#9CA3AF">
              No recent transactions
            </ThemedText>
          </Card>
        </Reveal>
      ) : (
        <Card variant="surface" style={styles.transactionsCard}>
          {transactions.map((t, i) => (
            <Reveal key={t.id} index={revealIndex + 1 + i}>
              <TransactionRow transaction={t} />
            </Reveal>
          ))}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: Spacing.xl,
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  emptyCard: { alignItems: 'center', paddingVertical: Spacing.xxl },
  transactionsCard: { paddingVertical: Spacing.sm },
});
