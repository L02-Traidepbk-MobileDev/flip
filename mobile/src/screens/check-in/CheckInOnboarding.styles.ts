import { StyleSheet } from 'react-native';
import { colors, fonts, radius, spacing, typography } from '../../theme/tokens';

export const checkInStyles = StyleSheet.create({
  stepsList: {
    width: '100%',
    gap: spacing.xs,
  },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderColor: colors.primarySoft,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm + 2,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
  },
  stepContent: {
    flex: 1,
    gap: spacing.xs,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  stepNumberBadge: {
    width: 26,
    height: 26,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepNumber: {
    ...typography.label,
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.onPrimary,
  },
  stepTitle: {
    ...typography.label,
    fontFamily: fonts.bold,
    fontSize: 16.5,
    lineHeight: 22,
    color: colors.text,
    flex: 1,
  },
  stepBody: {
    ...typography.body,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.muted,
  },
  stepBodyStrong: {
    fontFamily: fonts.semibold,
    color: colors.text,
  },
  stepBodyAccent: {
    fontFamily: fonts.bold,
    color: colors.primary,
  },
  stepIllustrationWrap: {
    width: 136,
    height: 100,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepIllustration: {
    width: '100%',
    height: '100%',
  },
  stepConnector: {
    alignItems: 'center',
    paddingVertical: 2,
    opacity: 0.55,
  },
  actions: {
    width: '100%',
    gap: spacing.sm,
  },
});
