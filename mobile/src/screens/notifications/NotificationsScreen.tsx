import { type ComponentProps, useCallback, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, Text, View } from 'react-native';
import { UserAvatar } from '../../components/UserAvatar';
import type { ScreenProps } from '../../navigation/types';
import {
  ApiError,
  type AppNotification,
  getMatchApi,
  getNotificationsApi,
  markAllNotificationsReadApi,
  type NotificationType,
  openNotificationApi,
} from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold, refreshUnreadBadge } from '../check-in/CheckInShared';
import { checkInSharedStyles } from '../check-in/CheckInShared.styles';
import { notificationsStyles } from './NotificationsScreen.styles';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const APPEARANCE: Record<NotificationType, { title: string; icon: IoniconName; color: string; bg: string }> = {
  like: { title: 'Có người đã Like Moment của bạn', icon: 'heart-outline', color: colors.primary, bg: colors.primarySoft },
  match: { title: 'Bạn có Match mới! 🎉', icon: 'heart', color: colors.primary, bg: colors.primarySoft },
  message: { title: 'Bạn có tin nhắn mới', icon: 'chatbubble-ellipses-outline', color: colors.primary, bg: colors.primarySoft },
  new_moment: { title: 'Moment mới gần bạn', icon: 'sparkles-outline', color: colors.primary, bg: colors.primarySoft },
  moment_expired: { title: 'Moment của bạn đã hết hạn', icon: 'calendar-outline', color: colors.primary, bg: colors.primarySoft },
};

function startOfDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function getSectionKey(iso: string): 'today' | 'yesterday' | 'earlier' {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'today';
  const todayStart = startOfDayMs(new Date());
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
  if (ts >= todayStart) return 'today';
  if (ts >= yesterdayStart) return 'yesterday';
  return 'earlier';
}

function formatNotificationTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Vừa xong';
  const bucket = getSectionKey(iso);
  if (bucket === 'yesterday') return 'Hôm qua';
  const minutes = Math.floor((Date.now() - ts) / 60000);
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return `${Math.floor(hours / 24)} ngày trước`;
}

