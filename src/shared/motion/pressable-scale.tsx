import * as Haptics from 'expo-haptics';
import type { Ref } from 'react';
import {
  Platform,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type View,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { EASE_OUT_QUAD, MOTION } from './motion-tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const P = MOTION.press;

export type PressHaptic = 'selection' | 'light';

export type PressableScaleProps = Omit<PressableProps, 'style'> & {
  ref?: Ref<View>;
  style?: StyleProp<ViewStyle>;
  /** Scale while held; 0.97 by default. */
  pressedScale?: number;
  /** Haptic on press (native only). None by default. */
  haptic?: PressHaptic;
};

function playHaptic(kind: PressHaptic) {
  if (Platform.OS === 'web') return;
  // Devices without haptics reject; a missed tap is fine.
  const done =
    kind === 'selection'
      ? Haptics.selectionAsync()
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  done.catch(() => undefined);
}

/**
 * Pressable that dips to 0.97 while held and springs back on release. The scale runs on the UI
 * thread; a release mid-dip springs from wherever it is. With Reduce Motion on, the dip and the
 * return are instant, so the feedback stays without the movement.
 */
export function PressableScale({
  ref,
  style,
  pressedScale = P.scale,
  haptic,
  disabled,
  onPressIn,
  onPressOut,
  onPress,
  ...rest
}: PressableScaleProps) {
  const scale = useSharedValue(1);

  const handlePressIn = (e: GestureResponderEvent) => {
    scale.value = withTiming(pressedScale, { duration: P.inMs, easing: EASE_OUT_QUAD });
    onPressIn?.(e);
  };
  const handlePressOut = (e: GestureResponderEvent) => {
    scale.value = withSpring(1, P.release);
    onPressOut?.(e);
  };
  const handlePress = (e: GestureResponderEvent) => {
    if (haptic) playHaptic(haptic);
    onPress?.(e);
  };

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      ref={ref}
      {...rest}
      disabled={disabled}
      onPressIn={disabled ? onPressIn : handlePressIn}
      onPressOut={disabled ? onPressOut : handlePressOut}
      onPress={handlePress}
      style={[style, animatedStyle]}
    />
  );
}
