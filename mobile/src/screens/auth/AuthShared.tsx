import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, Text, View } from 'react-native';
import { colors } from '../../theme/tokens';
import { authStyles } from './AuthShared.styles';

const logoImage = require('../../../assets/logo.png');
const googleIcon = require('../../../assets/auth/google.png');
const facebookIcon = require('../../../assets/auth/facebook.png');

/** Shared Flip logo header used across auth and onboarding screens. */
export function FlipHeader({
  title,
  subtitle,
  onBack,
  reserveSubtitleSpace = false,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  reserveSubtitleSpace?: boolean;
}) {
  const showSubtitleSlot = Boolean(subtitle) || reserveSubtitleSpace;

  return (
    <View style={authStyles.header}>
      {onBack && (
        <Pressable
          accessibilityLabel="Quay lại"
          accessibilityRole="button"
          onPress={onBack}
          style={({ pressed }) => [authStyles.backButton, pressed && authStyles.pressed]}
        >
          <Ionicons color={colors.danger} name="chevron-back" size={20} />
        </Pressable>
      )}
      <Image
        accessibilityLabel="Flip"
        accessibilityRole="header"
        resizeMode="contain"
        source={logoImage}
        style={authStyles.logo}
      />
      <Text style={authStyles.title}>{title}</Text>
      {showSubtitleSlot && (
        <View style={authStyles.subtitleSlot}>
          {!!subtitle && <Text style={authStyles.subtitle}>{subtitle}</Text>}
        </View>
      )}
    </View>
  );
}

/** Shared Google, Facebook, and phone entry buttons for SignUp and Login screens. */
export function SocialAuthMethods({
  onSelectProvider,
  onPressPhone,
  notice,
  busyProvider = null,
}: {
  onSelectProvider: (provider: 'Google' | 'Facebook') => void;
  onPressPhone: () => void;
  notice: string;
  /** The provider whose sign-in is running; both buttons are disabled meanwhile. */
  busyProvider?: 'Google' | 'Facebook' | null;
}) {
  const busy = busyProvider !== null;
  return (
    <View style={authStyles.methods}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: busyProvider === 'Google', disabled: busy }}
        disabled={busy}
        onPress={() => onSelectProvider('Google')}
        style={({ pressed }) => [
          authStyles.socialButton,
          authStyles.googleButton,
          pressed && authStyles.pressed,
        ]}
      >
        <View style={authStyles.iconSlot}>
          <Image resizeMode="contain" source={googleIcon} style={authStyles.socialIcon} />
        </View>
        <Text style={authStyles.darkButtonText}>
          {busyProvider === 'Google' ? 'Đang đăng nhập...' : 'Tiếp tục với Google'}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: busyProvider === 'Facebook', disabled: busy }}
        disabled={busy}
        onPress={() => onSelectProvider('Facebook')}
        style={({ pressed }) => [
          authStyles.socialButton,
          authStyles.facebookButton,
          pressed && authStyles.pressed,
        ]}
      >
        <View style={authStyles.iconSlot}>
          <Image resizeMode="contain" source={facebookIcon} style={authStyles.socialIcon} />
        </View>
        <Text style={authStyles.lightButtonText}>
          {busyProvider === 'Facebook' ? 'Đang đăng nhập...' : 'Tiếp tục với Facebook'}
        </Text>
      </Pressable>

      <View style={authStyles.dividerRow}>
        <View style={authStyles.dividerLine} />
        <Text style={authStyles.dividerText}>hoặc</Text>
        <View style={authStyles.dividerLine} />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={onPressPhone}
        style={({ pressed }) => [
          authStyles.socialButton,
          authStyles.phoneButton,
          pressed && authStyles.pressed,
        ]}
      >
        <Text style={authStyles.phoneButtonText}>Tiếp tục bằng số điện thoại</Text>
      </Pressable>

      <View style={authStyles.feedbackSlot}>
        {!!notice && (
          <Text accessibilityLiveRegion="polite" style={authStyles.feedbackText}>
            {notice}
          </Text>
        )}
      </View>
    </View>
  );
}
