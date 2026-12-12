import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeOut, useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import type { WebGLRenderer } from 'three';

import type { Card } from '../../../../domain/entities/card';
import { Spacing } from '../../../../shared/config/theme';
import { useThemeColor } from '../../../../shared/hooks';
import { Button, ThemedText } from '../../../../shared/ui';
import { supportsEnvironment } from '../card-3d/card-environment';
import { Card3DErrorBoundary } from '../card-3d/debit-credit-card-3d';
import { Canvas } from '../card-3d/r3f';
import { createCardRenderer, isSoftwareRendered } from '../card-3d/software-rendering';
import { CARD_FINISH_STYLES } from '../card-finishes';
import { cardRect, carouselMetrics, type CarouselSize, hitRects } from './card-carousel-layout';
import { CarouselMotion } from './card-carousel-motion';
import { CardCarouselScene } from './card-carousel-scene';
import { CardListFallback } from './card-list-fallback';

/** expo-gl's GLView takes its MSAA setting from the renderer (iOS only), see createCardRenderer. */
const CARD_RENDERER = Platform.OS === 'ios' ? createCardRenderer : undefined;
/** The cards after the front one mount this far apart, nearest first. */
const MOUNT_STAGGER_MS = 16;
const PLACEHOLDER_RADIUS = 12;
/** A vertical drag of this much starts turning the drum; this much sideways leaves it alone. */
const PAN_ACTIVE_OFFSET = 8;
const PAN_FAIL_OFFSET = 12;

export interface CardCarousel3DProps {
  cards: Card[];
  /** The card in front first; the first card by default. */
  featuredId?: string;
  /** The front card was chosen with the button. */
  onSelect: (card: Card) => void;
}

function featuredIndex(cards: Card[], featuredId?: string): number {
  return Math.max(0, cards.findIndex((card) => card.id === featuredId));
}

/**
 * Every card as a 3D model on a vertical wheel in one canvas. Swipe up or down to turn it; the
 * card in front is named below the wheel, and the button makes it the active card.
 */
export function CardCarousel3D(props: CardCarousel3DProps) {
  return (
    <Card3DErrorBoundary fallback={<CardListFallback cards={props.cards} onSelect={props.onSelect} />}>
      <CardCarousel {...props} />
    </Card3DErrorBoundary>
  );
}

