import { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { UserAvatar } from '../../components/UserAvatar';
import type { ScreenProps } from '../../navigation/types';
import { getMatchApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors, fonts, radius, spacing } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { profileStyles } from './ProfileScreens.styles';

function formatMatchedDate(iso: string | null): string {
  if (!iso) return 'Đang kết nối cùng bạn';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Đang kết nối cùng bạn';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `Đã match lúc ${hh}:${mm} · ${dd}/${mo}`;
}

export function PartnerProfileScreen({ route, navigation }: ScreenProps<'PartnerProfile'>) {
  const { session } = useSession();
  const { matchId } = route.params;

  const [displayName, setDisplayName] = useState(route.params.partnerName);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(route.params.partnerAvatarUrl ?? null);
  const [bio, setBio] = useState<string | null>(route.params.bio ?? null);
  const [interests, setInterests] = useState<string[]>(route.params.interests ?? []);
  const [matchedAt, setMatchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(session?.token && matchId));

  useEffect(() => {
    if (!session?.token || !matchId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getMatchApi(session.token, matchId)
      .then((res) => {
        if (cancelled) return;
        if (res.createdAt) {
          setMatchedAt(res.createdAt);
        }
        if (res.partner) {
          setDisplayName(res.partner.displayName);
          setAvatarUrl(res.partner.avatarUrl ?? null);
          setBio(res.partner.bio ?? null);
          setInterests(res.partner.interests ?? []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchId, session?.token]);

  const myInterestSet = useMemo(
    () => new Set((session?.user?.interests ?? []).map((t) => t.trim().toLowerCase())),
    [session?.user?.interests],
  );

  const sharedCount = useMemo(
    () => interests.filter((t) => myInterestSet.has(t.trim().toLowerCase())).length,
    [interests, myInterestSet],
  );

  return (
    <CheckInScaffold
      headerRightSlot={<View style={{ width: 36 }} />}
      hideBottomBar
      onBack={() => navigation.goBack()}
      title="Thông tin cá nhân"
    >
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[profileStyles.scrollContent, styles.scrollBody]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.heroCard}>
            <View style={styles.avatarRingLarge}>
              <UserAvatar
                name={displayName}
                size={76}
                token={session?.token}
                uri={avatarUrl}
              />
            </View>
            <Text style={styles.heroName}>{displayName}</Text>
            <View style={styles.matchPill}>
              <Text style={styles.matchPillText}>{formatMatchedDate(matchedAt)}</Text>
            </View>
            {loading && <ActivityIndicator color={colors.primary} size="small" style={{ marginTop: 4 }} />}
          </View>

          <View style={styles.infoCard}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardIconCircle}>
                <Ionicons color={colors.primary} name="person-outline" size={17} />
              </View>
              <Text style={styles.cardTitle}>Giới thiệu bản thân</Text>
            </View>
            <Text style={bio ? styles.bioText : styles.emptyText}>
              {bio || 'Người dùng chưa cập nhật lời giới thiệu.'}
            </Text>
          </View>

          <View style={styles.infoCard}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardIconCircle}>
                <Ionicons color={colors.primary} name="heart-outline" size={17} />
              </View>
              <Text style={styles.cardTitle}>Sở thích</Text>
              {sharedCount > 0 && (
                <View style={styles.sharedBadge}>
                  <Text style={styles.sharedBadgeText}>{sharedCount} điểm chung</Text>
                </View>
              )}
            </View>

            {interests.length > 0 ? (
              <View style={styles.chipGrid}>
                {interests.map((tag) => {
                  const isShared = myInterestSet.has(tag.trim().toLowerCase());
                  return (
                    <View
                      key={tag}
                      style={[styles.interestChip, isShared && styles.interestChipShared]}
                    >
                      <Text style={[styles.interestText, isShared && styles.interestTextShared]}>
                        {tag}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.emptyText}>Người dùng chưa cập nhật sở thích.</Text>
            )}
          </View>
        </ScrollView>
      </View>
    </CheckInScaffold>
  );
}

const styles = StyleSheet.create({
  scrollBody: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md + 2,
    alignItems: 'center',
    gap: spacing.xs + 2,
    shadowColor: '#2B1F24',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  avatarRingLarge: {
    padding: 3,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  heroName: {
    fontFamily: fonts.bold,
    fontSize: 19,
    lineHeight: 25,
    color: colors.text,
    marginTop: 4,
    textAlign: 'center',
  },
  matchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  matchPillText: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
    color: colors.primary,
  },
  infoCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md + 2,
    gap: spacing.sm + 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardIconCircle: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
    flex: 1,
  },
  sharedBadge: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sharedBadgeText: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
    color: colors.primary,
  },
  bioText: {
    fontFamily: fonts.regular,
    fontSize: 14.5,
    lineHeight: 22,
    color: colors.text,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    fontStyle: 'italic',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  interestChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  interestChipShared: {
    backgroundColor: colors.primary,
  },
  interestText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primary,
  },
  interestTextShared: {
    color: colors.onPrimary,
  },
});
