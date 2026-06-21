/**
 * PickerList.tsx
 * Dropdown picker component for selecting from a list of options.
 * 
 * Usage:
 *   <PickerList
 *     options={[
 *       { id: 1, label: 'Option 1' },
 *       { id: 2, label: 'Option 2' },
 *     ]}
 *     selected={selectedId}
 *     onSelect={(option) => setSelectedId(option.id)}
 *   />
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { Colors } from '../../constants/Theme';
import { pickerStyles } from '../../styles/sharedStyles';

interface PickerOption {
  id: number | string;
  label: string;
}

interface PickerListProps {
  options: PickerOption[];
  selected?: number | string | null;
  onSelect: (option: PickerOption) => void;
  /** Show a "None" option at the top */
  allowNone?: boolean;
  noneLabel?: string;
}

export const PickerList = ({
  options,
  selected,
  onSelect,
  allowNone = false,
  noneLabel = '— None —',
}: PickerListProps) => {
  return (
    <ScrollView style={pickerStyles.list} showsVerticalScrollIndicator={false}>
      {allowNone && (
        <Pressable
          style={[pickerStyles.option, selected === null && pickerStyles.optionActive]}
          onPress={() => onSelect({ id: null as any, label: noneLabel })}
        >
          <Text
            style={[
              pickerStyles.optionText,
              selected === null && pickerStyles.optionTextActive,
            ]}
          >
            {noneLabel}
          </Text>
          {selected === null && <Ionicons name="checkmark" size={14} color={Colors.orange} />}
        </Pressable>
      )}

      {options.map((option, idx) => {
        const isSelected = selected === option.id;
        const isLast = idx === options.length - 1;

        return (
          <Pressable
            key={option.id}
            style={[
              pickerStyles.option,
              isSelected && pickerStyles.optionActive,
              isLast && { borderBottomWidth: 0 },
            ]}
            onPress={() => onSelect(option)}
          >
            <Text
              style={[
                pickerStyles.optionText,
                isSelected && pickerStyles.optionTextActive,
              ]}
            >
              {option.label}
            </Text>
            {isSelected && <Ionicons name="checkmark" size={14} color={Colors.orange} />}
          </Pressable>
        );
      })}
    </ScrollView>
  );
};
