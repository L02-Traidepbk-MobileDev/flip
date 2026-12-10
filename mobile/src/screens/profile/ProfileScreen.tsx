import { Button, Card, Copy, Screen, Title } from '../../components/ui';
import { api, type Moment } from '../../services/api';
import { useSession } from '../../services/session';
import { useFeed } from '../../services/useFeed';

export function ProfileScreen() {
  const { session, setSession } = useSession();
  const { data, error } = useFeed<Moment[]>('/history', session!.token);

  function logout() {
    void api('/auth/logout', session!.token, {}).catch(() => {});
    setSession(null);
  }

  return (
    <Screen>
      <Title>Hồ sơ</Title>
      <Copy>{session!.account}</Copy>
      <Button secondary label="Đăng xuất" onPress={logout} />
      <Title>Lịch sử check-in</Title>
      {!!error && <Copy error>{error}</Copy>}
      {data?.length === 0 && <Copy>Bạn chưa có check-in nào.</Copy>}
      {data?.map((moment) => (
        <Card key={moment.id}>
          <Copy>{moment.locationName} · {new Date(moment.createdAt).toLocaleString('vi-VN')}</Copy>
          <Copy>{moment.hidden ? 'Đã ẩn' : moment.caption || 'Không có caption'}</Copy>
        </Card>
      ))}
    </Screen>
  );
}
