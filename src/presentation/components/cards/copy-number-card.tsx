import { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, ZoomIn } from 'react-native-reanimated';
import { Toast } from 'toastify-react-native';

import { ThemedText } from '../../../shared/ui';
import { BorderRadius, Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { EASE_OUT_BACK, EASE_OUT_CUBIC, MOTION, PressableScale } from '../../../shared/motion';

const C = MOTION.confirm;
const CHECK_COLOR = '#059669';

export interface CopyNumberCardProps {
  /** Card number to copy (e.g. formatted "4242 4242 4242 4242" or digits only) */
  cardNumber: string;
  /** No number to copy yet, e.g. a cached card still refreshing. */
  disabled?: boolean;
}

function formatForClipboard(value: string): string {
  const digits = value.replace(/\D/g, '');
  const groups: string[] = [];
  for (let i = 0; i < digits.length; i += 4) {
    groups.push(digits.slice(i, i + 4));
  }
  return groups.join(' ');
}

export function CopyNumberCard({ cardNumber, disabled = false }: CopyNumberCardProps) {
  const surface = useThemeColor({}, 'surface');
  const primary = useThemeColor({}, 'primary');
  const textSecondary = useThemeColor({}, 'textSecondary');
  // Counts copies, so a second copy during the confirmation restarts its hold; 0 = not showing.
  const [copies, setCopies] = useState(0);
  const copied = copies > 0;

  // "Confirm" element motion: the copy icon gives way to a check that pops in, holds, and returns.
  useEffect(() => {
    if (copies === 0) return;
    const id = setTimeout(() => setCopies(0), C.popMs + C.holdMs);
    return () => clearTimeout(id);
  }, [copies]);

  const handleCopy = useCallback(async () => {
    const text = formatForClipboard(cardNumber);
    if (!text) return;
    try {
      await Clipboard.setStringAsync(text);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      setCopies((n) => n + 1);
      Toast.success('Copied to clipboard');
    } catch {
      // Clipboard not available (e.g. web in some contexts)
    }
  }, [cardNumber]);

  return (
    <View style={[styles.root, { backgroundColor: surface }]}>
      <View style={styles.header}>
        <ThemedText type="label" style={styles.title}>
          Copy Number
        </ThemedText>
        <PressableScale
          onPress={handleCopy}
          disabled={disabled}
          pressedScale={0.9}
          style={styles.copyButton}
          accessibilityLabel="Copy card number"
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          accessibilityHint={disabled ? 'Available once the card has loaded' : undefined}
        >
          <LayoutAnimationConfig skipEntering>
            {copied ? (
              <Animated.View
                key="check"
                entering={ZoomIn.duration(C.popMs).easing(EASE_OUT_BACK)}
                exiting={FadeOut.duration(C.backMs)}
              >
                <Ionicons name="checkmark" size={22} color={CHECK_COLOR} />
              </Animated.View>
            ) : (
              <Animated.View key="copy" entering={FadeIn.duration(C.backMs).easing(EASE_OUT_CUBIC)}>
                <Ionicons name="copy-outline" size={22} color={disabled ? textSecondary : primary} />
              </Animated.View>
            )}
          </LayoutAnimationConfig>
        </PressableScale>
      </View>
      <ThemedText type="caption" style={[styles.subtitle, { color: textSecondary }]}>
        Copy to clipboard
      </ThemedText>
    </View>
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
  },
  title: {
    fontSize: 14,
  },
  copyButton: {
    padding: Spacing.xs,
  },
  subtitle: {
    fontSize: 13,
    marginTop: Spacing.sm,
  },
});
