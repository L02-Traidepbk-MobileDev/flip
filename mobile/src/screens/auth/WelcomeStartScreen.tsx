import { Image, Pressable, Text, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { styles } from './WelcomeStartScreen.styles';

const logoImage = require('../../../assets/logo.png');
const welcomeImage = require('../../../assets/auth/welcome.png');

export function WelcomeStartScreen({ navigation }: ScreenProps<'WelcomeStart'>) {
  function goToSignUp() {
    navigation.navigate('SignUp');
  }

  function goToLogin() {
    if (navigation.getState().routeNames.includes('Login')) {
      navigation.navigate('Login');
    }
  }

  return (
    <Screen full>
      <View style={styles.container}>
        <View style={styles.header}>
          <Image
            accessibilityLabel="Flip"
            accessibilityRole="header"
            resizeMode="contain"
            source={logoImage}
            style={styles.logo}
          />
          <Text style={styles.tagline}>No check-in, No discovery</Text>
        </View>

        <View style={styles.illustrationWrap}>
          <Image
            accessibilityLabel="Bản đồ khám phá khoảnh khắc Flip"
            resizeMode="contain"
            source={welcomeImage}
            style={styles.illustration}
          />
        </View>

        <View style={styles.footer}>
          <View style={styles.intro}>
            <Text style={styles.description}>
              Check-in, chia sẻ khoảnh khắc và kết nối với những người đang ở cùng nơi với bạn.
            </Text>
          </View>

          <View style={styles.actions}>
            <Button label="Bắt đầu" onPress={goToSignUp} />
            <Pressable
              accessibilityRole="button"
              onPress={goToLogin}
              style={({ pressed }) => [styles.loginLink, pressed && styles.pressed]}
            >
              <Text style={styles.loginText}>
                Đã có tài khoản? <Text style={styles.loginTextStrong}>Đăng nhập</Text>
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Screen>
  );
}
