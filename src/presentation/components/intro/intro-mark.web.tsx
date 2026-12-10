import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { BankBuildingIcon } from '../../../shared/ui';
import { EASE_OUT_CUBIC, INTRO_LAYOUT } from './intro-timing';
import type { IntroMarkProps } from './intro-mark';

/**
 * Web fallback for the intro mark. lottie-react-native needs @lottiefiles/dotlottie-react on web;
 * rather than ship that for one animation, web shows the finished mark with a simple fade and
 * scale-in. Native platforms play the Lottie.
 */
export function IntroMark({ reduced, onReady, playing }: IntroMarkProps) {
  const opacity = useSharedValue(0);
  const scale = useSharedValue(reduced ? 1 : 0.9);

  useEffect(() => {
    onReady();
  }, [onReady]);

  useEffect(() => {
    if (!playing) return;
    const config = { duration: reduced ? 300 : 400, easing: EASE_OUT_CUBIC, reduceMotion: ReduceMotion.Never };
    opacity.value = withTiming(1, config);
    scale.value = withTiming(1, config);
  }, [playing, reduced, opacity, scale]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={[styles.tile, style]}>
      <BankBuildingIcon size={48} color="#FFFFFF" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: INTRO_LAYOUT.tile,
    height: INTRO_LAYOUT.tile,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
