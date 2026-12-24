import { StyleSheet } from 'react-native';
import { colors, fonts, radius, spacing, typography } from '../../theme/tokens';

export const notificationsStyles = StyleSheet.create({
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerActionCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMoreBtn: {
    width: 30,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
  },
  sectionHeader: {
    ...typography.label,
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.muted,
    marginTop: spacing.md,
    marginBottom: spacing.xs + 2,
    paddingHorizontal: 2,
  },
  sectionHeaderFirst: {
    marginTop: 2,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    paddingVertical: spacing.sm + 5,
    paddingHorizontal: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1E5E8',
  },
  itemCardUnread: {
    backgroundColor: '#FFF0F5',
    borderRadius: 16,
    borderBottomWidth: 0,
    marginBottom: spacing.xs + 2,
  },
  iconCircle: {
    width: 40,
    height: 40,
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
    lineHeight: 18,
    color: colors.text,
  },
  itemSubtitle: {
    ...typography.body,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.muted,
  },
  timeText: {
    ...typography.label,
    fontFamily: fonts.regular,
    fontSize: 11.5,
    lineHeight: 15,
    color: colors.muted,
    marginTop: 2,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  notice: {
    ...typography.body,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.text,
    backgroundColor: '#FDECD8',
    borderRadius: radius.md,
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    paddingVertical: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
  },
  emptyText: {
    ...typography.body,
    fontSize: 13.5,
    color: colors.muted,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  loader: {
    marginVertical: spacing.md,
  },
});
