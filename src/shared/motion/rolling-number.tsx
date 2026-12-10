import { useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { EASE_OUT_CUBIC, MOTION } from './motion-tokens';

const T = MOTION.ticker;
/** One Text per column: a colour change is then one transition per character, not ten. */
const DIGIT_STRIP = '0\n1\n2\n3\n4\n5\n6\n7\n8\n9';
const isDigit = (ch: string | undefined) => ch !== undefined && ch >= '0' && ch <= '9';

export interface RollingNumberProps {
  /** The formatted amount. Digits roll; every other character (sign, separators) stays put. */
  value: string;
  /** Font, size and line height. The colour comes from `color`. */
  style?: StyleProp<TextStyle>;
  color: string;
  /** How long a change of `color` takes, in ms (0: at once). */
  colorMs?: number;
  /** On mount, every digit starts at 0 and rolls to its value after `delayMs`, over `durationMs`. */
  rollIn?: { delayMs: number; durationMs: number };
}

/**
 * Balance ticker (motion/balance-ticker). When `value` changes, each changed digit rolls to its
 * new value over 600 ms, the columns 40 ms apart from the right, like an odometer. Each column is
 * a strip of 0–9 (one multi-line Text) in a window one line tall, moved on the UI thread. Columns are matched from the
 * right, so a new leading digit does not disturb the others. With Reduce Motion on, digits change
 * in place. Screen readers get the whole value as one label.
 */
export function RollingNumber({ value, style, color, colorMs = 0, rollIn }: RollingNumberProps) {
  const reduced = useReducedMotion();
  const previous = useRef(value);
  const before = previous.current;
  useEffect(() => {
    previous.current = value;
  }, [value]);

  const chars = [...value];
  // Stagger order of the changed digits, counted from the right.
  const rank = new Map<number, number>();
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[chars.length - 1 - k];
    if (isDigit(ch) && ch !== before[before.length - 1 - k]) rank.set(k, rank.size);
  }

  // A CSS transition (Reanimated 4) eases a colour change on every glyph, strip digits included.
  const textStyle: StyleProp<TextStyle> = [
    style,
    { color, transitionProperty: 'color', transitionDuration: `${colorMs}ms` },
  ];
  return (
    <View style={styles.row} accessible accessibilityRole="text" accessibilityLabel={value}>
      {chars.map((ch, i) => {
        const fromRight = chars.length - 1 - i;
        return isDigit(ch) ? (
          <DigitColumn
            key={`d${fromRight}`}
            digit={Number(ch)}
            delayMs={(rank.get(fromRight) ?? 0) * T.staggerMs}
            style={style}
            textStyle={textStyle}
            rollIn={reduced ? undefined : rollIn}
            reduced={reduced}
          />
        ) : (
          <Animated.Text key={`c${fromRight}`} style={textStyle}>
            {ch}
          </Animated.Text>
        );
      })}
    </View>
  );
}

interface DigitColumnProps {
  digit: number;
  delayMs: number;
  style?: StyleProp<TextStyle>;
  textStyle: StyleProp<TextStyle>;
  rollIn?: RollingNumberProps['rollIn'];
  reduced: boolean;
}

function DigitColumn({ digit, delayMs, style, textStyle, rollIn, reduced }: DigitColumnProps) {
  const position = useSharedValue(rollIn ? 0 : digit);
  // Heights of one line and of the whole strip. Their difference over nine is the step between
  // digits, whatever padding the platform adds above the first line and below the last.
  const cellHeight = useSharedValue(0);
  const stripHeight = useSharedValue(0);
  const mounted = useRef(false);

  useEffect(() => {
    const never = ReduceMotion.Never;
    const first = !mounted.current;
    mounted.current = true;
    if (reduced) {
      position.value = digit;
    } else if (first) {
      if (rollIn) {
        position.value = withDelay(
          rollIn.delayMs,
          withTiming(digit, { duration: rollIn.durationMs, easing: EASE_OUT_CUBIC, reduceMotion: never }),
          never,
        );
      }
    } else {
      // From wherever the strip is, so a change during a roll carries on to the newest digit.
      position.value = withDelay(
        delayMs,
        withTiming(digit, { duration: T.rollMs, easing: EASE_OUT_CUBIC, reduceMotion: never }),
        never,
      );
    }
    // Only a new digit starts a roll; the delay and roll-in belong to that change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digit, reduced]);

  const onCellLayout = (e: LayoutChangeEvent) => {
    cellHeight.value = e.nativeEvent.layout.height;
  };
  const onStripLayout = (e: LayoutChangeEvent) => {
    stripHeight.value = e.nativeEvent.layout.height;
  };

  const stripStyle = useAnimatedStyle(() => {
    const step = cellHeight.value > 0 ? (stripHeight.value - cellHeight.value) / 9 : 0;
    return {
      // Hidden until both heights are known, so the strip never shows the wrong digit.
      opacity: step > 0 ? 1 : 0,
      transform: [{ translateY: -position.value * step }],
    };
  });

  return (
    <View style={styles.column}>
      {/* Sizes the window: one digit wide (tabular figures), one line tall. */}
      <Text style={[style, styles.sizer]} onLayout={onCellLayout} aria-hidden>
        0
      </Text>
      <Animated.View style={[styles.strip, stripStyle]} onLayout={onStripLayout}>
        <Animated.Text style={[textStyle, styles.digit]}>{DIGIT_STRIP}</Animated.Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { overflow: 'hidden' },
  sizer: { opacity: 0 },
  strip: { position: 'absolute', top: 0, left: 0, right: 0 },
  digit: { textAlign: 'center' },
});
