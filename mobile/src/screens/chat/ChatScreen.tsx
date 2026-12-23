import { useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { chatStyles } from './ChatScreen.styles';

type ChatMessage = {
  id: string;
  mine: boolean;
  text: string;
  time: string;
  read?: boolean;
  imageUri?: string;
};

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const QUICK_EMOJIS = ['😊', '😂', '❤️', '🥰', '👍', '🔥'];

const INITIAL_MESSAGES: ChatMessage[] = [
  { id: 'c1', mine: false, text: 'Bạn đang ở H6 ở NMT hả?', time: '14:02' },
  { id: 'c2', mine: true, text: 'Đúng rồi, mình đang lấy góc thì xíu nè!', time: '14:05', read: true },
  { id: 'c3', mine: false, text: 'Học chung không?', time: '14:07' },
];

function formatMessageTime(date = new Date()): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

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

export function ChatScreen({ route, navigation }: ScreenProps<'Chat'>) {
  const partnerName = route.params.partnerName ?? 'Thảo';
  const initial = route.params.initial ?? partnerName.charAt(0).toUpperCase();

  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [draft, setDraft] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  function handleBack() {
    const state = navigation.getState();
    const prevRoute = state.routes[state.index - 1];
    if (prevRoute?.name === 'ChatList') {
      navigation.goBack();
      return;
    }
    navigation.navigate('ChatList');
  }

  function appendMessage(msg: Omit<ChatMessage, 'id' | 'time'>) {
    setMessages((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        time: formatMessageTime(),
        ...msg,
      },
    ]);
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
  }

  function handleSend() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    appendMessage({ mine: true, text: trimmed, read: true });
    setDraft('');
    setEmojiOpen(false);
  }

  async function handlePickImage() {
    const result = await ImagePicker.launchImageLibraryAsync({
      quality: 0.75,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      appendMessage({ mine: true, text: '', read: true, imageUri: result.assets[0].uri });
    }
  }

  function handleSheetAction(key: 'report' | 'block' | 'unmatch') {
    setSheetOpen(false);
    if (key === 'report') {
      setNotice(`Đã gửi báo cáo đối với ${partnerName}.`);
      return;
    }
    navigation.navigate('ChatList', {
      removedId: route.params.matchId,
      statusNotice: key === 'block' ? `Đã chặn ${partnerName}.` : `Đã bỏ Match với ${partnerName}.`,
    });
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={chatStyles.chatShell}>
      <KeyboardAvoidingView behavior="padding" style={chatStyles.chatContainer}>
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
              <View style={chatStyles.chatHeaderAvatar}>
                <Text style={chatStyles.chatHeaderAvatarText}>{initial}</Text>
              </View>
              <View style={chatStyles.onlineDot} />
            </View>
            <View style={chatStyles.chatHeaderMeta}>
              <Text style={chatStyles.chatHeaderName}>{partnerName}</Text>
              <Text style={chatStyles.chatHeaderStatus}>Đang hoạt động</Text>
            </View>
          </View>

          <Pressable
            accessibilityLabel="Tùy chọn trò chuyện"
            accessibilityRole="button"
            onPress={() => setSheetOpen(true)}
            style={({ pressed }) => [chatStyles.headerCircleBtn, pressed && chatStyles.pressed]}
          >
            <Ionicons color={colors.primary} name="ellipsis-horizontal" size={18} />
          </Pressable>
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={chatStyles.messagesContent}
          style={chatStyles.messagesScroll}
        >
          <View style={chatStyles.dayDividerRow}>
            <View style={chatStyles.dayDividerLine} />
            <View style={chatStyles.dayPill}>
              <Text style={chatStyles.dayPillText}>Hôm nay</Text>
            </View>
            <View style={chatStyles.dayDividerLine} />
          </View>

          {messages.map((item) => (
            <View
              key={item.id}
              style={item.mine ? chatStyles.bubbleRowRight : chatStyles.bubbleRowLeft}
            >
              <View style={item.mine ? chatStyles.bubbleMine : chatStyles.bubblePartner}>
                {item.imageUri ? (
                  <Image resizeMode="cover" source={{ uri: item.imageUri }} style={chatStyles.bubbleImage} />
                ) : (
                  <Text style={item.mine ? chatStyles.bubbleMineText : chatStyles.bubblePartnerText}>
                    {item.text}
                  </Text>
                )}
              </View>

              {item.mine ? (
                <View style={chatStyles.metaRowRight}>
                  <Text style={chatStyles.metaTime}>{item.time}</Text>
                  <Ionicons
                    color={item.read ? colors.primary : colors.muted}
                    name="checkmark-done"
                    size={14}
                  />
                </View>
              ) : (
                <View style={chatStyles.metaRowLeft}>
                  <Text style={chatStyles.metaTime}>{item.time}</Text>
                </View>
              )}
            </View>
          ))}
          {!!notice && <Text style={chatStyles.noticeBanner}>{notice}</Text>}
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
            onPress={() => void handlePickImage()}
            style={({ pressed }) => [chatStyles.composerIconCircle, pressed && chatStyles.pressed]}
          >
            <Ionicons color={colors.primary} name="image-outline" size={20} />
          </Pressable>

          <View style={chatStyles.composerInputPill}>
            <TextInput
              accessibilityLabel="Nhập tin nhắn"
              maxLength={500}
              placeholder="Nhắn tin..."
              placeholderTextColor={colors.muted}
              style={chatStyles.composerInput}
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={handleSend}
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
            onPress={handleSend}
            style={({ pressed }) => [chatStyles.sendButton, pressed && chatStyles.pressed]}
          >
            <Ionicons color={colors.onPrimary} name="paper-plane-outline" size={18} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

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
                onPress={() => handleSheetAction(action.key)}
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
