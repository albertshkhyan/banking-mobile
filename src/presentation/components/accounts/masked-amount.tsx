import { StyleSheet, View } from 'react-native';

import { useThemeColor } from '../../../shared/hooks/use-theme-color';

const DOTS = 5;

/** A hidden amount on a white card: five small dots in the muted text colour. */
export function MaskedAmount() {
  const color = useThemeColor({}, 'textMuted');
  return (
    <View style={styles.row} accessibilityLabel="Hidden amount">
      {Array.from({ length: DOTS }, (_, i) => (
        <View key={i} style={[styles.dot, { backgroundColor: color }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 24 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
});
