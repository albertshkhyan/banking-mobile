import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeOut, useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import type { WebGLRenderer } from 'three';

import type { Card } from '../../../../domain/entities/card';
import { Spacing } from '../../../../shared/config/theme';
import { useThemeColor } from '../../../../shared/hooks';
import { supportsEnvironment } from '../card-3d/card-environment';
import { Card3DErrorBoundary } from '../card-3d/debit-credit-card-3d';
import { Canvas } from '../card-3d/r3f';
import { createCardRenderer, isSoftwareRendered } from '../card-3d/software-rendering';
import { CARD_FINISH_STYLES } from '../card-finishes';
import { DebitCreditFlipCard } from '../debit-credit-flip-card';
import { drawOrder, rectFor, slotFor, stackMetrics, visibleRectFor, type StackSize } from './card-stack-layout';
import { CardStackMotion, STAGGER_MS } from './card-stack-motion';
import { CardStackScene } from './card-stack-scene';

/** expo-gl's GLView takes its MSAA setting from the renderer (iOS only), see createCardRenderer. */
const CARD_RENDERER = Platform.OS === 'ios' ? createCardRenderer : undefined;
/** Far enough that no card (the deepest sits 56 dp back) crosses the near plane. */
const CAMERA_Z = 200;
/** If the tapped card has not reported landing by then, go on anyway. */
const SELECT_TIMEOUT_MS = 600;
const PLACEHOLDER_RADIUS = 12;

export interface CardStack3DProps {
  cards: Card[];
  /** The card to show in front first; the first card by default. */
  featuredId?: string;
  /** A card was tapped and has settled in front. */
  onSelect: (card: Card) => void;
}

function featuredIndex(cards: Card[], featuredId?: string): number {
  return Math.max(0, cards.findIndex((card) => card.id === featuredId));
}

/** Every card as a 3D model in one canvas, fanned out behind the featured one. Tap one to pick it. */
export function CardStack3D(props: CardStack3DProps) {
  return (
    <Card3DErrorBoundary fallback={<CardStackFallback {...props} />}>
      <CardStack {...props} />
    </Card3DErrorBoundary>
  );
}

function CardStack({ cards, featuredId, onSelect }: CardStack3DProps) {
  const reduceMotion = useReducedMotion();
  const background = useThemeColor({}, 'background');
  const [initialFeatured] = useState(() => featuredIndex(cards, featuredId));
  const [motion] = useState(() => new CardStackMotion(cards.length, initialFeatured, reduceMotion));
  const [size, setSize] = useState<StackSize | null>(null);
  const [featured, setFeatured] = useState(initialFeatured);
  const [selecting, setSelecting] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [mounted, setMounted] = useState<number[]>([initialFeatured]);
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
  useEffect(() => {
    if (size) motion.setLayout(size);
  }, [size, motion]);

  const handleReady = useCallback(() => setReady(true), []);
  const handleCreated = useCallback(({ gl }: { gl: WebGLRenderer }) => {
    const software = isSoftwareRendered(gl.getContext());
    setSoftwareRendered(software);
    setEnvironment(!software && supportsEnvironment(gl));
  }, []);

  // The deal: once the featured card shows, the others mount nearest first, one per stagger
  // step, each starting behind the front card and springing out to its slot.
  useEffect(() => {
    if (!ready) return;
    const all = Array.from({ length: cards.length }, (_, i) => i);
    if (reduceMotion) {
      setMounted(all);
      return;
    }
    motion.startEntrance(performance.now());
    const timers = all
      .filter((index) => index !== initialFeatured)
      .map((index) =>
        setTimeout(
          () => setMounted((previous) => (previous.includes(index) ? previous : [...previous, index])),
          Math.abs(index - initialFeatured) * STAGGER_MS
        )
      );
    return () => timers.forEach(clearTimeout);
  }, [ready, reduceMotion, cards.length, initialFeatured, motion]);

  const finish = useCallback(
    (index: number) => {
      if (reported.current) return;
      reported.current = true;
      onSelect(cards[index]);
    },
    [cards, onSelect]
  );
  useEffect(() => motion.onSettled(finish), [motion, finish]);
  useEffect(() => {
    if (selecting === null) return;
    const timer = setTimeout(() => finish(selecting), SELECT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [selecting, finish]);

  const select = useCallback(
    (index: number) => {
      if (selecting !== null || !ready) return;
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined);
      setSelecting(index);
      setFeatured(index);
      motion.feature(index);
    },
    [selecting, ready, motion]
  );

  const metrics = useMemo(() => (size ? stackMetrics(size, cards.length) : null), [size, cards.length]);
  const hitTargets = useMemo(() => {
    if (!size || !metrics) return [];
    // Only the strip of each card that shows is tappable, so the targets never overlap.
    return drawOrder(featured, cards.length).map((index) => ({
      index,
      card: cards[index],
      rect: visibleRectFor(index, featured, cards.length, size, metrics),
    }));
  }, [size, metrics, featured, cards]);
  const placeholderRect =
    size && metrics ? rectFor(slotFor(initialFeatured, initialFeatured, cards.length, metrics), size, metrics) : null;
  const placeholderGradient = CARD_FINISH_STYLES[cards[initialFeatured]?.finish ?? 'classic'].gradient;

  return (
    <View style={styles.container} onLayout={onLayout}>
      {size && (
        // The canvas ignores touches: the hit targets below handle them.
        <View
          style={[StyleSheet.absoluteFill, softwareRendered && CARD_RENDERER && styles.rebuildGLBuffers]}
          pointerEvents="none"
        >
          <Canvas
            orthographic
            camera={{ position: [0, 0, CAMERA_Z], near: 1, far: 1000 }}
            frameloop="demand"
            flat
            gl={CARD_RENDERER}
            onCreated={handleCreated}
          >
            <CardStackScene
              cards={cards}
              mounted={mounted}
              motion={motion}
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

      {hitTargets.map(({ index, card, rect }) => {
        const style = CARD_FINISH_STYLES[card.finish];
        const active = index === featured;
        return (
          <Pressable
            key={card.id}
            onPress={() => select(index)}
            disabled={!ready || selecting !== null}
            style={[styles.hitTarget, rect]}
            accessibilityRole="button"
            accessibilityLabel={`${style.label} card ending in ${card.last4}, ${card.holderName}`}
            accessibilityHint={active ? 'Active card' : 'Double tap to make this your active card'}
            accessibilityState={{ selected: active }}
            testID={`card-stack-${card.id}`}
          />
        );
      })}
    </View>
  );
}

/** If WebGL or the model can't load: the 2D cards in a list, each in its finish. */
function CardStackFallback({ cards, onSelect }: CardStack3DProps) {
  return (
    <ScrollView contentContainerStyle={styles.fallbackList} showsVerticalScrollIndicator={false}>
      {cards.map((card) => {
        const style = CARD_FINISH_STYLES[card.finish];
        return (
          <Pressable
            key={card.id}
            onPress={() => onSelect(card)}
            accessibilityRole="button"
            accessibilityLabel={`${style.label} card ending in ${card.last4}, ${card.holderName}`}
          >
            <DebitCreditFlipCard data={card} gradient={style.gradient} ink={style.ink.printed} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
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
  fallbackList: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
    gap: Spacing.lg,
  },
});
