/**
 * TablePrimitives.tsx
 * Lightweight table layout helpers for data-dense list screens.
 *
 * Exports:
 *   - Th      — header cell with flex + alignment
 *   - Td      — data cell with flex + alignment
 *   - TRow    — pressable table row with optional bottom border
 *   - THeader — full header row wrapper (applies background + border)
 *
 * Used in: admin/cluster-detail, admin/homestays, admin/assessment-detail,
 *          assessor/homestays, assessor/reassessments, etc.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';

type Align = 'left' | 'center' | 'right';

// ── Th ────────────────────────────────────────────────────────────────────
interface ThProps {
  label: string;
  flex?: number;
  align?: Align;
}

export const Th = ({ label, flex = 1, align = 'left' }: ThProps) => (
  <View style={[S.th, { flex }]}>
    <Text style={[S.thText, { textAlign: align }]}>{label}</Text>
  </View>
);

// ── Td ────────────────────────────────────────────────────────────────────
interface TdProps {
  children: React.ReactNode;
  flex?: number;
  align?: Align;
}

export const Td = ({ children, flex = 1, align = 'left' }: TdProps) => (
  <View style={[S.td, { flex }]}>
    <View style={{
      alignItems: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start',
    }}>
      {children}
    </View>
  </View>
);

// ── TRow ──────────────────────────────────────────────────────────────────
interface TRowProps {
  children: React.ReactNode;
  onPress?: () => void;
  isLast?: boolean;
}

export const TRow = ({ children, onPress, isLast }: TRowProps) => (
  <Pressable
    style={[S.row, isLast && { borderBottomWidth: 0 }]}
    onPress={onPress}
    disabled={!onPress}
  >
    {children}
  </Pressable>
);

// ── THeader ───────────────────────────────────────────────────────────────
interface THeaderProps {
  children: React.ReactNode;
}

export const THeader = ({ children }: THeaderProps) => (
  <View style={S.headerRow}>{children}</View>
);

// ── Styles ────────────────────────────────────────────────────────────────
const S = StyleSheet.create({
  th: {
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  thText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.gray,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  td: {
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.white,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
});
