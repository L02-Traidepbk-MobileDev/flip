import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProtectedImage } from '../../components/ProtectedImage';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, type LocalPhoto, updateMeApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { profileStyles } from './ProfileScreens.styles';

const FALLBACK_AVATAR = require('../../../assets/auth/step3.png');
const PRESET_INTERESTS = ['Cà phê', 'Nhạc live', 'Du lịch', 'Ảnh film', 'Mèo', 'Chạy bộ'];
const MAX_INTERESTS = 5;

export function EditProfileScreen({ navigation }: ScreenProps<'EditProfile'>) {
  const { session, setSession } = useSession();
  const currentUser = session?.user;
  const [avatarUri, setAvatarUri] = useState<string | null>(currentUser?.avatarUrl ?? null);
  /** Set when a new photo was picked; uploaded on save. */
  const [pickedAvatar, setPickedAvatar] = useState<LocalPhoto | null>(null);
  const [displayName, setDisplayName] = useState(
    currentUser?.displayName ?? session?.account ?? '',
  );
  const [bio, setBio] = useState(currentUser?.bio ?? '');
  const [interests, setInterests] = useState<string[]>(currentUser?.interests ?? []);
  const [lookingFor, setLookingFor] = useState(currentUser?.lookingFor ?? '');
  const [addingTag, setAddingTag] = useState(false);
  const [customTag, setCustomTag] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');

  const allInterestOptions = Array.from(new Set([...PRESET_INTERESTS, ...interests]));

  async function handlePickAvatar() {
    setErrorText('');
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorText('Cần cấp quyền truy cập thư viện ảnh để đổi ảnh đại diện.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.75,
      });
      const asset = result.canceled ? null : result.assets[0];
      if (asset?.uri) {
        setAvatarUri(asset.uri);
        setPickedAvatar({ uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName });
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không mở được thư viện ảnh.');
    }
  }

  function toggleInterest(tag: string) {
    setErrorText('');
    setInterests((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((item) => item !== tag);
      }
      if (prev.length >= MAX_INTERESTS) {
        setErrorText(`Chỉ chọn tối đa ${MAX_INTERESTS} sở thích.`);
        return prev;
      }
      return [...prev, tag];
    });
  }

  function handleAddCustomInterest() {
    const trimmed = customTag.trim();
    if (!trimmed) {
      setAddingTag(false);
      return;
    }
    if (!interests.includes(trimmed)) {
      if (interests.length >= MAX_INTERESTS) {
        setErrorText(`Chỉ chọn tối đa ${MAX_INTERESTS} sở thích.`);
        return;
      }
      setInterests((prev) => [...prev, trimmed]);
    }
    setCustomTag('');
    setAddingTag(false);
    setErrorText('');
  }

  async function handleSave() {
    if (saving) return;
    const trimmedName = displayName.trim();
    if ([...trimmedName].length < 2 || [...trimmedName].length > 30) {
      setErrorText('Biệt danh phải dài từ 2 đến 30 ký tự.');
      return;
    }

    setSaving(true);
    setErrorText('');
    try {
      if (session?.token) {
        const updated = await updateMeApi(
          session.token,
          {
            displayName: trimmedName,
            bio: bio.trim() || null,
            interests,
            lookingFor: lookingFor.trim() || null,
          },
          pickedAvatar ?? undefined,
        );
        setSession({ ...session, account: updated.displayName, user: updated });
      } else {
        setSession({
          token: session?.token ?? '',
          refreshToken: session?.refreshToken,
          account: trimmedName,
          user: {
            id: currentUser?.id ?? 'demo-user',
            phone: currentUser?.phone ?? null,
            displayName: trimmedName,
            avatarUrl: avatarUri,
            bio: bio.trim() || null,
            interests,
            lookingFor: lookingFor.trim() || null,
            status: currentUser?.status ?? 'active',
            createdAt: currentUser?.createdAt ?? new Date().toISOString(),
          },
        });
      }
      navigation.goBack();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorText(err.message);
      } else if (session?.token) {
        // Signed in but the server is unreachable: nothing was saved.
        setErrorText(err instanceof Error ? err.message : 'Không lưu được hồ sơ. Vui lòng thử lại.');
      } else {
        setSession({
          token: session?.token ?? '',
          refreshToken: session?.refreshToken,
          account: trimmedName,
          user: {
            id: currentUser?.id ?? 'demo-user',
            phone: currentUser?.phone ?? null,
            displayName: trimmedName,
            avatarUrl: avatarUri,
            bio: bio.trim() || null,
            interests,
            lookingFor: lookingFor.trim() || null,
            status: currentUser?.status ?? 'active',
            createdAt: currentUser?.createdAt ?? new Date().toISOString(),
          },
        });
        navigation.goBack();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={profileStyles.editShell}>
      <KeyboardAvoidingView behavior="padding" style={profileStyles.editWrap}>
        <View style={profileStyles.editHeader}>
          <Pressable
            accessibilityLabel="Quay lại"
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [profileStyles.editBackBtn, pressed && profileStyles.pressed]}
          >
            <Ionicons color={colors.text} name="arrow-back" size={20} />
          </Pressable>
          <Text style={profileStyles.editHeaderTitle}>Chỉnh sửa hồ sơ</Text>
        </View>

        <ScrollView
          contentContainerStyle={profileStyles.editScrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={profileStyles.avatarPickerSection}>
            <Pressable
              accessibilityLabel="Đổi ảnh đại diện"
              accessibilityRole="button"
              onPress={() => void handlePickAvatar()}
              style={({ pressed }) => [profileStyles.avatarPickerRing, pressed && profileStyles.pressed]}
            >
              <ProtectedImage
                fallbackSource={FALLBACK_AVATAR}
                resizeMode="cover"
                style={profileStyles.avatarImage}
                token={session?.token}
                uri={avatarUri}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handlePickAvatar()}
              style={({ pressed }) => [pressed && profileStyles.pressed]}
            >
              <Text style={profileStyles.changeAvatarText}>Đổi ảnh đại diện</Text>
            </Pressable>
          </View>

          <View style={profileStyles.fieldBlock}>
            <Text style={profileStyles.fieldLabel}>Biệt danh</Text>
            <TextInput
              editable={!saving}
              maxLength={30}
              onChangeText={setDisplayName}
              placeholder="Nhập biệt danh (2–30 ký tự)"
              placeholderTextColor={colors.muted}
              style={profileStyles.fieldInput}
              value={displayName}
            />
          </View>

          <View style={profileStyles.fieldBlock}>
            <Text style={profileStyles.fieldLabel}>Giới thiệu bản thân</Text>
            <TextInput
              editable={!saving}
              maxLength={160}
              multiline
              onChangeText={setBio}
              placeholder="Viết vài dòng về bạn..."
              placeholderTextColor={colors.muted}
              style={[profileStyles.fieldInput, profileStyles.fieldMultiline]}
              value={bio}
            />
          </View>

          <View style={profileStyles.fieldBlock}>
            <Text style={profileStyles.fieldLabel}>Sở thích</Text>
            <View style={profileStyles.chipsWrap}>
              {allInterestOptions.map((tag) => {
                const selected = interests.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    accessibilityRole="button"
                    onPress={() => toggleInterest(tag)}
                    style={({ pressed }) => [
                      profileStyles.chip,
                      selected && profileStyles.chipSelected,
                      pressed && profileStyles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        profileStyles.chipText,
                        selected && profileStyles.chipTextSelected,
                      ]}
                    >
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}

              {interests.length < MAX_INTERESTS && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setAddingTag((prev) => !prev)}
                  style={({ pressed }) => [
                    profileStyles.chip,
                    profileStyles.chipAdd,
                    pressed && profileStyles.pressed,
                  ]}
                >
                  <Text style={[profileStyles.chipText, profileStyles.chipTextSelected]}>+ Thêm</Text>
                </Pressable>
              )}
            </View>

            {addingTag && (
              <View style={profileStyles.addTagRow}>
                <TextInput
                  autoFocus
                  maxLength={24}
                  onChangeText={setCustomTag}
                  onSubmitEditing={handleAddCustomInterest}
                  placeholder="Nhập sở thích mới..."
                  placeholderTextColor={colors.muted}
                  style={profileStyles.addTagInput}
                  value={customTag}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={handleAddCustomInterest}
                  style={({ pressed }) => [profileStyles.addTagConfirmBtn, pressed && profileStyles.pressed]}
                >
                  <Text style={profileStyles.addTagConfirmText}>Thêm</Text>
                </Pressable>
              </View>
            )}
          </View>

          <View style={profileStyles.fieldBlock}>
            <Text style={profileStyles.fieldLabel}>Đang tìm</Text>
            <TextInput
              editable={!saving}
              maxLength={160}
              multiline
              onChangeText={setLookingFor}
              placeholder="Bạn muốn kết nối với ai?"
              placeholderTextColor={colors.muted}
              style={[profileStyles.fieldInput, profileStyles.fieldMultiline]}
              value={lookingFor}
            />
          </View>

          {!!errorText && <Text style={profileStyles.errorNote}>{errorText}</Text>}

          <View style={profileStyles.editActions}>
            <Button
              disabled={saving}
              label={saving ? 'Đang lưu...' : 'Lưu hồ sơ'}
              onPress={() => void handleSave()}
            />
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={() => navigation.goBack()}
              style={({ pressed }) => [profileStyles.cancelEditBtn, pressed && profileStyles.pressed]}
            >
              <Text style={profileStyles.cancelEditText}>Hủy thay đổi</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
