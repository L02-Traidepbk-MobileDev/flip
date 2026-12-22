import { useCallback, useState, type ComponentProps, type ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackParamList } from '../../navigation/types';
import { getUnreadNotificationCountApi } from '../../services/api';
import { type ActiveCheckinVenue, useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { checkInSharedStyles } from './CheckInShared.styles';
import { InteractiveMap, type MapCoord, type MapVenueMarker } from './InteractiveMap';
import { DEFAULT_MAP_CENTER } from './mapHtml';

export type CheckInVenue = ActiveCheckinVenue;

export const DEMO_VENUES: CheckInVenue[] = [
  {
    id: 'h6-bk',
    name: 'Tòa H6',
    fullName: 'Tòa H6 · ĐH Bách khoa TP.HCM',
    subtitle: '25 m · Có thể check-in',
    category: 'campus',
    latitude: 10.8804,
    longitude: 106.8054,
    venueLatitude: 10.8807,
    venueLongitude: 106.8058,
    distanceMeters: 25,
    eligible: true,
  },
  {
    id: 'lib-bk',
    name: 'Thư viện Trung tâm',
    fullName: 'Thư viện Trung tâm · ĐH Bách khoa TP.HCM',
    subtitle: '85 m · Có thể check-in',
    category: 'library',
    latitude: 10.8804,
    longitude: 106.8054,
    venueLatitude: 10.8798,
    venueLongitude: 106.8049,
    distanceMeters: 85,
    eligible: true,
  },
  {
    id: 'cafe-bk',
    name: 'Cafe Bistro Kingdom',
    fullName: 'Cafe Bistro Kingdom · ĐH Bách khoa TP.HCM',
    subtitle: '110 m · Có thể check-in',
    category: 'cafe',
    latitude: 10.8804,
    longitude: 106.8054,
    venueLatitude: 10.8801,
    venueLongitude: 106.8063,
    distanceMeters: 110,
    eligible: true,
  },
];

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { key: 'check-in' | 'discovery' | 'chat' | 'notifications'; label: string; icon: IoniconName }[] = [
  { key: 'check-in', label: 'Check-in', icon: 'location-outline' },
  { key: 'discovery', label: 'Khám phá', icon: 'albums-outline' },
  { key: 'chat', label: 'Chat', icon: 'chatbubble-outline' },
  { key: 'notifications', label: 'Thông báo', icon: 'notifications-outline' },
];

/** Top header with optional back arrow, title, and user profile avatar ring. */
export function CheckInHeader({
  title,
  onBack,
  onPressProfile,
  rightSlot,
}: {
  title?: string;
  onBack?: () => void;
  onPressProfile?: () => void;
  rightSlot?: ReactNode;
}) {
  return (
    <View style={checkInSharedStyles.header}>
      <View style={checkInSharedStyles.headerLeft}>
        {onBack && (
          <Pressable
            accessibilityLabel="Quay lại"
            accessibilityRole="button"
            onPress={onBack}
            style={({ pressed }) => [checkInSharedStyles.backButton, pressed && checkInSharedStyles.pressed]}
          >
            <Ionicons color={colors.text} name="arrow-back" size={20} />
          </Pressable>
        )}
        {!!title && <Text style={checkInSharedStyles.headerTitle}>{title}</Text>}
      </View>
      {rightSlot !== undefined ? (
        rightSlot
      ) : (
        <Pressable
          accessibilityLabel="Hồ sơ cá nhân"
          accessibilityRole="button"
          onPress={onPressProfile}
          style={({ pressed }) => [checkInSharedStyles.avatarButton, pressed && checkInSharedStyles.pressed]}
        >
          <Ionicons color={colors.primary} name="person-outline" size={18} />
        </Pressable>
      )}
    </View>
  );
}

/** Interactive OpenStreetMap + Leaflet map with live GPS location, 150 m circle, and venue pins. */
export function CheckInMapPreview({
  showGpsBadge = false,
  gpsLabel = 'GPS · Đã lấy vị trí',
  venuePinLabel,
  userLocation = null,
  markers,
  selectedMarkerId,
  onSelectMarker,
  interactive = true,
  children,
}: {
  showGpsBadge?: boolean;
  gpsLabel?: string;
  venuePinLabel?: string;
  userLocation?: MapCoord | null;
  markers?: MapVenueMarker[];
  selectedMarkerId?: string | null;
  onSelectMarker?: (id: string) => void;
  interactive?: boolean;
  children?: ReactNode;
}) {
  const effectiveMarkers: MapVenueMarker[] =
    markers ??
    (venuePinLabel
      ? [
          {
            id: 'pinned-venue',
            name: venuePinLabel,
            latitude: userLocation?.latitude ?? DEFAULT_MAP_CENTER.latitude,
            longitude: userLocation?.longitude ?? DEFAULT_MAP_CENTER.longitude,
          },
        ]
      : []);

  const effectiveSelectedId =
    selectedMarkerId ?? (!markers && venuePinLabel ? 'pinned-venue' : null);

  return (
    <View style={checkInSharedStyles.mapCard}>
      <InteractiveMap
        interactive={interactive}
        markers={effectiveMarkers}
        onSelectMarker={onSelectMarker}
        selectedMarkerId={effectiveSelectedId}
        userLocation={userLocation}
      />

      {showGpsBadge && (
        <View pointerEvents="none" style={checkInSharedStyles.gpsPill}>
          <View style={checkInSharedStyles.gpsDot} />
          <Text style={checkInSharedStyles.gpsPillText}>{gpsLabel}</Text>
        </View>
      )}

      {!!children && (
        <View pointerEvents="box-none" style={checkInSharedStyles.mapOverlay}>
          {children}
        </View>
      )}
    </View>
  );
}

/** Shared wrapper with header, content body, and bottom tab bar for main app screens. */
export function CheckInScaffold({
  title,
  activeTab = 'check-in',
  headerRightExtra,
  headerRightSlot,
  onBack,
  onSelectTab,
  children,
}: {
  title?: string;
  activeTab?: 'check-in' | 'discovery' | 'chat' | 'notifications';
  headerRightExtra?: ReactNode;
  headerRightSlot?: ReactNode;
  onBack?: () => void;
  onSelectTab?: (tab: 'check-in' | 'discovery' | 'chat' | 'notifications') => void;
  children: ReactNode;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeCheckin, session } = useSession();
  const insets = useSafeAreaInsets();
  const [tabNotice, setTabNotice] = useState('');
  const unreadCount = useUnreadNotificationCount(session?.token);

  function handleTabPress(tabKey: 'check-in' | 'discovery' | 'chat' | 'notifications', label: string) {
    if (tabKey === activeTab) {
      setTabNotice('');
      return;
    }
    if (onSelectTab) {
      onSelectTab(tabKey);
      return;
    }
    const routeNames = navigation.getState().routeNames;
    if (tabKey === 'check-in') {
      if (activeCheckin && routeNames.includes('CheckedIn')) {
        navigation.navigate('CheckedIn', {
          ...activeCheckin.venue,
          momentCount: activeCheckin.momentCount,
        });
        return;
      }
      if (routeNames.includes('CheckInHome')) {
        navigation.navigate('CheckInHome');
        return;
      }
    }
    if (tabKey === 'discovery' && routeNames.includes('Discovery')) {
      navigation.navigate('Discovery');
      return;
    }
    if (tabKey === 'chat' && routeNames.includes('ChatList')) {
      navigation.navigate('ChatList');
      return;
    }
    if (tabKey === 'notifications' && routeNames.includes('Notifications')) {
      navigation.navigate('Notifications');
      return;
    }
    setTabNotice(`Mục "${label}" sẽ được kết nối ở bước tiếp theo.`);
  }

  function handleProfilePress() {
    if (navigation.getState().routeNames.includes('Profile')) {
      navigation.navigate('Profile');
      return;
    }
    setTabNotice('Hồ sơ cá nhân sẽ được kết nối ở bước tiếp theo.');
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={checkInSharedStyles.shell}>
      <View style={checkInSharedStyles.body}>
        <CheckInHeader
          title={title}
          onBack={onBack}
          onPressProfile={handleProfilePress}
          rightSlot={headerRightSlot}
        />
        {headerRightExtra}
        {children}
      </View>

      {!!tabNotice && <Text style={checkInSharedStyles.tabNotice}>{tabNotice}</Text>}

      <View
        style={[
          checkInSharedStyles.bottomTabBarWrap,
          { paddingBottom: Math.max(insets.bottom, 8) },
        ]}
      >
        <View style={checkInSharedStyles.bottomTabBar}>
          {TABS.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="button"
                onPress={() => handleTabPress(tab.key, tab.label)}
                style={({ pressed }) => [
                  checkInSharedStyles.tabItem,
                  active && checkInSharedStyles.tabItemActive,
                  pressed && checkInSharedStyles.pressed,
                ]}
              >
                <View>
                  <Ionicons
                    color={active ? colors.primary : colors.muted}
                    name={tab.icon}
                    size={20}
                  />
                  {tab.key === 'notifications' && unreadCount > 0 && (
                    <View style={checkInSharedStyles.tabBadge}>
                      <Text style={checkInSharedStyles.tabBadgeText}>
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </Text>
                    </View>
                  )}
                </View>
                <Text
                  numberOfLines={1}
                  style={[checkInSharedStyles.tabLabel, active && checkInSharedStyles.tabLabelActive]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
}

const UNREAD_POLL_MS = 30_000;

const unreadListeners = new Set<() => void>();

/** Call after notifications were read, so the tab badge reloads now instead of on the next poll. */
export function refreshUnreadBadge() {
  unreadListeners.forEach((listener) => listener());
}

/**
 * Unread notifications for the tab badge: loaded when the screen gets focus,
 * then every 30 s while it stays in front. A failed load keeps the last count.
 */
function useUnreadNotificationCount(token: string | undefined): number {
  const [count, setCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!token) {
        setCount(0);
        return undefined;
      }
      let cancelled = false;
      const load = () => {
        getUnreadNotificationCountApi(token)
          .then((next) => {
            if (!cancelled) setCount(next);
          })
          .catch(() => undefined);
      };
      load();
      const timer = setInterval(load, UNREAD_POLL_MS);
      unreadListeners.add(load);
      return () => {
        cancelled = true;
        clearInterval(timer);
        unreadListeners.delete(load);
      };
    }, [token]),
  );

  return count;
}
