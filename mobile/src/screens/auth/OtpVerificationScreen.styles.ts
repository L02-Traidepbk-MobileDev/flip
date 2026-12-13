import { StyleSheet } from 'react-native';
import { colors, fonts, radius, spacing, typography } from '../../theme/tokens';

export const otpStyles = StyleSheet.create({
  form: {
    width: '100%',
    flex: 1,
    paddingTop: spacing.lg,
    gap: spacing.md,
    alignItems: 'center',
  },
  otpGroup: {
    width: '100%',
    gap: spacing.xs,
    alignItems: 'center',
  },
  otpRowWrap: {
    width: '100%',
    position: 'relative',
    justifyContent: 'center',
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    width: '100%',
  },
  otpBox: {
    flex: 1,
    height: 54,
    maxWidth: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    textAlign: 'center',
    paddingVertical: 0,
    paddingHorizontal: 0,
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.text,
  },
  otpBoxActive: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  otpBoxError: {
    borderColor: colors.danger,
    borderWidth: 1.5,
    backgroundColor: '#FFF0F3',
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 32,
  },
  resendLabel: {
    ...typography.label,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.muted,
  },
  resendAction: {
    ...typography.label,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  resendCountdown: {
    ...typography.label,
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.danger,
  },
  demoHint: {
    ...typography.label,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
  },
  demoCode: {
    fontFamily: fonts.bold,
    color: colors.primary,
  },
});
