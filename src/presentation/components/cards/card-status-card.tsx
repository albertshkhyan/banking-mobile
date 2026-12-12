import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, LayoutAnimationConfig, ZoomIn } from 'react-native-reanimated';

import type { CardStatus } from '../../../domain/entities/card';
import { ThemedText } from '../../../shared/ui';
import { BorderRadius, Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { EASE_OUT_BACK, EASE_OUT_CUBIC, MOTION, PressableScale } from '../../../shared/motion';
import type { FrostPending } from './card-3d/card-frost';

const ICON_BUTTON = 32;

export interface CardStatusCardProps {
  /** The status the server last confirmed. */
  status: CardStatus;
  /** A freeze or unfreeze waiting for the server. */
  pending: FrostPending;
  /** Asks to freeze an active card or unfreeze a frozen one. */
  onToggleFreeze: () => void;
  /** No card loaded yet. */
  disabled?: boolean;
}

/**
 * The card's status with its Freeze / Unfreeze action: the whole tile is the button. The label
 * says "Frozen" only once the server has confirmed; while a request runs it says "Freezing…" or
 * "Unfreezing…" and the tile does not take another press.
 */
export function CardStatusCard({ status, pending, onToggleFreeze, disabled = false }: CardStatusCardProps) {
  const surface = useThemeColor({}, 'surface');
  const textSecondary = useThemeColor({}, 'textSecondary');
  const ice = useThemeColor({}, 'ice');
  const iceSoft = useThemeColor({}, 'iceSoft');

  const frozen = status === 'frozen';
  const busy = pending !== null;
  const action = frozen ? 'Unfreeze card' : 'Freeze card';
  const label = pending === 'freeze' ? 'Freezing…' : pending === 'unfreeze' ? 'Unfreezing…' : frozen ? 'Frozen' : 'Active';
  const labelKey = pending ?? status;
  const statusIcon = frozen ? 'snow' : 'lock-open-outline';
  const statusColor = frozen && !busy ? ice : textSecondary;

  return (
    <PressableScale
      onPress={onToggleFreeze}
      disabled={disabled || busy}
      haptic="light"
      style={[styles.root, { backgroundColor: surface }]}
      accessibilityRole="button"
      accessibilityLabel={action}
      accessibilityValue={{ text: label }}
      accessibilityState={{ disabled: disabled || busy, busy }}
      accessibilityHint={frozen ? 'Allows payments with this card again' : 'Declines every payment until you unfreeze it'}
    >
      <View style={styles.header}>
        <ThemedText type="label" style={styles.title}>
          {action}
        </ThemedText>
        <View style={[styles.iconButton, { backgroundColor: iceSoft }]}>
          {busy ? (
            <ActivityIndicator size="small" color={ice} />
          ) : (
            <LayoutAnimationConfig skipEntering>
              <Animated.View
                key={frozen ? 'thaw' : 'freeze'}
                entering={ZoomIn.duration(MOTION.confirm.popMs).easing(EASE_OUT_BACK)}
              >
                <Ionicons name={frozen ? 'sunny-outline' : 'snow-outline'} size={18} color={ice} />
              </Animated.View>
            </LayoutAnimationConfig>
          )}
        </View>
      </View>
      {/* The icon and the label change with a small pop when the status flips (not on mount). */}
      <LayoutAnimationConfig skipEntering>
        <View style={styles.subtitleRow}>
          <Animated.View key={statusIcon} entering={ZoomIn.duration(MOTION.confirm.popMs).easing(EASE_OUT_BACK)}>
            <Ionicons name={statusIcon} size={14} color={statusColor} />
          </Animated.View>
          <Animated.View key={labelKey} entering={FadeIn.duration(MOTION.value.fadeInMs).easing(EASE_OUT_CUBIC)}>
            <ThemedText
              type="caption"
              style={[styles.subtitle, { color: statusColor }, frozen && !busy && styles.subtitleFrozen]}
            >
              {label}
            </ThemedText>
          </Animated.View>
        </View>
      </LayoutAnimationConfig>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: Spacing.lg,
    borderRadius: BorderRadius.md,
    minHeight: 88,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  title: {
    fontSize: 14,
    flexShrink: 1,
  },
  iconButton: {
    width: ICON_BUTTON,
    height: ICON_BUTTON,
    borderRadius: ICON_BUTTON / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  subtitle: {
    fontSize: 13,
  },
  subtitleFrozen: {
    fontWeight: '600',
  },
});
