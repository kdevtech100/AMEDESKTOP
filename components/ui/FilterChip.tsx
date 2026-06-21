/**
 * FilterChip.tsx
 * Chip component for filters with active state and remove functionality.
 * 
 * Usage:
 *   // Inactive filter
 *   <FilterChip label="District" onPress={() => openFilter('district')} />
 *   
 *   // Active filter with remove
 *   <FilterChip 
 *     label="District: Mumbai" 
 *     active 
 *     onRemove={() => removeFilter('district')} 
 *   />
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text } from 'react-native';
import { Colors } from '../../constants/Theme';
import { filterStyles } from '../../styles/sharedStyles';

interface FilterChipProps {
  label: string;
  active?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
}

export const FilterChip = ({
  label,
  active = false,
  onPress,
  onRemove,
}: FilterChipProps) => {
  return (
    <Pressable
      style={[filterStyles.chip, active && filterStyles.chipActive]}
      onPress={onPress}
    >
      <Text style={[filterStyles.chipText, active && filterStyles.chipTextActive]}>
        {label}
      </Text>
      
      {active && onRemove ? (
        <Pressable onPress={onRemove} hitSlop={4}>
          <Ionicons name="close" size={12} color={Colors.orange} />
        </Pressable>
      ) : !active && onPress ? (
        <Ionicons name="chevron-down" size={13} color={Colors.gray} />
      ) : null}
    </Pressable>
  );
};
