import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Pressable, Text, View } from 'react-native';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { getCurrentCheckinApi, getDiscoveryDeckApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInMapPreview, CheckInScaffold } from './CheckInShared';
import { checkInSharedStyles } from './CheckInShared.styles';
import { checkInScreenStyles } from './CheckInScreens.styles';
import type { MapVenueMarker } from './InteractiveMap.types';
import { DEFAULT_MAP_CENTER } from './mapHtml';

const MOMENT_CARD_OFFSETS: { dLat: number; dLon: number; tilt: number }[] = [
  { dLat: 0, dLon: 0, tilt: 8 },
  { dLat: 0.00038, dLon: -0.00042, tilt: -7 },
  { dLat: -0.00032, dLon: 0.00045, tilt: 10 },
  { dLat: 0.00042, dLon: 0.00036, tilt: -9 },
  { dLat: -0.00036, dLon: -0.00034, tilt: 5 },
  { dLat: 0.00022, dLon: 0.00052, tilt: -6 },
];

export function CheckedInScreen({ route, navigation }: ScreenProps<'CheckedIn'>) {
  const { momentCount = 1, ...venue } = route.params;
  const { session, activeCheckin, setActiveCheckin } = useSession();

  const initialOwnCount = activeCheckin?.venue.id === venue.id ? activeCheckin.momentCount : momentCount;
  const [ownCount, setOwnCount] = useState<number>(initialOwnCount);
  // Cards of other people in the Discovery deck; null until the deck is loaded.
  const [othersCount, setOthersCount] = useState<number | null>(null);

  useEffect(() => {
    setActiveCheckin({
      venue,
      momentCount: initialOwnCount,
    });
    // Sync active check-in when arriving on CheckedInScreen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue.id]);

  const activeCheckinRef = useRef(activeCheckin);
  activeCheckinRef.current = activeCheckin;
  const venueRef = useRef(venue);
  venueRef.current = venue;

  const loadCheckedInMoments = useCallback(async () => {
    const currentVenue = venueRef.current;
    if (!session?.token) {
      const cached = activeCheckinRef.current;
      setOwnCount(cached?.venue.id === currentVenue.id ? cached.momentCount : momentCount);
      setOthersCount(null);
      return;
    }

    const [checkinRes, deckRes] = await Promise.allSettled([
      getCurrentCheckinApi(session.token),
      getDiscoveryDeckApi(session.token, null, 50),
    ]);

    if (checkinRes.status === 'fulfilled') {
      if (!checkinRes.value.checkin) {
        setActiveCheckin(null);
        navigation.reset({ index: 0, routes: [{ name: 'CheckInHome' }] });
        return;
      }
      const nextOwn = checkinRes.value.checkin.activeMomentCount;
      setOwnCount(nextOwn);
      setActiveCheckin({ venue: currentVenue, momentCount: nextOwn });
    }

    if (deckRes.status === 'fulfilled') {
      setOthersCount(deckRes.value.data.length);
    } else {
      setOthersCount(null);
    }
  }, [momentCount, navigation, session?.token, setActiveCheckin, venue.id]);

  useFocusEffect(
    useCallback(() => {
      void loadCheckedInMoments();
    }, [loadCheckedInMoments]),
  );

  // Own Moments never appear in Discovery, so they are not counted as cards to flip.
  const hasCards = othersCount !== null && othersCount > 0;
  const cardsLabel =
    othersCount === null
      ? 'Mở Khám phá để xem thẻ'
      : hasCards
        ? `${othersCount} thẻ để khám phá`
        : 'Chưa có thẻ để khám phá';
  const campusTitle = venue.fullName.split('·')[1]?.trim() || venue.name;

  const baseLat =
    venue.venueLatitude ?? (venue.latitude !== 0 ? venue.latitude : DEFAULT_MAP_CENTER.latitude);
  const baseLon =
    venue.venueLongitude ?? (venue.longitude !== 0 ? venue.longitude : DEFAULT_MAP_CENTER.longitude);

  const momentMarkers: MapVenueMarker[] = useMemo(() => {
    if (!hasCards) {
      return [{ id: `venue-${venue.id}`, name: venue.name, latitude: baseLat, longitude: baseLon, kind: 'venue' }];
    }
    const visibleCards = Math.min(othersCount, MOMENT_CARD_OFFSETS.length);
    return MOMENT_CARD_OFFSETS.slice(0, visibleCards).map((offset, idx) => ({
      id: `moment-card-${venue.id}-${idx}`,
      name: `Moment tại ${venue.name}`,
      latitude: baseLat + offset.dLat,
      longitude: baseLon + offset.dLon,
      kind: 'moment',
      badgeCount: idx === 0 ? othersCount : undefined,
      tiltDeg: offset.tilt,
    }));
  }, [baseLat, baseLon, hasCards, othersCount, venue.id, venue.name]);

  function handleFlipCards() {
    navigation.navigate('Discovery', {
      venueName: venue.name,
      remainingTime: '1g 12p',
    });
  }

  return (
    <CheckInScaffold activeTab="check-in" title="Check-in">
      <View style={checkInScreenStyles.checkedInBody}>
        <View style={checkInScreenStyles.checkedInMapWrap}>
          <CheckInMapPreview
            markers={momentMarkers}
            onSelectMarker={hasCards ? handleFlipCards : undefined}
            userLocation={
              venue.latitude !== 0 || venue.longitude !== 0
                ? {
                    latitude: venue.latitude,
                    longitude: venue.longitude,
                    accuracy: venue.accuracy,
                  }
                : null
            }
          >
            <View style={checkInScreenStyles.checkedInPill}>
              <Text style={checkInScreenStyles.checkedInPillText}>
                Đã check-in · {venue.name}
              </Text>
            </View>

            <View pointerEvents="box-none" style={checkInScreenStyles.deckStage}>
              {hasCards && (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleFlipCards}
                  style={({ pressed }) => [checkInScreenStyles.flipDeckButton, pressed && checkInSharedStyles.pressed]}
                >
                  <View style={checkInScreenStyles.flipDeckDot} />
                  <Text style={checkInScreenStyles.flipDeckText}>Chạm để lật thẻ bài</Text>
                </Pressable>
              )}
            </View>
          </CheckInMapPreview>
        </View>

        <View style={checkInScreenStyles.homePanel}>
          <View style={checkInScreenStyles.statusCard}>
            <View style={checkInScreenStyles.checkedInPinBadge}>
              <Ionicons color={colors.onPrimary} name="location" size={22} />
            </View>
            <View style={checkInScreenStyles.statusTextGroup}>
              <Text style={checkInScreenStyles.statusTitle}>{campusTitle}</Text>
              <Text style={checkInScreenStyles.statusDesc}>
                {cardsLabel} · Bạn có {ownCount} Moment
              </Text>
            </View>
          </View>

          <Button
            label="Đăng thêm Moment"
            onPress={() => navigation.navigate('CaptureMoment', venue)}
          />
        </View>
      </View>
    </CheckInScaffold>
  );
}
