/**
 * ActionButton.tsx
 * Small icon + label button used in action strips on profile/detail screens.
 *
 * Used in: admin/profile, admin/cluster-detail, assessor/homestay-profile
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Colors } from '../../constants/Theme';

interface Props {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  /** Primary renders with solid orange fill; default is outline */
  primary?: boolean;
  disabled?: boolean;
}

export const ActionButton = ({ label, icon, onPress, primary = false, disabled = false }: Props) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={[S.btn, primary && S.primary, disabled && S.disabledBtn]}
  >
    <Ionicons name={icon} size={14} color={primary ? Colors.white : Colors.dark} />
    <Text style={[S.text, primary && S.primaryText]}>{label}</Text>
  </Pressable>
);

const S = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  primary: {
    backgroundColor: Colors.orange,
    borderColor: Colors.orange,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.dark,
  },
  primaryText: {
    color: Colors.white,
  },
  disabledBtn: {
    opacity: 0.5,
  },
});
