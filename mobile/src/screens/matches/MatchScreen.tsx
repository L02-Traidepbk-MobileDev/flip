import { Button, Copy, Screen, Title } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import type { Match } from '../../services/api';
import { useSession } from '../../services/session';
import { useFeed } from '../../services/useFeed';

export function MatchScreen({ navigation }: ScreenProps<'Match'>) {
    const { data, error } = useFeed<Match[]>('/matches', useSession().session!.token);

    return (
        <Screen>
            <Title>Kết nối của bạn</Title>
            {!!error && <Copy error>{error}</Copy>}
            {data?.length === 0 && <Copy>Bạn chưa có kết nối nào.</Copy>}
            {data?.map(({ id, createdAt }) => (
                <Button key={id} label={'Trò chuyện · ' + new Date(createdAt).toLocaleString('vi-VN')}
                    onPress={() => navigation.navigate('Chat', { matchId: id })} />
            ))}
        </Screen>
    );
}
