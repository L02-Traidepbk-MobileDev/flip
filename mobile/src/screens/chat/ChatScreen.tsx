import { useCallback, useEffect, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Keyboard, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProtectedImage } from '../../components/ProtectedImage';
import type { ScreenProps } from '../../navigation/types';
import {
  ApiError,
  blockUserApi,
  getMatchApi,
  getMessagesApi,
  reportMatchUserApi,
  sendMessageApi,
  unmatchApi,
  type ChatMessageItem,
} from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { chatStyles } from './ChatScreen.styles';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const QUICK_EMOJIS = ['😊', '😂', '❤️', '🥰', '👍', '🔥'];

const SHEET_ACTIONS: {
  key: 'report' | 'block' | 'unmatch';
  title: string;
  subtitle: string;
  icon: IoniconName;
}[] = [
  {
    key: 'report',
    title: 'Báo cáo người dùng',
    subtitle: 'Quấy rối, spam hoặc nội dung vi phạm',
    icon: 'flag-outline',
  },
  {
    key: 'block',
    title: 'Chặn người dùng',
    subtitle: 'Đóng trò chuyện và ngừng kết nối',
    icon: 'ban-outline',
  },
  {
    key: 'unmatch',
    title: 'Bỏ Match',
    subtitle: 'Đóng chat và ẩn Match này mãi',
    icon: 'close-outline',
  },
];

