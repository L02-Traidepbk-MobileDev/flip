import { useState } from 'react';
import { View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { phoneStyles } from './PhoneAuth.styles';
import { AuthInputField, validatePhoneNumber } from './PhoneField';

export function PhoneLoginScreen({ navigation }: ScreenProps<'PhoneLogin'>) {
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');

  function handleContinue() {
    const nextPhoneError = validatePhoneNumber(phone);
    setPhoneError(nextPhoneError);
    if (nextPhoneError) {
      return;
    }
    navigation.navigate('CheckInIntro');
  }

  return (
    <Screen full>
      <View style={authStyles.screenContainer}>
        <FlipHeader
          title="Đăng nhập bằng số điện thoại"
          onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        />

        <View style={[phoneStyles.form, phoneStyles.topAlignedForm]}>
          <AuthInputField
            accessibilityLabel="Số điện thoại"
            error={phoneError}
            keyboardType="number-pad"
            label="Số điện thoại"
            maxLength={15}
            placeholder="(+84)"
            value={phone}
            onBlur={() => setPhoneError(validatePhoneNumber(phone))}
            onChangeText={(text) => {
              setPhone(text);
              if (phoneError) setPhoneError('');
            }}
          />
        </View>

        <View style={phoneStyles.actions}>
          <Button label="Tiếp tục" onPress={handleContinue} />
        </View>
      </View>
    </Screen>
  );
}
