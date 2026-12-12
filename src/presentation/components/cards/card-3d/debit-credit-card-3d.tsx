import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useIsFocused } from '@react-navigation/native';
import Animated, {
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import type { WebGLRenderer } from 'three';

import type { CardFinish } from '../../../../domain/entities/card';
import { ThemedText } from '../../../../shared/ui';
import { Spacing } from '../../../../shared/config/theme';
import { useThemeColor } from '../../../../shared/hooks';
import { CARD_FINISH_STYLES } from '../card-finishes';
import { DebitCreditFlipCard, type DebitCreditCardData } from '../debit-credit-flip-card';
import { displayCardNumber, formatCardExpiry } from '../card-display-format';
import { CardFrost, type FrostCue, type FrostPending } from './card-frost';
import { CARD_ASPECT, type CardFace } from './card-layout';
import { supportsEnvironment } from './card-environment';
import { CardMotion } from './card-motion';
import { CardScene } from './card-scene';
import { DeviceTilt } from './device-tilt';
import { Canvas } from './r3f';
import { createCardRenderer, isSoftwareRendered } from './software-rendering';

/** Stage height relative to the card's height: vertical room for the card to turn without clipping. */
const STAGE_HEIGHT_RATIO = 1.2;
/** Card frame inset (top and bottom) as a share of the stage height. */
const CARD_FRAME_INSET = `${((1 - 1 / STAGE_HEIGHT_RATIO) / 2) * 100}%` as const;
const PLACEHOLDER_RADIUS = 12;

const EYE_ICON_SIZE = 24;
const EYE_BUTTON_SIZE = 44;
const EYE_FROSTED_BG = 'rgba(255,255,255,0.22)';

/** expo-gl's GLView takes its MSAA setting from the renderer (iOS only), see createCardRenderer. */
const CARD_RENDERER = Platform.OS === 'ios' ? createCardRenderer : undefined;

export interface DebitCreditCard3DProps {
  data: DebitCreditCardData;
  /** The card's look (see ../card-finishes.ts); the textured blue card by default. */
  finish?: CardFinish;
  /**
   * Horizontal space (px) the 3D stage may extend past its container on each side, e.g. the
   * screen's padding, so the card has room to turn. At rest the card spans the container width.
   */
  bleed?: number;
  /** The status the server last confirmed: a frozen card is shown under ice. */
  frozen?: boolean;
  /**
   * A freeze or unfreeze waiting for the server. The ice starts to form (or crack) at once, holds
   * there, and completes only when `frozen` changes; if the request fails it plays back.
   */
  pending?: FrostPending;
}

/** expo-haptics for each moment of the freeze (native only; devices without haptics reject). */
function playFrostCue(cue: FrostCue) {
  if (Platform.OS === 'web') return;
  const played =
    cue === 'crackle'
      ? Haptics.selectionAsync()
      : cue === 'frozen'
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : cue === 'crack'
          ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid)
          : cue === 'shatter'
            ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
            : cue === 'thawed'
              ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)
              : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  played.catch(() => undefined);
}

/**
 * Interactive 3D card (the Meshy model): tap to flip, drag to turn, eye button to reveal details.
 * Freezes under ice when `frozen` (see card-frost.ts).
 */
export function DebitCreditCard3D(props: DebitCreditCard3DProps) {
  const style = CARD_FINISH_STYLES[props.finish ?? 'classic'];
  return (
    <Card3DErrorBoundary
      fallback={
        <DebitCreditFlipCard
          data={props.data}
          gradient={style.gradient}
          ink={style.ink.printed}
          frozen={props.frozen}
        />
      }
    >
      <Card3D {...props} />
    </Card3DErrorBoundary>
  );
}

