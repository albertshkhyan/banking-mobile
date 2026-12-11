import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated from 'react-native-reanimated';

import { Colors, Spacing } from '../../shared/config/theme';
import { useThemeColor } from '../../shared/hooks/use-theme-color';
import { Reveal, SkeletonHandoff, SkipEntrances } from '../../shared/motion';
import { useMeQuery } from '../hooks/use-me-query';
import { useAccountsSummaryQuery } from '../hooks/use-accounts-summary-query';
import { useUnreadCountQuery } from '../hooks/use-unread-count-query';
import { useRecentTransactionsQuery } from '../hooks/use-recent-transactions-query';
import {
  BalanceCard,
  HomeErrorState,
  HomeHeader,
  HomeSkeleton,
  RecentTransactionsSection,
  useHandPullEntrance,
} from '../components/home';

const RECENT_TRANSACTIONS_LIMIT = 5;

/**
 * Home dashboard: welcome header, balance card, notification badge, recent transactions.
 * Composes home components; data from GET /me, /accounts/summary, /notifications/unread-count, /transactions.
 * Pull to refresh refetches all four; a changed balance rolls to its new value on the card.
 * While the first load runs, a skeleton of the screen shimmers in its place, then fades out over
 * the content as it arrives (shared/motion/skeleton).
 * The first visit of a session plays the hand-pull entrance (components/home/hand-pull): the
 * content waits low, a hand grips the surface and pulls it up into place.
 */
export function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [balanceVisible, setBalanceVisible] = useState(false);
  const gradientStart =
    useThemeColor({}, 'gradientStart') ?? Colors.light.gradientStart;
  const gradientEnd =
    useThemeColor({}, 'gradientEnd') ?? Colors.light.gradientEnd;

  const meQuery = useMeQuery();
  const summaryQuery = useAccountsSummaryQuery();
  const unreadQuery = useUnreadCountQuery();
  const transactionsQuery = useRecentTransactionsQuery(RECENT_TRANSACTIONS_LIMIT);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        meQuery.refetch(),
        summaryQuery.refetch(),
        unreadQuery.refetch(),
        transactionsQuery.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const isLoading =
    meQuery.isLoading ||
    summaryQuery.isLoading ||
    unreadQuery.isLoading ||
    transactionsQuery.isLoading;
  const error =
    meQuery.error ?? summaryQuery.error ?? unreadQuery.error ?? transactionsQuery.error;

  const firstName = meQuery.data?.firstName ?? '';
  const summary = summaryQuery.data;
  const unreadCount = unreadQuery.data ?? 0;
  const transactions = transactionsQuery.data ?? [];
  const entrance = useHandPullEntrance(!isLoading && !error, String(gradientStart));

  if (!isLoading && error) {
    return (
      <>
        <StatusBar style="light" />
        <HomeErrorState
          message={(error as Error).message}
          paddingTop={insets.top}
          backgroundColor={gradientStart}
        />
      </>
    );
  }

  return (
    <View style={styles.wrapper}>
      <StatusBar style="light" />
      {entrance.backdrop}
      {!isLoading && (
        <SafeAreaView style={styles.wrapper} edges={['left', 'right', 'bottom']}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                tintColor={String(gradientStart)}
                colors={[String(gradientStart)]}
              />
            }
          >
            <SkipEntrances skip={entrance.active}>
              <Animated.View style={entrance.contentStyle} onLayout={entrance.onContentLayout}>
                <LinearGradient
                  colors={[String(gradientStart), String(gradientEnd)]}
                  style={[styles.gradientBlock, { paddingTop: insets.top }]}
                >
                  <Reveal index={0}>
                    <HomeHeader
                      firstName={firstName}
                      unreadCount={unreadCount}
                      onNotificationsPress={() => router.push('/(tabs)/settings')}
                    />
                  </Reveal>
                  {summary && (
                    <Reveal index={1}>
                      <BalanceCard
                        summary={summary}
                        balanceVisible={balanceVisible}
                        onToggleVisibility={() => setBalanceVisible((v) => !v)}
                      />
                    </Reveal>
                  )}
                </LinearGradient>
                <RecentTransactionsSection
                  transactions={transactions}
                  onViewAll={() => router.push('/(tabs)/accounts')}
                  revealIndex={2}
                />
              </Animated.View>
            </SkipEntrances>
          </ScrollView>
        </SafeAreaView>
      )}
      <SkeletonHandoff visible={isLoading}>
        <HomeSkeleton
          gradientStart={String(gradientStart)}
          gradientEnd={String(gradientEnd)}
          offsetY={entrance.holdOffsetDp}
        />
      </SkeletonHandoff>
      {entrance.overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: Spacing.xxl },
  gradientBlock: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xxl,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
  },
});
