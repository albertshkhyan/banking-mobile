import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { MOTION } from '../../../shared/motion';

const TRACK_WIDTH = 36;
const TRACK_HEIGHT = 20;
const THUMB_SIZE = 16;
const TRACK_RADIUS = TRACK_HEIGHT / 2;
const THUMB_OFFSET = (TRACK_HEIGHT - THUMB_SIZE) / 2;
const THUMB_TRAVEL = TRACK_WIDTH - THUMB_SIZE - 2 * THUMB_OFFSET;

const TRACK_OFF_COLOR = '#E0E0E0';
const THUMB_SHADOW = {
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.2,
  shadowRadius: 4,
  elevation: 2,
};

export interface CardStatusToggleProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel?: string;
}

const STRETCH = MOTION.toggle.stretchDp;

/**
 * Switch following the "toggle" element motion (motion/elements): the thumb springs across in
 * 300 ms, stretches 4 dp at mid-travel, and the track colour follows the same progress. With
 * Reduce Motion on, the spring completes at once.
 */
export function CardStatusToggle({
  value,
  onValueChange,
  accessibilityLabel,
}: CardStatusToggleProps) {
  const primary = useThemeColor({}, 'primary');
  const position = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    position.value = withSpring(value ? 1 : 0, MOTION.toggle.spring);
  }, [value, position]);

  const trackStyle = useAnimatedStyle(
    () => ({
      backgroundColor: interpolateColor(
        Math.min(Math.max(position.value, 0), 1),
        [0, 1],
        [TRACK_OFF_COLOR, primary],
      ),
    }),
    [primary]
  );

  const thumbStyle = useAnimatedStyle(() => {
    const p = Math.min(Math.max(position.value, 0), 1);
    // Wider in the middle of the travel; the left edge shifts back by the same amount times p,
    // so the thumb stays inside the track at both ends.
    const extra = STRETCH * Math.sin(Math.PI * p);
    return {
      width: THUMB_SIZE + extra,
      transform: [{ translateX: p * THUMB_TRAVEL - extra * p }],
    };
  });

  const toggle = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined);
    onValueChange(!value);
  };

  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      style={styles.pressable}
    >
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.View
          style={[
            styles.thumb,
            thumbStyle,
            THUMB_SHADOW,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: {
    alignSelf: 'center',
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_RADIUS,
    justifyContent: 'center',
    paddingHorizontal: THUMB_OFFSET,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#FFFFFF',
  },
});
