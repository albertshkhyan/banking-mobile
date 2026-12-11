import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '../../shared/config/theme';
import { useThemeColor } from '../../shared/hooks/use-theme-color';
import { MOTION, Reveal, SkeletonHandoff, SkipEntrances } from '../../shared/motion';
import { ThemedText, ThemedView } from '../../shared/ui';
import {
  AccountCard,
  AccountFilterChips,
  AccountTransactions,
  AccountsErrorState,
  AccountsSkeleton,
  AccountsTotalCard,
} from '../components/accounts';
import { useAccountsQuery } from '../hooks/use-accounts-query';
import { useRecentTransactionsQuery } from '../hooks/use-recent-transactions-query';

const TRANSACTIONS_LIMIT = 30;

/**
 * Accounts: the total across accounts (hidden until the eye is tapped) split by account, a card per
 * account, and the latest transactions, filtered by account with the chips or by tapping a card.
 * Data from GET /accounts and /transactions; pull to refresh refetches both. The first load shows
 * a skeleton that fades out over the content (shared/motion/skeleton).
 */
export function AccountsScreen() {
  const insets = useSafeAreaInsets();
  const primary = useThemeColor({}, 'primary');
  const accountsQuery = useAccountsQuery();
  const transactionsQuery = useRecentTransactionsQuery(TRANSACTIONS_LIMIT);
  const [balanceVisible, setBalanceVisible] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const isLoading = accountsQuery.isLoading || transactionsQuery.isLoading;
  const error = accountsQuery.error ?? transactionsQuery.error;

  // While the skeleton fades out, the content under it mounts without its own rise-in: the
  // hand-off is the entrance. Rows that arrive later (a new filter) still rise in.
  const [handingOff, setHandingOff] = useState(isLoading);
  if (isLoading && !handingOff) setHandingOff(true);
  useEffect(() => {
    if (isLoading || !handingOff) return;
    const id = setTimeout(() => setHandingOff(false), MOTION.skeleton.outMs);
    return () => clearTimeout(id);
  }, [isLoading, handingOff]);

  const refetchAll = () => Promise.all([accountsQuery.refetch(), transactionsQuery.refetch()]);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await refetchAll();
    } finally {
      setRefreshing(false);
    }
  };

  const accounts = accountsQuery.data ?? [];
  const selected = accounts.find((a) => a.id === selectedId) ?? null;
  const transactions = (transactionsQuery.data ?? []).filter(
    (t) => !selected || t.accountId === selected.id,
  );
  const toggleAccount = (id: string) => setSelectedId((current) => (current === id ? null : id));

  return (
    <ThemedView style={styles.wrapper}>
      {!isLoading && error ? (
        <View style={[styles.wrapper, { paddingTop: insets.top }]}>
          <AccountsErrorState message={(error as Error).message} onRetry={() => void refetchAll()} />
        </View>
      ) : null}

      {!isLoading && !error ? (
        <ScrollView
          style={styles.wrapper}
          contentContainerStyle={[styles.content, { paddingTop: insets.top + Spacing.xl }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={String(primary)}
              colors={[String(primary)]}
            />
          }
        >
          <SkipEntrances skip={handingOff}>
            <Reveal index={0} style={styles.header}>
              <ThemedText type="screenTitle">Accounts</ThemedText>
              <ThemedText type="caption" lightColor="#6B7280" darkColor="#9CA3AF">
                {accounts.length === 1 ? '1 account' : `${accounts.length} accounts`}
              </ThemedText>
            </Reveal>

            <Reveal index={1}>
              <AccountsTotalCard
                accounts={accounts}
                balanceVisible={balanceVisible}
                onToggleVisibility={() => setBalanceVisible((v) => !v)}
              />
            </Reveal>

            <Reveal index={2} style={styles.sectionHeader}>
              <ThemedText type="heading">Your accounts</ThemedText>
            </Reveal>
            <View style={styles.accounts}>
              {accounts.map((account, i) => (
                <Reveal key={account.id} index={3 + i}>
                  <AccountCard
                    account={account}
                    index={i}
                    balanceVisible={balanceVisible}
                    selected={account.id === selectedId}
                    onPress={() => toggleAccount(account.id)}
                  />
                </Reveal>
              ))}
            </View>

            <Reveal index={3 + accounts.length} style={styles.sectionHeader}>
              <ThemedText type="heading">Transactions</ThemedText>
            </Reveal>
            <Reveal index={4 + accounts.length} style={styles.chips}>
              <AccountFilterChips accounts={accounts} selectedId={selectedId} onSelect={setSelectedId} />
            </Reveal>
            <AccountTransactions transactions={transactions} accountName={selected?.name ?? null} />
          </SkipEntrances>
        </ScrollView>
      ) : null}

      <SkeletonHandoff visible={isLoading} style={{ paddingTop: insets.top }}>
        <AccountsSkeleton />
      </SkeletonHandoff>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
  content: { paddingHorizontal: Spacing.xl, paddingBottom: Spacing.xxl },
  header: { marginBottom: Spacing.xl },
  sectionHeader: { marginTop: Spacing.xxl, marginBottom: Spacing.md },
  accounts: { gap: Spacing.md },
  chips: { marginBottom: Spacing.md },
});
