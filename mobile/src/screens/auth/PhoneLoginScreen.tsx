import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, formatPhoneE164, requestOtpApi } from '../../services/api';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { phoneStyles } from './PhoneAuth.styles';
import { AuthInputField, validatePhoneNumber } from './PhoneField';

export function PhoneLoginScreen({ navigation }: ScreenProps<'PhoneLogin'>) {
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [offlineAllowed, setOfflineAllowed] = useState(false);

  async function handleContinue() {
    if (busy) return;
    const nextPhoneError = validatePhoneNumber(phone);
    setPhoneError(nextPhoneError);
    if (nextPhoneError) {
      return;
    }

    const e164Phone = formatPhoneE164(phone);
    setBusy(true);
    setRequestError('');
    setOfflineAllowed(false);

    try {
      const res = await requestOtpApi({ phone: e164Phone });
      navigation.navigate('OtpVerification', {
        phone,
        e164Phone,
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
          title="Đăng nhập bằng số điện thoại"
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
