import {
  StyleSheet,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { BorderRadius, Colors, Spacing } from '../config/theme';
import { useThemeColor } from '../hooks/use-theme-color';
import { PressableScale, type PressableScaleProps } from '../motion';

import { ThemedText } from './themed-text';

/**
 * primaryInverted sits on the brand gradient, which is the same in light and dark mode, so it keeps
 * its light-mode colours: white with primary text (11.5:1). The dark theme's surface and primary
 * would make it dark blue on near-black (1.9:1).
 */
const INVERTED_BG = Colors.light.surface;
const INVERTED_TEXT = Colors.light.primary;

export type ButtonVariant =
  | 'primary'
  | 'primaryInverted'
  | 'secondary'
  | 'secondaryFilled'
  | 'link';

export type ButtonProps = Omit<PressableScaleProps, 'children'> & {
  variant?: ButtonVariant;
  title: string;
  onPress?: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  /** Optional style applied to the label text (e.g. link color on gradient) */
  labelStyle?: StyleProp<TextStyle>;
  /** Optional icon to show to the left of the title (e.g. fingerprint) */
  leftIcon?: React.ReactNode;
};

export function Button({
  variant = 'primary',
  title,
  style,
  disabled,
  labelStyle,
  leftIcon,
  ...rest
}: ButtonProps) {
  const isLink = variant === 'link';
  const primaryBg = useThemeColor({}, 'primary');
  const primaryContrast = useThemeColor({}, 'primaryContrast');
  const gradientEnd = useThemeColor({}, 'gradientEnd');
  return (
    <PressableScale
      style={
        [
          styles.base,
          variant === 'primary' && { backgroundColor: primaryBg },
          variant === 'primaryInverted' && { backgroundColor: INVERTED_BG },
          variant === 'secondary' && {
            backgroundColor: 'transparent',
            borderWidth: 2,
            borderColor: primaryBg,
          },
          variant === 'secondaryFilled' && { backgroundColor: gradientEnd },
          isLink && styles.link,
          leftIcon && styles.baseWithIcon,
          disabled && styles.disabled,
        ].filter(Boolean) as StyleProp<ViewStyle>
      }
      // Text links had no press feedback before PressableScale; keep them still.
      pressedScale={isLink ? 1 : undefined}
      disabled={disabled}
      accessibilityRole="button"
      {...rest}
    >
      {leftIcon ? (
        <View style={styles.labelRow}>
          <View style={styles.iconWrap}>{leftIcon}</View>
          <ThemedText
            type={isLink ? 'link' : 'buttonLabel'}
            style={[
              variant === 'primary' && { color: primaryContrast },
              variant === 'primaryInverted' && { color: INVERTED_TEXT },
              variant === 'secondary' && { color: primaryBg },
              variant === 'secondaryFilled' && { color: primaryContrast },
              isLink && styles.labelLink,
              labelStyle as StyleProp<TextStyle>,
            ]}
          >
            {title}
          </ThemedText>
        </View>
      ) : (
        <ThemedText
          type={isLink ? 'link' : 'buttonLabel'}
          style={[
            variant === 'primary' && { color: primaryContrast },
            variant === 'primaryInverted' && { color: INVERTED_TEXT },
            variant === 'secondary' && { color: primaryBg },
            variant === 'secondaryFilled' && { color: primaryContrast },
            isLink && styles.labelLink,
            labelStyle as StyleProp<TextStyle>,
          ]}
        >
          {title}
        </ThemedText>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xl,
    minHeight: 52,
    borderRadius: BorderRadius.lg,
  },
  baseWithIcon: {
    flexDirection: 'row',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconWrap: {
    marginRight: Spacing.sm,
  },
  link: {
    backgroundColor: 'transparent',
    minHeight: undefined,
    paddingVertical: Spacing.sm,
  },
  disabled: {
    opacity: 0.5,
  },
  labelLink: {
    fontWeight: '400',
  },
});
