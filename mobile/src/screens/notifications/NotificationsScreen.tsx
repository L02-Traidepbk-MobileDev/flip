import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { CheckInScaffold } from '../check-in/CheckInShared';
import { checkInSharedStyles } from '../check-in/CheckInShared.styles';
import { notificationsStyles } from './NotificationsScreen.styles';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

type NotificationItem = {
  id: string;
  title: string;
  subtitle: string;
  time: string;
  icon: IoniconName;
  iconColor: string;
  badgeBg: string;
  highlighted?: boolean;
  action: 'liked-moment' | 'mutual-match' | 'discovery' | 'expired' | 'check-in' | 'info';
};

const NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n1',
    title: 'Có người Like Moment',
    subtitle: 'Một Moment của người ấy đã chạm',
    time: '2p',
    icon: 'heart',
    iconColor: colors.primary,
    badgeBg: colors.primarySoft,
    highlighted: true,
    action: 'liked-moment',
  },
  {
    id: 'n2',
    title: 'Bạn có 1 Match mới',
    subtitle: 'Đã thích lẫn nhau · Bắt đầu chat',
    time: '1p',
    icon: 'people',
    iconColor: colors.primary,
    badgeBg: colors.primarySoft,
    highlighted: true,
    action: 'mutual-match',
  },
  {
    id: 'n3',
    title: 'Moment mới tại Tòa H6',
    subtitle: 'Có khoảnh khắc mới ở Bách khoa',
    time: '10p',
    icon: 'sparkles',
    iconColor: colors.primary,
    badgeBg: colors.primarySoft,
    action: 'discovery',
  },
  {
    id: 'n4',
    title: 'Khoảnh khắc đã hết hạn',
    subtitle: 'Moment của bạn đã ẩn sau 2 giờ',
    time: '1g',
    icon: 'time',
    iconColor: colors.warning,
    badgeBg: '#FDECD8',
    action: 'expired',
  },
  {
    id: 'n5',
    title: 'Check-in thành công',
    subtitle: 'Bạn đã check-in tại Tòa H6',
    time: '3p',
    icon: 'checkmark-circle',
    iconColor: colors.success,
    badgeBg: '#E1F3EC',
    action: 'check-in',
  },
  {
    id: 'n6',
    title: 'Quyền riêng tư & an toàn',
    subtitle: 'Chỉ hiển thị với người bạn match',
    time: '1 ngày',
    icon: 'shield-checkmark',
    iconColor: colors.primary,
    badgeBg: colors.primarySoft,
    action: 'info',
  },
];

export function NotificationsScreen({ navigation }: ScreenProps<'Notifications'>) {
  function handlePressItem(action: NotificationItem['action']) {
    if (action === 'liked-moment') {
      navigation.navigate('Discovery', { fromLikedNotification: true });
      return;
    }
    if (action === 'mutual-match') {
      navigation.navigate('Match', { partnerName: 'Thảo', matchId: 'match-thao' });
      return;
    }
    if (action === 'discovery') {
      navigation.navigate('Discovery');
      return;
    }
    if (action === 'expired') {
      navigation.navigate('Discovery', { unavailable: true });
      return;
    }
    if (action === 'check-in') {
      navigation.navigate('CheckInHome');
    }
  }

  return (
    <CheckInScaffold activeTab="notifications" title="Thông báo">
      <ScrollView
        contentContainerStyle={notificationsStyles.listContent}
        style={notificationsStyles.list}
      >
        {NOTIFICATIONS.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() => handlePressItem(item.action)}
            style={({ pressed }) => [
              notificationsStyles.itemCard,
              item.highlighted && notificationsStyles.itemCardHighlighted,
              pressed && checkInSharedStyles.pressed,
            ]}
          >
            <View style={[notificationsStyles.iconCircle, { backgroundColor: item.badgeBg }]}>
              <Ionicons color={item.iconColor} name={item.icon} size={18} />
            </View>
            <View style={notificationsStyles.textGroup}>
              <Text style={notificationsStyles.itemTitle}>{item.title}</Text>
              <Text style={notificationsStyles.itemSubtitle}>{item.subtitle}</Text>
            </View>
            <Text style={notificationsStyles.timeText}>{item.time}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </CheckInScaffold>
  );
}