export function NotificationsScreen({ navigation }: ScreenProps<'Notifications'>) {
  const { session } = useSession();
  const token = session?.token;

  const [items, setItems] = useState<AppNotification[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const hasUnread = items.some((item) => !item.readAt);

  const loadFirstPage = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (!token) return;
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setLoadError('');
      try {
        const res = await getNotificationsApi(token);
        setItems(res.data);
        setNextCursor(res.page.hasMore ? res.page.nextCursor : null);
      } catch (err) {
        // Keep what is shown and let the user try again.
        setLoadError(err instanceof Error ? err.message : 'Không tải được thông báo.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      setNotice('');
      void loadFirstPage('initial');
    }, [loadFirstPage]),
  );

  async function loadMore() {
    if (!token || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await getNotificationsApi(token, nextCursor);
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...res.data.filter((item) => !seen.has(item.id))];
      });
      setNextCursor(res.page.hasMore ? res.page.nextCursor : null);
    } catch {
      // Keep what is shown; pulling to refresh tries again.
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleMarkAllRead() {
    if (!token || markingAll || !hasUnread) return;
    setMarkingAll(true);
    setNotice('');
    try {
      await markAllNotificationsReadApi(token);
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
      refreshUnreadBadge();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Không đánh dấu đã đọc được.');
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleOpen(item: AppNotification) {
    if (!token || openingId) return;
    setOpeningId(item.id);
    setNotice('');
    setItems((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)),
    );
    try {
      const target = await openNotificationApi(token, item.id);
      refreshUnreadBadge();
      switch (target.kind) {
        case 'moment':
          navigation.navigate('Discovery', { focusMoment: target.moment, fromLikedNotification: true });
          break;
        case 'chat': {
          const match = await getMatchApi(token, target.matchId).catch(() => null);
          navigation.navigate('Chat', {
            matchId: target.matchId,
            partnerName: match?.partner.displayName,
            partnerAvatarUrl: match?.partner.avatarUrl,
          });
          break;
        }
        case 'discovery':
          navigation.navigate('Discovery');
          break;
        case 'expired_moment':
          navigation.navigate('MyMoments', { momentId: target.expiredMoment.id });
          break;
        case 'post_prompt':
          navigation.navigate('CheckInHome');
          break;
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 410 || err.status === 403 || err.status === 404)) {
        setNotice(err.message);
      } else {
        setNotice(err instanceof Error ? err.message : 'Không mở được thông báo.');
      }
    } finally {
      setOpeningId(null);
    }
  }

  const sections = useMemo(() => {
    const today: AppNotification[] = [];
    const yesterday: AppNotification[] = [];
    const earlier: AppNotification[] = [];
    for (const item of items) {
      const bucket = getSectionKey(item.createdAt);
      if (bucket === 'today') today.push(item);
      else if (bucket === 'yesterday') yesterday.push(item);
      else earlier.push(item);
    }
    const list: { key: string; title: string; data: AppNotification[] }[] = [];
    if (today.length > 0) list.push({ key: 'today', title: 'Hôm nay', data: today });
    if (yesterday.length > 0) list.push({ key: 'yesterday', title: 'Hôm qua', data: yesterday });
    if (earlier.length > 0) list.push({ key: 'earlier', title: 'Trước đó', data: earlier });
    return list;
  }, [items]);

  function renderItem({ item }: { item: AppNotification }) {
    const look = APPEARANCE[item.type] ?? APPEARANCE.like;
    const unread = !item.readAt;
    return (
      <Pressable
        accessibilityHint={unread ? 'Chưa đọc' : undefined}
        accessibilityRole="button"
        disabled={!!openingId}
        onPress={() => void handleOpen(item)}
        style={({ pressed }) => [
          notificationsStyles.itemCard,
          unread && notificationsStyles.itemCardUnread,
          pressed && checkInSharedStyles.pressed,
        ]}
      >
        <View style={[notificationsStyles.iconCircle, { backgroundColor: look.bg }]}>
          <Ionicons color={look.color} name={look.icon} size={18} />
        </View>
        <View style={notificationsStyles.textGroup}>
          <Text style={notificationsStyles.itemTitle}>{look.title}</Text>
          <Text style={notificationsStyles.itemSubtitle}>{item.text}</Text>
          <Text style={notificationsStyles.timeText}>{formatNotificationTime(item.createdAt)}</Text>
        </View>
        {openingId === item.id ? (
          <ActivityIndicator color={colors.primary} size="small" />
        ) : unread ? (
          <View style={notificationsStyles.unreadDot} />
        ) : null}
      </Pressable>
    );
  }

  const emptyComponent = !loading && !loadError ? (
    <View style={notificationsStyles.emptyWrap}>
      <View style={notificationsStyles.emptyIconCircle}>
        <Ionicons color={colors.primary} name="notifications-outline" size={28} />
      </View>
      <Text style={notificationsStyles.emptyTitle}>
        {!token ? 'Đăng nhập để xem thông báo' : 'Bạn chưa có thông báo nào mới'}
      </Text>
      <Text style={notificationsStyles.emptyText}>
        {!token
          ? 'Đăng nhập tài khoản Flip để nhận cập nhật về lượt Like, Match và tin nhắn.'
          : 'Khi có người Like Moment, Match hoặc nhắn tin, thông báo sẽ hiển thị tại đây.'}
      </Text>
    </View>
  ) : undefined;

  return (
    <CheckInScaffold
      activeTab="notifications"
      headerRightSlot={
        <View style={notificationsStyles.headerActionsRow}>
          <Pressable
            accessibilityLabel="Đánh dấu tất cả đã đọc"
            accessibilityRole="button"
            disabled={markingAll || !hasUnread}
            onPress={() => void handleMarkAllRead()}
            style={({ pressed }) => [
              notificationsStyles.headerReadAllPill,
              (!hasUnread || markingAll) && { opacity: 0.45 },
              pressed && checkInSharedStyles.pressed,
            ]}
          >
            <Ionicons color={colors.primary} name="checkmark-done" size={15} />
            <Text style={notificationsStyles.headerReadAllText}>Đọc hết</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Hồ sơ cá nhân"
            accessibilityRole="button"
            onPress={() => navigation.navigate('Profile')}
            style={({ pressed }) => [notificationsStyles.headerAvatarBtn, pressed && checkInSharedStyles.pressed]}
          >
            <UserAvatar
              name={session?.user?.displayName ?? session?.account}
              size={34}
              token={token}
              uri={session?.user?.avatarUrl}
            />
          </Pressable>
        </View>
      }
      title="Thông báo"
    >
      {!!notice && <Text style={notificationsStyles.notice}>{notice}</Text>}
      {!!loadError && (
        <Pressable accessibilityRole="button" onPress={() => void loadFirstPage('initial')}>
          <Text style={notificationsStyles.notice}>{loadError} Chạm để thử lại.</Text>
        </Pressable>
      )}
      {loading && items.length === 0 ? (
        <ActivityIndicator color={colors.primary} style={notificationsStyles.loader} />
      ) : (
        <SectionList
          contentContainerStyle={notificationsStyles.listContent}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={emptyComponent}
          ListFooterComponent={
            loadingMore ? <ActivityIndicator color={colors.primary} style={notificationsStyles.loader} /> : undefined
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          refreshControl={
            token ? (
              <RefreshControl
                colors={[colors.primary]}
                onRefresh={() => void loadFirstPage('refresh')}
                refreshing={refreshing}
                tintColor={colors.primary}
              />
            ) : undefined
          }
          renderItem={renderItem}
          renderSectionHeader={({ section }) => (
            <Text
              style={[
                notificationsStyles.sectionHeader,
                sections[0]?.key === section.key && notificationsStyles.sectionHeaderFirst,
              ]}
            >
              {section.title}
            </Text>
          )}
          sections={sections}
          stickySectionHeadersEnabled={false}
          style={notificationsStyles.list}
        />
      )}
    </CheckInScaffold>
  );
}
