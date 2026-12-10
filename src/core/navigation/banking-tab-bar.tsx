import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, G, Mask, Path } from 'react-native-svg';

import { Colors } from '../../shared/config/theme';
import { useColorScheme } from '../../shared/hooks/use-color-scheme';
import { EASE_IN_CUBIC, EASE_OUT_CUBIC } from '../../shared/motion';
import {
  EASE_IN_OUT_CUBIC,
  MOTION,
  RISE_SPRING,
  TAB_BAR,
  circleOpacity,
  notchedBarPath,
  slotCenter,
  stretchDp,
  travelMs,
} from './tab-bar-motion';
import { BRUSH, TAB_ICON_DRAWINGS, type BrushStroke, type TabIconDrawing } from './tab-icon-drawings';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Everything above the pill that the bubble can occupy (its lifted top plus its shadow). */
const OVERFLOW_TOP = TAB_BAR.bubble / 2 + TAB_BAR.bubbleLift + 8;

/** Height of the fade above the bar, where screen content runs out (dp). */
const FADE_DP = 20;

/** How far the sunk circle sits below its rest position (dp). */
const SINK_DP = TAB_BAR.bubble * MOTION.sinkDepth;

/**
 * Floating bottom tab bar: a pill with a U-shaped cutout at the active tab and a raised circle in
 * it carrying the active icon. On a tab change the circle sinks into the bar, the cutout travels
 * on its own, and the circle rises at the new tab with a small spring.
 *
 * Design source: motion/bottom-nav-sink (see tab-bar-motion.ts for the timing mapping).
 * Everything runs on the UI thread. The circle is drawn under the pill, so sinking hides it
 * behind the pill's surface; it shows wherever the cutout is.
 */
