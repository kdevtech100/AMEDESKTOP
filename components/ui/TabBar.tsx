/**
 * TabBar.tsx
 * Horizontal scrollable tab bar used on detail / profile screens.
 * Wraps globalStyles tab* styles with typed props.
 *
 * Usage:
 *   const TABS = [{ id: 'overview', label: 'Overview' }, ...]
 *   <TabBar tabs={TABS} activeId={activeTab} onSelect={setActiveTab} />
 *
 * Used in: admin/profile, admin/cluster-detail, admin/training-detail,
 *          assessor/homestay-profile, owner/*, etc.
 */
import React from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { globalStyles } from '../../styles/globalStyles';

export interface Tab {
  id: string;
  label: string;
}

interface Props {
  tabs: Tab[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Set true when there are many tabs and horizontal scroll is needed */
  scrollable?: boolean;
}

export const TabBar = ({ tabs, activeId, onSelect, scrollable = false }: Props) => {
  const inner = tabs.map(tab => (
    <Pressable
      key={tab.id}
      style={[globalStyles.tabItem, activeId === tab.id && globalStyles.tabItemActive]}
      onPress={() => onSelect(tab.id)}
    >
      <Text style={[globalStyles.tabItemText, activeId === tab.id && globalStyles.tabItemTextActive]}>
        {tab.label}
      </Text>
    </Pressable>
  ));

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[globalStyles.tabNav, { flexWrap: 'nowrap' }]}
      >
        {inner}
      </ScrollView>
    );
  }

  return (
    // Non-scrollable: use the globalStyles tabNav View (flex row, wraps)
    // We need a View wrapper; ScrollView above handles the scrollable case
    <ScrollView
      horizontal
      scrollEnabled={false}
      contentContainerStyle={globalStyles.tabNav}
    >
      {inner}
    </ScrollView>
  );
};
