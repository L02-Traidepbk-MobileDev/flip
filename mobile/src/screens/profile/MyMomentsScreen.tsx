import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { confirmAction } from '../../components/confirmAction';
import { ProtectedImage } from '../../components/ProtectedImage';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import {
  ApiError,
  cancelCheckinApi,
  deleteMomentApi,
  getCurrentMomentsApi,
  type MyMomentItem,
} from '../../services/api';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { profileStyles } from './ProfileScreens.styles';

function formatCheckinTime(publishedAtIso: string, expiresAtIso: string, status: MyMomentItem['status']): string {
  const published = new Date(publishedAtIso);
  let datePart = '';
  if (Number.isFinite(published.getTime())) {
    const hh = String(published.getHours()).padStart(2, '0');
    const mm = String(published.getMinutes()).padStart(2, '0');
    const dd = String(published.getDate()).padStart(2, '0');
    const mo = String(published.getMonth() + 1).padStart(2, '0');
    datePart = `${hh}:${mm} · ${dd}/${mo}`;
  }

  if (status !== 'active') {
    return datePart ? `${datePart} · Đã hết hạn` : 'Đã hết hạn';
  }

  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return datePart ? `${datePart} · Đã hết hạn` : 'Đã hết hạn';
  }
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const remaining = hours > 0 ? `còn ${hours}g ${minutes}p` : `còn ${minutes}p`;
  return datePart ? `${datePart} · ${remaining}` : remaining;
}

