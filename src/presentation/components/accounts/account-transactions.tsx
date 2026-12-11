import { Ionicons } from '@expo/vector-icons';
import { StyleSheet } from 'react-native';

import type { Transaction } from '../../../domain/entities/transaction';
import { Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { Reveal } from '../../../shared/motion';
import { Card, ThemedText } from '../../../shared/ui';
import { TransactionRow } from '../home';

export interface AccountTransactionsProps {
  transactions: Transaction[];
  /** Name of the account filtered to, for the empty message; null when showing all. */
  accountName: string | null;
}

/** The filtered transaction list. Rows that arrive with a new filter rise in, one step apart. */
export function AccountTransactions({ transactions, accountName }: AccountTransactionsProps) {
  const muted = useThemeColor({}, 'textMuted');

  if (transactions.length === 0) {
    return (
      <Reveal>
        <Card variant="surface" style={styles.empty}>
          <Ionicons name="receipt-outline" size={28} color={muted} />
          <ThemedText type="default" lightColor="#6B7280" darkColor="#9CA3AF" style={styles.emptyText}>
            {accountName ? `No transactions on ${accountName} yet` : 'No transactions yet'}
          </ThemedText>
        </Card>
      </Reveal>
    );
  }

  return (
    <Card variant="surface" style={styles.list}>
      {transactions.map((t, i) => (
        <Reveal key={t.id} index={i}>
          <TransactionRow transaction={t} />
        </Reveal>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: Spacing.sm },
  empty: { alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.sm },
  emptyText: { textAlign: 'center' },
});
