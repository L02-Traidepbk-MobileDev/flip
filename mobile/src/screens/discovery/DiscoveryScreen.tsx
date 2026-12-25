import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Animated, Modal, PanResponder, Pressable, Text, View } from 'react-native';
import { ProtectedImage } from '../../components/ProtectedImage';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import {
  ApiError,
  createIdempotencyKey,
  getCurrentCheckinApi,
  getDiscoveryDeckApi,
  type MomentReportReason,
  reactToMomentApi,
  reportMomentApi,
} from '../../services/api';
import { track } from '../../services/monitoring';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { checkInSharedStyles } from '../check-in/CheckInShared.styles';
import { discoveryStyles } from './DiscoveryScreen.styles';

type DeckItem = {
  id: string;
  authorName: string;
  caption: string;
  venueLabel: string;
  photoUrl?: string;
  expiresAt?: string;
};

const BACKDROP_CARD_LAYERS: {
  backgroundColor: string;
  borderColor: string;
  rotate: string;
  translateX: number;
  translateY: number;
}[] = [
  { backgroundColor: '#FFE6EE', borderColor: '#F7C6D6', rotate: '4deg', translateX: 7, translateY: -4 },
  { backgroundColor: '#EDEFF7', borderColor: '#D6DCF0', rotate: '-5deg', translateX: -7, translateY: 5 },
  { backgroundColor: '#FFF1F6', borderColor: '#F6CFD9', rotate: '7deg', translateX: 12, translateY: 4 },
  { backgroundColor: '#E7EBF5', borderColor: '#CFD6EB', rotate: '-8deg', translateX: -12, translateY: -3 },
  { backgroundColor: '#FCE4EC', borderColor: '#F1BDD0', rotate: '2.5deg', translateX: 4, translateY: 9 },
];

const SUGGESTED_CATEGORIES: { key: string; label: string; icon: 'cafe-outline' | 'book-outline' | 'business-outline' }[] = [
  { key: 'cafe', label: 'Quán cà phê', icon: 'cafe-outline' },
  { key: 'library', label: 'Thư viện', icon: 'book-outline' },
  { key: 'campus', label: 'Trong trường', icon: 'business-outline' },
];

const REPORT_REASONS: { key: MomentReportReason; label: string }[] = [
  { key: 'inappropriate', label: 'Nội dung không phù hợp' },
  { key: 'harassment', label: 'Quấy rối hoặc thiếu tôn trọng' },
  { key: 'spam', label: 'Spam / quảng cáo' },
];

