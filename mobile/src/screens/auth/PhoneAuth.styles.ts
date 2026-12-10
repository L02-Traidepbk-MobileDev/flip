import { StyleSheet } from 'react-native';
import { colors, fonts, radius, spacing, typography } from '../../theme/tokens';

export const phoneStyles = StyleSheet.create({
  form: {
    width: '100%',
    gap: spacing.sm,
  },
  topAlignedForm: {
    flex: 1,
    paddingTop: spacing.lg,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  label: {
    ...typography.label,
    fontSize: 13,
    color: colors.muted,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  inputBoxError: {
    borderColor: colors.danger,
    borderWidth: 1.5,
    backgroundColor: '#FFF0F3',
  },
  input: {
    ...typography.body,
    flex: 1,
    color: colors.text,
    paddingVertical: spacing.sm,
  },
  counter: {
    ...typography.label,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.muted,
  },
  errorSlot: {
    minHeight: 16,
    justifyContent: 'center',
  },
  errorText: {
    ...typography.label,
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 15,
    color: colors.danger,
  },
  actions: {
    width: '100%',
    gap: spacing.sm,
  },
});
