import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { BorderRadius, Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { SkeletonBlock, SkeletonGroup, type SkeletonTone } from '../../../shared/motion';
import { Card } from '../../../shared/ui';

type LineProps = { lineHeight: number; width: number; height: number; tone?: SkeletonTone };

/** A text line: the block is centred in a box of the text's line height, so the layout matches. */
function Line({ lineHeight, width, height, tone = 'surface' }: LineProps) {
  return (
    <View style={{ height: lineHeight, justifyContent: 'center' }}>
      <SkeletonBlock tone={tone} width={width} height={height} />
    </View>
  );
}

function AccountRowSkeleton() {
  return (
    <View style={styles.accountRow}>
      <SkeletonBlock width={44} height={44} radius={BorderRadius.md} style={styles.icon} />
      <View style={styles.body}>
        <Line lineHeight={24} width={90} height={16} />
        <Line lineHeight={22} width={110} height={12} />
      </View>
      <SkeletonBlock width={70} height={16} />
    </View>
  );
}

/** The Accounts screen's shape while it loads, with the shared shimmer (shared/motion/skeleton). */
export function AccountsSkeleton() {
  const surface = useThemeColor({}, 'surface');
  return (
    <SkeletonGroup label="Loading your accounts" style={styles.content}>
      <View style={styles.header}>
        <Line lineHeight={34} width={140} height={28} />
        <Line lineHeight={22} width={80} height={14} />
      </View>

      <View style={styles.totalCard}>
        <LinearGradient
          colors={['#1A3C8B', '#0E7490']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* The card starts masked: a row of dots (10 dp, 16 below) stands where the total goes. */}
        <View style={styles.topRow}>
          <Line tone="onBrand" lineHeight={20} width={150} height={14} />
          <SkeletonBlock tone="onBrand" width={24} height={24} style={styles.eye} />
        </View>
        <Line tone="onBrand" lineHeight={14} width={150} height={14} />
        <SkeletonBlock tone="onBrand" width="100%" height={8} style={styles.bar} />
        <View style={styles.legend}>
          <Line tone="onBrand" lineHeight={18} width={72} height={10} />
          <Line tone="onBrand" lineHeight={18} width={84} height={10} />
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <Line lineHeight={28} width={150} height={22} />
      </View>
      <View style={styles.accounts}>
        {[0, 1].map((i) => (
          <View key={i} style={[styles.accountCard, { backgroundColor: surface }]}>
            <AccountRowSkeleton />
          </View>
        ))}
      </View>

      <View style={styles.sectionHeader}>
        <Line lineHeight={28} width={130} height={22} />
      </View>
      <View style={styles.chips}>
        {[44, 64, 76].map((w) => (
          <SkeletonBlock key={w} width={w + 32} height={34} />
        ))}
      </View>
      <Card variant="surface" style={styles.rowsCard}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.txRow}>
            <SkeletonBlock width={44} height={44} radius={BorderRadius.md} style={styles.icon} />
            <View style={styles.body}>
              <Line lineHeight={24} width={130} height={16} />
              <Line lineHeight={22} width={70} height={12} />
            </View>
            <SkeletonBlock width={64} height={16} />
          </View>
        ))}
      </Card>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.xl },
  header: { marginBottom: Spacing.xl },
  totalCard: { borderRadius: BorderRadius.xl, overflow: 'hidden', padding: Spacing.xl },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  eye: { margin: Spacing.xs },
  bar: { marginTop: Spacing.md },
  legend: { flexDirection: 'row', gap: Spacing.lg, marginTop: Spacing.md },
  sectionHeader: { marginTop: Spacing.xxl, marginBottom: Spacing.md },
  accounts: { gap: Spacing.md },
  accountCard: { padding: Spacing.lg, borderRadius: BorderRadius.lg, borderWidth: 1.5, borderColor: 'transparent' },
  accountRow: { flexDirection: 'row', alignItems: 'center' },
  icon: { marginRight: Spacing.md },
  body: { flex: 1 },
  chips: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  rowsCard: { paddingVertical: Spacing.sm },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
});
