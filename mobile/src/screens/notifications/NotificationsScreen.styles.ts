import { StyleSheet } from 'react-native';
import { colors, fonts, radius, spacing, typography } from '../../theme/tokens';

export const notificationsStyles = StyleSheet.create({
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    backgroundColor: colors.surface,
    borderColor: colors.primarySoft,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 4,
    paddingHorizontal: spacing.md,
  },
  itemCardHighlighted: {
    backgroundColor: '#FFF0F4',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textGroup: {
    flex: 1,
    gap: 2,
  },
  itemTitle: {
    ...typography.label,
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.text,
  },
  itemSubtitle: {
    ...typography.body,
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
  },
  timeText: {
    ...typography.label,
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.muted,
  },
});
