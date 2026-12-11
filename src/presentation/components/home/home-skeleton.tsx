import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BorderRadius, Spacing } from '../../../shared/config/theme';
import { SkeletonBlock, SkeletonGroup, type SkeletonTone } from '../../../shared/motion';
import { Card } from '../../../shared/ui';

const ROWS = 5;

export interface HomeSkeletonProps {
  gradientStart: string;
  gradientEnd: string;
  /** Pushes the skeleton down, to sit where the content waits before the hand-pull lifts it. */
  offsetY?: number;
}

/** A text line: the block is centred in a box of the text's line height, so the layout matches. */
type LineProps = { lineHeight: number; width: number; height: number; tone: SkeletonTone };

function Line({ lineHeight, width, height, tone }: LineProps) {
  return (
    <View style={{ height: lineHeight, justifyContent: 'center' }}>
      <SkeletonBlock tone={tone} width={width} height={height} />
    </View>
  );
}

/**
 * Home's shape while its data loads: header, balance card and five transaction rows, laid out with
 * the same spacing as the real screen so the hand-off to the content doesn't shift anything.
 * Designed in motion/skeleton (PROJECTS.skeleton in motion/scripts/build.mjs).
 */
export function HomeSkeleton({ gradientStart, gradientEnd, offsetY = 0 }: HomeSkeletonProps) {
  const insets = useSafeAreaInsets();

  return (
    <SkeletonGroup label="Loading your dashboard" style={[styles.wrapper, { transform: [{ translateY: offsetY }] }]}>
      <LinearGradient colors={[gradientStart, gradientEnd]} style={[styles.gradientBlock, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <View>
            <Line tone="onBrand" lineHeight={22} width={110} height={14} />
            <Line tone="onBrand" lineHeight={34} width={150} height={28} />
          </View>
          {/* The real bell: a 26 dp icon in a circle padded by 4 dp. */}
          <SkeletonBlock tone="onBrand" width={34} height={34} radius={17} />
        </View>

        <View style={styles.balanceCard}>
          <LinearGradient
            colors={['#1A3C8B', '#0E7490']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          {/* The card starts masked: dots stand where the amounts go, so the skeleton follows that. */}
          <View style={styles.topRow}>
            <Line tone="onBrand" lineHeight={20} width={100} height={14} />
            <SkeletonBlock tone="onBrand" width={24} height={24} style={styles.eye} />
          </View>
          <Line tone="onBrand" lineHeight={14} width={150} height={14} />
          <View style={styles.available}>
            <Line tone="onBrand" lineHeight={22} width={110} height={12} />
            <Line tone="onBrand" lineHeight={8} width={90} height={8} />
          </View>
        </View>
      </LinearGradient>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Line tone="surface" lineHeight={28} width={190} height={22} />
          <Line tone="surface" lineHeight={22} width={64} height={16} />
        </View>
        <Card variant="surface" style={styles.rowsCard}>
          {Array.from({ length: ROWS }, (_, i) => (
            <View key={i} style={styles.row}>
              <SkeletonBlock tone="surface" width={44} height={44} radius={BorderRadius.md} style={styles.rowIcon} />
              <View style={styles.rowBody}>
                <Line tone="surface" lineHeight={24} width={130} height={16} />
                <Line tone="surface" lineHeight={22} width={70} height={12} />
              </View>
              <SkeletonBlock tone="surface" width={64} height={16} />
            </View>
          ))}
        </Card>
      </View>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
  gradientBlock: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xxl,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.xl,
  },
  balanceCard: {
    marginTop: Spacing.sm,
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    padding: Spacing.xl,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  eye: { margin: Spacing.xs },
  // Masked dots: 10 dp + 16 below, then the caption 4 dp down, then the small dots 4 dp down.
  available: { marginTop: Spacing.lg, gap: Spacing.xs },
  section: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  rowsCard: { paddingVertical: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  rowIcon: { marginRight: Spacing.md },
  rowBody: { flex: 1 },
});
