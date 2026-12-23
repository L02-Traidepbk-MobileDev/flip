import { useCallback, useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { ProtectedImage } from '../../components/ProtectedImage';
import type { ScreenProps } from '../../navigation/types';
import {
  cancelCheckinApi,
  getCurrentCheckinApi,
  getCurrentMomentsApi,
  getMeApi,
  logoutApi,
  type MeProfile,
  type MyMomentItem,
} from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold, type CheckInVenue } from '../check-in/CheckInShared';
import { profileStyles } from './ProfileScreens.styles';

const FALLBACK_AVATAR = require('../../../assets/auth/step3.png');
const FALLBACK_MOMENT_THUMB = require('../../../assets/auth/step2.png');

export function ProfileScreen({ navigation }: ScreenProps<'Profile'>) {
  const { session, setSession, activeCheckin, setActiveCheckin } = useSession();
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const setSessionRef = useRef(setSession);
  setSessionRef.current = setSession;
  const setActiveCheckinRef = useRef(setActiveCheckin);
  setActiveCheckinRef.current = setActiveCheckin;
  const [profile, setProfile] = useState<MeProfile | null>(session?.user ?? null);
  const [moments, setMoments] = useState<MyMomentItem[]>([]);
  const [cancelling, setCancelling] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (session?.user) {
      setProfile(session.user);
    }
  }, [session?.user]);

  const loadProfileData = useCallback(async () => {
    const activeSession = sessionRef.current;

    if (!activeSession?.token) {
      setProfile(null);
      setMoments([]);
      return;
    }

    const [meRes, checkinRes, momentsRes] = await Promise.allSettled([
      getMeApi(activeSession.token),
      getCurrentCheckinApi(activeSession.token),
      getCurrentMomentsApi(activeSession.token),
    ]);

    if (meRes.status === 'fulfilled') {
      const fresh = meRes.value;
      setProfile(fresh);
      const latestSession = sessionRef.current;
      if (latestSession && latestSession.token === activeSession.token) {
        setSessionRef.current({
          ...latestSession,
          account: fresh.displayName,
          user: fresh,
        });
      }
    }

    if (checkinRes.status === 'fulfilled') {
      const current = checkinRes.value.checkin;
      if (current) {
        const mappedVenue: CheckInVenue = {
          id: current.venue.id,
          name: current.venue.name,
          fullName: current.venue.name,
          subtitle: current.venue.category ?? 'Địa điểm đang check-in',
          category: current.venue.category,
          latitude: current.venue.latitude ?? 0,
          longitude: current.venue.longitude ?? 0,
          venueLatitude: current.venue.latitude,
          venueLongitude: current.venue.longitude,
          eligible: true,
          isCurrent: true,
        };
        setActiveCheckinRef.current({ venue: mappedVenue, momentCount: current.activeMomentCount });
      } else {
        setActiveCheckinRef.current(null);
      }
    }

    if (momentsRes.status === 'fulfilled') {
      setMoments(momentsRes.value.data.filter((m) => m.status === 'active'));
    }
  }, [session?.token]);

  useFocusEffect(
    useCallback(() => {
      void loadProfileData();
    }, [loadProfileData]),
  );

  async function handleCancelCheckin() {
    if (cancelling) return;
    setCancelling(true);
    try {
      if (session?.token) {
        await cancelCheckinApi(session.token);
      }
      setActiveCheckin(null);
      setMoments([]);
    } catch {
      // Keep UI state unchanged if request fails.
    } finally {
      setCancelling(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (session?.refreshToken) {
        await logoutApi(session.refreshToken).catch(() => undefined);
      }
    } finally {
      setSession(null);
      setLoggingOut(false);
      navigation.reset({
        index: 0,
        routes: [{ name: 'WelcomeStart' }],
      });
    }
  }

  const displayName =
    profile?.displayName ?? session?.user?.displayName ?? session?.account ?? 'Người dùng Flip';
  const interests = profile?.interests ?? session?.user?.interests ?? [];
  const avatarUri = profile?.avatarUrl ?? session?.user?.avatarUrl ?? null;

  const activeVenueName = activeCheckin?.venue.fullName || activeCheckin?.venue.name || '';
  const momentCount = moments.length > 0 ? moments.length : activeCheckin?.momentCount ?? 0;
  const firstMomentThumb = moments[0]?.photoUrl ?? null;

  return (
    <CheckInScaffold
      headerRightSlot={
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('EditProfile')}
          style={({ pressed }) => [profileStyles.headerEditBtn, pressed && profileStyles.pressed]}
        >
          <Text style={profileStyles.headerEditText}>Sửa</Text>
        </Pressable>
      }
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      title="Hồ sơ"
    >
      <ScrollView
        contentContainerStyle={profileStyles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={profileStyles.summaryCard}>
          <View style={profileStyles.avatarRing}>
            <ProtectedImage
              fallbackSource={FALLBACK_AVATAR}
              resizeMode="cover"
              style={profileStyles.avatarImage}
              token={session?.token}
              uri={avatarUri}
            />
          </View>
          <View style={profileStyles.summaryTextWrap}>
            <Text numberOfLines={1} style={profileStyles.displayNameText}>
              {displayName}
            </Text>
            {interests.length > 0 && (
              <Text numberOfLines={2} style={profileStyles.interestsLine}>
                ✨ {interests.join(' · ')}
              </Text>
            )}
          </View>
        </View>

        <Text style={profileStyles.sectionHeading}>CHECK-IN HIỆN TẠI</Text>

        {activeCheckin ? (
          <View style={profileStyles.activeCheckinCard}>
            <View style={profileStyles.activeCheckinTop}>
              <View style={profileStyles.activeBadgeRow}>
                <View style={profileStyles.activeDot} />
                <Text style={profileStyles.activeBadgeText}>CHECK-IN ĐANG HOẠT ĐỘNG</Text>
              </View>
              <Pressable
                accessibilityLabel="Kết thúc check-in"
                accessibilityRole="button"
                disabled={cancelling}
                onPress={() => void handleCancelCheckin()}
                style={({ pressed }) => [
                  profileStyles.cancelIconBtn,
                  (pressed || cancelling) && profileStyles.pressed,
                ]}
              >
                <Ionicons color={colors.muted} name="close" size={18} />
              </Pressable>
            </View>

            <Text style={profileStyles.activeVenueName}>{activeVenueName}</Text>

            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('MyMoments')}
              style={({ pressed }) => [profileStyles.momentSummaryRow, pressed && profileStyles.pressed]}
            >
              <View style={profileStyles.momentSummaryLeft}>
                <View style={profileStyles.miniThumb}>
                  <ProtectedImage
                    fallbackSource={FALLBACK_MOMENT_THUMB}
                    resizeMode="cover"
                    style={profileStyles.miniThumbImage}
                    token={session?.token}
                    uri={firstMomentThumb}
                  />
                </View>
                <Text style={profileStyles.momentSummaryText}>{momentCount} Moment</Text>
              </View>
              <Ionicons color={colors.primary} name="chevron-forward" size={18} />
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('LocationVerification')}
            style={({ pressed }) => [profileStyles.emptyCheckinCard, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.menuLeft}>
              <View style={profileStyles.menuIconBadge}>
                <Ionicons color={colors.primary} name="location-outline" size={18} />
              </View>
              <View>
                <Text style={profileStyles.menuTitle}>Bạn chưa check-in</Text>
                <Text style={{ fontSize: 12, color: colors.muted }}>
                  Chạm để chọn địa điểm gần bạn
                </Text>
              </View>
            </View>
            <Ionicons color={colors.primary} name="chevron-forward" size={18} />
          </Pressable>
        )}

        <Text style={profileStyles.sectionHeading}>TÀI KHOẢN & QUYỀN RIÊNG TƯ</Text>

        <View style={profileStyles.menuGroup}>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('PrivacySafety')}
            style={({ pressed }) => [profileStyles.menuRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.menuLeft}>
              <View style={profileStyles.menuIconBadge}>
                <Ionicons color={colors.primary} name="shield-checkmark-outline" size={18} />
              </View>
              <Text style={profileStyles.menuTitle}>Quyền riêng tư & an toàn</Text>
            </View>
            <Ionicons color={colors.primary} name="chevron-forward" size={18} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('EditProfile')}
            style={({ pressed }) => [profileStyles.menuRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.menuLeft}>
              <View style={profileStyles.menuIconBadge}>
                <Ionicons color={colors.primary} name="create-outline" size={18} />
              </View>
              <Text style={profileStyles.menuTitle}>Chỉnh sửa hồ sơ</Text>
            </View>
            <Ionicons color={colors.primary} name="chevron-forward" size={18} />
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={loggingOut}
          onPress={() => void handleLogout()}
          style={({ pressed }) => [profileStyles.logoutBtn, (pressed || loggingOut) && profileStyles.pressed]}
        >
          <Text style={profileStyles.logoutText}>
            {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}
          </Text>
        </Pressable>
      </ScrollView>
    </CheckInScaffold>
  );
}
