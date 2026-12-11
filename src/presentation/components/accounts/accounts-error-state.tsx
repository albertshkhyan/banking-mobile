import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '../../../shared/config/theme';
import { useThemeColor } from '../../../shared/hooks/use-theme-color';
import { Button, ThemedText } from '../../../shared/ui';

export interface AccountsErrorStateProps {
  message: string;
  onRetry: () => void;
}

export function AccountsErrorState({ message, onRetry }: AccountsErrorStateProps) {
  const muted = useThemeColor({}, 'textMuted');
  return (
    <View style={styles.wrapper}>
      <Ionicons name="cloud-offline-outline" size={40} color={muted} />
      <ThemedText type="heading" style={styles.title}>
        Couldn’t load your accounts
      </ThemedText>
      <ThemedText type="default" lightColor="#6B7280" darkColor="#9CA3AF" style={styles.message}>
        {message}
      </ThemedText>
      <Button title="Try again" onPress={onRetry} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.xl, gap: Spacing.sm },
  title: { textAlign: 'center', marginTop: Spacing.sm },
  message: { textAlign: 'center' },
  button: { marginTop: Spacing.lg },
});
