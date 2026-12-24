import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import type { ScreenProps } from '../../navigation/types';
import { getCurrentCheckinApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold, type CheckInVenue } from './CheckInShared';
import { checkInSharedStyles } from './CheckInShared.styles';
import { checkInScreenStyles } from './CheckInScreens.styles';

const introIllustration = require('../../../assets/auth/step1.png');

export function CheckInHomeScreen({ navigation }: ScreenProps<'CheckInHome'>) {
  const { session, activeCheckin, setActiveCheckin } = useSession();
  const [loading, setLoading] = useState(Boolean(activeCheckin || session?.token));

  const loadCheckin = useCallback(async () => {
    if (activeCheckin) {
      navigation.replace('CheckedIn', {
        ...activeCheckin.venue,
        momentCount: activeCheckin.momentCount,
      });
      return;
    }

    if (!session?.token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    let redirected = false;
    try {
      const res = await getCurrentCheckinApi(session.token);
      if (res.checkin) {
        const mappedVenue: CheckInVenue = {
          id: res.checkin.venue.id,
          name: res.checkin.venue.name,
          fullName: res.checkin.venue.name,
          subtitle: res.checkin.venue.category ?? 'Địa điểm đang check-in',
          category: res.checkin.venue.category,
          latitude: res.checkin.venue.latitude ?? 0,
          longitude: res.checkin.venue.longitude ?? 0,
          venueLatitude: res.checkin.venue.latitude,
          venueLongitude: res.checkin.venue.longitude,
          eligible: true,
          isCurrent: true,
        };
        setActiveCheckin({ venue: mappedVenue, momentCount: res.checkin.activeMomentCount });
        redirected = true;
        navigation.replace('CheckedIn', {
          ...mappedVenue,
          momentCount: res.checkin.activeMomentCount,
        });
      }
    } catch {
      // Keep intro screen if backend is unreachable.
    } finally {
      if (!redirected) {
        setLoading(false);
      }
    }
  }, [activeCheckin, navigation, session?.token, setActiveCheckin]);

  useFocusEffect(
    useCallback(() => {
      void loadCheckin();
    }, [loadCheckin]),
  );

  return (
    <CheckInScaffold title="Check-in">
      {loading ? (
        <View style={checkInScreenStyles.homeIntroBody}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : (
        <View style={checkInScreenStyles.homeIntroBody}>
          <Image
            accessibilityLabel="Bắt đầu tại nơi bạn đang ở"
            resizeMode="contain"
            source={introIllustration}
            style={checkInScreenStyles.homeHeroImage}
          />

          <Text style={checkInScreenStyles.homeHeroTitle}>
            {'Bắt đầu tại\nnơi bạn đang ở'}
          </Text>

          <Text style={checkInScreenStyles.homeHeroSubtitle}>
            {'Chọn địa điểm gần bạn và chia sẻ\nMoment để khám phá những\nkết nối mới.'}
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('LocationVerification')}
            style={({ pressed }) => [
              checkInScreenStyles.homePrimaryBtn,
              pressed && checkInSharedStyles.pressed,
            ]}
          >
            <Ionicons color={colors.onPrimary} name="location" size={18} />
            <Text style={checkInScreenStyles.homePrimaryBtnText}>Chọn địa điểm</Text>
          </Pressable>
        </View>
      )}
    </CheckInScaffold>
  );
}
