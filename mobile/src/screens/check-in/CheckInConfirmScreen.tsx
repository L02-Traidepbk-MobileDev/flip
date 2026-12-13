import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { Button } from '../../components/ui';
import type { ScreenProps } from '../../navigation/types';
import { colors } from '../../theme/tokens';
import { CheckInMapPreview, CheckInScaffold } from './CheckInShared';
import { checkInScreenStyles } from './CheckInScreens.styles';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

export function CheckInConfirmScreen({ route, navigation }: ScreenProps<'CheckInConfirm'>) {
  const venue = route.params;

  const rules: { icon: IoniconName; text: string }[] = [
    { icon: 'checkmark-circle-outline', text: `Có thể check-in tại ${venue.name}` },
    { icon: 'time-outline', text: 'Mỗi Moment hiển thị 2 giờ' },
    { icon: 'camera-outline', text: 'Có thể đăng nhiều Moment' },
  ];

  return (
    <CheckInScaffold
      title="Chụp Moment"
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
    >
      <View style={checkInScreenStyles.splitContainer}>
        <View style={checkInScreenStyles.topMapWrap}>
          <CheckInMapPreview
            gpsLabel={
              venue.accuracy != null
                ? `GPS · Đã lấy vị trí (±${Math.round(venue.accuracy)} m)`
                : undefined
            }
            markers={[
              {
                id: venue.id,
                name: venue.name,
                latitude: venue.venueLatitude ?? venue.latitude,
                longitude: venue.venueLongitude ?? venue.longitude,
              },
            ]}
            selectedMarkerId={venue.id}
            showGpsBadge
            userLocation={{
              latitude: venue.latitude,
              longitude: venue.longitude,
              accuracy: venue.accuracy,
            }}
          />
        </View>

        <View style={checkInScreenStyles.confirmBody}>
          <View style={checkInScreenStyles.confirmInfo}>
            <Text style={checkInScreenStyles.sectionLabel}>Địa điểm đã chọn</Text>
            <Text style={checkInScreenStyles.selectedVenueName}>{venue.fullName}</Text>

            {rules.map((rule) => (
              <View key={rule.text} style={checkInScreenStyles.ruleRow}>
                <Ionicons color={colors.primary} name={rule.icon} size={18} />
                <Text style={checkInScreenStyles.ruleText}>{rule.text}</Text>
              </View>
            ))}
          </View>

          <Button
            label="Tiếp tục chụp Moment"
            onPress={() => navigation.navigate('CaptureMoment', venue)}
          />
        </View>
      </View>
    </CheckInScaffold>
  );
}
