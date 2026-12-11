import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import type { Account } from '../../../domain/entities/account';
import { BorderRadius, Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { PressableScale } from '../../../shared/motion';
import { ThemedText } from '../../../shared/ui';
import { accountAccent, accountIcon, accountTypeLabel, formatMoney } from './account-style';
import { MaskedAmount } from './masked-amount';

export interface AccountCardProps {
  account: Account;
  /** Position in the list; picks the accent colour. */
  index: number;
  balanceVisible: boolean;
  selected: boolean;
  onPress: () => void;
}

/** One account. Tapping it shows only its transactions below; tapping it again shows all. */
export function AccountCard({ account, index, balanceVisible, selected, onPress }: AccountCardProps) {
  const surface = useThemeColor({}, 'surface');
  const primary = useThemeColor({}, 'primary');
  const accent = accountAccent(index).onSurface;
  const meta = `${accountTypeLabel(account.type)} · ${account.currency}`;

  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      style={[
        styles.card,
        { backgroundColor: surface, borderColor: selected ? primary : 'transparent' },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${account.name}, ${meta}${balanceVisible ? `, ${formatMoney(account.balance, account.currency)}` : ''}`}
      accessibilityHint={selected ? 'Shows every account’s transactions' : 'Shows only this account’s transactions'}
    >
      <View style={[styles.icon, { backgroundColor: `${accent}1F` }]}>
        <Ionicons name={accountIcon(account.type)} size={22} color={accent} />
      </View>
      <View style={styles.body}>
        <ThemedText type="defaultSemiBold" numberOfLines={1}>
          {account.name}
        </ThemedText>
        <ThemedText type="caption" lightColor="#6B7280" darkColor="#9CA3AF">
          {meta}
        </ThemedText>
      </View>
      {balanceVisible ? (
        <ThemedText type="defaultSemiBold" style={styles.balance}>
          {formatMoney(account.balance, account.currency)}
        </ThemedText>
      ) : (
        <MaskedAmount />
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  body: { flex: 1 },
  balance: { marginLeft: Spacing.sm, fontVariant: ['tabular-nums'] },
});
