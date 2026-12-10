import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Image, Platform } from 'react-native';
import { Button, Copy, Field, Screen, Title } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { api } from '../../services/api';
import { useSession } from '../../services/session';
import { useRequest } from '../../services/useRequest';

export function CreateMomentScreen({ route, navigation }: ScreenProps<'CreateMoment'>) {
    const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>();
    const [caption, setCaption] = useState('');
    const token = useSession().session!.token;
    const { busy, error, run } = useRequest();

    function choosePhoto(camera: boolean) {
        void run(async () => {
            if (camera && Platform.OS !== 'web') {
                const permission = await ImagePicker.requestCameraPermissionsAsync();
                if (!permission.granted) throw new Error('Hãy cấp quyền camera.');
            }
            const result = camera
                ? await ImagePicker.launchCameraAsync({ quality: 0.75 })
                : await ImagePicker.launchImageLibraryAsync({ quality: 0.75 });
            if (result.canceled) return;
            const selected = result.assets[0];
            const mime = selected.file?.type || selected.mimeType;
            if (mime && !['image/jpeg', 'image/png'].includes(mime)) throw new Error('Chọn ảnh JPEG hoặc PNG.');
            if ((selected.file?.size ?? selected.fileSize ?? 0) > 2 * 1024 * 1024) throw new Error('Ảnh tối đa 2 MB.');
            setPhoto(selected);
        });
    }

    function publish() {
        if (!photo) return;
        void run(async () => {
            const { locationId, latitude, longitude } = route.params;
            const form = new FormData();
            form.append('locationId', locationId);
            form.append('latitude', String(latitude));
            form.append('longitude', String(longitude));
            form.append('caption', caption);
            if (Platform.OS === 'web') {
                const file = photo.file ?? await (await fetch(photo.uri)).blob();
                form.append('photo', file, photo.fileName ?? 'moment.jpg');
            } else {
                const type = photo.mimeType || (/\.png$/i.test(photo.fileName ?? photo.uri) ? 'image/png' : 'image/jpeg');
                const nativeFile = { uri: photo.uri, type, name: photo.fileName || (type === 'image/png' ? 'moment.png' : 'moment.jpg') };
                form.append('photo', nativeFile as unknown as Blob);
            }
            await api('/check-ins', token, form);
            navigation.reset({ index: 0, routes: [{ name: 'Discovery' }] });
        });
    }

    return (
        <Screen>
            <Title>Khoảnh khắc của bạn</Title>
            {photo && <Image accessibilityLabel="Ảnh xem trước" source={{ uri: photo.uri }} style={{ width: '100%', aspectRatio: 1, borderRadius: 20 }} />}
            {Platform.OS !== 'web' && <Button secondary label="Chụp ảnh" disabled={busy} onPress={() => choosePhoto(true)} />}
            <Button secondary label="Chọn ảnh JPEG hoặc PNG" disabled={busy} onPress={() => choosePhoto(false)} />
            <Field accessibilityLabel="Caption" placeholder="Caption" value={caption} onChangeText={setCaption} />
            <Copy>{[...caption].length}/50 ký tự</Copy>
            {!!error && <Copy error>{error}</Copy>}
            <Button label={busy ? 'Đang xử lý…' : 'Đăng khoảnh khắc'} disabled={!photo || busy || [...caption].length > 50} onPress={publish} />
        </Screen>
    );
}
