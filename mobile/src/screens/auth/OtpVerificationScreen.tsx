import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, Text, TextInput, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, getDeviceId, requestOtpApi, verifyOtpApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { otpStyles } from './OtpVerificationScreen.styles';
import { phoneStyles } from './PhoneAuth.styles';

const OTP_LENGTH = 6;
const DEFAULT_RESEND_SECONDS = 30;
const FALLBACK_DEMO_OTP = '123456';

function computeRemainingSeconds(resendAvailableAt?: string): number {
  if (!resendAvailableAt) return DEFAULT_RESEND_SECONDS;
  const diff = Math.ceil((Date.parse(resendAvailableAt) - Date.now()) / 1000);
  return diff > 0 ? diff : DEFAULT_RESEND_SECONDS;
}

export function OtpVerificationScreen({ route, navigation }: ScreenProps<'OtpVerification'>) {
  const { phone, e164Phone, nickname, resendAvailableAt } = route.params;
  const { setSession } = useSession();

  const [digits, setDigits] = useState<string[]>(() => Array(OTP_LENGTH).fill(''));
  const [otpError, setOtpError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => computeRemainingSeconds(resendAvailableAt));
  const [resentNotice, setResentNotice] = useState('');
  /** Name of the existing account a sign-up landed in; shows the notice before going on. */
  const [existingAccount, setExistingAccount] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(0);
  const inputRefs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);

  const otp = digits.join('');

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  function handleChangeAt(index: number, rawText: string) {
    const cleaned = rawText.replace(/\D/g, '');
    if (otpError) setOtpError('');

    if (cleaned.length === 0) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    const prevChar = digits[index] ?? '';
    // Handle multi-digit paste or SMS autofill across boxes.
    if (cleaned.length > 2 || (cleaned.length === 2 && !prevChar)) {
      const nextDigits = [...digits];
      for (let offset = 0; offset < cleaned.length && index + offset < OTP_LENGTH; offset += 1) {
        nextDigits[index + offset] = cleaned[offset];
      }
      setDigits(nextDigits);
      const focusTarget = Math.min(index + cleaned.length, OTP_LENGTH - 1);
      inputRefs.current[focusTarget]?.focus();
      return;
    }

    // Overtype current box with the newly entered digit and advance focus.
    const nextChar =
      cleaned.length === 2
        ? cleaned[0] === prevChar
          ? cleaned[1]
          : cleaned[0]
        : cleaned[0];

    setDigits((prev) => {
      const next = [...prev];
      next[index] = nextChar;
      return next;
    });
    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyPressAt(index: number, key: string) {
    if (key !== 'Backspace') return;
    if (otpError) setOtpError('');

    if (digits[index]) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
    } else if (index > 0) {
      setDigits((prev) => {
        const next = [...prev];
        next[index - 1] = '';
        return next;
      });
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handleFocusBox(index: number) {
    setActiveIndex(index);
  }

  async function handleResend() {
    if (secondsLeft > 0 || resending || busy) return;
    setResending(true);
    setOtpError('');
    try {
      const res = await requestOtpApi({
        phone: e164Phone,
        displayName: nickname,
      });
      setDigits(Array(OTP_LENGTH).fill(''));
      setSecondsLeft(computeRemainingSeconds(res.resendAvailableAt));
      setResentNotice(`Đã gửi lại mã OTP tới số ${phone}.`);
      inputRefs.current[0]?.focus();
    } catch (err) {
      if (err instanceof ApiError) {
        setOtpError(err.message);
      } else if (__DEV__) {
        setSecondsLeft(DEFAULT_RESEND_SECONDS);
        setResentNotice(`Chế độ xem trước: dùng mã ${FALLBACK_DEMO_OTP}.`);
      } else {
        setOtpError('Không kết nối được máy chủ. Vui lòng thử lại.');
      }
    } finally {
      setResending(false);
    }
  }

  async function handleVerify() {
    if (busy) return;
    const filledCount = digits.filter(Boolean).length;
    if (filledCount < OTP_LENGTH) {
      setOtpError('Vui lòng nhập đủ 6 chữ số OTP.');
      const firstEmpty = digits.findIndex((d) => !d);
      if (firstEmpty >= 0) {
        inputRefs.current[firstEmpty]?.focus();
      }
      return;
    }

    setBusy(true);
    setOtpError('');
    try {
      const res = await verifyOtpApi({
        phone: e164Phone,
        code: otp,
        deviceId: getDeviceId(),
        displayName: nickname,
      });

      setSession({
        token: res.accessToken,
        refreshToken: res.refreshToken,
        account: res.user.displayName,
        user: res.user,
      });

      // Signed up with a phone that already has an account: the backend logs in
      // to that account and ignores the new nickname, so say so before going on.
      if (nickname && !res.isNewAccount) {
        setExistingAccount(res.user.displayName);
        return;
      }

      navigation.reset({
        index: 0,
        routes: [{ name: res.isNewAccount ? 'CheckInIntro' : 'CheckInHome' }],
      });
    } catch (err) {
      if (err instanceof ApiError && !nickname && err.hasFieldError('displayName')) {
        // Logging in with a phone that has no account yet (UC-15 -> UC-01). The
        // backend checks this before using up the code, so the user can sign up.
        // The code just sent still blocks a new one for a while, so pass the time on.
        navigation.replace('PhoneSignUp', {
          phone,
          notice: 'Số này chưa có tài khoản. Hãy nhập biệt danh để đăng ký.',
          resendAvailableAt: new Date(Date.now() + secondsLeft * 1000).toISOString(),
        });
      } else if (err instanceof ApiError) {
        setOtpError(err.message);
      } else if (!__DEV__) {
        setOtpError('Không kết nối được máy chủ. Vui lòng thử lại.');
      } else if (otp === FALLBACK_DEMO_OTP) {
        // Preview without a backend, development builds only: no session is created.
        navigation.navigate('CheckInIntro');
      } else {
        setOtpError(`Không kết nối được máy chủ (chế độ xem trước dùng mã ${FALLBACK_DEMO_OTP}).`);
      }
    } finally {
      setBusy(false);
    }
  }

  function continueToApp() {
    setExistingAccount(null);
    navigation.reset({ index: 0, routes: [{ name: 'CheckInHome' }] });
  }

  return (
    <Screen full>
      <Modal animationType="fade" onRequestClose={continueToApp} transparent visible={existingAccount !== null}>
        <View style={otpStyles.dialogBackdrop}>
          <View accessibilityViewIsModal style={otpStyles.dialogCard}>
            <View style={otpStyles.dialogIcon}>
              <Ionicons color={colors.primary} name="person-circle" size={34} />
            </View>
            <Text style={otpStyles.dialogTitle}>Chào mừng bạn quay lại!</Text>
            <Text style={otpStyles.dialogBody}>
              Số {phone} đã có tài khoản, nên Flip đăng nhập bạn vào tài khoản{' '}
              <Text style={otpStyles.dialogName}>{existingAccount}</Text>.
            </Text>
            <Text style={otpStyles.dialogHint}>Muốn dùng biệt danh khác? Bạn có thể đổi trong Hồ sơ.</Text>
            <View style={otpStyles.dialogActions}>
              <Button label="Vào Flip" onPress={continueToApp} />
            </View>
          </View>
        </View>
      </Modal>
      <View style={authStyles.screenContainer}>
        <FlipHeader
          title="Nhập mã xác minh OTP"
          subtitle={`Mã gồm 6 chữ số đã được gửi tới số ${phone}`}
          onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        />

        <View style={otpStyles.form}>
          <View style={otpStyles.otpGroup}>
            <View style={otpStyles.otpRowWrap}>
              <View style={otpStyles.otpRow}>
                {Array.from({ length: OTP_LENGTH }, (_, index) => {
                  const digit = digits[index] ?? '';
                  const isActive = activeIndex === index;
                  return (
                    <TextInput
                      key={index}
                      ref={(node) => {
                        inputRefs.current[index] = node;
                      }}
                      accessibilityLabel={`Ô mã OTP thứ ${index + 1}`}
                      autoComplete={index === 0 ? 'sms-otp' : 'off'}
                      autoFocus={index === 0}
                      editable={!busy}
                      inputMode="numeric"
                      keyboardType="number-pad"
                      maxLength={OTP_LENGTH}
                      onBlur={() => setActiveIndex((prev) => (prev === index ? null : prev))}
                      onChangeText={(text) => handleChangeAt(index, text)}
                      onFocus={() => handleFocusBox(index)}
                      onKeyPress={({ nativeEvent }) => handleKeyPressAt(index, nativeEvent.key)}
                      onPressIn={() => inputRefs.current[index]?.focus()}
                      selectionColor={colors.primary}
                      style={[
                        otpStyles.otpBox,
                        isActive && otpStyles.otpBoxActive,
                        !!otpError && otpStyles.otpBoxError,
                      ]}
                      textContentType={index === 0 ? 'oneTimeCode' : 'none'}
                      value={digit}
                    />
                  );
                })}
              </View>
            </View>

            <View style={phoneStyles.errorSlot}>
              {!!otpError && (
                <Text accessibilityLiveRegion="polite" numberOfLines={1} style={phoneStyles.errorText}>
                  {otpError}
                </Text>
              )}
            </View>
          </View>

          <View style={otpStyles.resendRow}>
            <Text style={otpStyles.resendLabel}>Chưa nhận được mã?</Text>
            {secondsLeft > 0 ? (
              <Text style={otpStyles.resendCountdown}>Gửi lại sau {secondsLeft}s</Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={resending || busy}
                onPress={() => void handleResend()}
                style={({ pressed }) => [pressed && authStyles.pressed]}
              >
                <Text style={otpStyles.resendAction}>{resending ? 'Đang gửi...' : 'Gửi lại mã'}</Text>
              </Pressable>
            )}
          </View>

          <Text style={otpStyles.demoHint}>
            {resentNotice || (__DEV__ ? 'Chưa cấu hình eSMS thì mã OTP được in ở terminal backend.' : '')}
          </Text>
        </View>

        <View style={phoneStyles.actions}>
          <Button disabled={busy} label={busy ? 'Đang xác minh...' : 'Xác nhận'} onPress={() => void handleVerify()} />
        </View>
      </View>
    </Screen>
  );
}