function formatRemainingTime(expiresAtIso?: string, fallback?: string): string {
  if (!expiresAtIso) return fallback ?? '';
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return '0p';
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours}g ${minutes}p`;
  }
  return `${minutes}p`;
}

export default function DiscoveryScreen({ route, navigation }: ScreenProps<'Discovery'>) {
  const { session } = useSession();
  const venueName = route.params?.venueName ?? 'địa điểm hiện tại';
  const fromLikedNotification = route.params?.fromLikedNotification ?? false;
  const paramUnavailable = route.params?.unavailable ?? false;
  const focusMoment = route.params?.focusMoment;

  const [cards, setCards] = useState<DeckItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reacting, setReacting] = useState(false);
  const [likedIds, setLikedIds] = useState<ReadonlySet<string>>(new Set());
  const [requiresCheckin, setRequiresCheckin] = useState(false);
  const [restrictionMessage, setRestrictionMessage] = useState('');
  const [unavailable, setUnavailable] = useState(paramUnavailable);
  const [activeVenueLabel, setActiveVenueLabel] = useState(venueName);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [selectedReason, setSelectedReason] = useState<MomentReportReason | null>(null);
  const [reportConfirmOpen, setReportConfirmOpen] = useState(false);
  const [reportSuccessOpen, setReportSuccessOpen] = useState(false);
  // Moments already counted as viewed, so a reload does not count them again.
  const viewedIds = useRef(new Set<string>());
  const swipeX = useRef(new Animated.Value(0)).current;

  const swipeRotate = swipeX.interpolate({
    inputRange: [-180, 0, 180],
    outputRange: ['-8deg', '0deg', '8deg'],
    extrapolate: 'clamp',
  });

  useEffect(() => {
    swipeX.setValue(0);
  }, [currentIndex, swipeX]);

  const loadDeck = useCallback(async () => {
    if (!session?.token || paramUnavailable) {
      setCards([]);
      setNextCursor(null);
      setRequiresCheckin(false);
      setRestrictionMessage('');
      return;
    }

    setLoading(true);
    setRequiresCheckin(false);
    setRestrictionMessage('');
    setNotice('');
    setLoadError('');

    try {
      const [deckRes, checkinRes] = await Promise.all([
        getDiscoveryDeckApi(session.token),
        getCurrentCheckinApi(session.token).catch(() => null),
      ]);

      if (checkinRes?.checkin) {
        setActiveVenueLabel(checkinRes.checkin.venue.name);
      }

      // A Moment opened from a "like" notification goes first, without duplicates.
      const deck = focusMoment
        ? [focusMoment, ...deckRes.data.filter((item) => item.id !== focusMoment.id)]
        : deckRes.data;
      const mapped: DeckItem[] = deck.map((item) => ({
        id: item.id,
        authorName: 'Ẩn danh',
        caption: item.caption || 'Đang ở đây ngay lúc này ✨',
        venueLabel: item.venue.name,
        photoUrl: item.photoUrl,
        expiresAt: item.expiresAt,
      }));

      setCards(mapped);
      setNextCursor(deckRes.page.hasMore ? deckRes.page.nextCursor : null);
      setCurrentIndex(0);
      setUnavailable(false);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 403) {
          setCards([]);
          setNextCursor(null);
          setRequiresCheckin(true);
          if (error.code === 'ACCOUNT_RESTRICTED') {
            setRestrictionMessage('Tài khoản đang bị hạn chế nên chưa thể khám phá.');
          } else {
            setRestrictionMessage(
              error.message || 'Bạn cần check-in và có ít nhất 1 Moment đang hiển thị để khám phá.',
            );
          }
          return;
        }
        setNotice(error.message);
        setLoadError(error.message);
      } else {
        setCards([]);
        setNextCursor(null);
        setLoadError(error instanceof Error ? error.message : 'Không kết nối được máy chủ.');
      }
    } finally {
      setLoading(false);
    }
  }, [focusMoment, paramUnavailable, session?.token]);

  useFocusEffect(
    useCallback(() => {
      void loadDeck();
    }, [loadDeck]),
  );

  useEffect(() => {
    setUnavailable(paramUnavailable);
    if (fromLikedNotification) {
      setCurrentIndex(0);
      setNotice('');
    }
  }, [fromLikedNotification, paramUnavailable]);

  const currentMoment = cards[currentIndex];
  const currentLiked = !!currentMoment && likedIds.has(currentMoment.id);
  const emptyTitle = loadError
    ? 'Không tải được Moment'
    : cards.length > 0
      ? 'Đã xem hết Moment'
      : 'Chưa có Moment để khám phá';
  const remainingBehindCount = Math.max(0, cards.length - currentIndex - 1);
  const visibleBackdrops = BACKDROP_CARD_LAYERS.slice(
    0,
    Math.min(remainingBehindCount, BACKDROP_CARD_LAYERS.length),
  ).reverse();

  const loadMoreIfNeeded = useCallback(
    async (nextIdx: number) => {
      if (!session?.token || !nextCursor || loadingMore || nextIdx < cards.length) {
        return;
      }
      setLoadingMore(true);
      try {
        const res = await getDiscoveryDeckApi(session.token, nextCursor);
        const existingIds = new Set(cards.map((c) => c.id));
        const appended: DeckItem[] = res.data
          .filter((item) => !existingIds.has(item.id))
          .map((item) => ({
            id: item.id,
            authorName: 'Ẩn danh',
            caption: item.caption || 'Đang ở đây ngay lúc này ✨',
            venueLabel: item.venue.name,
            photoUrl: item.photoUrl,
            expiresAt: item.expiresAt,
          }));
        if (appended.length > 0) {
          setCards((prev) => [...prev, ...appended]);
        }
        setNextCursor(res.page.hasMore ? res.page.nextCursor : null);
      } catch (error) {
        setNextCursor(null);
        setLoadError(error instanceof Error ? error.message : 'Không kết nối được máy chủ.');
      } finally {
        setLoadingMore(false);
      }
    },
    [cards, loadingMore, nextCursor, session?.token],
  );

  // UC-09: a Like keeps the current card and turns the button red. The user moves on.
  async function handleLike() {
    if (!currentMoment || currentLiked || reacting || !session?.token) return;

    setReacting(true);
    try {
      const res = await reactToMomentApi(
        currentMoment.id,
        'like',
        session.token,
        createIdempotencyKey(),
      );

      setLikedIds((prev) => new Set(prev).add(currentMoment.id));
      setNotice('');

      if (res.matched && res.match) {
        navigation.navigate('Match', {
          partnerName: res.match.partner.displayName,
          matchId: res.match.id,
          partnerAvatarUrl: res.match.partner.avatarUrl ?? null,
          partnerMomentUrl: currentMoment.photoUrl,
        });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        setUnavailable(true);
      } else if (error instanceof ApiError) {
        setNotice(error.message);
      } else {
        setNotice('Không thể gửi lượt thích lúc này.');
      }
    } finally {
      setReacting(false);
    }
  }

  function advanceCard(message?: string) {
    if (reacting) return;

    const targetMoment = currentMoment;
    if (session?.token && targetMoment && !likedIds.has(targetMoment.id)) {
      void reactToMomentApi(
        targetMoment.id,
        'pass',
        session.token,
        createIdempotencyKey(),
      ).catch(() => undefined);
    }

    const nextIdx = currentIndex + 1;
    setNotice(message ?? '');
    setCurrentIndex(nextIdx);
    void loadMoreIfNeeded(nextIdx);
  }

  /** Counts a photo once it is on screen. A photo opened from a notification is not part of the deck. */
  function trackPhotoView() {
    if (!currentMoment || viewedIds.current.has(currentMoment.id)) return;
    viewedIds.current.add(currentMoment.id);
    const fromNotification = currentMoment.id === focusMoment?.id;
    const outsideDeck = focusMoment ? 1 : 0;
    track('discovery_photo_view', {
      position: fromNotification ? 1 : currentIndex + 1 - outsideDeck,
      deckSize: fromNotification ? 1 : cards.length - outsideDeck,
      fromNotification,
    });
  }

  function openReportSheet() {
    if (!currentMoment || reacting) return;
    setSelectedReason(null);
    setNotice('');
    setReportSheetOpen(true);
  }

  function requestReportConfirmation() {
    if (!currentMoment || !selectedReason || reacting) return;
    setReportSheetOpen(false);
    setReportConfirmOpen(true);
  }

  async function handleConfirmReport() {
    if (!currentMoment || !selectedReason || reacting || !session?.token) return;
    setReacting(true);
    try {
      await reportMomentApi(session.token, currentMoment.id, selectedReason);
      setReportConfirmOpen(false);
      setSelectedReason(null);
      const nextIdx = currentIndex + 1;
      setNotice('');
      setCurrentIndex(nextIdx);
      void loadMoreIfNeeded(nextIdx);
      setReportSuccessOpen(true);
    } catch (error) {
      setReportConfirmOpen(false);
      if (error instanceof ApiError && error.status === 404) {
        setUnavailable(true);
      } else if (error instanceof ApiError) {
        setNotice(error.message);
      } else {
        setNotice('Không thể gửi báo cáo lúc này.');
      }
    } finally {
      setReacting(false);
    }
  }

  function handleResetDeck() {
    setUnavailable(false);
    setNotice('');
    if (session?.token) {
      void loadDeck();
    } else {
      setCurrentIndex(0);
    }
  }

  const swipeHandlersRef = useRef({
    onLike: () => {},
    onPass: () => {},
  });
  swipeHandlersRef.current = {
    onLike: () => {
      void handleLike();
    },
    onPass: () => {
      advanceCard();
    },
  };

  const cardPanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => {
          swipeX.setValue(g.dx);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx > 85 || g.vx > 0.65) {
            Animated.spring(swipeX, {
              toValue: 0,
              useNativeDriver: true,
              damping: 18,
              stiffness: 220,
            }).start();
            swipeHandlersRef.current.onLike();
            return;
          }
          if (g.dx < -85 || g.vx < -0.65) {
            Animated.timing(swipeX, {
              toValue: -320,
              duration: 160,
              useNativeDriver: true,
            }).start(() => {
              swipeX.setValue(0);
              swipeHandlersRef.current.onPass();
            });
            return;
          }
          Animated.spring(swipeX, {
            toValue: 0,
            useNativeDriver: true,
            damping: 18,
            stiffness: 220,
          }).start();
        },
      }),
    [swipeX],
  );

  return (
    <CheckInScaffold
      activeTab="discovery"
      title="Khám phá"
    >
      <View style={discoveryStyles.content}>
        {loading ? (
          <View style={discoveryStyles.deckArea}>
            <View style={discoveryStyles.emptyCard}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={discoveryStyles.emptyTitle}>Đang tải Moment quanh bạn</Text>
              <Text style={discoveryStyles.emptyBody}>Vui lòng chờ trong giây lát...</Text>
            </View>
          </View>
        ) : requiresCheckin ? (
          <View style={discoveryStyles.emptyStateWrap}>
            <View style={discoveryStyles.emptyHero}>
              <View style={discoveryStyles.photoIllusWrap}>
                <View style={discoveryStyles.photoIllusAura} />
                <View style={discoveryStyles.photoIllusBack} />
                <View style={discoveryStyles.photoIllusFront}>
                  <Ionicons color={colors.onPrimary} name="image-outline" size={28} />
                </View>
                <Ionicons
                  color={colors.primary}
                  name="sparkles"
                  size={18}
                  style={discoveryStyles.photoIllusSpark}
                />
              </View>
              <Text style={discoveryStyles.emptyTitle}>Chưa có Moment để khám phá</Text>
              <Text style={discoveryStyles.emptyBody}>
                {restrictionMessage ||
                  'Hãy check-in tại một địa điểm gần bạn để chia sẻ Moment và khám phá những kết nối mới nhé!'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('LocationVerification')}
                style={({ pressed }) => [discoveryStyles.ctaPillBtn, pressed && checkInSharedStyles.pressed]}
              >
                <Ionicons color={colors.onPrimary} name="location" size={18} />
                <Text style={discoveryStyles.ctaPillText}>Check-in ngay</Text>
              </Pressable>
            </View>

            <View style={discoveryStyles.suggestCard}>
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('LocationVerification')}
                style={discoveryStyles.suggestHeader}
              >
                <Text style={discoveryStyles.suggestTitle}>Gợi ý cho bạn</Text>
                <Ionicons color={colors.text} name="chevron-forward" size={18} />
              </Pressable>
              <View style={discoveryStyles.suggestGrid}>
                {SUGGESTED_CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat.key}
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('LocationVerification')}
                    style={({ pressed }) => [discoveryStyles.suggestTile, pressed && checkInSharedStyles.pressed]}
                  >
                    <Ionicons color={colors.primary} name={cat.icon} size={20} />
                    <Text style={discoveryStyles.suggestTileLabel}>{cat.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        ) : unavailable ? (
          <View style={discoveryStyles.deckArea}>
            <View style={discoveryStyles.emptyCard}>
              <View style={discoveryStyles.emptyIconCircle}>
                <Ionicons color={colors.primary} name="time-outline" size={32} />
              </View>
              <Text style={discoveryStyles.emptyTitle}>Moment không còn khả dụng</Text>
              <Text style={discoveryStyles.emptyBody}>
                Moment của người này đã hết hạn. Không còn ảnh hợp lệ để Like lại.
              </Text>
              <View style={discoveryStyles.emptyActions}>
                <Button label="Khám phá Moment khác" onPress={handleResetDeck} />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('Notifications')}
                  style={({ pressed }) => [discoveryStyles.resetLink, pressed && checkInSharedStyles.pressed]}
                >
                  <Text style={discoveryStyles.resetLinkText}>Về Thông báo</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : currentMoment ? (
          <>
            {fromLikedNotification && (
              <View style={discoveryStyles.likedBanner}>
                <Ionicons color={colors.primary} name="sparkles" size={13} />
                <Text style={discoveryStyles.likedBannerText}>Moment của người đã Like bạn</Text>
              </View>
            )}

            <View style={discoveryStyles.deckArea}>
              {visibleBackdrops.map((layer, idx) => (
                <View
                  key={`backdrop-${idx}-${layer.rotate}`}
                  pointerEvents="none"
                  style={[
                    discoveryStyles.deckBackdropCard,
                    {
                      backgroundColor: layer.backgroundColor,
                      borderColor: layer.borderColor,
                      transform: [
                        { rotate: layer.rotate },
                        { translateX: layer.translateX },
                        { translateY: layer.translateY },
                      ],
                    },
                  ]}
                />
              ))}
              <Animated.View
                {...cardPanResponder.panHandlers}
                style={[
                  discoveryStyles.momentCardWrap,
                  {
                    transform: [{ translateX: swipeX }, { rotate: swipeRotate }],
                  },
                ]}
              >
                <Pressable
                  accessibilityLabel="Chuyển sang thẻ khoảnh khắc tiếp theo"
                  accessibilityRole="button"
                  onPress={() => advanceCard()}
                  style={discoveryStyles.momentCard}
                >
                  <View style={discoveryStyles.momentPhotoFrame}>
                    <ProtectedImage
                      accessibilityLabel={currentMoment.caption}
                      fallbackElement={
                        <View
                          accessibilityLabel={currentMoment.caption}
                          style={[
                            discoveryStyles.momentImage,
                            {
                              backgroundColor: '#2B1B22',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 8,
                            },
                          ]}
                        >
                          <Ionicons color="rgba(255,255,255,0.6)" name="image-outline" size={40} />
                          <Text style={{ color: 'rgba(255,255,255,0.72)', fontSize: 13 }}>
                            Không tải được ảnh khoảnh khắc
                          </Text>
                        </View>
                      }
                      onLoad={trackPhotoView}
                      resizeMode="cover"
                      style={discoveryStyles.momentImage}
                      token={session?.token}
                      uri={currentMoment.photoUrl}
                    />

                    <View style={discoveryStyles.topOverlayRow}>
                      <View style={discoveryStyles.overlayPill}>
                        <Ionicons color={colors.text} name="glasses-outline" size={14} />
                        <Text style={discoveryStyles.overlayPillText}>Ẩn danh</Text>
                      </View>
                      <View style={discoveryStyles.overlayPill}>
                        <Text style={discoveryStyles.overlayPillText}>
                          {currentIndex + 1} / {cards.length}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={discoveryStyles.polaroidFooter}>
                    <View style={discoveryStyles.polaroidMeta}>
                      <Text numberOfLines={2} style={discoveryStyles.captionText}>
                        {currentMoment.caption}
                      </Text>
                      <View style={discoveryStyles.locationPill}>
                        <Ionicons color={colors.primary} name="location" size={13} />
                        <Text numberOfLines={1} style={discoveryStyles.locationPillText}>
                          {route.params?.venueName ?? currentMoment.venueLabel}
                        </Text>
                      </View>
                    </View>
                    <View style={discoveryStyles.polaroidHeartWrap}>
                      <Ionicons
                        color={colors.primary}
                        name={currentLiked ? 'heart' : 'heart-outline'}
                        size={28}
                      />
                    </View>
                  </View>
                </Pressable>
              </Animated.View>
            </View>

            <View style={discoveryStyles.actionsSection}>
              <View style={discoveryStyles.actionsRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: reacting || currentLiked, selected: currentLiked }}
                  disabled={reacting || currentLiked}
                  onPress={() => void handleLike()}
                  style={({ pressed }) => [
                    discoveryStyles.actionItem,
                    (pressed || reacting) && checkInSharedStyles.pressed,
                  ]}
                >
                  <View style={[discoveryStyles.likeCircle, currentLiked && discoveryStyles.likeCircleActive]}>
                    <Ionicons
                      color={colors.onPrimary}
                      name="heart"
                      size={24}
                    />
                  </View>
                  <Text style={discoveryStyles.likeLabel}>
                    {reacting ? 'Đang gửi...' : currentLiked ? 'Đã Like' : 'Like'}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  disabled={reacting}
                  onPress={openReportSheet}
                  style={({ pressed }) => [discoveryStyles.actionItem, pressed && checkInSharedStyles.pressed]}
                >
                  <View style={discoveryStyles.reportCircle}>
                    <Ionicons color={colors.text} name="flag-outline" size={22} />
                  </View>
                  <Text style={discoveryStyles.reportLabel}>Báo cáo</Text>
                </Pressable>
              </View>

              <View style={discoveryStyles.feedbackSlot}>
                {!!notice && <Text style={discoveryStyles.feedbackText}>{notice}</Text>}
              </View>
            </View>
          </>
        ) : (
          <View style={discoveryStyles.emptyStateWrap}>
            <View style={discoveryStyles.emptyHero}>
              <View style={discoveryStyles.photoIllusWrap}>
                <View style={discoveryStyles.photoIllusAura} />
                <View style={discoveryStyles.photoIllusBack} />
                <View style={discoveryStyles.photoIllusFront}>
                  <Ionicons color={colors.onPrimary} name="image-outline" size={28} />
                </View>
                <Ionicons
                  color={colors.primary}
                  name="sparkles"
                  size={18}
                  style={discoveryStyles.photoIllusSpark}
                />
              </View>
              <Text style={discoveryStyles.emptyTitle}>{emptyTitle}</Text>
              <Text style={discoveryStyles.emptyBody}>
                {loadingMore
                  ? 'Đang tải thêm khoảnh khắc mới...'
                  : loadError || (cards.length > 0
                    ? 'Bạn đã xem hết Moment ở đây. Tải lại sau để xem Moment mới nhé!'
                    : 'Chưa có ai đăng Moment ở đây. Tải lại sau hoặc check-in nơi khác nhé!')}
              </Text>
              {!loadError && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('LocationVerification')}
                  style={({ pressed }) => [discoveryStyles.ctaPillBtn, pressed && checkInSharedStyles.pressed]}
                >
                  <Ionicons color={colors.onPrimary} name="location" size={18} />
                  <Text style={discoveryStyles.ctaPillText}>Check-in ngay</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={handleResetDeck}
                style={({ pressed }) => [discoveryStyles.resetLink, pressed && checkInSharedStyles.pressed]}
              >
                <Text style={discoveryStyles.resetLinkText}>{loadError ? 'Thử lại' : 'Tải lại thẻ bài'}</Text>
              </Pressable>
            </View>

            <View style={discoveryStyles.suggestCard}>
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('LocationVerification')}
                style={discoveryStyles.suggestHeader}
              >
                <Text style={discoveryStyles.suggestTitle}>Gợi ý cho bạn</Text>
                <Ionicons color={colors.text} name="chevron-forward" size={18} />
              </Pressable>
              <View style={discoveryStyles.suggestGrid}>
                {SUGGESTED_CATEGORIES.map((cat) => (
                  <Pressable
                    key={cat.key}
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('LocationVerification')}
                    style={({ pressed }) => [discoveryStyles.suggestTile, pressed && checkInSharedStyles.pressed]}
                  >
                    <Ionicons color={colors.primary} name={cat.icon} size={20} />
                    <Text style={discoveryStyles.suggestTileLabel}>{cat.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        )}
      </View>

      <Modal
        animationType="slide"
        onRequestClose={() => {
          if (!reacting) setReportSheetOpen(false);
        }}
        transparent
        visible={reportSheetOpen}
      >
        <Pressable
          onPress={() => {
            if (!reacting) setReportSheetOpen(false);
          }}
          style={discoveryStyles.modalBackdrop}
        >
          <Pressable onPress={() => {}} style={discoveryStyles.reportSheet}>
            <View style={discoveryStyles.sheetHandle} />
            <Text style={discoveryStyles.reportTitle}>Tại sao bạn muốn báo cáo?</Text>

            {REPORT_REASONS.map((option) => {
              const selected = selectedReason === option.key;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  disabled={reacting}
                  onPress={() => setSelectedReason(option.key)}
                  style={({ pressed }) => [
                    discoveryStyles.reportOptionRow,
                    selected && discoveryStyles.reportOptionRowSelected,
                    pressed && checkInSharedStyles.pressed,
                  ]}
                >
                  <View
                    style={[
                      discoveryStyles.reportRadioOuter,
                      selected && discoveryStyles.reportRadioOuterSelected,
                    ]}
                  >
                    {selected && <View style={discoveryStyles.reportRadioInner} />}
                  </View>
                  <Text
                    style={[
                      discoveryStyles.reportOptionText,
                      selected && discoveryStyles.reportOptionTextSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}

            <Pressable
              accessibilityRole="button"
              disabled={!selectedReason || reacting}
              onPress={requestReportConfirmation}
              style={({ pressed }) => [
                discoveryStyles.reportSubmitBtn,
                (!selectedReason || reacting) && discoveryStyles.reportSubmitBtnDisabled,
                pressed && selectedReason && !reacting && checkInSharedStyles.pressed,
              ]}
            >
              <Text
                style={[
                  discoveryStyles.reportSubmitText,
                  (!selectedReason || reacting) && discoveryStyles.reportSubmitTextDisabled,
                ]}
              >
                {reacting
                  ? 'Đang gửi báo cáo...'
                  : selectedReason
                    ? 'Gửi báo cáo'
                    : 'Chọn lý do để tiếp tục'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={reacting}
              onPress={() => setReportSheetOpen(false)}
              style={({ pressed }) => [discoveryStyles.reportCancelBtn, pressed && checkInSharedStyles.pressed]}
            >
              <Text style={discoveryStyles.reportCancelText}>Hủy</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => {
          if (!reacting) setReportConfirmOpen(false);
        }}
        transparent
        visible={reportConfirmOpen}
      >
        <Pressable
          onPress={() => {
            if (!reacting) setReportConfirmOpen(false);
          }}
          style={discoveryStyles.successBackdrop}
        >
          <Pressable onPress={() => {}} style={discoveryStyles.successCard}>
            <View style={[discoveryStyles.successIconCircle, { backgroundColor: '#FFF0F5' }]}>
              <Ionicons color={colors.primary} name="flag-outline" size={26} />
            </View>
            <Text style={discoveryStyles.successTitle}>Bạn chắc chắn muốn báo cáo?</Text>
            <Text style={discoveryStyles.successBody}>
              Khoảnh khắc này sẽ bị ẩn khỏi màn hình của bạn và được gửi tới hệ thống kiểm duyệt.
            </Text>
            <View style={discoveryStyles.confirmBtnRow}>
              <Pressable
                accessibilityRole="button"
                disabled={reacting}
                onPress={() => setReportConfirmOpen(false)}
                style={({ pressed }) => [discoveryStyles.confirmCancelBtn, pressed && checkInSharedStyles.pressed]}
              >
                <Text style={discoveryStyles.confirmCancelText}>Hủy</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={reacting}
                onPress={() => void handleConfirmReport()}
                style={({ pressed }) => [
                  discoveryStyles.confirmActionBtn,
                  (pressed || reacting) && checkInSharedStyles.pressed,
                ]}
              >
                <Text style={discoveryStyles.confirmActionText}>
                  {reacting ? 'Đang gửi...' : 'Xác nhận'}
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
          style={discoveryStyles.successBackdrop}
        >
          <Pressable onPress={() => {}} style={discoveryStyles.successCard}>
            <View style={discoveryStyles.successIconCircle}>
              <Ionicons color={colors.success} name="checkmark-circle" size={30} />
            </View>
            <Text style={discoveryStyles.successTitle}>Đã gửi báo cáo thành công</Text>
            <Text style={discoveryStyles.successBody}>
              Cảm ơn bạn đã góp phần giữ cộng đồng Flip an toàn. Khoảnh khắc này đã được ẩn khỏi màn hình của bạn.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setReportSuccessOpen(false)}
              style={({ pressed }) => [discoveryStyles.successBtn, pressed && checkInSharedStyles.pressed]}
            >
              <Text style={discoveryStyles.successBtnText}>Đã hiểu</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </CheckInScaffold>
  );
}
