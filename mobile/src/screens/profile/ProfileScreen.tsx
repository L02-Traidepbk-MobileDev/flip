import { useCallback, useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { confirmAction } from '../../components/confirmAction';
import { UserAvatar } from '../../components/UserAvatar';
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
  const [lockedFeature, setLockedFeature] = useState<string | null>(null);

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
    } catch (err) {
      Alert.alert('Chưa hủy được check-in', err instanceof Error ? err.message : 'Vui lòng thử lại.');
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

  return (
    <CheckInScaffold
      hideBottomBar
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      title="Hồ sơ"
    >
      <ScrollView
        contentContainerStyle={profileStyles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={profileStyles.summaryCard}>
          <View style={profileStyles.summaryTopRow}>
            <View style={profileStyles.avatarRing}>
              <UserAvatar
                name={displayName}
                size={54}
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
                  {interests.join(' · ')}
                </Text>
              )}
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('EditProfile')}
            style={({ pressed }) => [profileStyles.editProfileOutlineBtn, pressed && profileStyles.pressed]}
          >
            <Ionicons color={colors.primary} name="pencil-outline" size={15} />
            <Text style={profileStyles.editProfileOutlineText}>Chỉnh sửa hồ sơ</Text>
          </Pressable>
        </View>

        <Text style={profileStyles.sectionHeading}>HOẠT ĐỘNG CỦA BẠN</Text>
        <View style={profileStyles.sectionCard}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (activeCheckin) {
                navigation.navigate('CheckedIn', {
                  ...activeCheckin.venue,
                  momentCount,
                  fromProfile: true,
                });
              } else {
                navigation.navigate('CheckedIn', { fromProfile: true, empty: true });
              }
            }}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="location-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Check-in hiện tại</Text>
              <Text numberOfLines={1} style={profileStyles.sectionSubtitle}>
                {activeCheckin ? activeVenueName : 'Bạn chưa check-in'}
              </Text>
            </View>
            <View style={profileStyles.sectionRightGroup}>
              {activeCheckin && (
                <Pressable
                  accessibilityLabel="Kết thúc check-in"
                  accessibilityRole="button"
                  disabled={cancelling}
                  onPress={() =>
                    confirmAction(
                      'Hủy check-in hiện tại?',
                      'Các Moment ở đây sẽ bị gỡ. Bạn cần check-in lại để khám phá.',
                      'Hủy check-in',
                      () => void handleCancelCheckin(),
                    )
                  }
                  style={({ pressed }) => [
                    profileStyles.cancelIconBtn,
                    (pressed || cancelling) && profileStyles.pressed,
                  ]}
                >
                  <Ionicons color={colors.muted} name="close" size={17} />
                </Pressable>
              )}
              <Ionicons color={colors.muted} name="chevron-forward" size={17} />
            </View>
          </Pressable>

          <View style={profileStyles.sectionDivider} />

          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('MyMoments')}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="images-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Lịch sử Moment</Text>
              {momentCount > 0 && (
                <Text style={profileStyles.sectionSubtitle}>{momentCount} Moment đang hiển thị</Text>
              )}
            </View>
            <Ionicons color={colors.muted} name="chevron-forward" size={17} />
          </Pressable>
        </View>

        <Text style={profileStyles.sectionHeading}>CÀI ĐẶT</Text>
        <View style={profileStyles.sectionCard}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setLockedFeature('Cài đặt thông báo')}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="notifications-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Thông báo</Text>
            </View>
            <View style={profileStyles.sectionRightGroup}>
              <View style={profileStyles.comingSoonBadge}>
                <Text style={profileStyles.comingSoonBadgeText}>Sắp ra mắt</Text>
              </View>
              <Ionicons color={colors.muted} name="lock-closed-outline" size={15} />
            </View>
          </Pressable>

          <View style={profileStyles.sectionDivider} />

          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('PrivacySafety')}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="shield-checkmark-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Quyền riêng tư & an toàn</Text>
            </View>
            <Ionicons color={colors.muted} name="chevron-forward" size={17} />
          </Pressable>

          <View style={profileStyles.sectionDivider} />

          <Pressable
            accessibilityRole="button"
            onPress={() => setLockedFeature('Quản lý tài khoản')}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="person-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Quản lý tài khoản</Text>
            </View>
            <View style={profileStyles.sectionRightGroup}>
              <View style={profileStyles.comingSoonBadge}>
                <Text style={profileStyles.comingSoonBadgeText}>Sắp ra mắt</Text>
              </View>
              <Ionicons color={colors.muted} name="lock-closed-outline" size={15} />
            </View>
          </Pressable>
        </View>

        <Text style={profileStyles.sectionHeading}>HỖ TRỢ & THÔNG TIN</Text>
        <View style={profileStyles.sectionCard}>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('HowItWorks')}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="book-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Hướng dẫn sử dụng</Text>
            </View>
            <Ionicons color={colors.muted} name="chevron-forward" size={17} />
          </Pressable>

          <View style={profileStyles.sectionDivider} />

          <Pressable
            accessibilityRole="button"
            onPress={() => setLockedFeature('Trợ giúp & phản hồi')}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="help-circle-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Trợ giúp & phản hồi</Text>
            </View>
            <View style={profileStyles.sectionRightGroup}>
              <View style={profileStyles.comingSoonBadge}>
                <Text style={profileStyles.comingSoonBadgeText}>Sắp ra mắt</Text>
              </View>
              <Ionicons color={colors.muted} name="lock-closed-outline" size={15} />
            </View>
          </Pressable>

          <View style={profileStyles.sectionDivider} />

          <Pressable
            accessibilityRole="button"
            onPress={() => setLockedFeature('Về Flip')}
            style={({ pressed }) => [profileStyles.sectionRow, pressed && profileStyles.pressed]}
          >
            <View style={profileStyles.sectionIconBox}>
              <Ionicons color={colors.primary} name="information-circle-outline" size={19} />
            </View>
            <View style={profileStyles.sectionTextGroup}>
              <Text style={profileStyles.menuTitle}>Về Flip</Text>
            </View>
            <View style={profileStyles.sectionRightGroup}>
              <View style={profileStyles.comingSoonBadge}>
                <Text style={profileStyles.comingSoonBadgeText}>Sắp ra mắt</Text>
              </View>
              <Ionicons color={colors.muted} name="lock-closed-outline" size={15} />
            </View>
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

      <Modal
        animationType="fade"
        onRequestClose={() => setLockedFeature(null)}
        transparent
        visible={lockedFeature !== null}
      >
        <Pressable onPress={() => setLockedFeature(null)} style={profileStyles.popupBackdrop}>
          <Pressable onPress={() => {}} style={profileStyles.popupCard}>
            <View style={profileStyles.popupIconCircle}>
              <Ionicons color={colors.primary} name="construct-outline" size={24} />
            </View>
            <Text style={profileStyles.popupTitle}>{lockedFeature ?? 'Đang mở rộng'}</Text>
            <Text style={profileStyles.popupMessage}>
              Tính năng này đang trong quá trình phát triển và mở rộng. Hẹn gặp bạn ở phiên bản tiếp theo nhé!
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setLockedFeature(null)}
              style={({ pressed }) => [profileStyles.popupBtn, pressed && profileStyles.pressed]}
            >
              <Text style={profileStyles.popupBtnText}>Đã hiểu</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </CheckInScaffold>
  );
}
