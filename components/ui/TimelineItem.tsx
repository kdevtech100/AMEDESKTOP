/**
 * TimelineItem.tsx
 * Vertical timeline entry with dot, connector line, date, title, and detail.
 *
 * Used in: admin/profile (Timeline tab), owner/journey, assessor/journeys
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';

interface Props {
  date: string;
  title: string;
  desc?: string;
  detail?: string;
  isLast?: boolean;
}

export const TimelineItem = ({ date, title, desc, detail, isLast }: Props) => (
  <View style={S.item}>
    <View style={S.left}>
      <View style={S.dot} />
      {!isLast && <View style={S.line} />}
    </View>
    <View style={S.right}>
      <Text style={S.date}>{date}</Text>
      <Text style={S.title}>{title}</Text>
      {desc && <Text style={S.desc}>{desc}</Text>}
      {detail && <Text style={S.detail}>{detail}</Text>}
    </View>
  </View>
);

const S = StyleSheet.create({
  item: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  left: {
    alignItems: 'center',
    width: 14,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.orange,
    marginTop: 2,
    zIndex: 1,
  },
  line: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.border,
    marginTop: 4,
  },
  right: {
    flex: 1,
    paddingBottom: 4,
  },
  date: {
    fontSize: 11,
    color: Colors.gray,
    fontWeight: '600',
    marginBottom: 2,
  },
  title: {
    fontSize: 14,
    color: Colors.dark,
    fontWeight: '700',
    marginBottom: 2,
  },
  desc: {
    fontSize: 12,
    color: Colors.gray,
  },
  detail: {
    fontSize: 12,
    color: Colors.dark,
    marginTop: 4,
    lineHeight: 18,
  },
});
