import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { FlipHeader, SocialAuthMethods } from './AuthShared';
import { authStyles } from './AuthShared.styles';

export function LoginScreen({ navigation }: ScreenProps<'Login'>) {
  const [notice, setNotice] = useState('');

  function handleSelectProvider(provider: 'Google' | 'Facebook') {
    setNotice(`Tính năng "Tiếp tục với ${provider}" chưa được hỗ trợ.`);
  }

  return (
    <Screen full>
      <View style={authStyles.screenContainer}>
        <FlipHeader reserveSubtitleSpace title="Chào mừng bạn quay lại" />

        <SocialAuthMethods
          notice={notice}
          onSelectProvider={handleSelectProvider}
          onPressPhone={() => navigation.navigate('PhoneLogin')}
        />

        <View style={authStyles.footer}>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('SignUp')}
            style={({ pressed }) => [authStyles.secondaryLink, pressed && authStyles.pressed]}
          >
            <Text style={authStyles.secondaryLinkText}>
              Chưa có tài khoản? <Text style={authStyles.secondaryLinkStrong}>Đăng ký</Text>
            </Text>
          </Pressable>
          <Text style={authStyles.termsText}>
            Bằng việc tiếp tục, bạn đồng ý với{'\n'}
            <Text style={authStyles.termsLink}>Điều khoản sử dụng và Chính sách bảo mật.</Text>
          </Text>
        </View>
      </View>
    </Screen>
  );
}
