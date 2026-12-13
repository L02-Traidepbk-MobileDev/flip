import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { chatStyles } from './ChatScreen.styles';

type ChatThread = {
  id: string;
  name: string;
  initial: string;
  lastMessage: string;
  time: string;
  unread: boolean;
};

const INITIAL_THREADS: ChatThread[] = [
  {
    id: 'match-thao',
    name: 'Thảo',
    initial: 'T',
    lastMessage: 'Học chung kh bạn?',
    time: '2 phút',
    unread: true,
  },
  {
    id: 'match-ut',
    name: 'Gái đẹp UT',
    initial: 'G',
    lastMessage: 'Vừa xong · Đã qua màn hình đầu rồi',
    time: '10 phút',
    unread: false,
  },
];

export function ChatListScreen({ route, navigation }: ScreenProps<'ChatList'>) {
  const [threads, setThreads] = useState<ChatThread[]>(INITIAL_THREADS);
  const [statusNotice, setStatusNotice] = useState('');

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
      {threads.length > 0 ? (
        <ScrollView contentContainerStyle={chatStyles.listContent} style={chatStyles.list}>
          {!!statusNotice && <Text style={chatStyles.noticeBanner}>{statusNotice}</Text>}
          {threads.map((thread) => (
            <Pressable
              key={thread.id}
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('Chat', {
                  matchId: thread.id,
                  partnerName: thread.name,
                  initial: thread.initial,
                })
              }
              style={({ pressed }) => [chatStyles.threadRow, pressed && chatStyles.pressed]}
            >
              <View style={chatStyles.avatarCircle}>
                <Text style={chatStyles.avatarLetter}>{thread.initial}</Text>
              </View>
              <View style={chatStyles.threadBody}>
                <View style={chatStyles.threadTop}>
                  <Text style={chatStyles.threadName}>{thread.name}</Text>
                  <Text style={chatStyles.threadTime}>{thread.time}</Text>
                </View>
                <Text numberOfLines={1} style={chatStyles.threadPreview}>
                  {thread.lastMessage}
                </Text>
              </View>
              {thread.unread && <View style={chatStyles.unreadDot} />}
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={chatStyles.emptyWrap}>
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
