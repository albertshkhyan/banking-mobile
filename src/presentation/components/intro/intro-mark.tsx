import LottieView from 'lottie-react-native';
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { BankBuildingIcon } from '../../../shared/ui';
import { INTRO_LAYOUT } from './intro-timing';

const MARK = require('../../../../assets/lottie/intro-mark.json');
const MARK_REDUCED = require('../../../../assets/lottie/intro-mark-reduced.json');

export type IntroMarkProps = {
  reduced: boolean;
  /** Called when the mark is on screen and can start; may be called more than once. */
  onReady: () => void;
  /** Set to true to start playback. */
  playing: boolean;
  /** Draw the finished mark without animating (used when the Lottie failed to load). */
  failed: boolean;
  onFailure: () => void;
};

/**
 * The bank mark building itself: tile, ripple, foundation, columns, roof, then a pulse.
 * Plays assets/lottie/intro-mark.json, or the calmer intro-mark-reduced.json.
 * Laid out as the 88 dp tile; the 160 dp Lottie canvas overhangs it for the ripple.
 *
 * Readiness comes from the first layout as well as onAnimationLoaded, because in Expo Go on iOS
 * (lottie-react-native 7.3) onAnimationLoaded never fires.
 */
export function IntroMark({ reduced, onReady, playing, failed, onFailure }: IntroMarkProps) {
  const ref = useRef<LottieView>(null);

  useEffect(() => {
    if (playing) ref.current?.play();
  }, [playing]);

  return (
    <View style={styles.tile}>
      {failed ? (
        <View style={styles.staticTile}>
          <BankBuildingIcon size={48} color="#FFFFFF" />
        </View>
      ) : (
        <LottieView
          ref={ref}
          source={reduced ? MARK_REDUCED : MARK}
          autoPlay={false}
          loop={false}
          resizeMode="contain"
          style={styles.lottie}
          onLayout={onReady}
          onAnimationLoaded={onReady}
          onAnimationFailure={onFailure}
        />
      )}
    </View>
  );
}

const overhang = (INTRO_LAYOUT.lottie - INTRO_LAYOUT.tile) / 2;

const styles = StyleSheet.create({
  tile: {
    width: INTRO_LAYOUT.tile,
    height: INTRO_LAYOUT.tile,
  },
  lottie: {
    position: 'absolute',
    left: -overhang,
    top: -overhang,
    width: INTRO_LAYOUT.lottie,
    height: INTRO_LAYOUT.lottie,
  },
  staticTile: {
    flex: 1,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
