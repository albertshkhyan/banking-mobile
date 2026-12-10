import { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '../../../shared/ui';
import { BorderRadius, Spacing } from '../../../shared/config/theme';
import { EASE_OUT_CUBIC, MOTION, PressableScale } from '../../../shared/motion';
import { MaskedBalanceDots } from './masked-balance-dots';
import type { AccountsSummary } from '../../../domain/entities/accounts-summary';

const BALANCE_CARD_GRADIENT = ['#1A3C8B', '#0E7490'] as const;
const V = MOTION.value;

function formatCurrency(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface BalanceCardProps {
  summary: AccountsSummary;
  balanceVisible: boolean;
  onToggleVisibility: () => void;
}

/**
 * Balance card. Revealing the balance follows the "value" element motion (motion/elements): the
 * masked dots shrink away, then the amounts rise 6 dp and count up from zero over 700 ms. Hiding
 * brings the dots back with a short stagger. With Reduce Motion on, the amounts fade in at their
 * final value. The card's own entrance is the screen's Reveal.
 */
export function BalanceCard({
  summary,
  balanceVisible,
  onToggleVisibility,
}: BalanceCardProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(balanceVisible ? 1 : 0);
  const [count, setCount] = useState(balanceVisible ? 1 : 0);

  useEffect(() => {
    const never = ReduceMotion.Never;
    if (!balanceVisible) {
      progress.value = 0;
      setCount(0);
      return;
    }
    progress.value = 0;
    if (reduced) {
      setCount(1);
      progress.value = withTiming(1, { duration: V.fadeInMs, easing: EASE_OUT_CUBIC, reduceMotion: never });
      return;
    }
    progress.value = withDelay(
      V.maskOutMs,
      withTiming(1, { duration: V.countMs, easing: EASE_OUT_CUBIC, reduceMotion: never }),
      never,
    );
  }, [balanceVisible, reduced, progress]);

  // The count is text, so it updates on the JS thread; it only runs for the 700 ms of the reveal.
  useAnimatedReaction(
    () => progress.value,
    (p, previous) => {
      if (!reduced && p !== previous) runOnJS(setCount)(p);
    },
    [reduced],
  );

  const rise = reduced ? 0 : V.riseDp;
  const fadeEnd = reduced ? 1 : V.fadeInMs / V.countMs;
  const amountStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, fadeEnd], [0, 1], 'clamp'),
    transform: [{ translateY: (1 - progress.value) * rise }],
  }));

  return (
    <View style={styles.wrap}>
      <LayoutAnimationConfig skipEntering>
      <View style={styles.card}>
        <LinearGradient
          colors={[...BALANCE_CARD_GRADIENT]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.gradientFill}
        />
        <View style={styles.content}>
          <View style={styles.topRow}>
            <ThemedText type="label" style={styles.totalBalanceLabel}>
              Total Balance
            </ThemedText>
            <PressableScale
              onPress={onToggleVisibility}
              haptic="selection"
              pressedScale={0.9}
              style={styles.eyeButton}
              accessibilityLabel={balanceVisible ? 'Hide balance' : 'Show balance'}
              accessibilityRole="button"
            >
              <Ionicons
                name={balanceVisible ? 'eye-outline' : 'eye-off-outline'}
                size={24}
                color="#FFF"
              />
            </PressableScale>
          </View>
          {balanceVisible ? (
            <Animated.View style={amountStyle}>
              <ThemedText type="displayTitle" style={styles.balanceAmount} numberOfLines={1}>
                ${formatCurrency(summary.totalBalance * count)}
              </ThemedText>
            </Animated.View>
          ) : (
            <MaskedBalanceDots variant="default" />
          )}
          <ThemedText type="caption" style={styles.availableFundsLabel}>
            Available funds
          </ThemedText>
          {balanceVisible ? (
            <Animated.View style={amountStyle}>
              <ThemedText type="defaultSemiBold" style={styles.availableAmount} numberOfLines={1}>
                ${formatCurrency(summary.availableFunds * count)} {summary.currency}
              </ThemedText>
            </Animated.View>
          ) : (
            <MaskedBalanceDots variant="small" />
          )}
        </View>
      </View>
      </LayoutAnimationConfig>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: Spacing.sm },
  card: {
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
  },
  gradientFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  content: { padding: Spacing.xl },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  totalBalanceLabel: {
    color: '#E0F2FE',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  eyeButton: { padding: Spacing.xs },
  balanceAmount: {
    color: '#FFF',
    fontVariant: ['tabular-nums'],
    marginBottom: Spacing.lg,
    letterSpacing: 0.5,
  },
  availableFundsLabel: {
    color: '#7DD3FC',
    fontSize: 13,
    marginTop: Spacing.xs,
  },
  availableAmount: {
    color: '#FFF',
    fontVariant: ['tabular-nums'],
    marginTop: Spacing.xs,
    fontSize: 15,
    fontWeight: '600',
  },
});