function Card3D({ data, finish = 'classic', bleed = 0, frozen = false, pending = null }: DebitCreditCard3DProps) {
  const reduceMotion = useReducedMotion();
  // Placed before the first frame: a card that is already frozen opens frozen, without animating.
  const [ice] = useState(() => {
    const created = new CardFrost();
    created.setReduceMotion(reduceMotion);
    created.sync(frozen, pending);
    return created;
  });
  useLayoutEffect(() => ice.setReduceMotion(reduceMotion), [ice, reduceMotion]);
  useLayoutEffect(() => ice.sync(frozen, pending), [ice, frozen, pending]);
  useEffect(() => ice.onCue(playFrostCue), [ice]);
  const background = useThemeColor({}, 'background');
  const placeholderGradient = CARD_FINISH_STYLES[finish].gradient;
  const [motion] = useState(() => new CardMotion());
  const [face, setFace] = useState<CardFace>('front');
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [moving, setMoving] = useState(false);
  const [cardWidth, setCardWidth] = useState(0);
  const stageWidth = cardWidth + 2 * bleed;
  const eyeOpacity = useSharedValue(1);
  // GL drawn on the CPU, e.g. in the iOS Simulator: see software-rendering.ts.
  const [softwareRendered, setSoftwareRendered] = useState(false);
  // Studio reflections need a GPU that can prefilter them (see card-environment.tsx).
  const [environment, setEnvironment] = useState(false);
  // The card answers the phone's movement only while this screen is in front.
  const focused = useIsFocused();

  useEffect(
    () =>
      motion.onFaceChange((next) => {
        setFace(next);
        if (!reduceMotion) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }),
    [motion, reduceMotion]
  );

  // The eye button sits on the resting card's corner, so hide it while the card turns.
  useEffect(() => motion.onMovingChange(setMoving), [motion]);
  useEffect(() => {
    eyeOpacity.value = withTiming(moving ? 0 : 1, { duration: reduceMotion ? 0 : moving ? 100 : 180 });
  }, [moving, reduceMotion, eyeOpacity]);
  const eyeStyle = useAnimatedStyle(() => ({ opacity: eyeOpacity.value }));

  const flip = useCallback(() => motion.flip(), [motion]);
  const toggleDetails = useCallback(() => setDetailsVisible((visible) => !visible), []);
  const handleReady = useCallback(() => setReady(true), []);
  const handleCreated = useCallback(({ gl }: { gl: WebGLRenderer }) => {
    const software = isSoftwareRendered(gl.getContext());
    setSoftwareRendered(software);
    setEnvironment(!software && supportsEnvironment(gl));
  }, []);
  const onLayout = useCallback((e: LayoutChangeEvent) => setCardWidth(e.nativeEvent.layout.width), []);

  const gesture = useMemo(() => {
    // Horizontal drags turn the card; vertical drags fail fast so the screen still scrolls.
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onUpdate((e) => motion.drag(e.translationX, stageWidth))
      .onEnd((e, success) => motion.release(success ? e.velocityX : 0, stageWidth));
    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (success) motion.flip();
      });
    return Gesture.Exclusive(pan, tap);
  }, [motion, stageWidth]);

  const onAccessibilityAction = useCallback(
    (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === 'activate') flip();
    },
    [flip]
  );

  const expiry = formatCardExpiry(data.expiryMonth, data.expiryYear);
  const accessibilityLabel =
    (face === 'front'
      ? `${detailsVisible && data.fullNumber ? `Card number ${displayCardNumber(data, true)}` : `Card ending in ${data.last4}`}, ${data.holderName}, expires ${expiry}`
      : `Card back. Security code ${detailsVisible && data.cvv ? data.cvv.split('').join(' ') : 'hidden'}`) +
    (frozen ? '. Frozen' : '');

  return (
    <View style={styles.wrapper}>
      <View style={styles.container} onLayout={onLayout}>
        <GestureDetector gesture={gesture}>
          <View
            style={[styles.stage, { left: -bleed, right: -bleed }]}
            accessible
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityHint="Double tap to flip the card"
            accessibilityActions={[{ name: 'activate' }]}
            onAccessibilityAction={onAccessibilityAction}
          >
            {cardWidth > 0 && (
              // The canvas ignores touches: gestures are handled by the detector above.
              <View
                style={[StyleSheet.absoluteFill, softwareRendered && CARD_RENDERER && styles.rebuildGLBuffers]}
                pointerEvents="none"
              >
                <Canvas frameloop="demand" flat gl={CARD_RENDERER} onCreated={handleCreated}>
                  <CardScene
                    motion={motion}
                    ice={ice}
                    reduceMotion={reduceMotion}
                    softwareRendered={softwareRendered}
                    environment={environment}
                    cardWidthPx={cardWidth}
                    background={background}
                    data={data}
                    finish={finish}
                    detailsVisible={detailsVisible}
                    onReady={handleReady}
                  />
                </Canvas>
              </View>
            )}
          </View>
        </GestureDetector>

        {/* Tilt with the phone: a native-only, GPU-lit effect; off with Reduce Motion. */}
        {ready && focused && !reduceMotion && !softwareRendered && Platform.OS !== 'web' ? (
          <DeviceTilt motion={motion} />
        ) : null}

        <View style={styles.cardFrame} pointerEvents="box-none">
          {!ready && (
            <Animated.View style={styles.placeholder} exiting={FadeOut.duration(200)} pointerEvents="none">
              <LinearGradient colors={[...placeholderGradient]} style={StyleSheet.absoluteFill} />
            </Animated.View>
          )}
          <Animated.View style={[styles.eyeButtonWrap, eyeStyle]} pointerEvents={moving ? 'none' : 'box-none'}>
            <Pressable
              onPress={toggleDetails}
              style={({ pressed }) => [styles.eyeButton, pressed && styles.eyeButtonPressed]}
              hitSlop={Spacing.sm}
              accessibilityRole="button"
              accessibilityLabel={
                face === 'front'
                  ? detailsVisible ? 'Hide card number' : 'Show card number'
                  : detailsVisible ? 'Hide security code' : 'Show security code'
              }
            >
              <Ionicons name={detailsVisible ? 'eye-outline' : 'eye-off-outline'} size={EYE_ICON_SIZE} color="#FFF" />
            </Pressable>
          </Animated.View>
        </View>
      </View>
      <ThemedText type="caption" style={styles.hint}>
        Tap to flip · Drag to turn
      </ThemedText>
    </View>
  );
}

