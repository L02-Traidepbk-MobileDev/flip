import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProtectedImage } from '../../components/ProtectedImage';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { useSession } from '../../services/session';
import { colors } from '../../theme/tokens';
import { matchStyles } from './MatchScreen.styles';

function AvatarPlaceholder({ label, tintBg }: { label: string; tintBg: string }) {
  const initial = label.trim().charAt(0).toUpperCase();
  return (
    <View
      style={[
        matchStyles.polaroidImage,
        { backgroundColor: tintBg, alignItems: 'center', justifyContent: 'center', gap: 6 },
      ]}
    >
      <Ionicons color={colors.primary} name="person" size={38} />
      {!!initial && (
        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.primary }}>{initial}</Text>
      )}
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
          <View style={matchStyles.polaroidRow}>
            <View style={[matchStyles.polaroidCard, matchStyles.polaroidLeft]}>
              {myAvatarUrl ? (
                <ProtectedImage
                  resizeMode="cover"
                  style={matchStyles.polaroidImage}
                  token={session?.token}
                  uri={myAvatarUrl}
                />
              ) : (
                <AvatarPlaceholder label={myName} tintBg="#FCE8EE" />
              )}
              <Text style={matchStyles.polaroidLabel}>Bạn</Text>
            </View>
            <View style={[matchStyles.polaroidCard, matchStyles.polaroidRight]}>
              {partnerAvatarUrl ? (
                <ProtectedImage
                  resizeMode="cover"
                  style={matchStyles.polaroidImage}
                  token={session?.token}
                  uri={partnerAvatarUrl}
                />
              ) : (
                <AvatarPlaceholder label={partnerName} tintBg="#EDEFF7" />
              )}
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
