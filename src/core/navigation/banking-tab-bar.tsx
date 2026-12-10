import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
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
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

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
  travelMs,
} from './tab-bar-motion';
import { BRUSH, TAB_ICON_DRAWINGS, type BrushStroke, type TabIconDrawing } from './tab-icon-drawings';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Everything above the pill that the bubble can occupy (its lifted top plus its shadow). */
const OVERFLOW_TOP = TAB_BAR.bubble / 2 + TAB_BAR.bubbleLift + 8;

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
  /** Brush reveal: the tab whose active icon is being drawn (-1: none, every icon whole) and how
   *  far into the reveal it is (ms, 0 → BRUSH.totalMs). */
  const brushAt = useSharedValue(-1);
  const brush = useSharedValue<number>(BRUSH.totalMs);

  // Follow navigation state (tab presses, deep links, programmatic navigation alike).
  useEffect(() => {
    if (previousIndex.current === activeIndex) return;
    previousIndex.current = activeIndex;

    if (reduceMotion) {
      // Finished icon at once.
      cancelAnimation(brush);
      brushAt.value = -1;
      brush.value = BRUSH.totalMs;
      sinkEndsAt.current = 0;
      travel.value = 0;
      toIndex.value = activeIndex;
      notchX.value = activeIndex;
      circleAt.value = activeIndex;
      sink.value = 0;
      return;
    }

    const ms = travelMs(Math.abs(activeIndex - notchX.value));
    notchX.value = withTiming(activeIndex, { duration: ms, easing: EASE_IN_OUT_CUBIC });

    if (activeIndex === circleAt.value && sink.value < 1) {
      // Back to the tab the circle has not left yet: it just comes back up, its icon whole (it
      // never went out of sight, so there is nothing to draw again).
      cancelAnimation(brush);
      brushAt.value = -1;
      brush.value = BRUSH.totalMs;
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
    // Draw the new tab's icon from the start as the circle rises. This cancels a reveal still
    // running for an earlier tab, which shows whole again (brushAt no longer points at it).
    brushAt.value = activeIndex;
    brush.value = withSequence(
      withTiming(0, { duration: 0 }),
      withDelay(
        sinkMs + riseDelay + MOTION.brushDelayMs,
        withTiming(BRUSH.totalMs, { duration: BRUSH.totalMs, easing: Easing.linear }),
      ),
    );
  }, [activeIndex, brush, brushAt, circleAt, leaveMs, notchX, reduceMotion, sink, toIndex, travel]);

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
    return { d: w > 0 ? notchedBarPath(slotCenter(notchX.value, count, w), w) : '' };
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
      <View style={styles.bar} onLayout={onLayout}>
        {/* Under the pill, so it can sink out of sight. boxShadow rather than Android elevation,
            which would lift it above the pill whatever the order. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.bubble,
            { backgroundColor: colors.primary, boxShadow: `0px 6px 12px ${colors.primary}59` },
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
              clipId={`tab-brush-${index}`}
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

/** One tab's touch target, bar icon and label. Laid out around its slot centre. */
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
  const labelIn = useSharedValue(focused ? 1 : 0);

  // Each transition restarts these from their current values, so interruptions stay continuous.
  useAnimatedReaction(
    () => toIndex.value,
    (to, previous) => {
      if (previous === null || to === previous) return;
      const ms = travel.value;
      const target = to === index;
      if (ms === 0) {
        barIcon.value = target ? 0 : 1;
        labelIn.value = target ? 1 : 0;
        return;
      }
      if (target) {
        barIcon.value = withDelay(
          Math.max(ms - MOTION.barIconOutLeadMs, 0),
          withTiming(0, { duration: MOTION.barIconOutMs, easing: EASE_IN_CUBIC }),
        );
        labelIn.value = withDelay(
          ms - MOTION.riseLeadMs + MOTION.labelInDelayMs,
          withTiming(1, { duration: MOTION.labelInMs, easing: EASE_OUT_CUBIC }),
        );
      } else {
        // The tab the circle is leaving gets its icon back as the circle goes out of sight (it
        // is drawn over the circle); any other, say an interrupted target, returns at once.
        const leaving = circleAt.value === index;
        barIcon.value = withDelay(
          leaving ? Math.max(leaveMs.value - MOTION.barIconInLeadMs, 0) : 0,
          withTiming(1, { duration: MOTION.barIconInMs, easing: EASE_OUT_CUBIC }),
        );
        labelIn.value = withTiming(0, { duration: MOTION.labelOutMs });
      }
    },
  );

  const inactiveStyle = useAnimatedStyle(() => ({ opacity: barIcon.value }));
  const labelStyle = useAnimatedStyle(() => ({
    opacity: labelIn.value,
    transform: [{ translateY: (1 - labelIn.value) * 4 }],
  }));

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
      <Animated.Text
        style={[styles.label, { color: colors.primary }, labelStyle]}
        numberOfLines={1}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {label}
      </Animated.Text>
    </Pressable>
  );
}