function CardCarousel({ cards, featuredId, onSelect }: CardCarousel3DProps) {
  const reduceMotion = useReducedMotion();
  const background = useThemeColor({}, 'background');
  const textSecondary = useThemeColor({}, 'textSecondary');
  const [initialFront] = useState(() => featuredIndex(cards, featuredId));
  const [motion] = useState(() => new CarouselMotion(cards.length, initialFront, reduceMotion));
  const [size, setSize] = useState<CarouselSize | null>(null);
  const [front, setFront] = useState(initialFront);
  const [moving, setMoving] = useState(false);
  const [ready, setReady] = useState(false);
  const [mounted, setMounted] = useState<number[]>([initialFront]);
  // GL drawn on the CPU, e.g. in the iOS Simulator: see software-rendering.ts.
  const [softwareRendered, setSoftwareRendered] = useState(false);
  // Studio reflections need a GPU that can prefilter them (see card-environment.tsx).
  const [environment, setEnvironment] = useState(false);
  const reported = useRef(false);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((previous) =>
      previous && previous.width === width && previous.height === height ? previous : { width, height }
    );
  }, []);
  const metrics = useMemo(() => (size ? carouselMetrics(size, cards.length) : null), [size, cards.length]);
  useEffect(() => {
    if (metrics) motion.setLayout(metrics);
  }, [metrics, motion]);

  const handleReady = useCallback(() => setReady(true), []);
  const handleCreated = useCallback(({ gl }: { gl: WebGLRenderer }) => {
    const software = isSoftwareRendered(gl.getContext());
    setSoftwareRendered(software);
    setEnvironment(!software && supportsEnvironment(gl));
  }, []);

  // Once the front card shows, the others mount nearest first, a frame apart; the wheel gets
  // its entrance nudge after the last one, so no mount lands mid-spring.
  useEffect(() => {
    if (!ready) return;
    const all = Array.from({ length: cards.length }, (_, i) => i);
    if (reduceMotion) {
      setMounted(all);
      motion.startEntrance();
      return;
    }
    const byDistance = all
      .filter((index) => index !== initialFront)
      .sort((a, b) => ringDistance(a, initialFront, cards.length) - ringDistance(b, initialFront, cards.length));
    if (byDistance.length === 0) {
      motion.startEntrance();
      return;
    }
    const timers = byDistance.map((index, order) =>
      setTimeout(() => {
        setMounted((previous) => (previous.includes(index) ? previous : [...previous, index]));
        if (order === byDistance.length - 1) motion.startEntrance();
      }, (order + 1) * MOUNT_STAGGER_MS)
    );
    return () => timers.forEach(clearTimeout);
  }, [ready, reduceMotion, cards.length, initialFront, motion]);

  useEffect(
    () =>
      motion.onFrontChange((index) => {
        setFront(index);
        // A detent as each card passes the front.
        if (!reduceMotion && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined);
      }),
    [motion, reduceMotion]
  );
  useEffect(() => motion.onMovingChange(setMoving), [motion]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY([-PAN_ACTIVE_OFFSET, PAN_ACTIVE_OFFSET])
        .failOffsetX([-PAN_FAIL_OFFSET, PAN_FAIL_OFFSET])
        .onBegin(() => motion.catch())
        .onStart(() => motion.beginDrag())
        .onUpdate((e) => motion.drag(e.translationY))
        .onFinalize((e, success) => motion.release(success ? e.velocityY : 0)),
    [motion]
  );

  const activate = useCallback(() => {
    if (reported.current || !ready) return;
    reported.current = true;
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined);
    onSelect(cards[motion.front]);
  }, [ready, cards, motion, onSelect]);

  const hitTargets = useMemo(
    () => (size && metrics ? hitRects(front, cards.length, size, metrics) : []),
    [size, metrics, front, cards.length]
  );
  const placeholderRect = size && metrics ? cardRect(0, size, metrics) : null;
  const frontCard = cards[front];
  const frontStyle = CARD_FINISH_STYLES[frontCard?.finish ?? 'classic'];
  const placeholderGradient = CARD_FINISH_STYLES[cards[initialFront]?.finish ?? 'classic'].gradient;

  return (
    <View style={styles.container}>
      <GestureDetector gesture={pan}>
        <View style={styles.wheel} onLayout={onLayout}>
          {size && metrics && (
            // The canvas ignores touches: the detector above and the hit targets below take them.
            <View
              style={[StyleSheet.absoluteFill, softwareRendered && CARD_RENDERER && styles.rebuildGLBuffers]}
              pointerEvents="none"
            >
              <Canvas frameloop="demand" flat gl={CARD_RENDERER} onCreated={handleCreated}>
                <CardCarouselScene
                  cards={cards}
                  mounted={mounted}
                  motion={motion}
                  metrics={metrics}
                  softwareRendered={softwareRendered}
                  environment={environment}
                  background={background}
                  onReady={handleReady}
                />
              </Canvas>
            </View>
          )}

          {!ready && placeholderRect && (
            <Animated.View
              style={[styles.placeholder, placeholderRect]}
              exiting={FadeOut.duration(200)}
              pointerEvents="none"
            >
              <LinearGradient colors={[...placeholderGradient]} style={StyleSheet.absoluteFill} />
            </Animated.View>
          )}

          {hitTargets.map(({ index, rect, isFront, slot }) => {
            const card = cards[index];
            const style = CARD_FINISH_STYLES[card.finish];
            return (
              // Keyed by slot, not card: a detent moves the three views instead of remaking them.
              <Pressable
                key={slot}
                onPress={isFront ? undefined : () => motion.rotateTo(index)}
                disabled={!ready}
                style={[styles.hitTarget, rect]}
                accessibilityRole="button"
                accessibilityLabel={`${style.label} card ending in ${card.last4}, ${card.holderName}${card.status === 'frozen' ? ', frozen' : ''}`}
                accessibilityHint={
                  isFront ? 'In front. Use the button below to make it your active card' : 'Double tap to bring this card to the front'
                }
                accessibilityState={{ selected: isFront }}
                testID={`card-carousel-${card.id}`}
              />
            );
          })}
        </View>
      </GestureDetector>

      <View style={styles.footer}>
        <ThemedText
          type="subtitle"
          style={styles.label}
          accessibilityLiveRegion="polite"
          testID="all-cards-active-label"
        >
          {frontCard ? `${frontStyle.label} card · ending in ${frontCard.last4}${frontCard.status === 'frozen' ? ' · Frozen' : ''}` : ' '}
        </ThemedText>
        <ThemedText type="caption" style={[styles.caption, { color: textSecondary }]}>
          {`${front + 1} of ${cards.length} · Swipe up or down to browse`}
        </ThemedText>
        <Button
          title="Set as active card"
          onPress={activate}
          disabled={!ready || moving}
          style={styles.button}
          testID="all-cards-activate"
        />
      </View>
    </View>
  );
}

/** Steps between two cards going the short way round the wheel. */
function ringDistance(a: number, b: number, count: number): number {
  const d = Math.abs(a - b) % count;
  return Math.min(d, count - d);
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
  },
  wheel: {
    flex: 1,
    width: '100%',
  },
  /**
   * expo-gl builds its framebuffers with the MSAA setting of the moment and only rebuilds them when
   * the view's size changes. Shrinking the canvas by one pixel applies createCardRenderer's choice.
   */
  rebuildGLBuffers: {
    bottom: StyleSheet.hairlineWidth,
  },
  placeholder: {
    position: 'absolute',
    borderRadius: PLACEHOLDER_RADIUS,
    overflow: 'hidden',
  },
  hitTarget: {
    position: 'absolute',
  },
  footer: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  label: {
    textAlign: 'center',
  },
  caption: {
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  button: {
    alignSelf: 'stretch',
  },
});
