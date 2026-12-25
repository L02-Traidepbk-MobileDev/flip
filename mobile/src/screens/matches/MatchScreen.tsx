import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProtectedImage } from '../../components/ProtectedImage';
import { getAvatarInitial } from '../../components/UserAvatar';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { getCurrentMomentsApi } from '../../services/api';
import { useSession } from '../../services/session';
import { colors, fonts } from '../../theme/tokens';
import { matchStyles } from './MatchScreen.styles';

function AvatarPlaceholder({ label, tintBg }: { label: string; tintBg: string }) {
  const initial = getAvatarInitial(label);
  return (
    <View
      style={[
        matchStyles.polaroidImage,
        { backgroundColor: tintBg, alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: 42, color: colors.primary }}>{initial}</Text>
    </View>
  );
}

export function MatchScreen({ route, navigation }: ScreenProps<'Match'>) {
  const { session } = useSession();
  const myName = session?.user?.displayName ?? session?.account ?? 'Bạn';
  const myAvatarUrl = session?.user?.avatarUrl ?? null;
  const partnerName = route.params?.partnerName ?? 'Người dùng';
  const matchId = route.params?.matchId ?? '';
  const partnerAvatarUrl = route.params?.partnerAvatarUrl ?? null;
  const partnerMomentUrl = route.params?.partnerMomentUrl ?? null;
  const [myMomentUrl, setMyMomentUrl] = useState<string | null>(route.params?.myMomentUrl ?? null);

  useEffect(() => {
    if (myMomentUrl || !session?.token) return;
    let cancelled = false;
    getCurrentMomentsApi(session.token)
      .then((res) => {
        if (!cancelled && res.data.length > 0) {
          setMyMomentUrl(res.data[0].photoUrl);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myMomentUrl, session?.token]);

  const leftPhotoUrl = myMomentUrl ?? myAvatarUrl;
  const rightPhotoUrl = partnerMomentUrl ?? partnerAvatarUrl;

  function handleStartChat() {
    navigation.reset({
      index: 1,
      routes: [
        { name: 'ChatList' },
        {
          name: 'Chat',
          params: {
            matchId,
            partnerName,
            initial: partnerName.charAt(0).toUpperCase(),
            partnerAvatarUrl,
          },
        },
      ],
    });
  }

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={matchStyles.shell}>
      <View style={matchStyles.container}>
        <View style={matchStyles.stage}>
          <Text style={matchStyles.matchTitle}>
            Bạn và <Text style={matchStyles.matchTitleName}>{partnerName}</Text> đã match với nhau
          </Text>

          <View style={matchStyles.polaroidRow}>
            <View style={[matchStyles.polaroidCard, matchStyles.polaroidLeft]}>
              <ProtectedImage
                fallbackElement={<AvatarPlaceholder label={myName} tintBg="#FCE8EE" />}
                resizeMode="cover"
                style={matchStyles.polaroidImage}
                token={session?.token}
                uri={leftPhotoUrl}
              />
              <Text style={matchStyles.polaroidLabel}>Bạn</Text>
            </View>
            <View style={[matchStyles.polaroidCard, matchStyles.polaroidRight]}>
              <ProtectedImage
                fallbackElement={<AvatarPlaceholder label={partnerName} tintBg="#EDEFF7" />}
                resizeMode="cover"
                style={matchStyles.polaroidImage}
                token={session?.token}
                uri={rightPhotoUrl}
              />
              <Text style={matchStyles.polaroidLabel}>{partnerName}</Text>
            </View>
          </View>

          <View style={matchStyles.copyBlock}>
            <View style={matchStyles.matchBadge}>
              <Text style={matchStyles.matchBadgeText}>Đã Match</Text>
            </View>
            <Text style={matchStyles.subtitle}>
              Cả hai đều muốn trò chuyện.{'\n'}Bắt đầu cuộc trò chuyện ngay nhé.
            </Text>
          </View>
        </View>

        <View style={matchStyles.actions}>
          <Button label="Bắt đầu chat" onPress={handleStartChat} />
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [matchStyles.laterButton, pressed && matchStyles.pressed]}
          >
            <Text style={matchStyles.laterText}>Để sau</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
