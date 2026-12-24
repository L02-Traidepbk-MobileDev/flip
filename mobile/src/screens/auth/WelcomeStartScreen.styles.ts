import { StyleSheet } from 'react-native';
import { colors, fonts, spacing, typography } from '../../theme/tokens';

export const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingTop: spacing.lg,
        paddingBottom: spacing.sm,
        gap: spacing.md,
    },

    header: {
        alignItems: 'center',
    },

    logo: {
        width: 148,
        height: 74,
        aspectRatio: 1774 / 887,
    },

    tagline: {
        ...typography.label,
        fontFamily: fonts.bold,
        fontSize: 15,
        color: colors.danger,
        textAlign: 'center',
        marginTop: spacing.xs,
    },

    illustrationWrap: {
        flex: 1,
        width: '100%',
        justifyContent: 'center',
        alignItems: 'center',
        paddingVertical: spacing.xs,
    },

    illustration: {
        width: '100%',
        maxWidth: 320,
        maxHeight: 300,
        aspectRatio: 2415 / 2209,
    },

    footer: {
        width: '100%',
        alignItems: 'center',
        gap: spacing.lg,
    },

    intro: {
        alignItems: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.xs,
    },

    description: {
        ...typography.body,
        fontSize: 15,
        lineHeight: 22,
        color: colors.muted,
        textAlign: 'center',
        maxWidth: 330,
    },

    actions: {
        width: '100%',
        gap: spacing.sm,
    },

    loginLink: {
        minHeight: 44,
        justifyContent: 'center',
        alignItems: 'center',
        paddingVertical: spacing.xs,
    },
    pressed: {
        opacity: 0.65,
    },

    loginText: {
        ...typography.label,
        fontFamily: fonts.regular,
        fontSize: 14,
        color: colors.muted,
        textAlign: 'center',
    },

    loginTextStrong: {
        fontFamily: fonts.bold,
        color: colors.primary,
    },
});