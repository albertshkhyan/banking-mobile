import { ScrollView, StyleSheet } from 'react-native';

import type { Account } from '../../../domain/entities/account';
import { BorderRadius, Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { PressableScale } from '../../../shared/motion';
import { ThemedText } from '../../../shared/ui';

export interface AccountFilterChipsProps {
  accounts: Account[];
  /** The account shown, or null for all of them. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export function AccountFilterChips({ accounts, selectedId, onSelect }: AccountFilterChipsProps) {
  const pillBg = useThemeColor({}, 'actionPillBg');
  const pillText = useThemeColor({}, 'actionPillText');
  const primary = useThemeColor({}, 'primary');
  const chips = [{ id: null as string | null, label: 'All' }, ...accounts.map((a) => ({ id: a.id, label: a.name }))];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips.map((chip) => {
        const selected = chip.id === selectedId;
        return (
          <PressableScale
            key={chip.id ?? 'all'}
            onPress={() => onSelect(chip.id)}
            haptic="selection"
            style={[styles.chip, { backgroundColor: selected ? primary : pillBg }]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={chip.id ? `${chip.label} transactions` : 'All transactions'}
          >
            <ThemedText type="label" style={{ color: selected ? '#FFF' : pillText }}>
              {chip.label}
            </ThemedText>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.lg,
    height: 34,
    borderRadius: BorderRadius.full,
    justifyContent: 'center',
  },
});
