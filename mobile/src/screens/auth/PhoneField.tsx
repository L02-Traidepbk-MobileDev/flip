import type { ReactNode } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors } from '../../theme/tokens';
import { phoneStyles } from './PhoneAuth.styles';

export function validatePhoneNumber(value: string): string {
  if (!value) {
    return 'Vui lòng nhập số điện thoại.';
  }
  if (!/^\d+$/.test(value)) {
    return 'Số điện thoại chỉ được chứa chữ số.';
  }
  if (value.length !== 10) {
    return 'Số điện thoại phải gồm đúng 10 chữ số.';
  }
  return '';
}

export function validateNickname(value: string): string {
  if (!value.trim()) {
    return 'Vui lòng nhập biệt danh.';
  }
  return '';
}

/** Shared labeled input with inline error highlight for phone auth screens. */
export function AuthInputField({
  label,
  error,
  rightAddon,
  ...inputProps
}: TextInputProps & {
  label: string;
  error?: string;
  rightAddon?: ReactNode;
}) {
  return (
    <View style={phoneStyles.fieldGroup}>
      <Text style={phoneStyles.label}>{label}</Text>
      <View style={[phoneStyles.inputBox, !!error && phoneStyles.inputBoxError]}>
        <TextInput
          placeholderTextColor={colors.muted}
          style={phoneStyles.input}
          {...inputProps}
        />
        {rightAddon}
      </View>
      <View style={phoneStyles.errorSlot}>
        {!!error && (
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={phoneStyles.errorText}>
            {error}
          </Text>
        )}
      </View>
    </View>
  );
}
