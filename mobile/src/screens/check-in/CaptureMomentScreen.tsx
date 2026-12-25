import { type ComponentType, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  CameraView,
  useCameraPermissions,
  type CameraType,
  type CameraViewProps,
  type FlashMode,
} from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import {
  ActivityIndicator,
  Linking,
  PanResponder,
  Platform,
  Pressable,
  StatusBar,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { checkInSharedStyles } from './CheckInShared.styles';
import { checkInScreenStyles } from './CheckInScreens.styles';

type CameraHandle = {
  takePictureAsync: (options?: {
    quality?: number;
    isImageMirror?: boolean;
  }) => Promise<{ uri: string } | undefined>;
};

const LiveCameraView = CameraView as unknown as ComponentType<
  CameraViewProps & { ref?: RefObject<CameraHandle | null> }
>;

const ZOOM_PRESETS: { label: string; value: number }[] = [
  { label: '1x', value: 0 },
  { label: '2x', value: 0.15 },
  { label: '3x', value: 0.35 },
];

const MAX_PINCH_ZOOM = 0.75;

function clampZoom(value: number): number {
  return Math.min(MAX_PINCH_ZOOM, Math.max(0, value));
}

function getTouchDistance(touches: readonly { pageX: number; pageY: number }[]): number {
  if (touches.length < 2) return 0;
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.hypot(dx, dy);
}

export function CaptureMomentScreen({ route, navigation }: ScreenProps<'CaptureMoment'>) {
  const venue = route.params;
  const cameraRef = useRef<CameraHandle | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [zoom, setZoom] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const zoomRef = useRef(0);
  zoomRef.current = zoom;
  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef(0);

  const pinchResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (evt) => evt.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (evt) => evt.nativeEvent.touches.length >= 2,
        onPanResponderGrant: (evt) => {
          const dist = getTouchDistance(evt.nativeEvent.touches);
          if (dist > 0) {
            pinchStartDistanceRef.current = dist;
            pinchStartZoomRef.current = zoomRef.current;
          }
        },
        onPanResponderMove: (evt) => {
          const touches = evt.nativeEvent.touches;
          if (touches.length < 2) return;
          const dist = getTouchDistance(touches);
          if (!pinchStartDistanceRef.current) {
            pinchStartDistanceRef.current = dist;
            pinchStartZoomRef.current = zoomRef.current;
            return;
          }
          const delta = (dist - pinchStartDistanceRef.current) / 360;
          setZoom(clampZoom(pinchStartZoomRef.current + delta));
        },
        onPanResponderRelease: () => {
          pinchStartDistanceRef.current = null;
        },
        onPanResponderTerminate: () => {
          pinchStartDistanceRef.current = null;
        },
      }),
    [],
  );

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  async function handleSnap() {
    if (busy) return;
    setError('');

    if (!permission?.granted) {
      const next = await requestPermission();
      if (!next.granted) {
        setError('Cần cấp quyền camera để chụp khoảnh khắc.');
        return;
      }
      return;
    }

    if (!cameraReady || !cameraRef.current) {
      setError('Camera đang khởi động, vui lòng thử lại sau giây lát.');
      return;
    }

    setBusy(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.78,
        ...(Platform.OS === 'web' ? { isImageMirror: facing === 'front' } : {}),
      });
      if (!photo?.uri) {
        throw new Error('Không chụp được ảnh.');
      }

      let finalUri = photo.uri;
      if (Platform.OS !== 'web') {
        const actions: ImageManipulator.Action[] = [];
        if (facing === 'front') {
          actions.push({ flip: ImageManipulator.FlipType.Horizontal });
        }
        actions.push({ resize: { width: 1440 } });
        const manipulated = await ImageManipulator.manipulateAsync(
          photo.uri,
          actions,
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
        );
        finalUri = manipulated.uri;
      }

      navigation.navigate('CreateMoment', {
        ...venue,
        photoUri: finalUri,
        mimeType: 'image/jpeg',
        fileName: `moment-${Date.now()}.jpg`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không chụp được ảnh từ camera.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePickFromGallery() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.78 });
      if (result.canceled) return;
      const selected = result.assets[0];
      const mime = selected.file?.type || selected.mimeType;
      let finalUri = selected.uri;
      let finalMime = mime ?? 'image/jpeg';
      let finalName = selected.fileName ?? `moment-${Date.now()}.jpg`;

      if (Platform.OS !== 'web') {
        const manipulated = await ImageManipulator.manipulateAsync(
          selected.uri,
          [{ resize: { width: 1440 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
        );
        finalUri = manipulated.uri;
        finalMime = 'image/jpeg';
        finalName = `moment-${Date.now()}.jpg`;
      } else if (mime && !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
        throw new Error('Vui lòng chọn ảnh JPEG, PNG hoặc WebP.');
      }

      navigation.navigate('CreateMoment', {
        ...venue,
        photoUri: finalUri,
        mimeType: finalMime,
        fileName: finalName,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chọn ảnh từ thư viện.');
    } finally {
      setBusy(false);
    }
  }

  function toggleFacing() {
    setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
    setZoom(0);
  }

  function toggleFlash() {
    setFlash((prev) => (prev === 'off' ? 'on' : 'off'));
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={checkInScreenStyles.cameraShell}>
      <StatusBar barStyle="light-content" />

      <View style={checkInScreenStyles.cameraContainer}>
        <View style={checkInScreenStyles.cameraTopBar}>
          <Pressable
            accessibilityLabel="Quay lại"
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [checkInScreenStyles.cameraTopBtn, pressed && checkInSharedStyles.pressed]}
          >
            <Ionicons color={colors.onPrimary} name="arrow-back" size={20} />
          </Pressable>

          <View style={checkInScreenStyles.cameraVenuePill}>
            <Ionicons color={colors.primary} name="location" size={14} />
            <Text numberOfLines={1} style={checkInScreenStyles.cameraVenueText}>
              {venue.name}
            </Text>
          </View>

          <Pressable
            accessibilityLabel={flash === 'on' ? 'Tắt đèn flash' : 'Bật đèn flash'}
            accessibilityRole="button"
            onPress={toggleFlash}
            style={({ pressed }) => [
              checkInScreenStyles.cameraTopBtn,
              flash === 'on' && checkInScreenStyles.cameraTopBtnActive,
              pressed && checkInSharedStyles.pressed,
            ]}
          >
            <Ionicons
              color={flash === 'on' ? colors.primary : colors.onPrimary}
              name={flash === 'on' ? 'flash' : 'flash-off-outline'}
              size={19}
            />
          </Pressable>
        </View>

        <View style={checkInScreenStyles.cameraBody}>
          <View {...pinchResponder.panHandlers} style={checkInScreenStyles.viewfinder}>
            {!permission ? (
              <View style={checkInScreenStyles.viewfinderHint}>
                <ActivityIndicator color={colors.primary} size="large" />
                <Text style={checkInScreenStyles.viewfinderHintText}>Đang khởi tạo camera...</Text>
              </View>
            ) : permission.granted ? (
              <>
                <LiveCameraView
                  ref={cameraRef}
                  facing={facing}
                  flash={flash}
                  mirror={false}
                  onCameraReady={() => setCameraReady(true)}
                  onMountError={() => setError('Không mở được camera trên thiết bị này.')}
                  style={checkInScreenStyles.cameraPreview}
                  zoom={zoom}
                />
                {Platform.OS !== 'web' && (
                  <View style={checkInScreenStyles.cameraZoomBar}>
                    {ZOOM_PRESETS.map((preset) => {
                      const active = Math.abs(zoom - preset.value) < 0.04;
                      return (
                        <Pressable
                          key={preset.label}
                          accessibilityLabel={`Zoom ${preset.label}`}
                          accessibilityRole="button"
                          onPress={() => setZoom(preset.value)}
                          style={({ pressed }) => [
                            checkInScreenStyles.cameraZoomPill,
                            active && checkInScreenStyles.cameraZoomPillActive,
                            pressed && checkInSharedStyles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              checkInScreenStyles.cameraZoomText,
                              active && checkInScreenStyles.cameraZoomTextActive,
                            ]}
                          >
                            {preset.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </>
            ) : (
              <View style={checkInScreenStyles.viewfinderHint}>
                <Ionicons color="rgba(255, 255, 255, 0.72)" name="camera-outline" size={38} />
                <Text style={checkInScreenStyles.viewfinderHintText}>
                  Cấp quyền Camera để chụp khoảnh khắc trực tiếp tại {venue.name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (permission.canAskAgain) {
                      void requestPermission();
                    } else {
                      void Linking.openSettings();
                    }
                  }}
                  style={({ pressed }) => [checkInScreenStyles.cameraPermissionBtn, pressed && checkInSharedStyles.pressed]}
                >
                  <Text style={checkInScreenStyles.cameraPermissionBtnText}>
                    {permission.canAskAgain ? 'Bật Camera' : 'Mở Cài đặt'}
                  </Text>
                </Pressable>
              </View>
            )}

            {!!error && (
              <View style={checkInScreenStyles.cameraErrorPill}>
                <Text style={checkInScreenStyles.cameraErrorText}>{error}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={checkInScreenStyles.cameraBottomSection}>
          <View style={checkInScreenStyles.captureControls}>
            <Pressable
              accessibilityLabel="Chọn ảnh từ thư viện"
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handlePickFromGallery()}
              style={({ pressed }) => [checkInScreenStyles.galleryButton, pressed && checkInSharedStyles.pressed]}
            >
              <Ionicons color={colors.onPrimary} name="images-outline" size={22} />
            </Pressable>

            <Pressable
              accessibilityLabel="Chụp ảnh khoảnh khắc"
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleSnap()}
              style={({ pressed }) => [
                checkInScreenStyles.shutterOuter,
                (pressed || busy) && checkInSharedStyles.pressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.onPrimary} size="small" />
              ) : (
                <View style={checkInScreenStyles.shutterInner} />
              )}
            </Pressable>

            <Pressable
              accessibilityLabel="Đổi camera trước sau"
              accessibilityRole="button"
              disabled={busy}
              onPress={toggleFacing}
              style={({ pressed }) => [checkInScreenStyles.galleryButton, pressed && checkInSharedStyles.pressed]}
            >
              <Ionicons color={colors.onPrimary} name="camera-reverse-outline" size={22} />
            </Pressable>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
