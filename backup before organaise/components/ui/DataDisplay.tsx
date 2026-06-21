/**
 * DataDisplay.tsx
 * Small read-only data display primitives used on profile / detail screens.
 *
 * Exports:
 *   - InfoRow  — horizontal label + value row with bottom border
 *   - KV       — stacked label / value block (2-column grid item)
 *   - Pill     — compact tag/label pill with custom colours
 *   - SectionHeader — numbered section title row
 *
 * Used in: admin/profile, admin/cluster-detail, owner/profile, assessor/*, etc.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';

// ── InfoRow ────────────────────────────────────────────────────────────────
interface InfoRowProps {
  label: string;
  value: string;
}

export const InfoRow = ({ label, value }: InfoRowProps) => (
  <View style={{
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: Colors.bg,
  }}>
    <Text style={{ fontSize: 12, color: Colors.gray, flex: 1 }}>{label}</Text>
    <Text style={{ fontSize: 12, color: Colors.dark, fontWeight: '700', textAlign: 'right', flex: 1 }}>
      {value}
    </Text>
  </View>
);

// ── KV ────────────────────────────────────────────────────────────────────
interface KVProps {
  label: string;
  value: string;
  /** If true, takes 100% width instead of ~48% */
  wide?: boolean;
}

export const KV = ({ label, value, wide = false }: KVProps) => (
  <View style={{ width: wide ? '100%' : '48%', marginBottom: 16 }}>
    <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '600', marginBottom: 3 }}>
      {label}
    </Text>
    <Text style={{ fontSize: 13, color: Colors.dark, fontWeight: '700' }}>{value}</Text>
  </View>
);

// ── Pill ──────────────────────────────────────────────────────────────────
interface PillProps {
  label: string;
  bg?: string;
  border?: string;
  fg?: string;
}

export const Pill = ({ label, bg, border, fg }: PillProps) => (
  <View style={{
    backgroundColor: bg ?? Colors.bg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: border ?? Colors.border,
  }}>
    <Text style={{ fontSize: 11, fontWeight: '600', color: fg ?? Colors.gray }}>{label}</Text>
  </View>
);

// ── SectionHeader ─────────────────────────────────────────────────────────
interface SectionHeaderProps {
  /** Short number or letter displayed in the accent circle, e.g. "1" or "A" */
  num: string;
  title: string;
}

export const SectionHeader = ({ num, title }: SectionHeaderProps) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
    <View style={{
      width: 26, height: 26, borderRadius: 13,
      backgroundColor: Colors.orange,
      alignItems: 'center', justifyContent: 'center',
    }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.white }}>{num}</Text>
    </View>
    <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.dark }}>{title}</Text>
  </View>
);
