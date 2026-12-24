import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getAvatarInitial, UserAvatar } from '../../components/UserAvatar';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, getMatchesApi, type MatchSummary } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { chatStyles } from './ChatScreen.styles';

type ChatFilter = 'all' | 'match' | 'chatting';

const FILTER_TABS: { key: ChatFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'match', label: 'Match' },
  { key: 'chatting', label: 'Đang chat' },
];

const CHAT_GUIDE_STEPS = [
  'Check-in và đăng Moment',
  'Like Moment của người khác',
  'Khi có Match, cuộc trò chuyện sẽ mở',
];

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '';
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ`;
  return `${Math.floor(hours / 24)} ngày`;
}

export function ChatListScreen({ route, navigation }: ScreenProps<'ChatList'>) {
  const { session } = useSession();
  const token = session?.token;

  const [threads, setThreads] = useState<MatchSummary[]>([]);
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(Boolean(token));
  const [refreshing, setRefreshing] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');

  const loadMatches = useCallback(
    async (isRefresh = false) => {
      if (!token) {
        setThreads([]);
        setLoading(false);
        return;
      }
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await getMatchesApi(token, null, 50);
        setThreads(res.data);
      } catch (err) {
        setStatusNotice(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Không tải được danh sách trò chuyện.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      void loadMatches(false);
    }, [loadMatches]),
  );

  useEffect(() => {
    const removedId = route.params?.removedId;
    if (removedId) {
      setThreads((prev) => prev.filter((item) => item.id !== removedId));
    }
    if (route.params?.statusNotice) {
      setStatusNotice(route.params.statusNotice);
    }
  }, [route.params?.removedId, route.params?.statusNotice]);

  const filteredThreads = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return threads.filter((item) => {
      if (filter === 'match' && item.lastMessage !== null) return false;
      if (filter === 'chatting' && item.lastMessage === null) return false;
      if (normalizedQuery) {
        const nameMatch = item.partner.displayName.toLowerCase().includes(normalizedQuery);
        const msgMatch = (item.lastMessage?.content ?? '').toLowerCase().includes(normalizedQuery);
        return nameMatch || msgMatch;
      }
      return true;
    });
  }, [filter, searchQuery, threads]);

  return (
    <CheckInScaffold
      activeTab="chat"
      headerRightSlot={
        <View style={chatStyles.headerActionsRow}>
          <Pressable
            accessibilityLabel="Tìm kiếm cuộc trò chuyện"
            accessibilityRole="button"
            onPress={() => {
              setSearchOpen((prev) => {
                if (prev) setSearchQuery('');
                return !prev;
              });
            }}
            style={({ pressed }) => [chatStyles.headerSearchBtn, pressed && chatStyles.pressed]}
          >
            <Ionicons color={colors.text} name="search-outline" size={18} />
          </Pressable>
          <Pressable
            accessibilityLabel="Hồ sơ cá nhân"
            accessibilityRole="button"
            onPress={() => navigation.navigate('Profile')}
            style={({ pressed }) => [
              chatStyles.headerSearchBtn,
              { overflow: 'hidden', borderWidth: 1.5, borderColor: colors.primary },
              pressed && chatStyles.pressed,
            ]}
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
      title="Trò chuyện"
    >
      <View style={chatStyles.filterBarWrap}>
        <View style={chatStyles.filterBar}>
          {FILTER_TABS.map((tab) => {
            const active = tab.key === filter;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="button"
                onPress={() => setFilter(tab.key)}
                style={[chatStyles.filterTab, active && chatStyles.filterTabActive]}
              >
                <Text style={[chatStyles.filterTabText, active && chatStyles.filterTabTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {searchOpen && (
          <View style={chatStyles.searchInputRow}>
            <Ionicons color={colors.muted} name="search-outline" size={16} />
            <TextInput
              autoFocus
              onChangeText={setSearchQuery}
              onSubmitEditing={() => {
                if (Platform.OS !== 'web') Keyboard.dismiss();
              }}
              placeholder="Tìm theo tên hoặc tin nhắn..."
              placeholderTextColor={colors.muted}
              returnKeyType="search"
              style={chatStyles.searchInput}
              value={searchQuery}
            />
            {!!searchQuery && (
              <Pressable onPress={() => setSearchQuery('')}>
                <Ionicons color={colors.muted} name="close-circle" size={17} />
              </Pressable>
            )}
          </View>
        )}
      </View>

      {loading ? (
        <View style={chatStyles.emptyWrap}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : filteredThreads.length > 0 ? (
        <ScrollView
          contentContainerStyle={chatStyles.listContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              colors={[colors.primary]}
              onRefresh={() => void loadMatches(true)}
              refreshing={refreshing}
              tintColor={colors.primary}
            />
          }
          style={chatStyles.list}
        >
          {!!statusNotice && <Text style={chatStyles.noticeBanner}>{statusNotice}</Text>}
          {filteredThreads.map((thread) => {
            const partnerName = thread.partner.displayName;
            const initial = getAvatarInitial(partnerName);
            const preview = thread.lastMessage?.content || 'Đã Match · Bắt đầu trò chuyện ngay';
            const timeText = formatRelativeTime(thread.lastMessage?.createdAt ?? thread.createdAt);

            return (
              <Pressable
                key={thread.id}
                accessibilityRole="button"
                onPress={() =>
                  navigation.navigate('Chat', {
                    matchId: thread.id,
                    partnerName,
                    initial,
                    partnerAvatarUrl: thread.partner.avatarUrl,
                  })
                }
                style={({ pressed }) => [chatStyles.threadRow, pressed && chatStyles.pressed]}
              >
                <View style={[chatStyles.avatarCircle, { overflow: 'hidden' }]}>
                  <UserAvatar
                    name={partnerName}
                    size={42}
                    token={token}
                    uri={thread.partner.avatarUrl}
                  />
                </View>
                <View style={chatStyles.threadBody}>
                  <View style={chatStyles.threadTop}>
                    <Text style={chatStyles.threadName}>{partnerName}</Text>
                    <Text style={chatStyles.threadTime}>{timeText}</Text>
                  </View>
                  <Text numberOfLines={1} style={chatStyles.threadPreview}>
                    {preview}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <Pressable
          accessible={false}
          onPress={() => {
            if (Platform.OS !== 'web') Keyboard.dismiss();
          }}
          style={chatStyles.chatEmptyWrap}
        >
          {!!statusNotice && <Text style={chatStyles.noticeBanner}>{statusNotice}</Text>}
          <View style={chatStyles.chatEmptyHero}>
            <View style={chatStyles.bubbleIllusWrap}>
              <View style={chatStyles.bubbleIllusAura} />
              <View style={chatStyles.bubbleIllusBack} />
              <View style={chatStyles.bubbleIllusFront}>
                <Ionicons color={colors.primary} name="heart" size={22} />
              </View>
              <Ionicons
                color={colors.primary}
                name="sparkles"
                size={18}
                style={chatStyles.bubbleIllusSpark}
              />
            </View>
            <Text style={chatStyles.emptyTitle}>Chưa có cuộc trò chuyện</Text>
            <Text style={chatStyles.emptySubtitle}>
              Hãy khám phá và Like Moment của người gần bạn. Khi cả hai cùng Like, bạn sẽ có thể trò chuyện!
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Discovery')}
              style={({ pressed }) => [chatStyles.chatCtaBtn, pressed && chatStyles.pressed]}
            >
              <Ionicons color={colors.onPrimary} name="layers-outline" size={18} />
              <Text style={chatStyles.chatCtaText}>Khám phá ngay</Text>
            </Pressable>
          </View>

          <View style={chatStyles.guideCard}>
            <View style={chatStyles.guideHeader}>
              <Ionicons color={colors.primary} name="chatbubble-ellipses-outline" size={16} />
              <Text style={chatStyles.guideTitle}>Cách bắt đầu trò chuyện?</Text>
            </View>
            {CHAT_GUIDE_STEPS.map((step, idx) => (
              <View key={step} style={chatStyles.guideStepRow}>
                <View style={chatStyles.guideStepBadge}>
                  <Text style={chatStyles.guideStepNum}>{idx + 1}</Text>
                </View>
                <Text style={chatStyles.guideStepText}>{step}</Text>
              </View>
            ))}
          </View>
        </Pressable>
      )}
    </CheckInScaffold>
  );
}
