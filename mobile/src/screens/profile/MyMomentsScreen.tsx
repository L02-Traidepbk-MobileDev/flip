import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ProtectedImage } from '../../components/ProtectedImage';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { deleteMomentApi, getCurrentMomentsApi, type MyMomentItem } from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { profileStyles } from './ProfileScreens.styles';

const FALLBACK_MOMENT_THUMB = require('../../../assets/auth/step2.png');

function formatRemaining(expiresAtIso: string): string {
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return '0p';
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}g ${minutes}p` : `${minutes}p`;
}

function buildFallbackMoments(venueName: string, venueId: string, count: number): MyMomentItem[] {
  const safeCount = Math.max(count, 1);
  return Array.from({ length: safeCount }, (_, idx) => {
    const minutesLeft = idx === 0 ? 72 : 108;
    return {
      id: `demo-moment-${idx + 1}`,
      photoUrl: '',
      caption: idx === 0 ? 'Khoảnh khắc vừa check-in' : 'Cùng học nhóm ở đây nhé!',
      venue: { id: venueId, name: venueName },
      publishedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + minutesLeft * 60000).toISOString(),
      status: 'active',
    };
  });
}

export function MyMomentsScreen({ route, navigation }: ScreenProps<'MyMoments'>) {
  const initialMomentId = route.params?.momentId ?? null;
  const { session, activeCheckin, setActiveCheckin } = useSession();
  const [moments, setMoments] = useState<MyMomentItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialMomentId);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorText, setErrorText] = useState('');

  const loadMoments = useCallback(async () => {
    const venueName = activeCheckin?.venue.name ?? 'Tòa H6 · ĐH Bách khoa';
    const venueId = activeCheckin?.venue.id ?? 'h6-bk';
    const fallbackCount = activeCheckin?.momentCount ?? 0;

    if (!session?.token) {
      setMoments(fallbackCount > 0 ? buildFallbackMoments(venueName, venueId, fallbackCount) : []);
      return;
    }

    setLoading(true);
    setErrorText('');
    try {
      const res = await getCurrentMomentsApi(session.token);
      const activeList = res.data.filter((m) => m.status === 'active');
      setMoments(activeList);
    } catch {
      if (fallbackCount > 0) {
        setMoments(buildFallbackMoments(venueName, venueId, fallbackCount));
      }
    } finally {
      setLoading(false);
    }
  }, [activeCheckin, session?.token]);

  useFocusEffect(
    useCallback(() => {
      void loadMoments();
    }, [loadMoments]),
  );

  const singleTarget =
    selectedId !== null
      ? moments.find((m) => m.id === selectedId) ?? null
      : moments.length === 1
        ? moments[0]
        : null;

  function handleAddMoment() {
    if (activeCheckin?.venue) {
      navigation.navigate('CaptureMoment', activeCheckin.venue);
      return;
    }
    navigation.navigate('LocationVerification');
  }

  async function handleDeleteMoment(momentId: string) {
    if (deleting) return;
    setDeleting(true);
    setErrorText('');
    try {
      if (session?.token && !momentId.startsWith('demo-')) {
        const res = await deleteMomentApi(momentId, session.token);
        if (!res.checkin) {
          setActiveCheckin(null);
          setMoments([]);
          navigation.goBack();
          return;
        }
        if (activeCheckin) {
          setActiveCheckin({
            venue: activeCheckin.venue,
            momentCount: res.checkin.activeMomentCount,
          });
        }
        const remaining = moments.filter((m) => m.id !== momentId);
        setMoments(remaining);
        setSelectedId(null);
      } else {
        const remaining = moments.filter((m) => m.id !== momentId);
        if (remaining.length === 0) {
          setActiveCheckin(null);
          setMoments([]);
          navigation.goBack();
          return;
        }
        if (activeCheckin) {
          setActiveCheckin({
            venue: activeCheckin.venue,
            momentCount: remaining.length,
          });
        }
        setMoments(remaining);
        setSelectedId(null);
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Không thể xóa Moment lúc này.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <CheckInScaffold
      headerRightSlot={<View style={{ width: 36 }} />}
      onBack={() => {
        if (selectedId && moments.length > 1) {
          setSelectedId(null);
          return;
        }
        navigation.goBack();
      }}
      title="Moment của tôi"
    >
      <View style={profileStyles.momentsBody}>
        {loading ? (
          <View style={profileStyles.momentsCenter}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : moments.length === 0 ? (
          <>
            <View style={profileStyles.momentsCenter}>
              <View style={profileStyles.multiMomentIconCircle}>
                <Ionicons color={colors.primary} name="images-outline" size={34} />
              </View>
              <Text style={profileStyles.momentsTitle}>Chưa có Moment nào</Text>
              <Text style={profileStyles.momentsSubtitle}>
                Hãy check-in và chia sẻ một khoảnh khắc để khám phá mọi người xung quanh.
              </Text>
            </View>
            <View style={profileStyles.momentsActions}>
              <Button label="Đăng Moment ngay" onPress={handleAddMoment} />
            </View>
          </>
        ) : singleTarget ? (
          <>
            <View style={profileStyles.momentsCenter}>
              <View style={profileStyles.singleMomentThumbWrap}>
                <ProtectedImage
                  fallbackSource={FALLBACK_MOMENT_THUMB}
                  resizeMode="cover"
                  style={profileStyles.singleMomentThumb}
                  token={session?.token}
                  uri={singleTarget.photoUrl || null}
                />
              </View>

              <Text style={profileStyles.momentsTitle}>Moment của bạn</Text>
              <Text style={profileStyles.momentsSubtitle}>
                {`Moment này còn ${formatRemaining(singleTarget.expiresAt)}.\nBạn có thể đăng thêm tại cùng địa điểm.`}
              </Text>

              {moments.length > 1 && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedId(null)}
                  style={({ pressed }) => [profileStyles.backToListLink, pressed && profileStyles.pressed]}
                >
                  <Text style={profileStyles.backToListText}>
                    Xem tất cả {moments.length} Moment
                  </Text>
                </Pressable>
              )}

              {!!errorText && <Text style={profileStyles.errorNote}>{errorText}</Text>}
            </View>

            <View style={profileStyles.momentsActions}>
              <Button label="Đăng thêm Moment" onPress={handleAddMoment} />
              <Button
                disabled={deleting}
                label={deleting ? 'Đang xóa...' : 'Xóa Moment'}
                onPress={() => void handleDeleteMoment(singleTarget.id)}
                secondary
              />
            </View>
          </>
        ) : (
          <>
            <View style={profileStyles.momentsCenter}>
              <View style={profileStyles.multiMomentIconCircle}>
                <Ionicons color={colors.primary} name="images-outline" size={34} />
              </View>

              <Text style={profileStyles.momentsTitle}>{moments.length} Moment đang hiển thị</Text>

              <View style={profileStyles.momentsList}>
                {moments.map((item, idx) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => setSelectedId(item.id)}
                    style={({ pressed }) => [profileStyles.momentItemRow, pressed && profileStyles.pressed]}
                  >
                    <View style={profileStyles.momentItemLeft}>
                      <View style={profileStyles.miniThumb}>
                        <ProtectedImage
                          fallbackSource={FALLBACK_MOMENT_THUMB}
                          resizeMode="cover"
                          style={profileStyles.miniThumbImage}
                          token={session?.token}
                          uri={item.photoUrl || null}
                        />
                      </View>
                      <Text style={profileStyles.momentItemText}>
                        Moment {idx + 1} · còn {formatRemaining(item.expiresAt)}
                      </Text>
                    </View>
                    <Ionicons color={colors.primary} name="chevron-forward" size={18} />
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={profileStyles.momentsActions}>
              <Button label="Đăng thêm Moment" onPress={handleAddMoment} />
              <Button
                label="Tiếp tục khám phá"
                onPress={() =>
                  navigation.navigate('Discovery', {
                    venueName: activeCheckin?.venue.name,
                  })
                }
                secondary
              />
            </View>
          </>
        )}
      </View>
    </CheckInScaffold>
  );
}
