import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Screen } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, updateMeApi } from '../../services/api';
import { useSession } from '../../services/session';
import { FlipHeader } from './AuthShared';
import { authStyles } from './AuthShared.styles';
import { phoneStyles } from './PhoneAuth.styles';
import { AuthInputField, validateNickname } from './PhoneField';

/**
 * Shown once, after a new account was created with Google or Facebook. The
 * account starts with the provider's profile name, which is often a real full
 * name; here the person can keep it or pick a nickname before entering Flip.
 */
export function ChooseNicknameScreen({ navigation }: ScreenProps<'ChooseNickname'>) {
  const { session, setSession } = useSession();
  const [nickname, setNickname] = useState(session?.user?.displayName ?? '');
  const [nicknameError, setNicknameError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [busy, setBusy] = useState(false);

  function enterApp() {
    navigation.reset({ index: 0, routes: [{ name: 'CheckInIntro' }] });
  }

  async function handleContinue() {
    if (busy) return;
    const error = validateNickname(nickname);
    setNicknameError(error);
    if (error) return;

    const trimmed = nickname.trim();
    if (!session?.token || trimmed === session.user?.displayName) {
      enterApp();
      return;
    }

    setBusy(true);
    setRequestError('');
    try {
      const updated = await updateMeApi(session.token, { displayName: trimmed });
      setSession({ ...session, account: updated.displayName, user: updated });
      enterApp();
    } catch (err) {
      setRequestError(
        err instanceof ApiError ? err.message : 'Không kết nối được máy chủ. Vui lòng thử lại.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen full>
      <View style={authStyles.screenContainer}>
        <FlipHeader
          title="Chọn biệt danh"
          subtitle="Biệt danh hiện cho người đã Match với bạn. Bạn có thể đổi sau trong hồ sơ."
        />

        <View style={[phoneStyles.form, phoneStyles.topAlignedForm]}>
          <AuthInputField
            accessibilityLabel="Biệt danh"
            autoFocus
            editable={!busy}
            error={nicknameError}
            label="Biệt danh"
            maxLength={30}
            placeholder="Nhập biệt danh"
            returnKeyType="done"
            rightAddon={<Text style={phoneStyles.counter}>{[...nickname].length}/30</Text>}
            value={nickname}
            onBlur={() => setNicknameError(validateNickname(nickname))}
            onChangeText={(text) => {
              setNickname(text);
              if (nicknameError) setNicknameError('');
              if (requestError) setRequestError('');
            }}
            onSubmitEditing={() => void handleContinue()}
          />
          {!!requestError && <Text style={phoneStyles.errorText}>{requestError}</Text>}
        </View>

        <View style={phoneStyles.actions}>
          <Button
            disabled={busy}
            label={busy ? 'Đang lưu...' : 'Tiếp tục'}
            onPress={() => void handleContinue()}
          />
        </View>
      </View>
    </Screen>
  );
}