type ActiveIconProps = {
  index: number;
  circleAt: SharedNumber;
  brushAt: SharedNumber;
  brush: SharedNumber;
  clipId: string;
  color: string;
  icon: React.ReactNode;
};

/**
 * The active-state icon inside the circle: shown for the tab the circle sits at. An icon with a
 * brush drawing (tab-icon-drawings.ts, keyed by Ionicons name) is drawn stroke by stroke when its
 * tab is selected; any other icon is shown as given.
 */
function ActiveIcon({ index, circleAt, brushAt, brush, clipId, color, icon }: ActiveIconProps) {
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
          clipId={clipId}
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
  clipId: string;
  color: string;
};

/** Where tab `index` is in its reveal (ms); finished unless it is the one being drawn. */
function revealMs(index: number, brushAt: SharedNumber, brush: SharedNumber): number {
  'worklet';
  return brushAt.value === index ? brush.value : BRUSH.totalMs;
}

/**
 * The glyph drawn by hand: open strokes trace its outline in order (dash offset from the stroke's
 * length to 0, round caps, clipped to the glyph so they stay inside its silhouette), then the
 * glyph's fill floods in. Once finished it is the plain glyph, at the same size and position as
 * the Ionicons one it replaces (same 512 box, shifted to the font's line ascender).
 */
function BrushIcon({ drawing, index, brushAt, brush, clipId, color }: BrushIconProps) {
  const fillProps = useAnimatedProps(() => {
    const ms = revealMs(index, brushAt, brush);
    const t = (ms - (BRUSH.totalMs - BRUSH.fillMs)) / BRUSH.fillMs;
    return { fillOpacity: Math.min(Math.max(t, 0), 1) };
  });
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
      </Defs>
      <G clipPath={`url(#${clipId})`} clipRule="nonzero">
        {drawing.strokes.map((stroke, i) => (
          <BrushStrokePath
            key={i}
            stroke={stroke}
            index={index}
            brushAt={brushAt}
            brush={brush}
            color={color}
          />
        ))}
      </G>
      <AnimatedPath d={drawing.glyph} fill={color} animatedProps={fillProps} />
    </Svg>
  );
}

type BrushStrokePathProps = {
  stroke: BrushStroke;
  index: number;
  brushAt: SharedNumber;
  brush: SharedNumber;
  color: string;
};

function BrushStrokePath({ stroke, index, brushAt, brush, color }: BrushStrokePathProps) {
  const { length, startMs, durationMs, ease } = stroke;
  const props = useAnimatedProps(() => {
    const ms = revealMs(index, brushAt, brush);
    const t = Math.min(Math.max((ms - startMs) / durationMs, 0), 1);
    // Share drawn: the stroke's own speed profile (quick on straights, slower round corners).
    const x = t * (ease.length - 1);
    const k = Math.min(Math.floor(x), ease.length - 2);
    const drawn = ease[k] + (ease[k + 1] - ease[k]) * (x - k);
    return {
      strokeDashoffset: length * (1 - drawn),
      // Nothing before the brush touches down (a round cap would leave a dot), and gone once the
      // fill is whole so the finished icon is exactly the glyph.
      strokeOpacity: drawn > 0 && ms < BRUSH.totalMs ? 1 : 0,
    };
  });
  return (
    <AnimatedPath
      d={stroke.d}
      fill="none"
      stroke={color}
      strokeWidth={BRUSH.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      animatedProps={props}
    />
  );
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
  inactiveIcon: {
    width: TAB_BAR.iconSize,
    height: TAB_BAR.iconSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    position: 'absolute',
    bottom: 6,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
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
