import { type ComponentProps, useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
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
  like: { title: 'Có người thích Moment', icon: 'heart', color: colors.primary, bg: colors.primarySoft },
  match: { title: 'Bạn có 1 Match mới', icon: 'people', color: colors.primary, bg: colors.primarySoft },
  message: { title: 'Tin nhắn mới', icon: 'chatbubble-ellipses', color: colors.primary, bg: colors.primarySoft },
  new_moment: { title: 'Moment mới gần bạn', icon: 'sparkles', color: colors.primary, bg: colors.primarySoft },
  moment_expired: { title: 'Khoảnh khắc đã hết hạn', icon: 'time', color: colors.warning, bg: '#FDECD8' },
};

/** "vừa xong", "5p", "2g", "3 ngày" */
function timeAgo(iso: string): string {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes}p`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}g`;
  return `${Math.floor(hours / 24)} ngày`;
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
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const hasUnread = items.some((item) => !item.readAt);

  const loadFirstPage = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (!token) return;
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const res = await getNotificationsApi(token);
        setItems(res.data);
        setNextCursor(res.page.hasMore ? res.page.nextCursor : null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được thông báo.');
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
    if (!token || markingAll) return;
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
    // The server marks it read even when the target is gone.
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
          unread && notificationsStyles.itemCardHighlighted,
          pressed && checkInSharedStyles.pressed,
        ]}
      >
        <View style={[notificationsStyles.iconCircle, { backgroundColor: look.bg }]}>
          <Ionicons color={look.color} name={look.icon} size={18} />
        </View>
        <View style={notificationsStyles.textGroup}>
          <Text style={notificationsStyles.itemTitle}>{look.title}</Text>
          <Text style={notificationsStyles.itemSubtitle}>{item.text}</Text>
        </View>
        {openingId === item.id ? (
          <ActivityIndicator color={colors.primary} size="small" />
        ) : (
          <Text style={notificationsStyles.timeText}>{timeAgo(item.createdAt)}</Text>
        )}
      </Pressable>
    );
  }

  let empty: string | null = null;
  if (!token) empty = 'Đăng nhập để xem thông báo.';
  else if (error) empty = error;
  else if (!loading) empty = 'Chưa có thông báo nào.';

  return (
    <CheckInScaffold activeTab="notifications" title="Thông báo">
      {hasUnread && (
        <View style={notificationsStyles.toolbar}>
          <Pressable
            accessibilityRole="button"
            disabled={markingAll}
            onPress={() => void handleMarkAllRead()}
            style={({ pressed }) => [notificationsStyles.markAllButton, pressed && checkInSharedStyles.pressed]}
          >
            <Ionicons color={colors.primary} name="checkmark-done" size={16} />
            <Text style={notificationsStyles.markAllText}>{markingAll ? 'Đang đánh dấu…' : 'Đọc tất cả'}</Text>
          </Pressable>
        </View>
      )}
      {!!notice && <Text style={notificationsStyles.notice}>{notice}</Text>}
      {loading && items.length === 0 ? (
        <ActivityIndicator color={colors.primary} style={notificationsStyles.loader} />
      ) : (
        <FlatList
          contentContainerStyle={notificationsStyles.listContent}
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={empty ? <Text style={notificationsStyles.emptyText}>{empty}</Text> : undefined}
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
          style={notificationsStyles.list}
        />
      )}
    </CheckInScaffold>
  );
}
