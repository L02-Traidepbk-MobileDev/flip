import type { PropsWithChildren } from 'react';
import {
  Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../theme/tokens';

export function Screen({ children, full = false }: PropsWithChildren<{ full?: boolean }>) {
  return (
    <SafeAreaView edges={full ? ['top', 'bottom', 'left', 'right'] : ['bottom', 'left', 'right']} style={styles.screen}>
      {/* Shrinks the screen above the keyboard so the focused input and the
          bottom buttons stay visible. "padding" on both platforms: Expo apps
          are edge-to-edge, so Android no longer resizes the window itself. */}
      <KeyboardAvoidingView behavior="padding" style={styles.keyboard}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            accessible={false}
            onPress={() => {
              if (Platform.OS !== 'web') Keyboard.dismiss();
            }}
            style={styles.dismissArea}
          >
            {children}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Title({ children }: PropsWithChildren) {
  return <Text accessibilityRole="header" style={styles.title}>{children}</Text>;
}

export function Copy({ children, error = false }: PropsWithChildren<{ error?: boolean }>) {
  return <Text accessibilityLiveRegion={error ? 'polite' : 'none'} style={[styles.copy, error && styles.error]}>{children}</Text>;
}

export function Card({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

export function Button({ label, onPress, disabled, secondary = false }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, secondary && styles.secondary, (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  return <TextInput {...props} placeholderTextColor={colors.muted} style={[styles.input, props.style]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  keyboard: { flex: 1 },
  dismissArea: { flex: 1, width: '100%' },
  content: { flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center', padding: spacing.lg, gap: spacing.md },
  title: { ...typography.title, color: colors.text },
  copy: { ...typography.body, color: colors.muted },
  error: { color: colors.danger },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  button: { minHeight: 48, paddingHorizontal: spacing.md, justifyContent: 'center', alignItems: 'center', borderRadius: radius.pill, backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.primarySoft },
  dimmed: { opacity: 0.65 },
  buttonText: { ...typography.label, color: colors.onPrimary },
  secondaryText: { color: colors.text },
  input: { ...typography.body, color: colors.text, minHeight: 48, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md },
});
