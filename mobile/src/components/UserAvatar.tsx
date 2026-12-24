import { Text, View } from 'react-native';
import { colors, fonts } from '../theme/tokens';
import { ProtectedImage } from './ProtectedImage';

/** Uppercase first character of a display name (Vietnamese-aware). */
export function getAvatarInitial(name?: string | null): string {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) return '?';
  const firstChar = Array.from(trimmed)[0] ?? '?';
  return firstChar.toLocaleUpperCase('vi-VN');
}

export function UserAvatar({
  uri,
  name,
  token,
  size,
  fontSize,
  backgroundColor = colors.primarySoft,
  textColor = colors.primary,
}: {
  uri?: string | null;
  name?: string | null;
  token?: string | null;
  size: number;
  fontSize?: number;
  backgroundColor?: string;
  textColor?: string;
}) {
  const initial = getAvatarInitial(name);
  const resolvedFontSize = fontSize ?? Math.round(size * 0.42);

  const fallback = (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontFamily: fonts.bold,
          fontSize: resolvedFontSize,
          lineHeight: resolvedFontSize + 4,
          color: textColor,
        }}
      >
        {initial}
      </Text>
    </View>
  );

  if (!uri) {
    return fallback;
  }

  return (
    <ProtectedImage
      fallbackElement={fallback}
      resizeMode="cover"
      style={{ width: size, height: size, borderRadius: size / 2 }}
      token={token}
      uri={uri}
    />
  );
}
