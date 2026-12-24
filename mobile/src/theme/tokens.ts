export const colors = {
    primary: '#D91E5B',
    primarySoft: '#FFDDE4',
    onPrimary: '#FFFFFF',
    background: '#FFF7EE',
    surface: '#FFFCF8',
    text: '#372332',
    muted: '#6D5764',
    border: '#D8D0D5',
    success: '#216B50',
    danger: '#A52B45',
    warning: '#8C4F16',
} as const;

export const spacing = {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
} as const;

export const radius = {
    md: 12,
    lg: 20,
    pill: 999,
} as const;

export const fonts = {
    regular: 'BeVietnamPro_400Regular',
    medium: 'BeVietnamPro_500Medium',
    semibold: 'BeVietnamPro_600SemiBold',
    bold: 'BeVietnamPro_700Bold',
    boldItalic: 'BeVietnamPro_700Bold_Italic',
} as const;

export const typography = {
    title: { fontSize: 28, lineHeight: 36, fontFamily: fonts.bold },
    body: { fontSize: 16, lineHeight: 24, fontFamily: fonts.regular },
    label: { fontSize: 14, lineHeight: 20, fontFamily: fonts.semibold },
} as const;