export function BankingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];
  const reduceMotion = useReducedMotion();
  const count = state.routes.length;
  const activeIndex = state.index;

  const [barWidth, setBarWidth] = useState(0);
  const width = useSharedValue(0);
  /** Cutout position as a (fractional) slot index. */
  const notchX = useSharedValue(activeIndex);
  /** Slot the circle sits at; it changes only while the circle is out of sight. */
  const circleAt = useSharedValue(activeIndex);
  /** 0 = circle up in the cutout, 1 = sunk under the pill. */
  const sink = useSharedValue(0);
  /** Tab the current transition is heading to, and its travel time (0 = instant). */
  const toIndex = useSharedValue(activeIndex);
  const travel = useSharedValue(0);
  /** Time (ms) until the circle is out of sight, from the start of the current transition. */
  const leaveMs = useSharedValue(0);
  const previousIndex = useRef(activeIndex);
  /** When the sink in progress ends (Date.now() ms); 0 when the circle is not sinking. */
  const sinkEndsAt = useRef(0);
  /** Brush reveal: the tab whose active icon is being drawn (-1: none, every icon whole), how far
   *  into it it is (ms, 0 → BRUSH.totalMs, its own animation, so it runs on after the cutout has
   *  arrived), and what it waits for: 1 the circle rising at the new tab, 2 the circle settling,
   *  0 nothing (running or done). */
  const brushAt = useSharedValue(-1);
  const brush = useSharedValue<number>(BRUSH.totalMs);
  const brushArmed = useSharedValue(0);
  /** The cutout's leading shoulder reaches this much further (dp) in the direction of travel;
   *  signed, + to the right. */
  const stretch = useSharedValue(0);

  // Follow navigation state (tab presses, deep links, programmatic navigation alike).
  useEffect(() => {
    if (previousIndex.current === activeIndex) return;
    previousIndex.current = activeIndex;

    if (reduceMotion) {
      // Finished icon at once.
      cancelAnimation(brush);
      brushArmed.value = 0;
      brushAt.value = -1;
      brush.value = BRUSH.totalMs;
      stretch.value = 0;
      sinkEndsAt.current = 0;
      travel.value = 0;
      toIndex.value = activeIndex;
      notchX.value = activeIndex;
      circleAt.value = activeIndex;
      sink.value = 0;
      return;
    }

    const distance = Math.abs(activeIndex - notchX.value);
    const ms = travelMs(distance);
    notchX.value = withTiming(activeIndex, { duration: ms, easing: EASE_IN_OUT_CUBIC });

    if (activeIndex === circleAt.value && sink.value < 1) {
      // Back to the tab the circle has not left yet: it just comes back up, its icon whole (it
      // never went out of sight, so there is nothing to draw again).
      cancelAnimation(brush);
      brushArmed.value = 0;
      brushAt.value = -1;
      brush.value = BRUSH.totalMs;
      stretch.value = withTiming(0, { duration: MOTION.stretchOutMs, easing: EASE_OUT_CUBIC });
      sinkEndsAt.current = 0;
      leaveMs.value = 0;
      travel.value = ms;
      toIndex.value = activeIndex;
      circleAt.value = activeIndex;
      sink.value = withSpring(0, RISE_SPRING);
      return;
    }
    // Sink (a sink already under way keeps its finish time rather than easing in again), move
    // the circle while it is out of sight, then rise just before the cutout arrives.
    const now = Date.now();
    const continuing = sinkEndsAt.current > now;
    const sinkMs = continuing
      ? sinkEndsAt.current - now
      : MOTION.sinkMs * (1 - Math.min(Math.max(sink.value, 0), 1));
    sinkEndsAt.current = now + sinkMs;
    leaveMs.value = sinkMs;
    travel.value = ms;
    toIndex.value = activeIndex;
    circleAt.value = withDelay(sinkMs, withTiming(activeIndex, { duration: 0 }));
    const riseDelay = Math.max(ms - MOTION.riseLeadMs - sinkMs, 0);
    sink.value = withSequence(
      withTiming(1, { duration: sinkMs, easing: continuing ? Easing.linear : EASE_IN_CUBIC }),
      withDelay(riseDelay, withSpring(0, RISE_SPRING)),
    );
    // The cutout's leading shoulder stretches out on a longer jump, then settles back to its
    // resting curve as the circle rises.
    const lead = Math.sign(activeIndex - notchX.value) * stretchDp(distance);
    const stretchInMs = ms * MOTION.stretchInShare;
    stretch.value = withSequence(
      withTiming(lead, { duration: stretchInMs, easing: EASE_IN_OUT_CUBIC }),
      withDelay(
        Math.max(sinkMs + riseDelay - stretchInMs, 0),
        withTiming(0, { duration: MOTION.stretchOutMs, easing: EASE_OUT_CUBIC }),
      ),
    );
    // Only the new tab's icon draws, from the start, once its circle has settled (see the reaction
    // below). This cancels a pending or unfinished drawing for an earlier tab: that icon shows
    // whole again, as brushAt no longer points at it.
    cancelAnimation(brush);
    brushAt.value = activeIndex;
    brush.value = 0;
    brushArmed.value = 1;
  }, [
    activeIndex,
    brush,
    brushArmed,
    brushAt,
    circleAt,
    leaveMs,
    notchX,
    reduceMotion,
    sink,
    stretch,
    toIndex,
    travel,
  ]);

  // Start the drawing from the circle's actual motion: once it is rising at the new tab, wait for
  // it to settle (back at rest and barely moving, which the spring reaches well before its own
  // completion), then draw after a short beat. Reading the live value keeps this in step for any
  // jump length and after interruptions.
  useAnimatedReaction(
    () => sink.value,
    (s, previous) => {
      if (brushArmed.value === 0 || previous === null) return;
      if (circleAt.value !== brushAt.value) return;
      if (brushArmed.value === 1) {
        if (s < previous && s <= 0.5) brushArmed.value = 2;
        return;
      }
      if (Math.abs(s) <= MOTION.brushSettledSink && Math.abs(s - previous) <= MOTION.brushSettledStep) {
        brushArmed.value = 0;
        brush.value = withDelay(
          MOTION.brushDelayMs,
          withTiming(BRUSH.totalMs, { duration: BRUSH.totalMs, easing: Easing.linear }),
        );
      }
    },
  );

  const onLayout = useCallback(
    (e: { nativeEvent: { layout: { width: number } } }) => {
      const w = e.nativeEvent.layout.width;
      width.value = w;
      setBarWidth(w);
    },
    [width],
  );

  const barProps = useAnimatedProps(() => {
    const w = width.value;
    return {
      d: w > 0 ? notchedBarPath(slotCenter(notchX.value, count, w), w, stretch.value) : '',
    };
  });

  const bubbleStyle = useAnimatedStyle(() => {
    const s = sink.value;
    const scale = 1 + (MOTION.sunkScale - 1) * s;
    return {
      opacity: circleOpacity(s),
      transform: [
        { translateX: slotCenter(circleAt.value, count, width.value) - TAB_BAR.bubble / 2 },
        { translateY: s * SINK_DP },
        { scale },
      ],
    };
  });

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingBottom: Math.max(insets.bottom, TAB_BAR.marginBottom) + TAB_BAR.marginBottom,
        },
      ]}
      pointerEvents="box-none"
    >
      {/* Content fades out above the bar instead of stopping at a hard edge. */}
      <LinearGradient
        pointerEvents="none"
        colors={[`${colors.background}00`, colors.background]}
        style={styles.fade}
      />
      <View style={styles.bar} onLayout={onLayout}>
        {/* Under the pill, so it can sink out of sight. boxShadow rather than Android elevation,
            which would lift it above the pill whatever the order. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.bubble,
            { backgroundColor: colors.primary, boxShadow: `0px 3px 6px ${colors.primary}40` },
            bubbleStyle,
          ]}
        >
          {state.routes.map((route, index) => (
            <ActiveIcon
              key={route.key}
              index={index}
              circleAt={circleAt}
              brushAt={brushAt}
              brush={brush}
              idPrefix={`tab-brush-${index}`}
              color={colors.primaryContrast}
              icon={descriptors[route.key].options.tabBarIcon?.({
                focused: true,
                color: colors.primaryContrast,
                size: TAB_BAR.iconSize,
              })}
            />
          ))}
        </Animated.View>

        <Svg
          width="100%"
          height={TAB_BAR.height}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <AnimatedPath
            animatedProps={barProps}
            fill={colors.surface}
            stroke={colors.border}
            strokeWidth={StyleSheet.hairlineWidth * 2}
          />
        </Svg>

        {state.routes.map((route, index) => (
          <TabSlot
            key={route.key}
            index={index}
            count={count}
            barWidth={barWidth}
            toIndex={toIndex}
            travel={travel}
            circleAt={circleAt}
            leaveMs={leaveMs}
            focused={activeIndex === index}
            colors={colors}
            options={descriptors[route.key].options}
            routeName={route.name}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!event.defaultPrevented) {
                if (Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => undefined);
                }
                if (activeIndex !== index) {
                  navigation.navigate(route.name, route.params);
                }
              }
            }}
            onLongPress={() => {
              navigation.emit({ type: 'tabLongPress', target: route.key });
            }}
          />
        ))}
      </View>
    </View>
  );
}

type SharedNumber = ReturnType<typeof useSharedValue<number>>;

type TabSlotProps = {
  index: number;
  count: number;
  barWidth: number;
  toIndex: SharedNumber;
  travel: SharedNumber;
  circleAt: SharedNumber;
  leaveMs: SharedNumber;
  focused: boolean;
  colors: (typeof Colors)['light'];
  options: BottomTabBarProps['descriptors'][string]['options'];
  routeName: string;
  onPress: () => void;
  onLongPress: () => void;
};

/** One tab's touch target and bar icon. Laid out around its slot centre. */
function TabSlot({
  index,
  count,
  barWidth,
  toIndex,
  travel,
  circleAt,
  leaveMs,
  focused,
  colors,
  options,
  routeName,
  onPress,
  onLongPress,
}: TabSlotProps) {
  const label =
    (typeof options.tabBarLabel === 'string' ? options.tabBarLabel : options.title) ?? routeName;

  // Touch regions meet halfway between neighbouring slot centres and cover the pill's full height.
  const center = slotCenter(index, count, barWidth);
  const left = index === 0 ? 0 : (slotCenter(index - 1, count, barWidth) + center) / 2;
  const right =
    index === count - 1 ? barWidth : (center + slotCenter(index + 1, count, barWidth)) / 2;

  const barIcon = useSharedValue(focused ? 0 : 1);

  // Each transition restarts these from their current values, so interruptions stay continuous.
  useAnimatedReaction(
    () => toIndex.value,
    (to, previous) => {
      if (previous === null || to === previous) return;
      const ms = travel.value;
      const target = to === index;
      if (ms === 0) {
        barIcon.value = target ? 0 : 1;
        return;
      }
      if (target) {
        barIcon.value = withDelay(
          Math.max(ms - MOTION.barIconOutLeadMs, 0),
          withTiming(0, { duration: MOTION.barIconOutMs, easing: EASE_IN_CUBIC }),
        );
      } else {
        // The tab the circle is leaving gets its icon back as the circle goes out of sight (it
        // is drawn over the circle); any other, say an interrupted target, returns at once.
        const leaving = circleAt.value === index;
        barIcon.value = withDelay(
          leaving ? Math.max(leaveMs.value - MOTION.barIconInLeadMs, 0) : 0,
          withTiming(1, { duration: MOTION.barIconInMs, easing: EASE_OUT_CUBIC }),
        );
      }
    },
  );

  const inactiveStyle = useAnimatedStyle(() => ({ opacity: barIcon.value }));

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
      testID={options.tabBarButtonTestID ?? `tab-${routeName}`}
      hitSlop={{ top: OVERFLOW_TOP, bottom: TAB_BAR.marginBottom }}
      style={[styles.slot, { left, width: right - left }]}
    >
      <Animated.View style={[styles.inactiveIcon, inactiveStyle]}>
        {options.tabBarIcon?.({
          focused: false,
          color: colors.tabIconDefault,
          size: TAB_BAR.iconSize,
        })}
      </Animated.View>
    </Pressable>
  );
}