interface BoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

/** If WebGL or the model can't load, show the 2D card instead of an empty space. */
export class Card3DErrorBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (__DEV__) console.warn('3D card failed, falling back to 2D card:', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  container: {
    width: '100%',
    aspectRatio: CARD_ASPECT / STAGE_HEIGHT_RATIO,
  },
  stage: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  /**
   * expo-gl builds its framebuffers with the MSAA setting of the moment and only rebuilds them when
   * the view's size changes. Shrinking the canvas by one pixel applies createCardRenderer's choice.
   */
  rebuildGLBuffers: {
    bottom: StyleSheet.hairlineWidth,
  },
  cardFrame: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: CARD_FRAME_INSET,
    bottom: CARD_FRAME_INSET,
  },
  placeholder: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: PLACEHOLDER_RADIUS,
    overflow: 'hidden',
  },
  eyeButtonWrap: {
    position: 'absolute',
    top: Spacing.md,
    right: Spacing.md,
  },
  eyeButton: {
    width: EYE_BUTTON_SIZE,
    height: EYE_BUTTON_SIZE,
    borderRadius: EYE_BUTTON_SIZE / 2,
    backgroundColor: EYE_FROSTED_BG,
    justifyContent: 'center',
    alignItems: 'center',
  },
  eyeButtonPressed: {
    opacity: 0.85,
  },
  hint: {
    textAlign: 'center',
  },
});
