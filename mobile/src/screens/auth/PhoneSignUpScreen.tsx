import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, formatPhoneE164, requestOtpApi } from '../../services/api';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { phoneStyles } from './PhoneAuth.styles';
import { AuthInputField, validateNickname, validatePhoneNumber } from './PhoneField';

export function PhoneSignUpScreen({ navigation }: ScreenProps<'PhoneSignUp'>) {
  const [phone, setPhone] = useState('');
  const [nickname, setNickname] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [nicknameError, setNicknameError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [offlineAllowed, setOfflineAllowed] = useState(false);

  async function handleContinue() {
    if (busy) return;
    const nextPhoneError = validatePhoneNumber(phone);
    const nextNicknameError = validateNickname(nickname);
    setPhoneError(nextPhoneError);
    setNicknameError(nextNicknameError);
    if (nextPhoneError || nextNicknameError) {
      return;
    }

    const trimmedNickname = nickname.trim();
    const e164Phone = formatPhoneE164(phone);
    setBusy(true);
    setRequestError('');
    setOfflineAllowed(false);

    try {
      const res = await requestOtpApi({ phone: e164Phone, displayName: trimmedNickname });
      navigation.navigate('OtpVerification', {
        phone,
        e164Phone,
        nickname: trimmedNickname,
        resendAvailableAt: res.resendAvailableAt,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setRequestError(err.message);
      } else {
        setRequestError('Không kết nối được máy chủ để gửi OTP.');
        setOfflineAllowed(true);
      }
    } finally {
      setBusy(false);
    }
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
            editable={!busy}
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
              if (requestError) setRequestError('');
            }}
          />

          <AuthInputField
            accessibilityLabel="Biệt danh"
            editable={!busy}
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
              if (requestError) setRequestError('');
            }}
          />

          {!!requestError && (
            <View>
              <Text style={phoneStyles.errorText}>{requestError}</Text>
              {offlineAllowed && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    navigation.navigate('OtpVerification', {
                      phone,
                      e164Phone: formatPhoneE164(phone),
                      nickname: nickname.trim(),
                    })
                  }
                  style={({ pressed }) => [authStyles.secondaryLink, pressed && authStyles.pressed]}
                >
                  <Text style={authStyles.backLinkText}>Tiếp tục xem trước (chưa nối server)</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>

        <View style={phoneStyles.actions}>
          <Button disabled={busy} label={busy ? 'Đang gửi mã...' : 'Tiếp tục'} onPress={() => void handleContinue()} />
        </View>
      </View>
    </Screen>
  );
}
