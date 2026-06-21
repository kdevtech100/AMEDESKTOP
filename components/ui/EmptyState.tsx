/**
 * EmptyState.tsx
 * Centred icon + title + description placeholder for empty lists/tabs.
 * Used in: admin/profile, admin/cluster-detail, assessor/*, owner/*, etc.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';
import { globalStyles } from '../../styles/globalStyles';

interface Props {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  desc?: string;
}

export const EmptyState = ({ icon, title, desc }: Props) => (
  <View style={globalStyles.emptyState}>
    <Ionicons name={icon} size={40} color={Colors.grayLight} />
    <Text style={globalStyles.emptyTitle}>{title}</Text>
    {desc && <Text style={globalStyles.emptyDesc}>{desc}</Text>}
  </View>
);
