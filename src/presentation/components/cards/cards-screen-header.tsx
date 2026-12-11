import { View, StyleSheet, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { ThemedText } from '../../../shared/ui';
import { Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { PressableScale } from '../../../shared/motion';

const DEFAULT_TITLE = 'My Cards';
const CHEVRON_SIZE = 24;

export interface CardsScreenHeaderProps {
  title?: string;
  /** A link on the right, e.g. "All cards". */
  action?: { label: string; onPress: () => void };
}

export function CardsScreenHeader({ title = DEFAULT_TITLE, action }: CardsScreenHeaderProps) {
  const router = useRouter();
  const iconColor = useThemeColor({}, 'text');
  const borderColor = useThemeColor({}, 'border');

  return (
    <View style={[styles.header, { borderBottomColor: borderColor }]}>
      <Pressable
        onPress={() => router.back()}
        style={styles.backButton}
        hitSlop={{ top: Spacing.sm, bottom: Spacing.sm, left: Spacing.sm, right: Spacing.sm }}
        accessibilityLabel="Go back"
        accessibilityRole="button"
      >
        <Ionicons name="chevron-back" size={CHEVRON_SIZE} color={iconColor} />
      </Pressable>
      <ThemedText type="screenTitle" style={styles.title} numberOfLines={1}>
        {title}
      </ThemedText>
      {action && (
        <PressableScale
          onPress={action.onPress}
          accessibilityRole="link"
          accessibilityLabel={action.label}
          hitSlop={{ top: Spacing.sm, bottom: Spacing.sm, left: Spacing.sm, right: Spacing.sm }}
          style={styles.action}
        >
          <ThemedText type="link">{action.label}</ThemedText>
        </PressableScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xs,
    borderBottomWidth: 1,
  },
  backButton: {
    padding: Spacing.xs,
    marginRight: Spacing.xs,
  },
  title: {
    flex: 1,
  },
  action: {
    paddingVertical: Spacing.xs,
    paddingLeft: Spacing.md,
  },
});
