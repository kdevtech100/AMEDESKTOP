/**
 * SearchBar.tsx
 * Search input component with icon and consistent styling.
 * 
 * Usage:
 *   <SearchBar
 *     value={searchText}
 *     onChangeText={setSearchText}
 *     placeholder="Search homestays..."
 *   />
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { TextInput, View } from 'react-native';
import { Colors } from '../../constants/Theme';
import { searchStyles } from '../../styles/sharedStyles';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
}

export const SearchBar = ({
  value,
  onChangeText,
  placeholder = 'Search...',
}: SearchBarProps) => {
  return (
    <View style={searchStyles.bar}>
      <Ionicons name="search" size={18} color={Colors.gray} />
      <TextInput
        style={searchStyles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.grayLight}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value.length > 0 && (
        <Ionicons
          name="close-circle"
          size={18}
          color={Colors.grayLight}
          onPress={() => onChangeText('')}
        />
      )}
    </View>
  );
};
