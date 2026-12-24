import { Fragment, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image, Text, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { checkInStyles } from '../check-in/CheckInOnboarding.styles';

type StepPart = { text: string; tone?: 'strong' | 'accent' };

const STEPS: {
  number: string;
  title: string;
  parts: StepPart[];
  image: ReturnType<typeof require>;
  scale: number;
}[] = [
  {
    number: '01',
    title: 'Chọn đúng nơi bạn đang ở',
    parts: [
      { text: 'Xác minh vị trí bằng ' },
      { text: 'GPS', tone: 'strong' },
      { text: ' để kết nối với những người ' },
      { text: 'cùng địa điểm', tone: 'accent' },
      { text: '.' },
    ],
    image: require('../../../assets/auth/step1.png'),
    scale: 1.22,
  },
  {
    number: '02',
    title: 'Chia sẻ một khoảnh khắc',
    parts: [
      { text: 'Đăng ' },
      { text: 'ảnh thật', tone: 'strong' },
      { text: ' với không gian xung quanh. Khoảnh khắc hiển thị trong ' },
      { text: '2 giờ', tone: 'accent' },
      { text: '.' },
    ],
    image: require('../../../assets/auth/step3.png'),
    scale: 1.28,
  },
  {
    number: '03',
    title: 'Khám phá và Like',
    parts: [
      { text: 'Xem Moment cùng địa điểm. Kết nối khi ' },
      { text: 'cả hai cùng Like', tone: 'accent' },
      { text: '.' },
    ],
    image: require('../../../assets/auth/step2.png'),
    scale: 1.3,
  },
];

export function HowItWorksScreen({ navigation }: ScreenProps<'HowItWorks'>) {
  const [notice, setNotice] = useState('');

  function handleStartCheckIn() {
    const routes = navigation.getState().routeNames;
    if (routes.includes('CheckInHome')) {
      navigation.navigate('CheckInHome');
      return;
    }
    if (routes.includes('LocationVerification')) {
      navigation.navigate('LocationVerification');
      return;
    }
    setNotice('Màn hình tìm địa điểm check-in sẽ được kết nối ở bước tiếp theo.');
  }

  return (
    <Screen full>
      <View style={authStyles.screenContainer}>
        <FlipHeader
          title="Flip hoạt động thế nào?"
          onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        />

        <View style={checkInStyles.stepsList}>
          {STEPS.map((step, index) => (
            <Fragment key={step.number}>
              <View style={checkInStyles.stepCard}>
                <View style={checkInStyles.stepContent}>
                  <View style={checkInStyles.stepHeader}>
                    <View style={checkInStyles.stepNumberBadge}>
                      <Text style={checkInStyles.stepNumber}>{step.number}</Text>
                    </View>
                    <Text style={checkInStyles.stepTitle}>{step.title}</Text>
                  </View>
                  <Text style={checkInStyles.stepBody}>
                    {step.parts.map((part, partIndex) => (
                      <Text
                        key={partIndex}
                        style={
                          part.tone === 'accent'
                            ? checkInStyles.stepBodyAccent
                            : part.tone === 'strong'
                              ? checkInStyles.stepBodyStrong
                              : undefined
                        }
                      >
                        {part.text}
                      </Text>
                    ))}
                  </Text>
                </View>
                <View style={checkInStyles.stepIllustrationWrap}>
                  <Image
                    accessibilityLabel={step.title}
                    resizeMode="contain"
                    source={step.image}
                    style={[checkInStyles.stepIllustration, { transform: [{ scale: step.scale }] }]}
                  />
                </View>
              </View>
              {index < STEPS.length - 1 && (
                <View style={checkInStyles.stepConnector}>
                  <Ionicons color={colors.primary} name="arrow-down" size={16} />
                </View>
              )}
            </Fragment>
          ))}
          {!!notice && <Text style={authStyles.feedbackText}>{notice}</Text>}
        </View>

        <View style={checkInStyles.actions}>
          <Button label="Bắt đầu check-in" onPress={handleStartCheckIn} />
        </View>
      </View>
    </Screen>
  );
}
