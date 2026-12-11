import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import type { CardFinish } from '../../../domain/entities/card';
import { CARD_ASPECT } from './card-3d/card-layout';
import { CARD_FINISH_STYLES } from './card-finishes';

const RADIUS = 12;

/** A card-shaped gradient to hold the place of a card still loading. */
export function CardPlaceholder({ finish = 'classic' }: { finish?: CardFinish }) {
  return (
    <View style={styles.card} accessibilityLabel="Loading card" accessibilityRole="image">
      <LinearGradient colors={[...CARD_FINISH_STYLES[finish].gradient]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    aspectRatio: CARD_ASPECT,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
});