export function MyMomentsScreen({ navigation }: ScreenProps<'MyMoments'>) {
  const { session, activeCheckin, setActiveCheckin } = useSession();
  const [moments, setMoments] = useState<MyMomentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [endingCheckin, setEndingCheckin] = useState(false);
  const [errorText, setErrorText] = useState('');

  const loadMoments = useCallback(
    async (isRefresh = false) => {
      if (!session?.token) {
        setMoments([]);
        return;
      }

      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorText('');
      try {
        const res = await getCurrentMomentsApi(session.token);
        setMoments(res.data);
      } catch (err) {
        setMoments([]);
        setErrorText(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Không tải được lịch sử Moment.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [session?.token],
  );

  useFocusEffect(
    useCallback(() => {
      void loadMoments(false);
    }, [loadMoments]),
  );

  function handleAddMoment() {
    if (activeCheckin?.venue) {
      navigation.navigate('CaptureMoment', activeCheckin.venue);
      return;
    }
    navigation.navigate('LocationVerification');
  }

  async function handleEndCheckin() {
    if (endingCheckin || !session?.token) return;
    setEndingCheckin(true);
    setErrorText('');
    try {
      await cancelCheckinApi(session.token);
      setActiveCheckin(null);
      setMoments([]);
    } catch (err) {
      setErrorText(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Không thể kết thúc check-in lúc này.',
      );
    } finally {
      setEndingCheckin(false);
    }
  }

  async function handleDeleteMoment(momentId: string) {
    if (deletingId || !session?.token) return;
    setDeletingId(momentId);
    setErrorText('');
    try {
      const res = await deleteMomentApi(momentId, session.token);
      const remaining = moments.filter((m) => m.id !== momentId);
      setMoments(remaining);

      if (!res.checkin) {
        setActiveCheckin(null);
      } else if (activeCheckin) {
        setActiveCheckin({
          venue: activeCheckin.venue,
          momentCount: res.checkin.activeMomentCount,
        });
      }
    } catch (err) {
      setErrorText(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Không thể xóa Moment lúc này.',
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <CheckInScaffold
      headerRightSlot={<View style={{ width: 36 }} />}
      hideBottomBar
      onBack={() => navigation.goBack()}
      title="Lịch sử Moment"
    >
      <View style={profileStyles.momentsBody}>
        {loading && moments.length === 0 ? (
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
                Hãy check-in tại một địa điểm gần bạn và đăng Moment đầu tiên nhé.
              </Text>
              {!!errorText && <Text style={profileStyles.errorNote}>{errorText}</Text>}
            </View>
            <View style={profileStyles.momentsActions}>
              <Button label="Đăng Moment mới" onPress={handleAddMoment} />
            </View>
          </>
        ) : (
          <>
            {!!errorText && <Text style={profileStyles.errorNote}>{errorText}</Text>}
            <ScrollView
              contentContainerStyle={profileStyles.momentHistoryListContent}
              refreshControl={
                <RefreshControl
                  colors={[colors.primary]}
                  onRefresh={() => void loadMoments(true)}
                  refreshing={refreshing}
                  tintColor={colors.primary}
                />
              }
              showsVerticalScrollIndicator={false}
              style={profileStyles.momentHistoryList}
            >
              {moments.map((moment) => {
                const isDeletingThis = deletingId === moment.id;
                return (
                  <View key={moment.id} style={profileStyles.momentHistoryRow}>
                    <View style={profileStyles.momentHistoryThumbWrap}>
                      <ProtectedImage
                        fallbackElement={
                          <Ionicons color={colors.primary} name="image-outline" size={24} />
                        }
                        resizeMode="cover"
                        style={profileStyles.momentHistoryThumb}
                        token={session?.token}
                        uri={moment.photoUrl}
                      />
                    </View>

                    <View style={profileStyles.momentHistoryMeta}>
                      <Text numberOfLines={1} style={profileStyles.momentHistoryVenue}>
                        {moment.venue.name}
                      </Text>
                      <View style={profileStyles.momentHistoryTimeRow}>
                        <Ionicons color={colors.muted} name="time-outline" size={13} />
                        <Text numberOfLines={1} style={profileStyles.momentHistoryTime}>
                          {formatCheckinTime(moment.publishedAt, moment.expiresAt, moment.status)}
                        </Text>
                      </View>
                      {!!moment.caption && (
                        <Text numberOfLines={1} style={profileStyles.momentHistoryCaption}>
                          {moment.caption}
                        </Text>
                      )}
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {moment.status === 'active' && (
                        <Pressable
                          accessibilityLabel={`Kết thúc check-in tại ${moment.venue.name}`}
                          accessibilityRole="button"
                          disabled={endingCheckin || deletingId !== null}
                          onPress={() =>
                            confirmAction(
                              'Kết thúc check-in?',
                              'Bạn có chắc chắn muốn dừng check-in hiện tại không? Các Moment tại địa điểm này sẽ ngừng hiển thị trên Khám phá.',
                              'Kết thúc',
                              () => void handleEndCheckin(),
                            )
                          }
                          style={({ pressed }) => [
                            profileStyles.momentDeleteBtn,
                            (pressed || endingCheckin || deletingId !== null) && profileStyles.pressed,
                          ]}
                        >
                          {endingCheckin ? (
                            <ActivityIndicator color={colors.primary} size="small" />
                          ) : (
                            <Ionicons color={colors.primary} name="stop-circle-outline" size={19} />
                          )}
                        </Pressable>
                      )}

                      <Pressable
                        accessibilityLabel={`Xóa Moment tại ${moment.venue.name}`}
                        accessibilityRole="button"
                        disabled={endingCheckin || deletingId !== null}
                        onPress={() =>
                          confirmAction(
                            'Xóa Moment này?',
                            'Bạn có chắc chắn muốn xóa Moment này không? Moment sẽ bị gỡ khỏi Khám phá và không thể khôi phục.',
                            'Xóa',
                            () => void handleDeleteMoment(moment.id),
                          )
                        }
                        style={({ pressed }) => [
                          profileStyles.momentDeleteBtn,
                          (pressed || endingCheckin || deletingId !== null) && profileStyles.pressed,
                        ]}
                      >
                        {isDeletingThis ? (
                          <ActivityIndicator color={colors.primary} size="small" />
                        ) : (
                          <Ionicons color={colors.primary} name="trash-outline" size={18} />
                        )}
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <View style={profileStyles.momentsActions}>
              <Button label="Đăng thêm Moment" onPress={handleAddMoment} />
            </View>
          </>
        )}
      </View>
    </CheckInScaffold>
  );
}
