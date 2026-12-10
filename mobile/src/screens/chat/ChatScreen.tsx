import { useState } from 'react';
import { Button, Card, Copy, Field, Screen, Title } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { api, type Message } from '../../services/api';
import { useSession } from '../../services/session';
import { useFeed } from '../../services/useFeed';
import { useRequest } from '../../services/useRequest';

export function ChatScreen({ route }: ScreenProps<'Chat'>) {
    const token = useSession().session!.token;
    const path = '/matches/' + route.params.matchId + '/messages';
    const feed = useFeed<Message[]>(path, token);
    const [text, setText] = useState('');
    const { busy, error, run } = useRequest();

    function send() {
        if (!text.trim()) return;
        void run(async () => {
            await api(path, token, { text });
            setText('');
            feed.refresh();
        });
    }

    return (
        <Screen>
            <Title>Trò chuyện</Title>
            {feed.data?.length === 0 && <Copy>Gửi lời chào đầu tiên.</Copy>}
            {feed.data?.map((message) => (
                <Card key={message.id}><Copy>{message.mine ? 'Bạn' : 'Kết nối'} · {message.text}</Copy></Card>
            ))}
            {!!(error || feed.error) && <Copy error>{error || feed.error}</Copy>}
            <Field accessibilityLabel="Tin nhắn" placeholder="Nhập tin nhắn" value={text} maxLength={500} onChangeText={setText} editable={!busy} onSubmitEditing={send} />
            <Button label="Gửi" disabled={busy || !text.trim()} onPress={send} />
        </Screen>
    );
}
