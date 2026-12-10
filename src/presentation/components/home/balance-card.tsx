import { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '../../../shared/ui';
import { BorderRadius, Spacing, Typography } from '../../../shared/config/theme';
import { EASE_OUT_CUBIC, MOTION, PressableScale, RollingNumber } from '../../../shared/motion';
import { MaskedBalanceDots } from './masked-balance-dots';
import type { AccountsSummary } from '../../../domain/entities/accounts-summary';

const BALANCE_CARD_GRADIENT = ['#1A3C8B', '#0E7490'] as const;
const V = MOTION.value;
const T = MOTION.ticker;
const AMOUNT_COLOR = '#FFF';
/** Tints for a balance that went up or down; both read on the card's blue gradient. */
const TINT_UP = '#86EFAC';
const TINT_DOWN = '#FCA5A5';
const ROLL_IN = { delayMs: V.maskOutMs, durationMs: V.countMs };

function formatCurrency(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * The amount's colour: when `value` changes it tints green (up) or red (down) in 150 ms, holds
 * 600 ms and returns to white in 400 ms. Colour, not movement, so it stays with Reduce Motion on.
 */
function useChangeTint(value: number): { color: string; ms: number } {
  const previous = useRef(value);
  const [tint, setTint] = useState({ color: AMOUNT_COLOR, ms: 0 });
  useEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (value === before) return;
    setTint({ color: value > before ? TINT_UP : TINT_DOWN, ms: T.tintInMs });
    const back = setTimeout(
      () => setTint({ color: AMOUNT_COLOR, ms: T.tintOutMs }),
      T.tintInMs + T.tintHoldMs,
    );
    return () => clearTimeout(back);
  }, [value]);
  return tint;
}

export interface BalanceCardProps {
  summary: AccountsSummary;
  balanceVisible: boolean;
  onToggleVisibility: () => void;
}

/**
 * Balance card. Revealing the balance follows the "value" element motion (motion/elements): the
 * masked dots shrink away, then the amounts rise 6 dp while their digits roll up from zero over
 * 700 ms. Hiding brings the dots back with a short stagger. When the balance changes (a refresh),
 * the changed digits roll to the new value and the amount tints for a moment (motion/balance-ticker).
 * With Reduce Motion on, the amounts fade in at their final value and change in place. The card's
 * own entrance is the screen's Reveal.
 */
export function BalanceCard({
  summary,
  balanceVisible,
  onToggleVisibility,
}: BalanceCardProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(balanceVisible ? 1 : 0);
  const totalTint = useChangeTint(summary.totalBalance);
  const availableTint = useChangeTint(summary.availableFunds);

  useEffect(() => {
    const never = ReduceMotion.Never;
    if (!balanceVisible) {
      progress.value = 0;
      return;
    }
    progress.value = 0;
    if (reduced) {
      progress.value = withTiming(1, { duration: V.fadeInMs, easing: EASE_OUT_CUBIC, reduceMotion: never });
      return;
    }
    progress.value = withDelay(
      V.maskOutMs,
      withTiming(1, { duration: V.countMs, easing: EASE_OUT_CUBIC, reduceMotion: never }),
      never,
    );
  }, [balanceVisible, reduced, progress]);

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
            <Animated.View style={[styles.balanceWrap, amountStyle]}>
              <RollingNumber
                value={`$${formatCurrency(summary.totalBalance)}`}
                style={styles.balanceAmount}
                color={totalTint.color}
                colorMs={totalTint.ms}
                rollIn={ROLL_IN}
              />
            </Animated.View>
          ) : (
            <MaskedBalanceDots variant="default" />
          )}
          <ThemedText type="caption" style={styles.availableFundsLabel}>
            Available funds
          </ThemedText>
          {balanceVisible ? (
            <Animated.View style={[styles.availableWrap, amountStyle]}>
              <RollingNumber
                value={`$${formatCurrency(summary.availableFunds)} ${summary.currency}`}
                style={styles.availableAmount}
                color={availableTint.color}
                colorMs={availableTint.ms}
                rollIn={ROLL_IN}
              />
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
  balanceWrap: { marginBottom: Spacing.lg },
  balanceAmount: {
    ...Typography.displayTitle,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.5,
  },
  availableFundsLabel: {
    color: '#7DD3FC',
    fontSize: 13,
    marginTop: Spacing.xs,
  },
  availableWrap: { marginTop: Spacing.xs },
  availableAmount: {
    ...Typography.body,
    fontVariant: ['tabular-nums'],
    fontSize: 15,
    fontWeight: '600',
  },
});