type ActiveIconProps = {
  index: number;
  circleAt: SharedNumber;
  brushAt: SharedNumber;
  brush: SharedNumber;
  idPrefix: string;
  color: string;
  icon: React.ReactNode;
};

/**
 * The active-state icon inside the circle: shown for the tab the circle sits at. An icon with a
 * brush drawing (tab-icon-drawings.ts, keyed by Ionicons name) draws itself when its tab is
 * selected; any other icon is shown as given.
 */
function ActiveIcon({ index, circleAt, brushAt, brush, idPrefix, color, icon }: ActiveIconProps) {
  const style = useAnimatedStyle(() => ({ opacity: circleAt.value === index ? 1 : 0 }));
  const name = React.isValidElement<{ name?: unknown }>(icon) ? icon.props.name : undefined;
  const drawing = typeof name === 'string' ? TAB_ICON_DRAWINGS[name] : undefined;
  return (
    <Animated.View style={[styles.activeIcon, style]}>
      {drawing ? (
        <BrushIcon
          drawing={drawing}
          index={index}
          brushAt={brushAt}
          brush={brush}
          idPrefix={idPrefix}
          color={color}
        />
      ) : (
        icon
      )}
    </Animated.View>
  );
}

type BrushIconProps = {
  drawing: TabIconDrawing;
  index: number;
  brushAt: SharedNumber;
  brush: SharedNumber;
  idPrefix: string;
  color: string;
};

