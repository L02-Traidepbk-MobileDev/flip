import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { profileStyles } from './ProfileScreens.styles';

const PRIVACY_ITEMS = [
  {
    icon: 'location-outline' as const,
    title: 'Xác minh vị trí trong 150 m',
    desc: 'Flip chỉ lấy vị trí khi bạn check-in hoặc đăng Moment, không theo dõi liên tục. Vị trí GPS chỉ dùng để kiểm tra bạn đang có mặt tại địa điểm check-in, không chia sẻ tọa độ chính xác của bạn cho người khác.',
  },
  {
    icon: 'time-outline' as const,
    title: 'Moment tự ẩn sau 2 giờ',
    desc: 'Mỗi khoảnh khắc bạn đăng sẽ tự động hết hạn sau 2 giờ hoặc biến mất ngay khi bạn xóa / kết thúc check-in.',
  },
  {
    icon: 'eye-off-outline' as const,
    title: 'Ẩn danh cho tới khi Match',
    desc: 'Trong lúc khám phá, người khác chỉ thấy ảnh và mood ẩn danh của bạn. Hồ sơ thật chỉ mở khi cả hai cùng thả Like.',
  },
  {
    icon: 'shield-checkmark-outline' as const,
    title: 'Kiểm soát an toàn & báo cáo',
    desc: 'Bạn có thể báo cáo khoảnh khắc không phù hợp, chặn người dùng hoặc hủy Match bất cứ lúc nào.',
  },
];

export function PrivacySafetyScreen({ navigation }: ScreenProps<'PrivacySafety'>) {
  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={profileStyles.editShell}>
      <View style={profileStyles.editWrap}>
        <View style={profileStyles.editHeader}>
          <Pressable
            accessibilityLabel="Quay lại"
            accessibilityRole="button"
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [profileStyles.editBackBtn, pressed && profileStyles.pressed]}
          >
            <Ionicons color={colors.text} name="arrow-back" size={20} />
          </Pressable>
          <Text style={profileStyles.editHeaderTitle}>Quyền riêng tư & an toàn</Text>
        </View>

        <ScrollView
          contentContainerStyle={profileStyles.editScrollContent}
          showsVerticalScrollIndicator={false}
        >
          {PRIVACY_ITEMS.map((item) => (
            <View key={item.title} style={profileStyles.privacyCard}>
              <View style={profileStyles.privacyRowHeader}>
                <View style={profileStyles.menuIconBadge}>
                  <Ionicons color={colors.primary} name={item.icon} size={18} />
                </View>
                <Text style={profileStyles.privacyTitle}>{item.title}</Text>
              </View>
              <Text style={profileStyles.privacyDesc}>{item.desc}</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
