import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, Text, View } from 'react-native';
import { Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { authStyles } from './AuthShared.styles';
import { checkInIntroStyles } from './CheckInIntroScreen.styles';

const logoImage = require('../../../assets/logo.png');
const locationImage = require('../../../assets/auth/step1.png');

const HIGHLIGHTS = [
  { step: '1', label: 'Chọn đúng nơi bạn đang ở' },
  { step: '2', label: 'Chia sẻ một khoảnh khắc thật' },
  { step: '3', label: 'Match khi cả hai cùng Like' },
] as const;

export function CheckInIntroScreen({ navigation }: ScreenProps<'CheckInIntro'>) {
  const [notice, setNotice] = useState('');

  function handleFindLocations() {
    if (navigation.getState().routeNames.includes('LocationVerification')) {
      navigation.navigate('LocationVerification');
      return;
    }
    setNotice('Màn hình tìm địa điểm check-in sẽ được kết nối ở bước tiếp theo.');
  }

  return (
    <Screen full>
      <View style={authStyles.screenContainer}>
        <View style={checkInIntroStyles.topBar}>
          {navigation.canGoBack() && (
            <Pressable
              accessibilityLabel="Quay lại"
              accessibilityRole="button"
              onPress={() => navigation.goBack()}
              style={({ pressed }) => [checkInIntroStyles.backButton, pressed && authStyles.pressed]}
            >
              <Ionicons color={colors.danger} name="chevron-back" size={20} />
            </Pressable>
          )}
          <Image
            accessibilityLabel="Flip"
            resizeMode="contain"
            source={logoImage}
            style={checkInIntroStyles.brandLogo}
          />
        </View>

        <View style={checkInIntroStyles.heroWrap}>
          <Image
            accessibilityLabel="Minh họa bản đồ check-in Flip"
            resizeMode="contain"
            source={locationImage}
            style={checkInIntroStyles.locationImage}
          />
        </View>

        <View style={checkInIntroStyles.introBlock}>
          <Text accessibilityRole="header" style={checkInIntroStyles.introTitle}>
            Check-in để bắt đầu khám phá
          </Text>
          <Text style={checkInIntroStyles.introSubtitle}>
            Chỉ với 3 bước đơn giản, bạn có thể kết nối với những người đang ở cùng địa điểm.
          </Text>
        </View>

        <View style={checkInIntroStyles.timeline}>
          {HIGHLIGHTS.map((item, index) => (
            <View key={item.step} style={checkInIntroStyles.timelineRow}>
              <View style={checkInIntroStyles.stepAxis}>
                {index < HIGHLIGHTS.length - 1 && <View style={checkInIntroStyles.stepConnector} />}
                <View style={checkInIntroStyles.stepCircle}>
                  <Text style={checkInIntroStyles.stepCircleText}>{item.step}</Text>
                </View>
              </View>
              <View style={checkInIntroStyles.highlightCard}>
                <Text style={checkInIntroStyles.highlightText}>{item.label}</Text>
              </View>
            </View>
          ))}
          {!!notice && <Text style={authStyles.feedbackText}>{notice}</Text>}
        </View>

        <View style={checkInIntroStyles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={handleFindLocations}
            style={({ pressed }) => [checkInIntroStyles.ctaButton, pressed && authStyles.pressed]}
          >
            <Text style={checkInIntroStyles.ctaButtonText}>Tìm địa điểm check-in</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('HowItWorks')}
            style={({ pressed }) => [authStyles.secondaryLink, pressed && authStyles.pressed]}
          >
            <Text style={authStyles.backLinkText}>Xem hướng dẫn</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}
