import { StyleSheet } from 'react-native';
import { colors, fonts, radius, spacing, typography } from '../../theme/tokens';

export const matchStyles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: '#FDECF1',
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stage: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
  },
  matchTitle: {
    ...typography.title,
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 28,
    color: colors.text,
    textAlign: 'center',
    paddingHorizontal: spacing.sm,
  },
  matchTitleName: {
    color: colors.primary,
  },
  polaroidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  polaroidCard: {
    width: 144,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.xs + 2,
    paddingBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    alignItems: 'center',
    gap: spacing.xs,
  },
  polaroidLeft: {
    transform: [{ rotate: '-7deg' }, { translateX: 8 }],
  },
  polaroidRight: {
    transform: [{ rotate: '7deg' }, { translateX: -8 }],
  },
  polaroidImage: {
    width: '100%',
    height: 150,
    borderRadius: radius.md - 4,
  },
  polaroidLabel: {
    ...typography.label,
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: colors.text,
  },
  copyBlock: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  matchBadge: {
    backgroundColor: colors.surface,
    borderColor: colors.primarySoft,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  matchBadgeText: {
    ...typography.label,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
  subtitle: {
    ...typography.body,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: spacing.sm,
  },
  laterButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  laterText: {
    ...typography.label,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.danger,
  },
  pressed: {
    opacity: 0.72,
  },
});
