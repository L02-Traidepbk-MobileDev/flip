import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, formatPhoneE164, requestOtpApi } from '../../services/api';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { phoneStyles } from './PhoneAuth.styles';
import { AuthInputField, validateNickname, validatePhoneNumber } from './PhoneField';

function secondsUntil(iso?: string): number {
  if (!iso) return 0;
  const diff = Math.ceil((Date.parse(iso) - Date.now()) / 1000);
  return diff > 0 ? diff : 0;
}

export function PhoneSignUpScreen({ navigation, route }: ScreenProps<'PhoneSignUp'>) {
  // Coming from a login with a phone that has no account yet: an OTP was just
  // sent to it, and a new one is refused until the resend wait is over.
  const [waitSeconds, setWaitSeconds] = useState(() => secondsUntil(route.params?.resendAvailableAt));
  // Prefilled when coming from a login with a phone that has no account yet.
  const [phone, setPhone] = useState(route.params?.phone ?? '');
  const [nickname, setNickname] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [nicknameError, setNicknameError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState(route.params?.notice ?? '');
  const [offlineAllowed, setOfflineAllowed] = useState(false);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const timer = setTimeout(() => setWaitSeconds((prev) => Math.max(prev - 1, 0)), 1000);
    return () => clearTimeout(timer);
  }, [waitSeconds]);

  async function handleContinue() {
    if (busy || waitSeconds > 0) return;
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
        // Preview without a backend, development builds only.
        setOfflineAllowed(__DEV__);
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
          <Button
            disabled={busy || waitSeconds > 0}
            label={busy ? 'Đang gửi mã...' : waitSeconds > 0 ? `Tiếp tục (${waitSeconds}s)` : 'Tiếp tục'}
            onPress={() => void handleContinue()}
          />
        </View>
      </View>
    </Screen>
  );
}
