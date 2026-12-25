import { useCallback, useEffect, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserAvatar } from '../../components/UserAvatar';
import type { ScreenProps } from '../../navigation/types';
import {
  ApiError,
  blockUserApi,
  createIdempotencyKey,
  type ChatMessageItem,
  type ChatReportReason,
  getMatchApi,
  getMessagesApi,
  type PartnerProfile,
  reportMatchUserApi,
  sendMessageApi,
  unmatchApi,
} from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { chatStyles } from './ChatScreen.styles';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const QUICK_EMOJIS = ['😊', '😂', '❤️', '🥰', '👍', '🔥'];

const CHAT_REPORT_REASONS: { key: ChatReportReason; label: string }[] = [
  { key: 'inappropriate', label: 'Nội dung không phù hợp' },
  { key: 'harassment', label: 'Quấy rối hoặc thiếu tôn trọng' },
  { key: 'fake_or_spam', label: 'Tài khoản giả mạo / spam' },
];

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
  const [partnerProfile, setPartnerProfile] = useState<PartnerProfile | null>(null);

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [selectedReportReason, setSelectedReportReason] = useState<ChatReportReason | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<'report' | 'block' | 'unmatch' | null>(null);
  const [reportSuccessOpen, setReportSuccessOpen] = useState(false);
  const [blockSuccessOpen, setBlockSuccessOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // Same key when the same draft is sent again after an error, so the server never stores it twice.
  const pendingSend = useRef<{ content: string; key: string } | null>(null);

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
          partnerProfile
            ? Promise.resolve(null)
            : getMatchApi(token, matchId).catch(() => null),
        ]);
        if (matchRes?.partner) {
          setPartnerProfile(matchRes.partner);
          setPartnerName(matchRes.partner.displayName);
          if (matchRes.partner.avatarUrl) {
            setPartnerAvatarUrl(matchRes.partner.avatarUrl);
          }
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
    [matchId, partnerProfile, token],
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
      if (pendingSend.current?.content !== trimmed) {
        pendingSend.current = { content: trimmed, key: createIdempotencyKey() };
      }
      const sent = await sendMessageApi(token, matchId, trimmed, pendingSend.current.key);
      pendingSend.current = null;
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

  function requestUserReportConfirmation() {
    if (actionBusy || !selectedReportReason) return;
    setReportSheetOpen(false);
    setPendingConfirm('report');
  }

  async function executePendingAction() {
    if (actionBusy || !pendingConfirm || !token) return;
    const action = pendingConfirm;
    setActionBusy(true);
    setNotice('');
    try {
      if (action === 'report') {
        if (!selectedReportReason) return;
        await reportMatchUserApi(token, matchId, selectedReportReason);
        setPendingConfirm(null);
        setSelectedReportReason(null);
        setReportSuccessOpen(true);
        return;
      }
      if (action === 'block') {
        await blockUserApi(token, matchId);
        setPendingConfirm(null);
        setBlockSuccessOpen(true);
        return;
      }
      await unmatchApi(token, matchId);
      setPendingConfirm(null);
      navigation.navigate('ChatList', {
        removedId: matchId,
      });
    } catch (err) {
      setPendingConfirm(null);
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

  function handleSheetAction(key: 'report' | 'block' | 'unmatch') {
    if (actionBusy) return;
    setSheetOpen(false);
    if (!token) {
      setNotice('Cần đăng nhập để thực hiện thao tác này.');
      return;
    }

    if (key === 'report') {
      setSelectedReportReason(null);
      setNotice('');
      setReportSheetOpen(true);
      return;
    }

    setNotice('');
    setPendingConfirm(key);
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={chatStyles.chatShell}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, width: '100%' }}
      >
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
                <UserAvatar
                  name={partnerName || route.params.initial}
                  size={38}
                  token={token}
                  uri={partnerAvatarUrl}
                />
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
          {sending && <Text style={[chatStyles.metaTime, { textAlign: 'right' }]}>Đang gửi...</Text>}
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
      </KeyboardAvoidingView>

      <Modal
        animationType="slide"
        transparent
        visible={sheetOpen}
        onRequestClose={() => setSheetOpen(false)}
      >
        <Pressable onPress={() => setSheetOpen(false)} style={chatStyles.sheetBackdrop}>
          <Pressable onPress={() => {}} style={chatStyles.sheetContainer}>
            <View style={chatStyles.sheetHandle} />

            <View style={chatStyles.partnerProfileCard}>
              <View style={chatStyles.partnerAvatarRing}>
                <UserAvatar
                  name={partnerProfile?.displayName ?? (partnerName || route.params.initial)}
                  size={68}
                  token={token}
                  uri={partnerProfile?.avatarUrl ?? partnerAvatarUrl}
                />
              </View>
              <Text style={chatStyles.partnerNameTitle}>
                {partnerProfile?.displayName ?? (partnerName || 'Người dùng')}
              </Text>
              {!!partnerProfile?.bio && (
                <Text style={chatStyles.partnerBioText}>{partnerProfile.bio}</Text>
              )}
              {!!partnerProfile?.interests?.length && (
                <View style={chatStyles.partnerInterestsRow}>
                  {partnerProfile.interests.map((tag) => (
                    <View key={tag} style={chatStyles.partnerInterestChip}>
                      <Text style={chatStyles.partnerInterestText}>{tag}</Text>
                    </View>
                  ))}
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSheetOpen(false);
                  navigation.navigate('PartnerProfile', {
                    matchId,
                    partnerName: partnerProfile?.displayName ?? (partnerName || 'Người dùng'),
                    partnerAvatarUrl: partnerProfile?.avatarUrl ?? partnerAvatarUrl,
                    bio: partnerProfile?.bio ?? null,
                    interests: partnerProfile?.interests ?? [],
                  });
                }}
                style={({ pressed }) => [
                  {
                    marginTop: 8,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 10,
                    paddingHorizontal: 18,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: colors.primary,
                    backgroundColor: colors.primarySoft,
                    alignSelf: 'stretch',
                  },
                  pressed && chatStyles.pressed,
                ]}
              >
                <Ionicons color={colors.primary} name="person-outline" size={16} />
                <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 14 }}>
                  Xem thông tin cá nhân
                </Text>
              </Pressable>
            </View>

            <View style={chatStyles.sheetDivider} />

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

      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (!actionBusy) setReportSheetOpen(false);
        }}
        transparent
        visible={reportSheetOpen}
      >
        <Pressable
          onPress={() => {
            if (!actionBusy) setReportSheetOpen(false);
          }}
          style={chatStyles.sheetBackdrop}
        >
          <Pressable onPress={() => {}} style={chatStyles.reportSheet}>
            <View style={chatStyles.sheetHandle} />
            <Text style={chatStyles.reportTitle}>Tại sao bạn muốn báo cáo?</Text>

            {CHAT_REPORT_REASONS.map((option) => {
              const selected = selectedReportReason === option.key;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  disabled={actionBusy}
                  onPress={() => setSelectedReportReason(option.key)}
                  style={({ pressed }) => [
                    chatStyles.reportOptionRow,
                    selected && chatStyles.reportOptionRowSelected,
                    pressed && chatStyles.pressed,
                  ]}
                >
                  <View
                    style={[
                      chatStyles.reportRadioOuter,
                      selected && chatStyles.reportRadioOuterSelected,
                    ]}
                  >
                    {selected && <View style={chatStyles.reportRadioInner} />}
                  </View>
                  <Text
                    style={[
                      chatStyles.reportOptionText,
                      selected && chatStyles.reportOptionTextSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}

            <Pressable
              accessibilityRole="button"
              disabled={!selectedReportReason || actionBusy}
              onPress={requestUserReportConfirmation}
              style={({ pressed }) => [
                chatStyles.reportSubmitBtn,
                (!selectedReportReason || actionBusy) && chatStyles.reportSubmitBtnDisabled,
                pressed && selectedReportReason && !actionBusy && chatStyles.pressed,
              ]}
            >
              <Text
                style={[
                  chatStyles.reportSubmitText,
                  (!selectedReportReason || actionBusy) && chatStyles.reportSubmitTextDisabled,
                ]}
              >
                {actionBusy
                  ? 'Đang gửi báo cáo...'
                  : selectedReportReason
                    ? 'Gửi báo cáo'
                    : 'Chọn lý do để tiếp tục'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={actionBusy}
              onPress={() => setReportSheetOpen(false)}
              style={({ pressed }) => [chatStyles.reportCancelBtn, pressed && chatStyles.pressed]}
            >
              <Text style={chatStyles.reportCancelText}>Hủy</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => {
          if (!actionBusy) setPendingConfirm(null);
        }}
        transparent
        visible={pendingConfirm !== null}
      >
        <Pressable
          onPress={() => {
            if (!actionBusy) setPendingConfirm(null);
          }}
          style={chatStyles.successBackdrop}
        >
          <Pressable onPress={() => {}} style={chatStyles.successCard}>
            <View style={[chatStyles.successIconCircle, { backgroundColor: '#FFF0F5' }]}>
              <Ionicons
                color={colors.primary}
                name={
                  pendingConfirm === 'report'
                    ? 'flag-outline'
                    : pendingConfirm === 'block'
                      ? 'ban-outline'
                      : 'close-circle-outline'
                }
                size={26}
              />
            </View>
            <Text style={chatStyles.successTitle}>
              {pendingConfirm === 'report'
                ? 'Bạn chắc chắn muốn báo cáo?'
                : pendingConfirm === 'block'
                  ? 'Bạn chắc chắn muốn chặn?'
                  : 'Bạn chắc chắn muốn bỏ Match?'}
            </Text>
            <Text style={chatStyles.successBody}>
              {pendingConfirm === 'report'
                ? `Báo cáo đối với ${partnerName || 'người dùng này'} sẽ được gửi tới hệ thống kiểm duyệt.`
                : pendingConfirm === 'block'
                  ? `Bạn sẽ không còn nhìn thấy ${partnerName || 'người dùng này'} và cuộc trò chuyện sẽ bị đóng vĩnh viễn.`
                  : `Cuộc trò chuyện với ${partnerName || 'người dùng này'} sẽ bị đóng và ẩn vĩnh viễn.`}
            </Text>
            <View style={chatStyles.confirmBtnRow}>
              <Pressable
                accessibilityRole="button"
                disabled={actionBusy}
                onPress={() => setPendingConfirm(null)}
                style={({ pressed }) => [chatStyles.confirmCancelBtn, pressed && chatStyles.pressed]}
              >
                <Text style={chatStyles.confirmCancelText}>Hủy</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={actionBusy}
                onPress={() => void executePendingAction()}
                style={({ pressed }) => [
                  chatStyles.confirmActionBtn,
                  (pressed || actionBusy) && chatStyles.pressed,
                ]}
              >
                <Text style={chatStyles.confirmActionText}>
                  {actionBusy ? 'Đang xử lý...' : 'Xác nhận'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => setReportSuccessOpen(false)}
        transparent
        visible={reportSuccessOpen}
      >
        <Pressable
          onPress={() => setReportSuccessOpen(false)}
          style={chatStyles.successBackdrop}
        >
          <Pressable onPress={() => {}} style={chatStyles.successCard}>
            <View style={chatStyles.successIconCircle}>
              <Ionicons color={colors.success} name="checkmark-circle" size={30} />
            </View>
            <Text style={chatStyles.successTitle}>Đã gửi báo cáo thành công</Text>
            <Text style={chatStyles.successBody}>
              Cảm ơn bạn đã góp phần giữ cộng đồng Flip an toàn. Chúng tôi đã ghi nhận báo cáo đối với {partnerName || 'người dùng này'}.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setReportSuccessOpen(false)}
              style={({ pressed }) => [chatStyles.successBtn, pressed && chatStyles.pressed]}
            >
              <Text style={chatStyles.successBtnText}>Đã hiểu</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => {
          setBlockSuccessOpen(false);
          navigation.navigate('ChatList', { removedId: matchId });
        }}
        transparent
        visible={blockSuccessOpen}
      >
        <Pressable
          onPress={() => {
            setBlockSuccessOpen(false);
            navigation.navigate('ChatList', { removedId: matchId });
          }}
          style={chatStyles.successBackdrop}
        >
          <Pressable onPress={() => {}} style={chatStyles.successCard}>
            <View style={[chatStyles.successIconCircle, { backgroundColor: '#FFF0F5' }]}>
              <Ionicons color={colors.primary} name="ban-outline" size={28} />
            </View>
            <Text style={chatStyles.successTitle}>Đã chặn người dùng</Text>
            <Text style={chatStyles.successBody}>
              Bạn đã chặn {partnerName || 'người dùng này'}. Cuộc trò chuyện đã được đóng và hai bạn sẽ không còn nhìn thấy nhau trên Flip.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setBlockSuccessOpen(false);
                navigation.navigate('ChatList', { removedId: matchId });
              }}
              style={({ pressed }) => [chatStyles.successBtn, pressed && chatStyles.pressed]}
            >
              <Text style={chatStyles.successBtnText}>Đã hiểu</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
