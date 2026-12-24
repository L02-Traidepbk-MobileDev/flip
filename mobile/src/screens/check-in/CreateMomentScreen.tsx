import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StatusBar,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ScreenProps } from '../../navigation/types';
import {
  ApiError,
  createIdempotencyKey,
  createMomentRequest,
  type LocationSnapshot,
} from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from './CheckInShared';
import { checkInSharedStyles } from './CheckInShared.styles';
import { checkInScreenStyles } from './CheckInScreens.styles';
import { captureVerifiedLocation, isLocationExpired } from './useDeviceLocation';

export function CreateMomentScreen({ route, navigation }: ScreenProps<'CreateMoment'>) {
  const { photoUri, mimeType, fileName, ...venue } = route.params;
  const { session, activeCheckin, setActiveCheckin } = useSession();

  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [confirmVenueSwitch, setConfirmVenueSwitch] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const idempotencyKeyRef = useRef(createIdempotencyKey());

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  async function resolveFreshLocation(): Promise<LocationSnapshot | null> {
    if (
      venue.accuracy != null &&
      venue.capturedAt &&
      !isLocationExpired(venue.capturedAt)
    ) {
      return {
        latitude: venue.latitude,
        longitude: venue.longitude,
        accuracy: venue.accuracy,
        capturedAt: venue.capturedAt,
      };
    }

    const refreshed = await captureVerifiedLocation();
    if (!refreshed.ok) {
      setPermissionDenied(refreshed.reason === 'denied');
      setError(refreshed.message);
      return null;
    }
    return refreshed.snapshot;
  }

  async function handleSend() {
    if (busy) return;
    setBusy(true);
    setError('');
    setPermissionDenied(false);

    try {
      const locationSnapshot = await resolveFreshLocation();
      if (!locationSnapshot) {
        return;
      }

      if (!session?.token) {
        const nextCount =
          activeCheckin && activeCheckin.venue.id === venue.id
            ? activeCheckin.momentCount + 1
            : 1;
        setActiveCheckin({ venue, momentCount: nextCount });
        navigation.reset({
          index: 0,
          routes: [{ name: 'CheckedIn', params: { ...venue, momentCount: nextCount } }],
        });
        return;
      }

      const res = await createMomentRequest(
        {
          photo: { uri: photoUri, mimeType, fileName },
          venueId: venue.id,
          location: locationSnapshot,
          caption,
          confirmVenueSwitch,
          idempotencyKey: idempotencyKeyRef.current,
        },
        session.token,
      );

      const nextCount = res.checkin.activeMomentCount;
      setActiveCheckin({ venue, momentCount: nextCount });
      navigation.reset({
        index: 0,
        routes: [{ name: 'CheckedIn', params: { ...venue, momentCount: nextCount } }],
      });
    } catch (err) {
      // The backend answered with a 4xx and stored it under this key. The next try
      // sends different data (confirmVenueSwitch, new GPS), so it needs a new key.
      // Keep the key after a network error, a 5xx or IDEMPOTENCY_IN_PROGRESS: the
      // retry is the same request and must not create a second Moment.
      if (
        err instanceof ApiError &&
        err.status < 500 &&
        err.code !== 'IDEMPOTENCY_IN_PROGRESS'
      ) {
        idempotencyKeyRef.current = createIdempotencyKey();
      }
      if (err instanceof ApiError && err.code === 'VENUE_SWITCH_CONFIRMATION_REQUIRED') {
        setConfirmVenueSwitch(true);
        setError('Bạn đang check-in ở nơi khác. Bấm gửi thêm lần nữa để xác nhận đổi địa điểm.');
        return;
      }
      if (err instanceof ApiError && err.code === 'VENUE_OUT_OF_RANGE') {
        setError('Bạn đã di chuyển ra ngoài phạm vi 150 m của địa điểm này.');
        return;
      }
      if (err instanceof ApiError && err.code === 'LOCATION_ACCURACY_INSUFFICIENT') {
        setError('GPS chưa đủ chính xác, hãy ra chỗ thoáng và thử lại.');
        return;
      }
      if (err instanceof ApiError && err.code === 'LOCATION_UNAVAILABLE') {
        setError('Vị trí đã hết hạn quá 5 phút. Bấm gửi lại để lấy GPS mới.');
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể đăng khoảnh khắc.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <CheckInScaffold hideBottomBar={keyboardOpen}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 56 : 0}
        style={checkInScreenStyles.previewKeyboardWrap}
      >
        <Pressable
          accessible={false}
          onPress={() => {
            if (Platform.OS !== 'web') Keyboard.dismiss();
          }}
          style={[
            checkInScreenStyles.previewBody,
            keyboardOpen && checkInScreenStyles.previewBodyCompact,
          ]}
        >
          <View style={checkInScreenStyles.previewVenuePill}>
            <Ionicons color={colors.primary} name="location" size={14} />
            <Text numberOfLines={1} style={checkInScreenStyles.previewVenueText}>
              {venue.name}
            </Text>
          </View>

          <View
            style={[
              checkInScreenStyles.previewCard,
              keyboardOpen && checkInScreenStyles.previewCardCompact,
            ]}
          >
            <Image
              accessibilityLabel="Ảnh khoảnh khắc vừa chọn"
              resizeMode="cover"
              source={{ uri: photoUri }}
              style={checkInScreenStyles.previewImage}
            />
            <View style={checkInScreenStyles.captionOverlayWrap}>
              <View style={checkInScreenStyles.captionOverlay}>
                <TextInput
                  accessibilityLabel="Mood hôm nay"
                  editable={!busy}
                  maxLength={50}
                  onSubmitEditing={() => Keyboard.dismiss()}
                  placeholder="Nhập mood của bạn hôm nay"
                  placeholderTextColor="rgba(255, 255, 255, 0.78)"
                  returnKeyType="done"
                  style={checkInScreenStyles.captionInput}
                  value={caption}
                  onChangeText={setCaption}
                />
              </View>
            </View>
          </View>

          {!!error && (
            <View style={checkInScreenStyles.locationAlertCard}>
              <Text style={checkInScreenStyles.locationAlertText}>{error}</Text>
              {permissionDenied && (
                <View style={checkInScreenStyles.locationAlertActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void Linking.openSettings()}
                    style={({ pressed }) => [checkInScreenStyles.inlineChipBtn, pressed && checkInSharedStyles.pressed]}
                  >
                    <Text style={checkInScreenStyles.inlineChipText}>Mở Cài đặt</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}

          {!keyboardOpen && (
            <View style={checkInScreenStyles.previewActions}>
              <Pressable
                accessibilityLabel="Hủy và chọn lại ảnh"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => navigation.goBack()}
                style={({ pressed }) => [checkInScreenStyles.previewIconBtn, pressed && checkInSharedStyles.pressed]}
              >
                <Ionicons color={colors.text} name="close" size={24} />
              </Pressable>

              <Pressable
                accessibilityLabel="Đăng khoảnh khắc"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleSend()}
                style={({ pressed }) => [checkInScreenStyles.sendIconBtn, pressed && checkInSharedStyles.pressed]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.primary} size="small" />
                ) : (
                  <Ionicons color={colors.primary} name="paper-plane-outline" size={22} />
                )}
              </Pressable>
            </View>
          )}
        </Pressable>
      </KeyboardAvoidingView>
    </CheckInScaffold>
  );
}
