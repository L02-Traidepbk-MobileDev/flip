import { Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProtectedImage } from '../../components/ProtectedImage';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { useSession } from '../../services/session';
import { matchStyles } from './MatchScreen.styles';

const leftPhoto = require('../../../assets/auth/step3.png');
const rightPhoto = require('../../../assets/auth/step2.png');

export function MatchScreen({ route, navigation }: ScreenProps<'Match'>) {
  const { session } = useSession();
  const partnerName = route.params?.partnerName ?? 'Thảo';
  const matchId = route.params?.matchId ?? 'match-thao';
  const partnerAvatarUrl = route.params?.partnerAvatarUrl;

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
              <Image resizeMode="cover" source={leftPhoto} style={matchStyles.polaroidImage} />
              <Text style={matchStyles.polaroidLabel}>Bạn</Text>
            </View>
            <View style={[matchStyles.polaroidCard, matchStyles.polaroidRight]}>
              <ProtectedImage
                fallbackSource={rightPhoto}
                resizeMode="cover"
                style={matchStyles.polaroidImage}
                token={session?.token}
                uri={partnerAvatarUrl}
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