function formatMessageTime(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (!Number.isFinite(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function ChatScreen({ route, navigation }: ScreenProps<'Chat'>) {
  const { session } = useSession();
  const token = session?.token;
  const myUserId = session?.user?.id;
  const matchId = route.params.matchId;

  const [partnerName, setPartnerName] = useState(route.params.partnerName ?? '');
  const [partnerAvatarUrl, setPartnerAvatarUrl] = useState<string | null>(
    route.params.partnerAvatarUrl ?? null,
  );
  const initial = (route.params.initial ?? partnerName.charAt(0).toUpperCase()) || '?';

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const loadConversation = useCallback(
    async (silent = false) => {
      if (!token || !matchId) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const [msgRes, matchRes] = await Promise.all([
          getMessagesApi(token, matchId, null, 50),
          partnerName && partnerAvatarUrl !== null
            ? Promise.resolve(null)
            : getMatchApi(token, matchId).catch(() => null),
        ]);
        if (matchRes?.partner.displayName) {
          setPartnerName(matchRes.partner.displayName);
        }
        if (matchRes?.partner.avatarUrl) {
          setPartnerAvatarUrl(matchRes.partner.avatarUrl);
        }
        setMessages([...msgRes.data].reverse());
      } catch (err) {
        if (!silent) {
          setNotice(
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Không tải được tin nhắn.',
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [matchId, partnerAvatarUrl, partnerName, token],
  );

  useFocusEffect(
    useCallback(() => {
      void loadConversation(false);
      const interval = setInterval(() => {
        void loadConversation(true);
      }, 4000);
      return () => clearInterval(interval);
    }, [loadConversation]),
  );

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: false });
      }, 60);
    }
  }, [messages.length]);

  function handleBack() {
    const state = navigation.getState();
    const prevRoute = state.routes[state.index - 1];
    if (prevRoute?.name === 'ChatList') {
      navigation.goBack();
      return;
    }
    navigation.navigate('ChatList');
  }

  async function handleSend() {
    const trimmed = draft.trim();
    if (!trimmed || sending || !token) return;
    setSending(true);
    setNotice('');
    try {
      const sent = await sendMessageApi(token, matchId, trimmed);
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setDraft('');
      setEmojiOpen(false);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 60);
    } catch (err) {
      setNotice(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Không gửi được tin nhắn.',
      );
    } finally {
      setSending(false);
    }
  }

  async function handleSheetAction(key: 'report' | 'block' | 'unmatch') {
    if (actionBusy) return;
    setSheetOpen(false);
    if (!token) {
      setNotice('Cần đăng nhập để thực hiện thao tác này.');
      return;
    }

    setActionBusy(true);
    setNotice('');
    try {
      if (key === 'report') {
        await reportMatchUserApi(token, matchId, 'harassment');
        setNotice(`Đã gửi báo cáo đối với ${partnerName || 'người dùng này'}.`);
        return;
      }
      if (key === 'block') {
        await blockUserApi(token, matchId);
        navigation.navigate('ChatList', {
          removedId: matchId,
          statusNotice: `Đã chặn ${partnerName || 'người dùng này'}.`,
        });
        return;
      }
      await unmatchApi(token, matchId);
      navigation.navigate('ChatList', {
        removedId: matchId,
        statusNotice: `Đã bỏ Match với ${partnerName || 'người dùng này'}.`,
      });
    } catch (err) {
      setNotice(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Thao tác thất bại. Vui lòng thử lại.',
      );
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={chatStyles.chatShell}>
      <View style={chatStyles.chatContainer}>
        <View style={chatStyles.chatHeader}>
          <View style={chatStyles.chatHeaderLeft}>
            <Pressable
              accessibilityLabel="Quay lại"
              accessibilityRole="button"
              onPress={handleBack}
              style={({ pressed }) => [chatStyles.headerCircleBtn, pressed && chatStyles.pressed]}
            >
              <Ionicons color={colors.primary} name="arrow-back" size={18} />
            </Pressable>
            <View style={chatStyles.chatHeaderAvatarWrap}>
              <View style={[chatStyles.chatHeaderAvatar, { overflow: 'hidden' }]}>
                {partnerAvatarUrl ? (
                  <ProtectedImage
                    resizeMode="cover"
                    style={{ width: 38, height: 38, borderRadius: 19 }}
                    token={token}
                    uri={partnerAvatarUrl}
                  />
                ) : (
                  <Text style={chatStyles.chatHeaderAvatarText}>{initial}</Text>
                )}
              </View>
              <View style={chatStyles.onlineDot} />
            </View>
            <View style={chatStyles.chatHeaderMeta}>
              <Text style={chatStyles.chatHeaderName}>{partnerName || 'Cuộc trò chuyện'}</Text>
              <Text style={chatStyles.chatHeaderStatus}>Đang hoạt động</Text>
            </View>
          </View>

          <Pressable
            accessibilityLabel="Tùy chọn trò chuyện"
            accessibilityRole="button"
            disabled={actionBusy}
            onPress={() => setSheetOpen(true)}
            style={({ pressed }) => [chatStyles.headerCircleBtn, pressed && chatStyles.pressed]}
          >
            <Ionicons color={colors.primary} name="ellipsis-horizontal" size={18} />
          </Pressable>
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={chatStyles.messagesContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          style={chatStyles.messagesScroll}
        >
          <Pressable
            accessible={false}
            onPress={() => {
              if (Platform.OS !== 'web') Keyboard.dismiss();
            }}
            style={{ flexGrow: 1, gap: 16 }}
          >
          <View style={chatStyles.dayDividerRow}>
            <View style={chatStyles.dayDividerLine} />
            <View style={chatStyles.dayPill}>
              <Text style={chatStyles.dayPillText}>Hôm nay</Text>
            </View>
            <View style={chatStyles.dayDividerLine} />
          </View>

          {loading ? (
            <ActivityIndicator color={colors.primary} size="small" style={{ marginTop: 24 }} />
          ) : messages.length === 0 ? (
            <Text style={[chatStyles.metaTime, { textAlign: 'center', marginTop: 12 }]}>
              Hãy gửi lời chào đầu tiên nhé!
            </Text>
          ) : (
            messages.map((item) => {
              const mine = myUserId ? item.senderId === myUserId : false;
              return (
                <View
                  key={item.id}
                  style={mine ? chatStyles.bubbleRowRight : chatStyles.bubbleRowLeft}
                >
                  <View style={mine ? chatStyles.bubbleMine : chatStyles.bubblePartner}>
                    <Text style={mine ? chatStyles.bubbleMineText : chatStyles.bubblePartnerText}>
                      {item.content}
                    </Text>
                  </View>

                  {mine ? (
                    <View style={chatStyles.metaRowRight}>
                      <Text style={chatStyles.metaTime}>{formatMessageTime(item.createdAt)}</Text>
                      <Ionicons color={colors.primary} name="checkmark-done" size={14} />
                    </View>
                  ) : (
                    <View style={chatStyles.metaRowLeft}>
                      <Text style={chatStyles.metaTime}>{formatMessageTime(item.createdAt)}</Text>
                    </View>
                  )}
                </View>
              );
            })
          )}
          {!!notice && <Text style={chatStyles.noticeBanner}>{notice}</Text>}
          </Pressable>
        </ScrollView>

        {emojiOpen && (
          <View style={chatStyles.emojiTray}>
            {QUICK_EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                accessibilityRole="button"
                onPress={() => setDraft((prev) => `${prev}${emoji}`)}
                style={({ pressed }) => [chatStyles.emojiItem, pressed && chatStyles.pressed]}
              >
                <Text style={chatStyles.emojiText}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <View style={chatStyles.composerBar}>
          <Pressable
            accessibilityLabel="Chọn ảnh"
            accessibilityRole="button"
            onPress={() => setNotice('Gửi ảnh trong chat chưa được hỗ trợ ở phiên bản này.')}
            style={({ pressed }) => [chatStyles.composerIconCircle, pressed && chatStyles.pressed]}
          >
            <Ionicons color={colors.primary} name="image-outline" size={20} />
          </Pressable>

          <View style={chatStyles.composerInputPill}>
            <TextInput
              accessibilityLabel="Nhập tin nhắn"
              editable={!sending}
              maxLength={500}
              placeholder="Nhắn tin..."
              placeholderTextColor={colors.muted}
              style={chatStyles.composerInput}
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={() => void handleSend()}
            />
            <Pressable
              accessibilityLabel="Chọn biểu tượng cảm xúc"
              accessibilityRole="button"
              onPress={() => setEmojiOpen((prev) => !prev)}
              style={({ pressed }) => [chatStyles.emojiToggleBtn, pressed && chatStyles.pressed]}
            >
              <Ionicons color={colors.primary} name="happy-outline" size={20} />
            </Pressable>
          </View>

          <Pressable
            accessibilityLabel="Gửi tin nhắn"
            accessibilityRole="button"
            disabled={sending || !draft.trim()}
            onPress={() => void handleSend()}
            style={({ pressed }) => [chatStyles.sendButton, pressed && chatStyles.pressed]}
          >
            <Ionicons color={colors.onPrimary} name="paper-plane-outline" size={18} />
          </Pressable>
        </View>
      </View>

      <Modal
        animationType="fade"
        transparent
        visible={sheetOpen}
        onRequestClose={() => setSheetOpen(false)}
      >
        <Pressable onPress={() => setSheetOpen(false)} style={chatStyles.sheetBackdrop}>
          <Pressable onPress={() => {}} style={chatStyles.sheetContainer}>
            {SHEET_ACTIONS.map((action) => (
              <Pressable
                key={action.key}
                accessibilityRole="button"
                onPress={() => void handleSheetAction(action.key)}
                style={({ pressed }) => [chatStyles.sheetActionRow, pressed && chatStyles.pressed]}
              >
                <View style={chatStyles.sheetActionIcon}>
                  <Ionicons color={colors.danger} name={action.icon} size={18} />
                </View>
                <View style={chatStyles.sheetActionTextGroup}>
                  <Text style={chatStyles.sheetActionTitle}>{action.title}</Text>
                  <Text style={chatStyles.sheetActionSubtitle}>{action.subtitle}</Text>
                </View>
                <Ionicons color={colors.muted} name="chevron-forward" size={18} />
              </Pressable>
            ))}

            <Pressable
              accessibilityRole="button"
              onPress={() => setSheetOpen(false)}
              style={({ pressed }) => [chatStyles.sheetCloseBtn, pressed && chatStyles.pressed]}
            >
              <Text style={chatStyles.sheetCloseText}>Đóng</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
