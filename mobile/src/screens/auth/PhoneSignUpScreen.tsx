import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { phoneStyles } from './PhoneAuth.styles';
import { AuthInputField, validateNickname, validatePhoneNumber } from './PhoneField';

export function PhoneSignUpScreen({ navigation }: ScreenProps<'PhoneSignUp'>) {
  const [phone, setPhone] = useState('');
  const [nickname, setNickname] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [nicknameError, setNicknameError] = useState('');

  function handleContinue() {
    const nextPhoneError = validatePhoneNumber(phone);
    const nextNicknameError = validateNickname(nickname);
    setPhoneError(nextPhoneError);
    setNicknameError(nextNicknameError);
    if (nextPhoneError || nextNicknameError) {
      return;
    }
    navigation.navigate('CheckInIntro');
  }

  return (
    <Screen full>
      <View style={authStyles.screenContainer}>
        <FlipHeader
          title="Đăng ký bằng số điện thoại"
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

          <AuthInputField
            accessibilityLabel="Biệt danh"
            error={nicknameError}
            label="Biệt danh"
            maxLength={30}
            placeholder="Nhập biệt danh"
            rightAddon={<Text style={phoneStyles.counter}>{[...nickname].length}/30</Text>}
            value={nickname}
            onBlur={() => setNicknameError(validateNickname(nickname))}
            onChangeText={(text) => {
              setNickname(text);
              if (nicknameError) setNicknameError('');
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
