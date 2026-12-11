import { useState } from 'react';
import { Image } from 'react-native';
import { Button, Card, Copy, Screen, Title } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { api, type Moment } from '../../services/api';
import { useSession } from '../../services/session';
import { useFeed } from '../../services/useFeed';
import { useRequest } from '../../services/useRequest';

type Discovery = { checkedIn: boolean; moments: Moment[] };
type OpenMoment = Moment & { photo: string };

export default function DiscoveryScreen({ navigation }: ScreenProps<'Discovery'>) {
    const token = useSession().session!.token;
    const feed = useFeed<Discovery>('/discoveries', token);
    const { busy, error, run } = useRequest();
    const [opened, setOpened] = useState<OpenMoment>();
    const [seen, setSeen] = useState<string[]>([]);
    const [matchId, setMatchId] = useState<string | null>(null);
    const next = feed.data?.moments.find((moment) => !seen.includes(moment.id));

    function open(id: string) {
        void run(async () => {
            const moment = await api<OpenMoment>('/moments/' + id + '/open', token, {});
            setOpened(moment);
            setSeen((ids) => [...ids, id]);
            feed.refresh();
        });
    }

    function respond(id: string, vote: 'like' | 'pass' | 'report') {
        void run(async () => {
            if (vote === 'report') {
                await api('/moments/' + id + '/report', token, {});
            } else {
                const result = await api<{ matchId: string | null }>('/moments/' + id + '/vote', token, { vote });
                setMatchId(result.matchId);
            }
            setOpened(undefined);
            feed.refresh();
        });
    }

    return (
        <Screen>
            <Title>Khám phá khoảnh khắc</Title>
            <Button secondary label="Kết nối" onPress={() => navigation.navigate('Match')} />
            <Button secondary label="Hồ sơ và lịch sử" onPress={() => navigation.navigate('Profile')} />
            {!!(error || feed.error) && <Copy error>{error || feed.error}</Copy>}
            {matchId && (
                <Card>
                    <Copy>Hai bạn đã thích khoảnh khắc của nhau.</Copy>
                    <Button label="Mở trò chuyện" onPress={() => {
                        navigation.navigate('Chat', { matchId });
                        setMatchId(null);
                    }} />
                </Card>
            )}
            {opened ? (
                <Card>
                    <Image accessibilityLabel="Ảnh khoảnh khắc" source={{ uri: opened.photo }} style={{ width: '100%', aspectRatio: 1 }} />
                    <Copy>{opened.caption || opened.locationName}</Copy>
                    <Button label="Thích" disabled={busy} onPress={() => respond(opened.id, 'like')} />
                    <Button secondary label="Bỏ qua" disabled={busy} onPress={() => respond(opened.id, 'pass')} />
                    <Button secondary label="Báo cáo ảnh" disabled={busy} onPress={() => respond(opened.id, 'report')} />
                    <Button secondary label="Đóng ảnh" disabled={busy} onPress={() => setOpened(undefined)} />
                </Card>
            ) : feed.data?.checkedIn === false ? (
                <Card>
                    <Copy>Check-in để khám phá khoảnh khắc cùng địa điểm.</Copy>
                    <Button label="Check-in ngay" onPress={() => navigation.navigate('LocationVerification')} />
                </Card>
            ) : next ? (
                <Card>
                    <Copy>{next.locationName} · Ảnh chỉ xem một lần</Copy>
                    <Button label="Mở khoảnh khắc" disabled={busy} onPress={() => open(next.id)} />
                </Card>
            ) : feed.data ? <Copy>Chưa có khoảnh khắc mới.</Copy> : null}
        </Screen>
    );
}
