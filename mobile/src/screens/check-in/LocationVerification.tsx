import * as Location from 'expo-location';
import { Button, Card, Copy, Screen, Title } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { api, type CheckInLocation, type Venue } from '../../services/api';
import { useSession } from '../../services/session';
import { useFeed } from '../../services/useFeed';
import { useRequest } from '../../services/useRequest';

export function LocationVerification({ navigation }: ScreenProps<'LocationVerification'>) {
    const token = useSession().session!.token;
    const venues = useFeed<Venue[]>('/locations', token);
    const { run, busy, error } = useRequest();

    function verify(locationId: string, demo: boolean) {
        void run(async () => {
            let coordinates = { latitude: 10.77, longitude: 106.66 };
            if (!demo) {
                const permission = await Location.requestForegroundPermissionsAsync();
                if (!permission.granted) throw new Error('Hãy cấp quyền vị trí để check-in.');
                const position = await Location.getCurrentPositionAsync({});
                coordinates = { latitude: position.coords.latitude, longitude: position.coords.longitude };
            }
            const input: CheckInLocation = { locationId, ...coordinates };
            await api('/locations/verify', token, input);
            navigation.navigate('CreateMoment', input);
        });
    }

    return (
        <Screen>
            <Title>Chọn địa điểm</Title>
            <Copy>Bạn cần ở trong bán kính 150 m để check-in.</Copy>
            {venues.data?.map((venue) => (
                <Card key={venue.id}>
                    <Copy>{venue.name}</Copy>
                    <Button label="Dùng vị trí hiện tại" disabled={busy} onPress={() => verify(venue.id, false)} />
                    <Button secondary label="Dùng tọa độ demo" disabled={busy} onPress={() => verify(venue.id, true)} />
                </Card>
            ))}
            {!!(error || venues.error) && <Copy error>{error || venues.error}</Copy>}
        </Screen>
    );
}
