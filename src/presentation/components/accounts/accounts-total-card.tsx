import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import type { Account } from '../../../domain/entities/account';
import { BorderRadius, Spacing, Typography } from '../../../shared/config/theme';
import { MOTION, PressableScale, RollingNumber } from '../../../shared/motion';
import { ThemedText } from '../../../shared/ui';
import { MaskedBalanceDots } from '../home';
import { accountAccent, accountShares, formatMoney } from './account-style';

const GRADIENT = ['#1A3C8B', '#0E7490'] as const;
const V = MOTION.value;
const ROLL_IN = { delayMs: V.maskOutMs, durationMs: V.countMs };

export interface AccountsTotalCardProps {
  accounts: Account[];
  balanceVisible: boolean;
  onToggleVisibility: () => void;
}

/**
 * The sum of every account, hidden until the eye is tapped (the amount then rolls in, as on Home's
 * balance card), and a bar splitting it by account. Assumes the accounts share one currency.
 */
export function AccountsTotalCard({ accounts, balanceVisible, onToggleVisibility }: AccountsTotalCardProps) {
  const total = accounts.reduce((sum, a) => sum + a.balance, 0);
  const currency = accounts[0]?.currency ?? 'USD';
  const shares = accountShares(accounts);

  return (
    <View style={styles.card}>
      <LinearGradient
        colors={[...GRADIENT]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LayoutAnimationConfig skipEntering>
        <View style={styles.topRow}>
          <ThemedText type="label" style={styles.label}>
            Total across accounts
          </ThemedText>
          <PressableScale
            onPress={onToggleVisibility}
            haptic="selection"
            pressedScale={0.9}
            style={styles.eye}
            accessibilityLabel={balanceVisible ? 'Hide balances' : 'Show balances'}
            accessibilityRole="button"
          >
            <Ionicons name={balanceVisible ? 'eye-outline' : 'eye-off-outline'} size={24} color="#FFF" />
          </PressableScale>
        </View>
        {balanceVisible ? (
          <View style={styles.amountWrap}>
            <RollingNumber value={formatMoney(total, currency)} style={styles.amount} color="#FFF" rollIn={ROLL_IN} />
          </View>
        ) : (
          <MaskedBalanceDots variant="default" />
        )}
      </LayoutAnimationConfig>

      {total > 0 && (
        <>
          <View
            style={styles.bar}
            accessible
            accessibilityLabel={accounts
              .map((a, i) => `${a.name} ${Math.round(shares[i] * 100)} percent`)
              .join(', ')}
          >
            {accounts.map((a, i) =>
              shares[i] > 0 ? (
                <View key={a.id} style={{ flex: shares[i], backgroundColor: accountAccent(i).onBrand }} />
              ) : null,
            )}
          </View>
          <View style={styles.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {accounts.map((a, i) => (
              <View key={a.id} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: accountAccent(i).onBrand }]} />
                <ThemedText type="caption" style={styles.legendText}>
                  {a.name} {Math.round(shares[i] * 100)}%
                </ThemedText>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: BorderRadius.xl, overflow: 'hidden', padding: Spacing.xl },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  label: { color: '#E0F2FE', fontSize: 14, fontWeight: '600', letterSpacing: 0.2 },
  eye: { padding: Spacing.xs },
  amountWrap: { marginBottom: Spacing.lg },
  amount: { ...Typography.displayTitle, fontVariant: ['tabular-nums'], letterSpacing: 0.5 },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, marginTop: Spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: 'rgba(255,255,255,0.9)', fontSize: 13, lineHeight: 18 },
});