/** Where tab `index` is in its drawing (ms); finished unless it is the one being drawn. */
function revealMs(index: number, brushAt: SharedNumber, brush: SharedNumber): number {
  'worklet';
  return brushAt.value === index ? brush.value : BRUSH.totalMs;
}

/** Share of a stroke drawn `ms` into the drawing, along its own speed profile. */
function strokeShare(
  ms: number,
  startMs: number,
  durationMs: number,
  ease: readonly number[],
): number {
  'worklet';
  const t = Math.min(Math.max((ms - startMs) / durationMs, 0), 1);
  const x = t * (ease.length - 1);
  const k = Math.min(Math.floor(x), ease.length - 2);
  return ease[k] + (ease[k + 1] - ease[k]) * (x - k);
}

/**
 * The glyph drawn by hand. Each stroke is a tapered brush shape laid along the outline, revealed
 * through a mask: its centreline stroked wide, with strokeDashoffset running from the length to
 * 0. The strokes are clipped to the glyph, so the line never leaves its silhouette; a round dot at
 * the head, as wide as the brush there and not clipped, is the tip the eye follows. The finished
 * glyph stays hidden until the strokes are done, then fades in and the strokes go, so the icon at
 * rest is exactly the glyph, crisp at 24 dp and where the Ionicons one was (same box, shifted to
 * the font's line ascender).
 */
function BrushIcon({ drawing, index, brushAt, brush, idPrefix, color }: BrushIconProps) {
  const fillProps = useAnimatedProps(() => {
    const ms = revealMs(index, brushAt, brush);
    const t = (ms - (BRUSH.totalMs - BRUSH.fillMs)) / BRUSH.fillMs;
    return { fillOpacity: Math.min(Math.max(t, 0), 1) };
  });
  const clipId = `${idPrefix}-clip`;
  return (
    <Svg
      width={TAB_BAR.iconSize}
      height={TAB_BAR.iconSize}
      viewBox={`0 ${BRUSH.viewBoxTop} ${BRUSH.box} ${BRUSH.box}`}
    >
      <Defs>
        <ClipPath id={clipId}>
          <Path d={drawing.glyph} clipRule="nonzero" />
        </ClipPath>
        {drawing.strokes.map((stroke, i) => (
          <Mask
            key={i}
            id={`${idPrefix}-mask-${i}`}
            maskUnits="userSpaceOnUse"
            x={-BRUSH.maskWidth}
            y={-BRUSH.maskWidth}
            width={BRUSH.box + 2 * BRUSH.maskWidth}
            height={BRUSH.box + 2 * BRUSH.maskWidth}
          >
            <BrushMaskPath stroke={stroke} index={index} brushAt={brushAt} brush={brush} />
          </Mask>
        ))}
      </Defs>
      <G clipPath={`url(#${clipId})`} clipRule="nonzero">
        {drawing.strokes.map((stroke, i) => (
          <BrushStrokeShape
            key={i}
            stroke={stroke}
            maskId={`${idPrefix}-mask-${i}`}
            index={index}
            brushAt={brushAt}
            brush={brush}
            color={color}
          />
        ))}
      </G>
      {drawing.strokes.map((stroke, i) => (
        <BrushTip
          key={i}
          stroke={stroke}
          index={index}
          brushAt={brushAt}
          brush={brush}
          color={color}
        />
      ))}
      <AnimatedPath d={drawing.glyph} fill={color} animatedProps={fillProps} />
    </Svg>
  );
}

