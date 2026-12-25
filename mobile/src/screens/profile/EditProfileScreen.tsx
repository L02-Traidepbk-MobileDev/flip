import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserAvatar } from '../../components/UserAvatar';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, type LocalPhoto, updateMeApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { profileStyles } from './ProfileScreens.styles';

const PRESET_INTERESTS = ['Cà phê', 'Nhạc live', 'Du lịch', 'Ảnh film', 'Mèo', 'Chạy bộ'];
const MAX_INTERESTS = 5;
const MAX_NAME_CHARS = 30;
const MAX_BIO_CHARS = 160;
const MAX_LOOKING_FOR_CHARS = 160;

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
        if (Platform.OS !== 'web') {
          const manipulated = await ImageManipulator.manipulateAsync(
            asset.uri,
            [{ resize: { width: 640 } }],
            { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
          );
          setAvatarUri(manipulated.uri);
          setPickedAvatar({
            uri: manipulated.uri,
            mimeType: 'image/jpeg',
            fileName: `avatar-${Date.now()}.jpg`,
          });
        } else {
          setAvatarUri(asset.uri);
          setPickedAvatar({ uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName });
        }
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
    if (Platform.OS !== 'web') Keyboard.dismiss();
    const trimmedName = displayName.trim();
    if ([...trimmedName].length < 2 || [...trimmedName].length > MAX_NAME_CHARS) {
      setErrorText(`Biệt danh phải dài từ 2 đến ${MAX_NAME_CHARS} ký tự.`);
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
        setErrorText('Cần đăng nhập để lưu hồ sơ.');
        return;
      }
      navigation.goBack();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorText(err.message);
      } else {
        setErrorText(err instanceof Error ? err.message : 'Không lưu được hồ sơ. Vui lòng thử lại.');
      }
    } finally {
      setSaving(false);
    }
  }

  function handleDeleteAccount() {
    if (Platform.OS === 'web') {
      setErrorText('Tính năng xóa tài khoản đang được hoàn thiện.');
      return;
    }
    Alert.alert(
      'Xóa tài khoản',
      'Tính năng xóa tài khoản vĩnh viễn đang được hoàn thiện. Bạn có thể đăng xuất tại màn hình Hồ sơ.',
      [{ text: 'Đóng', style: 'cancel' }],
    );
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={profileStyles.editShell}>
      <KeyboardAvoidingView behavior="padding" style={profileStyles.editWrap}>
        <View style={profileStyles.editHeader}>
          <View style={profileStyles.editHeaderLeft}>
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

          <Pressable
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void handleSave()}
            style={({ pressed }) => [
              profileStyles.editSaveBtn,
              (pressed || saving) && profileStyles.pressed,
            ]}
          >
            <Text style={profileStyles.editSaveText}>{saving ? 'Đang lưu...' : 'Lưu'}</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={profileStyles.editScrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessible={false}
            onPress={() => {
              if (Platform.OS !== 'web') Keyboard.dismiss();
            }}
            style={{ gap: 16 }}
          >
            <View style={profileStyles.avatarPickerSection}>
              <Pressable
                accessibilityLabel="Đổi ảnh đại diện"
                accessibilityRole="button"
                onPress={() => void handlePickAvatar()}
                style={({ pressed }) => [profileStyles.avatarPickerBox, pressed && profileStyles.pressed]}
              >
                <View style={profileStyles.avatarPickerRing}>
                  <UserAvatar
                    name={displayName || session?.account}
                    size={92}
                    token={session?.token}
                    uri={avatarUri}
                  />
                </View>
                <View style={profileStyles.avatarEditBadge}>
                  <Ionicons color={colors.onPrimary} name="pencil" size={13} />
                </View>
              </Pressable>
            </View>

            <View style={profileStyles.fieldBlock}>
              <Text style={profileStyles.fieldLabel}>
                Biệt danh <Text style={profileStyles.fieldLabelRequired}>*</Text>
              </Text>
              <TextInput
                editable={!saving}
                maxLength={MAX_NAME_CHARS}
                onChangeText={setDisplayName}
                placeholder={`Nhập biệt danh (2–${MAX_NAME_CHARS} ký tự)`}
                placeholderTextColor={colors.muted}
                style={profileStyles.fieldInput}
                value={displayName}
              />
              <Text style={profileStyles.charCounter}>
                {[...displayName].length}/{MAX_NAME_CHARS}
              </Text>
            </View>

            <View style={profileStyles.fieldBlock}>
              <Text style={profileStyles.fieldLabel}>Giới thiệu bản thân</Text>
              <TextInput
                editable={!saving}
                maxLength={MAX_BIO_CHARS}
                multiline
                onChangeText={setBio}
                placeholder="Viết vài dòng về bạn..."
                placeholderTextColor={colors.muted}
                style={[profileStyles.fieldInput, profileStyles.fieldMultiline]}
                value={bio}
              />
              <Text style={profileStyles.charCounter}>
                {[...bio].length}/{MAX_BIO_CHARS}
              </Text>
            </View>

            <View style={profileStyles.fieldBlock}>
              <Text style={profileStyles.fieldLabel}>Sở thích (tối đa {MAX_INTERESTS})</Text>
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
                        profileStyles.chipRow,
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
                      {selected && <Ionicons color={colors.primary} name="close" size={13} />}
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
                maxLength={MAX_LOOKING_FOR_CHARS}
                multiline
                onChangeText={setLookingFor}
                placeholder="Bạn muốn kết nối với ai?"
                placeholderTextColor={colors.muted}
                style={[profileStyles.fieldInput, profileStyles.fieldMultiline]}
                value={lookingFor}
              />
              <Text style={profileStyles.charCounter}>
                {[...lookingFor].length}/{MAX_LOOKING_FOR_CHARS}
              </Text>
            </View>

            {!!errorText && <Text style={profileStyles.errorNote}>{errorText}</Text>}

            <Pressable
              accessibilityRole="button"
              onPress={handleDeleteAccount}
              style={({ pressed }) => [profileStyles.deleteAccountBtn, pressed && profileStyles.pressed]}
            >
              <Ionicons color={colors.primary} name="trash-outline" size={16} />
              <Text style={profileStyles.deleteAccountText}>Xóa tài khoản</Text>
            </Pressable>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
