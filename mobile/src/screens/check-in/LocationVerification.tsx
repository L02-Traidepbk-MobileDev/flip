import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Animated,
  Linking,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, fetchNearbyVenues, type LocationSnapshot } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInMapPreview, CheckInScaffold, DEMO_VENUES, type CheckInVenue } from './CheckInShared';
import { checkInSharedStyles } from './CheckInShared.styles';
import { checkInScreenStyles } from './CheckInScreens.styles';
import { captureVerifiedLocation } from './useDeviceLocation';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

function venueCategoryIcon(category?: string): IoniconName {
  switch ((category ?? '').toLowerCase()) {
    case 'campus':
      return 'business-outline';
    case 'library':
      return 'book-outline';
    case 'cafe':
      return 'cafe-outline';
    case 'canteen':
      return 'restaurant-outline';
    default:
      return 'location-outline';
  }
}

export function LocationVerification({ navigation }: ScreenProps<'LocationVerification'>) {
  const { session } = useSession();
  const [selected, setSelected] = useState<CheckInVenue | null>(null);
  const [snapshot, setSnapshot] = useState<LocationSnapshot | null>(null);
  const [venues, setVenues] = useState<CheckInVenue[]>([]);
  const [loadingGps, setLoadingGps] = useState(true);
  const [loadingVenues, setLoadingVenues] = useState(false);
  const [gpsFailure, setGpsFailure] = useState<{
    reason: 'denied' | 'inaccurate' | 'unavailable';
    message: string;
  } | null>(null);
  const [apiError, setApiError] = useState('');

  const [containerHeight, setContainerHeight] = useState(560);
  const minSheetHeight = Math.max(190, Math.round(containerHeight * 0.34));
  const midSheetHeight = Math.max(290, Math.round(containerHeight * 0.58));
  const maxSheetHeight = Math.max(360, Math.round(containerHeight * 0.86));

  const sheetHeight = useRef(new Animated.Value(midSheetHeight)).current;
  const currentSheetHeightRef = useRef(midSheetHeight);
  const dragStartHeightRef = useRef(midSheetHeight);
  const hasInitializedSheetRef = useRef(false);
  const snapPointsRef = useRef({ min: minSheetHeight, mid: midSheetHeight, max: maxSheetHeight });
  snapPointsRef.current = { min: minSheetHeight, mid: midSheetHeight, max: maxSheetHeight };

  useEffect(() => {
    const id = sheetHeight.addListener(({ value }) => {
      currentSheetHeightRef.current = value;
    });
    return () => sheetHeight.removeListener(id);
  }, [sheetHeight]);

  const snapSheetTo = useCallback(
    (target: number) => {
      currentSheetHeightRef.current = target;
      Animated.spring(sheetHeight, {
        toValue: target,
        useNativeDriver: false,
        damping: 22,
        stiffness: 210,
      }).start();
    },
    [sheetHeight],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 3,
        onPanResponderGrant: () => {
          sheetHeight.stopAnimation((val) => {
            dragStartHeightRef.current = val;
          });
        },
        onPanResponderMove: (_, gesture) => {
          const { min, max } = snapPointsRef.current;
          const next = Math.max(min, Math.min(max, dragStartHeightRef.current - gesture.dy));
          sheetHeight.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const { min, mid, max } = snapPointsRef.current;
          const current = currentSheetHeightRef.current;

          // Tapping the drag bar cycles cleanly between mid -> max -> min.
          if (Math.abs(gesture.dy) < 6 && Math.abs(gesture.vy) < 0.2) {
            const target = current < mid - 20 ? mid : current < max - 20 ? max : min;
            snapSheetTo(target);
            return;
          }

          if (gesture.vy < -0.45) {
            snapSheetTo(current > mid ? max : mid);
            return;
          }
          if (gesture.vy > 0.45) {
            snapSheetTo(current < mid ? min : mid);
            return;
          }

          const candidates = [min, mid, max];
          const nearest = candidates.reduce((best, item) =>
            Math.abs(item - current) < Math.abs(best - current) ? item : best,
          );
          snapSheetTo(nearest);
        },
      }),
    [sheetHeight, snapSheetTo],
  );

  const applyFallbackVenues = useCallback((loc?: LocationSnapshot | null) => {
    const fallbackSnapshot: LocationSnapshot = loc ?? {
      latitude: 10.8804,
      longitude: 106.8054,
      accuracy: 9,
      capturedAt: new Date().toISOString(),
    };
    const list = DEMO_VENUES.map((item) => ({
      ...item,
      latitude: fallbackSnapshot.latitude,
      longitude: fallbackSnapshot.longitude,
      accuracy: fallbackSnapshot.accuracy,
      capturedAt: fallbackSnapshot.capturedAt,
    }));
    setSnapshot((prev) => prev ?? fallbackSnapshot);
    setVenues(list);
    setSelected(list[0] ?? null);
  }, []);

  const loadVenuesFromBackend = useCallback(
    async (loc: LocationSnapshot) => {
      if (!session?.token) {
        applyFallbackVenues(loc);
        return;
      }

      setLoadingVenues(true);
      setApiError('');
      try {
        const res = await fetchNearbyVenues(loc, session.token);
        const mapped: CheckInVenue[] = res.data.map((item) => ({
          id: item.venue.id,
          name: item.venue.name,
          fullName: item.venue.name,
          subtitle: item.isCurrent
            ? `${Math.round(item.distanceMeters)} m · Đang check-in`
            : `${Math.round(item.distanceMeters)} m · Có thể check-in`,
          category: item.venue.category,
          latitude: loc.latitude,
          longitude: loc.longitude,
          venueLatitude: item.venue.latitude,
          venueLongitude: item.venue.longitude,
          accuracy: loc.accuracy,
          capturedAt: loc.capturedAt,
          distanceMeters: item.distanceMeters,
          isCurrent: item.isCurrent,
          eligible: true,
        }));
        setVenues(mapped);
        setSelected((prev) => {
          if (prev && mapped.some((m) => m.id === prev.id)) return prev;
          return mapped[0] ?? null;
        });
      } catch (err) {
        if (err instanceof ApiError && err.code === 'LOCATION_ACCURACY_INSUFFICIENT') {
          setGpsFailure({
            reason: 'inaccurate',
            message: 'GPS chưa đủ chính xác, hãy ra chỗ thoáng và thử lại.',
          });
          setVenues([]);
          return;
        }
        if (err instanceof ApiError) {
          setApiError(err.message);
        } else {
          applyFallbackVenues(loc);
        }
      } finally {
        setLoadingVenues(false);
      }
    },
    [applyFallbackVenues, session?.token],
  );

  const requestGpsAndVenues = useCallback(async () => {
    setLoadingGps(true);
    setGpsFailure(null);
    setApiError('');
    setSelected(null);

    const result = await captureVerifiedLocation();
    setLoadingGps(false);

    if (!result.ok) {
      if (!session?.token && result.reason === 'unavailable') {
        applyFallbackVenues();
        return;
      }
      setGpsFailure({ reason: result.reason, message: result.message });
      setSnapshot(result.reason === 'inaccurate' ? (result.snapshot ?? null) : null);
      setVenues([]);
      return;
    }

    setSnapshot(result.snapshot);
    await loadVenuesFromBackend(result.snapshot);
  }, [applyFallbackVenues, loadVenuesFromBackend, session?.token]);

  useEffect(() => {
    void requestGpsAndVenues();
    // Only capture GPS automatically on initial mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleContinue() {
    if (!selected) return;
    navigation.navigate('CaptureMoment', selected);
  }

  const gpsLabel = loadingGps
    ? 'Đang lấy GPS...'
    : snapshot
      ? `GPS · Đã lấy vị trí (±${Math.round(snapshot.accuracy)} m)`
      : 'GPS · Chưa xác minh';

  const mapMarkers = useMemo(
    () =>
      venues
        .filter((v) => (v.venueLatitude ?? v.latitude) != null && (v.venueLongitude ?? v.longitude) != null)
        .map((v) => ({
          id: v.id,
          name: v.name,
          latitude: v.venueLatitude ?? v.latitude,
          longitude: v.venueLongitude ?? v.longitude,
          subtitle: v.subtitle,
          isCurrent: v.isCurrent,
        })),
    [venues],
  );

  function handleSelectMapMarker(markerId: string) {
    const match = venues.find((item) => item.id === markerId && item.eligible);
    if (match) {
      setSelected(match);
    }
  }

  return (
    <CheckInScaffold
      activeTab="check-in"
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      title="Chọn địa điểm"
    >
      <View
        onLayout={(event) => {
          const nextHeight = event.nativeEvent.layout.height;
          if (nextHeight > 200) {
            setContainerHeight(nextHeight);
            if (!hasInitializedSheetRef.current) {
              hasInitializedSheetRef.current = true;
              const initialMid = Math.max(290, Math.round(nextHeight * 0.58));
              sheetHeight.setValue(initialMid);
              currentSheetHeightRef.current = initialMid;
            }
          }
        }}
        style={checkInScreenStyles.splitContainer}
      >
        <View style={checkInScreenStyles.topMapWrap}>
          <CheckInMapPreview
            gpsLabel={gpsLabel}
            markers={mapMarkers}
            onSelectMarker={handleSelectMapMarker}
            selectedMarkerId={selected?.id ?? null}
            showGpsBadge
            userLocation={snapshot}
          />
        </View>

        <Animated.View style={[checkInScreenStyles.sheet, { height: sheetHeight }]}>
          <View style={{ flex: 1 }}>
            <View
              {...panResponder.panHandlers}
              style={checkInScreenStyles.sheetDragZone}
            >
              <View style={checkInScreenStyles.sheetHandle} />
              <Text style={checkInScreenStyles.sheetSectionTitle}>
                Địa điểm gần bạn · trong 150 m
              </Text>
            </View>

            {gpsFailure && (
              <View style={checkInScreenStyles.locationAlertCard}>
                <Text style={checkInScreenStyles.locationAlertText}>{gpsFailure.message}</Text>
                <View style={checkInScreenStyles.locationAlertActions}>
                  {gpsFailure.reason === 'denied' && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void Linking.openSettings()}
                      style={({ pressed }) => [checkInScreenStyles.inlineChipBtn, pressed && checkInSharedStyles.pressed]}
                    >
                      <Text style={checkInScreenStyles.inlineChipText}>Mở Cài đặt</Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void requestGpsAndVenues()}
                    style={({ pressed }) => [checkInScreenStyles.inlineChipBtn, pressed && checkInSharedStyles.pressed]}
                  >
                    <Text style={checkInScreenStyles.inlineChipText}>Lấy lại vị trí</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {!!apiError && !gpsFailure && (
              <View style={checkInScreenStyles.locationAlertCard}>
                <Text style={checkInScreenStyles.locationAlertText}>{apiError}</Text>
                <View style={checkInScreenStyles.locationAlertActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => snapshot && void loadVenuesFromBackend(snapshot)}
                    style={({ pressed }) => [checkInScreenStyles.inlineChipBtn, pressed && checkInSharedStyles.pressed]}
                  >
                    <Text style={checkInScreenStyles.inlineChipText}>Thử lại</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {loadingGps || loadingVenues ? (
              <View style={checkInScreenStyles.loadingRow}>
                <ActivityIndicator color={colors.primary} size="small" />
                <Text style={checkInScreenStyles.loadingText}>
                  {loadingGps ? 'Đang lấy vị trí GPS...' : 'Đang tìm địa điểm trong 150 m...'}
                </Text>
              </View>
            ) : (
              <ScrollView
                contentContainerStyle={checkInScreenStyles.venueListContent}
                showsVerticalScrollIndicator={false}
                style={checkInScreenStyles.venueList}
              >
                {venues.length === 0 ? (
                  <Text style={checkInScreenStyles.venueMeta}>
                    Chưa có địa điểm nào trong bán kính 150 m quanh vị trí hiện tại.
                  </Text>
                ) : (
                  venues.map((venue) => {
                    const isSelected = selected?.id === venue.id;
                    return (
                      <Pressable
                        key={venue.id}
                        accessibilityRole="button"
                        disabled={!venue.eligible}
                        onPress={() => setSelected(venue)}
                        style={({ pressed }) => [
                          checkInScreenStyles.venueItem,
                          isSelected && checkInScreenStyles.venueItemSelected,
                          !venue.eligible && checkInScreenStyles.venueItemDisabled,
                          pressed && venue.eligible && checkInSharedStyles.pressed,
                        ]}
                      >
                        <View style={checkInScreenStyles.venueIconCircle}>
                          <Ionicons
                            color={venue.eligible ? colors.primary : colors.muted}
                            name={venueCategoryIcon(venue.category)}
                            size={18}
                          />
                        </View>
                        <View style={checkInScreenStyles.venueTextWrap}>
                          <Text style={checkInScreenStyles.venueName}>{venue.name}</Text>
                          <Text style={checkInScreenStyles.venueMeta}>{venue.subtitle}</Text>
                        </View>
                        {isSelected ? (
                          <Ionicons color={colors.primary} name="checkmark-circle" size={22} />
                        ) : (
                          <View style={checkInScreenStyles.radioOuter} />
                        )}
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            )}
          </View>

          <Button
            disabled={!selected}
            label="Tiếp tục check-in"
            onPress={handleContinue}
          />
        </Animated.View>
      </View>
    </CheckInScaffold>
  );
}
