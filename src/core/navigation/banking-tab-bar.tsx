import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Colors } from '../../shared/config/theme';
import { useColorScheme } from '../../shared/hooks/use-color-scheme';
import {
  MOTION,
  TAB_BAR,
  TRAVEL_SPRING,
  iconOpacity,
  notchedBarPath,
  restingIcons,
  slotCenter,
  type IconFadeStart,
} from './tab-bar-motion';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Everything above the pill that the bubble can occupy (its lifted top plus its shadow). */
const OVERFLOW_TOP = TAB_BAR.bubble / 2 + TAB_BAR.bubbleLift + 8;

/**
 * Floating bottom tab bar: a pill with a notch that follows the active tab, and a bubble that
 * carries the active icon through the notch on an arc with squash and stretch.
 *
 * Design source: motion/bottom-nav-notch (see tab-bar-motion.ts for the timing mapping).
 * All animation runs on the UI thread from a single `progress` shared value.
 */
export function BankingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme() ?? 'light';
  const colors = Colors[colorScheme];
  const count = state.routes.length;
  const activeIndex = state.index;

  const [barWidth, setBarWidth] = useState(0);
  const width = useSharedValue(0);
  /** Fractional slot index the current transition started from. */
  const fromIndex = useSharedValue(activeIndex);
  /** Slot index the current transition is heading to. */
  const toIndex = useSharedValue(activeIndex);
  /** 0 → 1 over one transition; may briefly exceed 1 while the spring overshoots. */
  const progress = useSharedValue(1);
  /** Icon opacities the current transition's cross-fades start from. */
  const fade = useSharedValue<IconFadeStart>(restingIcons(activeIndex, count));
  const previousIndex = useRef(activeIndex);

  // Follow navigation state (tab presses, deep links, programmatic navigation alike). Starting from
  // the current fractional position keeps rapid or interrupted presses continuous.
  useEffect(() => {
    if (previousIndex.current === activeIndex) return;
    previousIndex.current = activeIndex;
    const p = Math.min(Math.max(progress.value, 0), 1);
    const current = fromIndex.value + (toIndex.value - fromIndex.value) * p;
    // The icons fade on from where they are now, which is mid-fade if a press interrupted.
    const active: number[] = [];
    const inactive: number[] = [];
    for (let i = 0; i < count; i++) {
      const o = iconOpacity(i, toIndex.value, fade.value, p);
      active.push(o.active);
      inactive.push(o.inactive);
    }
    fade.value = { active, inactive };
    fromIndex.value = current;
    toIndex.value = activeIndex;
    progress.value = 0;
    progress.value = withSpring(1, TRAVEL_SPRING);
  }, [activeIndex, count, fade, fromIndex, progress, toIndex]);

  const onLayout = useCallback(
    (e: { nativeEvent: { layout: { width: number } } }) => {
      const w = e.nativeEvent.layout.width;
      width.value = w;
      setBarWidth(w);
    },
    [width],
  );

  // Notch and bubble share one x expression, so they cannot drift apart.
  const barProps = useAnimatedProps(() => {
    const w = width.value;
    const idx = fromIndex.value + (toIndex.value - fromIndex.value) * progress.value;
    return { d: w > 0 ? notchedBarPath(slotCenter(idx, count, w), w) : '' };
  });

  const bubbleStyle = useAnimatedStyle(() => {
    const w = width.value;
    const p = progress.value;
    const idx = fromIndex.value + (toIndex.value - fromIndex.value) * p;
    const cx = slotCenter(idx, count, w);
    // Arc through the notch and squash/stretch both peak at mid-travel.
    const s = Math.sin(Math.PI * Math.min(Math.max(p, 0), 1));
    return {
      transform: [
        { translateX: cx - TAB_BAR.bubble / 2 },
        { translateY: s * MOTION.dip },
        { scaleX: 1 + MOTION.stretchX * s },
        { scaleY: 1 - MOTION.squashY * s },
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
            width={width}
            toIndex={toIndex}
            fade={fade}
            progress={progress}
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

        <Animated.View
          pointerEvents="none"
          style={[
            styles.bubble,
            { backgroundColor: colors.primary, shadowColor: colors.primary },
            bubbleStyle,
          ]}
        >
          {state.routes.map((route, index) => (
            <ActiveIcon
              key={route.key}
              index={index}
              toIndex={toIndex}
              fade={fade}
              progress={progress}
              icon={descriptors[route.key].options.tabBarIcon?.({
                focused: true,
                color: colors.primaryContrast,
                size: TAB_BAR.iconSize,
              })}
            />
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

type SharedNumber = ReturnType<typeof useSharedValue<number>>;
type SharedFade = ReturnType<typeof useSharedValue<IconFadeStart>>;

type TabSlotProps = {
  index: number;
  count: number;
  barWidth: number;
  width: SharedNumber;
  toIndex: SharedNumber;
  fade: SharedFade;
  progress: SharedNumber;
  focused: boolean;
  colors: (typeof Colors)['light'];
  options: BottomTabBarProps['descriptors'][string]['options'];
  routeName: string;
  onPress: () => void;
  onLongPress: () => void;
};

/** One tab's touch target, inactive icon and label. Laid out around its slot centre. */
function TabSlot({
  index,
  count,
  barWidth,
  width,
  toIndex,
  fade,
  progress,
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

  const inactiveStyle = useAnimatedStyle(() => ({
    opacity: iconOpacity(index, toIndex.value, fade.value, progress.value).inactive,
  }));

  const labelStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const on = toIndex.value === index;
    const opacity = on ? interpolate(p, MOTION.labelIn, [0, 1], Extrapolation.CLAMP) : 0;
    return { opacity, transform: [{ translateY: (1 - opacity) * 4 }] };
  });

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
  toIndex: SharedNumber;
  fade: SharedFade;
  progress: SharedNumber;
  icon: React.ReactNode;
};

/** The active-state icon inside the bubble; cross-fades while the bubble travels. */
function ActiveIcon({ index, toIndex, fade, progress, icon }: ActiveIconProps) {
  const style = useAnimatedStyle(() => ({
    opacity: iconOpacity(index, toIndex.value, fade.value, progress.value).active,
  }));
  return <Animated.View style={[styles.activeIcon, style]}>{icon}</Animated.View>;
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
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  activeIcon: {
    position: 'absolute',
    width: TAB_BAR.iconSize,
    height: TAB_BAR.iconSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
