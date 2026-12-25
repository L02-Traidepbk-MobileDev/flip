import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Pressable, Text, View } from 'react-native';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { getCurrentCheckinApi, getDiscoveryDeckApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInMapPreview, CheckInScaffold, type CheckInVenue } from './CheckInShared';
import { checkInSharedStyles } from './CheckInShared.styles';
import { checkInScreenStyles } from './CheckInScreens.styles';
import { profileStyles } from '../profile/ProfileScreens.styles';
import type { MapVenueMarker } from './InteractiveMap.types';
import { DEFAULT_MAP_CENTER } from './mapHtml';

export function CheckedInScreen({ route, navigation }: ScreenProps<'CheckedIn'>) {
  const params = route.params;
  const fromProfile = params.fromProfile ?? false;
  const venueParams = 'empty' in params && params.empty ? null : (params as CheckInVenue & { momentCount?: number; fromProfile?: boolean });
  const momentCount = venueParams?.momentCount ?? 1;
  const venue: CheckInVenue | null = venueParams
    ? {
        id: venueParams.id,
        name: venueParams.name,
        fullName: venueParams.fullName,
        subtitle: venueParams.subtitle,
        category: venueParams.category,
        latitude: venueParams.latitude,
        longitude: venueParams.longitude,
        venueLatitude: venueParams.venueLatitude,
        venueLongitude: venueParams.venueLongitude,
        accuracy: venueParams.accuracy,
        capturedAt: venueParams.capturedAt,
        eligible: venueParams.eligible,
        isCurrent: venueParams.isCurrent,
      }
    : null;
  const { session, activeCheckin, setActiveCheckin } = useSession();

  const initialOwnCount =
    venue && activeCheckin?.venue.id === venue.id ? activeCheckin.momentCount : momentCount;
  const [ownCount, setOwnCount] = useState<number>(initialOwnCount);
  // Cards of other people in the Discovery deck; null until the deck is loaded.
  const [othersCount, setOthersCount] = useState<number | null>(null);

  useEffect(() => {
    if (!venue) return;
    setActiveCheckin({
      venue,
      momentCount: initialOwnCount,
    });
    // Sync active check-in when arriving on CheckedInScreen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id]);

  const activeCheckinRef = useRef(activeCheckin);
  activeCheckinRef.current = activeCheckin;
  const venueRef = useRef(venue);
  venueRef.current = venue;

  const loadCheckedInMoments = useCallback(async () => {
    const currentVenue = venueRef.current;
    if (!currentVenue) return;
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
        if (!fromProfile) {
          navigation.reset({ index: 0, routes: [{ name: 'CheckInHome' }] });
        }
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
  }, [fromProfile, momentCount, navigation, session?.token, setActiveCheckin]);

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
  const campusTitle = venue ? venue.fullName.split('·')[1]?.trim() || venue.name : '';

  const baseLat = venue
    ? (venue.venueLatitude ?? (venue.latitude !== 0 ? venue.latitude : DEFAULT_MAP_CENTER.latitude))
    : DEFAULT_MAP_CENTER.latitude;
  const baseLon = venue
    ? (venue.venueLongitude ?? (venue.longitude !== 0 ? venue.longitude : DEFAULT_MAP_CENTER.longitude))
    : DEFAULT_MAP_CENTER.longitude;

  const totalVenueMoments = ownCount + (othersCount ?? 0);

  const momentMarkers: MapVenueMarker[] = useMemo(() => {
    if (!venue) return [];
    if (totalVenueMoments <= 0) {
      return [{ id: `venue-${venue.id}`, name: venue.name, latitude: baseLat, longitude: baseLon, kind: 'venue' }];
    }
    return [
      {
        id: `moment-card-${venue.id}`,
        name: `Moment tại ${venue.name}`,
        latitude: baseLat,
        longitude: baseLon,
        kind: 'moment',
        badgeCount: totalVenueMoments,
        tiltDeg: 6,
      },
    ];
  }, [baseLat, baseLon, totalVenueMoments, venue]);

  if (!venue) {
    return (
      <CheckInScaffold
        activeTab="check-in"
        headerRightSlot={<View style={{ width: 36 }} />}
        hideBottomBar
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        title="Check-in hiện tại"
      >
        <View style={profileStyles.momentsBody}>
          <View style={profileStyles.momentsCenter}>
            <View style={profileStyles.multiMomentIconCircle}>
              <Ionicons color={colors.primary} name="location-outline" size={34} />
            </View>
            <Text style={profileStyles.momentsTitle}>Bạn chưa check-in</Text>
            <Text style={profileStyles.momentsSubtitle}>
              Hãy bắt đầu check-in tại một địa điểm gần bạn để chia sẻ Moment và khám phá những người xung quanh nhé.
            </Text>
          </View>
          <View style={profileStyles.momentsActions}>
            <Button
              label="Bắt đầu check-in"
              onPress={() => navigation.reset({ index: 0, routes: [{ name: 'CheckInHome' }] })}
            />
          </View>
        </View>
      </CheckInScaffold>
    );
  }

  function handleFlipCards() {
    if (!venue) return;
    navigation.navigate('Discovery', {
      venueName: venue.name,
    });
  }

  return (
    <CheckInScaffold
      activeTab="check-in"
      headerRightSlot={fromProfile ? <View style={{ width: 36 }} /> : undefined}
      hideBottomBar={fromProfile}
      onBack={fromProfile && navigation.canGoBack() ? () => navigation.goBack() : undefined}
      title={fromProfile ? 'Check-in hiện tại' : 'Check-in'}
    >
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
