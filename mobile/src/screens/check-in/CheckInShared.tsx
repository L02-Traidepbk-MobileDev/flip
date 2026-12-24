import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Animated, Dimensions, Easing, Pressable, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { UserAvatar } from '../../components/UserAvatar';
import { consumeTabTransitionDirection, setTabTransition } from '../../navigation/tabTransition';
import type { RootStackParamList } from '../../navigation/types';
import { getUnreadNotificationCountApi } from '../../services/api';
import { type ActiveCheckinVenue, useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { checkInSharedStyles } from './CheckInShared.styles';
import { InteractiveMap, type MapCoord, type MapVenueMarker } from './InteractiveMap';
import { DEFAULT_MAP_CENTER } from './mapHtml';

export type CheckInVenue = ActiveCheckinVenue;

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
  const { session } = useSession();
  const avatarUri = session?.user?.avatarUrl ?? null;
  const displayName = session?.user?.displayName ?? session?.account ?? '';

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
          style={({ pressed }) => [
            checkInSharedStyles.avatarButton,
            { overflow: 'hidden' },
            pressed && checkInSharedStyles.pressed,
          ]}
        >
          <UserAvatar
            name={displayName}
            size={34}
            token={session?.token}
            uri={avatarUri}
          />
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
  hideBottomBar = false,
  children,
}: {
  title?: string;
  activeTab?: 'check-in' | 'discovery' | 'chat' | 'notifications';
  headerRightExtra?: ReactNode;
  headerRightSlot?: ReactNode;
  onBack?: () => void;
  onSelectTab?: (tab: 'check-in' | 'discovery' | 'chat' | 'notifications') => void;
  hideBottomBar?: boolean;
  children: ReactNode;
}) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeCheckin, session } = useSession();
  const insets = useSafeAreaInsets();
  const [tabNotice, setTabNotice] = useState('');
  const unreadCount = useUnreadNotificationCount(session?.token);
  const slideX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const dir = consumeTabTransitionDirection();
    if (dir === 0) return;
    const distance = Math.min(Dimensions.get('window').width * 0.35, 140);
    slideX.setValue(dir * distance);
    Animated.timing(slideX, {
      toValue: 0,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [slideX]);

  function handleTabPress(tabKey: 'check-in' | 'discovery' | 'chat' | 'notifications', label: string) {
    if (tabKey === activeTab) {
      setTabNotice('');
      return;
    }
    if (onSelectTab) {
      onSelectTab(tabKey);
      return;
    }
    setTabTransition(activeTab, tabKey);
    const routeNames = navigation.getState().routeNames;
    if (tabKey === 'check-in') {
      if (activeCheckin && routeNames.includes('CheckedIn')) {
        navigation.replace('CheckedIn', {
          ...activeCheckin.venue,
          momentCount: activeCheckin.momentCount,
        });
        return;
      }
      if (routeNames.includes('CheckInHome')) {
        navigation.replace('CheckInHome');
        return;
      }
    }
    if (tabKey === 'discovery' && routeNames.includes('Discovery')) {
      navigation.replace('Discovery');
      return;
    }
    if (tabKey === 'chat' && routeNames.includes('ChatList')) {
      navigation.replace('ChatList');
      return;
    }
    if (tabKey === 'notifications' && routeNames.includes('Notifications')) {
      navigation.replace('Notifications');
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
      <Animated.View style={[checkInSharedStyles.body, { transform: [{ translateX: slideX }] }]}>
        <CheckInHeader
          title={title}
          onBack={onBack}
          onPressProfile={handleProfilePress}
          rightSlot={headerRightSlot}
        />
        {headerRightExtra}
        {children}
      </Animated.View>

      {!!tabNotice && <Text style={checkInSharedStyles.tabNotice}>{tabNotice}</Text>}

      {!hideBottomBar && (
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
      )}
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