type BrushStrokeProps = {
  stroke: BrushStroke;
  index: number;
  brushAt: SharedNumber;
  brush: SharedNumber;
};

/** The mask's white centreline: how much of the stroke's brush shape shows. */
function BrushMaskPath({ stroke, index, brushAt, brush }: BrushStrokeProps) {
  const { length, startMs, durationMs, ease } = stroke;
  const props = useAnimatedProps(() => {
    const drawn = strokeShare(revealMs(index, brushAt, brush), startMs, durationMs, ease);
    return { strokeDashoffset: length * (1 - drawn) };
  });
  return (
    <AnimatedPath
      d={stroke.mask}
      fill="none"
      stroke="white"
      strokeWidth={BRUSH.maskWidth}
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      animatedProps={props}
    />
  );
}

/** The stroke's tapered brush shape, through its mask. */
function BrushStrokeShape({
  stroke,
  maskId,
  index,
  brushAt,
  brush,
  color,
}: BrushStrokeProps & { maskId: string; color: string }) {
  const { startMs, durationMs, ease } = stroke;
  const shapeProps = useAnimatedProps(() => {
    const ms = revealMs(index, brushAt, brush);
    const drawn = strokeShare(ms, startMs, durationMs, ease);
    // Nothing before the brush touches down, and gone once the fill is whole.
    return { opacity: drawn > 0 && ms < BRUSH.totalMs ? 1 : 0 };
  });
  return (
    <AnimatedPath
      d={stroke.shape}
      fill={color}
      mask={`url(#${maskId})`}
      animatedProps={shapeProps}
    />
  );
}

/** The brush tip: a round dot at the stroke's head while it is being drawn. */
function BrushTip({ stroke, index, brushAt, brush, color }: BrushStrokeProps & { color: string }) {
  const { length, startMs, durationMs, ease, tip } = stroke;
  const tipProps = useAnimatedProps(() => {
    const ms = revealMs(index, brushAt, brush);
    const drawn = strokeShare(ms, startMs, durationMs, ease);
    // Head position and brush width there, from the samples every BRUSH.tipStep units.
    const x = (drawn * length) / BRUSH.tipStep;
    const last = tip.length / 3 - 1;
    const k = Math.min(Math.floor(x), last - 1);
    const f = Math.min(x - k, 1);
    const at = (o: number) => tip[k * 3 + o] + (tip[(k + 1) * 3 + o] - tip[k * 3 + o]) * f;
    return {
      cx: at(0),
      cy: at(1),
      r: at(2) / 2,
      opacity: drawn > 0 && drawn < 1 && ms < BRUSH.totalMs ? 1 : 0,
    };
  });
  return <AnimatedCircle fill={color} animatedProps={tipProps} />;
}

const styles = StyleSheet.create({
  container: {
    paddingTop: OVERFLOW_TOP,
    paddingHorizontal: TAB_BAR.marginH,
  },
  bar: {
    height: TAB_BAR.height,
  },
  slot: {
    position: 'absolute',
    top: 0,
    height: TAB_BAR.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fade: {
    position: 'absolute',
    top: -FADE_DP,
    left: 0,
    right: 0,
    height: FADE_DP,
  },
  inactiveIcon: {
    width: TAB_BAR.iconSize,
    height: TAB_BAR.iconSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    position: 'absolute',
    top: -(TAB_BAR.bubble / 2) - TAB_BAR.bubbleLift,
    left: 0,
    width: TAB_BAR.bubble,
    height: TAB_BAR.bubble,
    borderRadius: TAB_BAR.bubble / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeIcon: {
    position: 'absolute',
    width: TAB_BAR.iconSize,
    height: TAB_BAR.iconSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
