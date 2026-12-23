import { useCallback, useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { ProtectedImage } from '../../components/ProtectedImage';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { ApiError, getMatchesApi, type MatchSummary } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { chatStyles } from './ChatScreen.styles';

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

  return (
    <CheckInScaffold activeTab="chat" title="Trò chuyện">
      {loading ? (
        <View style={chatStyles.emptyWrap}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : threads.length > 0 ? (
        <ScrollView
          contentContainerStyle={chatStyles.listContent}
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
          {threads.map((thread) => {
            const partnerName = thread.partner.displayName;
            const initial = partnerName.charAt(0).toUpperCase() || '?';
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
                  })
                }
                style={({ pressed }) => [chatStyles.threadRow, pressed && chatStyles.pressed]}
              >
                <View style={chatStyles.avatarCircle}>
                  {thread.partner.avatarUrl ? (
                    <ProtectedImage
                      resizeMode="cover"
                      style={{ width: 42, height: 42, borderRadius: 21 }}
                      token={token}
                      uri={thread.partner.avatarUrl}
                    />
                  ) : (
                    <Text style={chatStyles.avatarLetter}>{initial}</Text>
                  )}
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
        <View style={chatStyles.emptyWrap}>
          {!!statusNotice && <Text style={chatStyles.noticeBanner}>{statusNotice}</Text>}
          <View style={chatStyles.emptyCard}>
            <View style={chatStyles.emptyIconCircle}>
              <Ionicons color={colors.primary} name="chatbubbles-outline" size={30} />
            </View>
            <Text style={chatStyles.emptyTitle}>Chưa có cuộc trò chuyện</Text>
            <Text style={chatStyles.emptySubtitle}>
              Hãy khám phá và Like Moment của người gần bạn để bắt đầu cuộc trò chuyện với kết nối mới.
            </Text>
            <View style={chatStyles.emptyActionWrap}>
              <Button label="Khám phá ngay" onPress={() => navigation.navigate('Discovery')} />
            </View>
          </View>
        </View>
      )}
    </CheckInScaffold>
  );
}
