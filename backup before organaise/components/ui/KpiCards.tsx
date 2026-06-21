/**
 * KpiCards.tsx
 * KPI / stat card primitives used on dashboard and detail screens.
 *
 * Exports:
 *   - KpiBox   — card with label, large numeric value, and sub-label (dashboard grid)
 *   - KpiChip  — compact chip with icon, value, and label (cluster detail strip)
 *   - ListRow  — horizontal list item with title, sub-text, and right-aligned value
 *
 * Used in: admin/dashboard, admin/cluster-detail, assessor/dashboard, owner/dashboard
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';
import { globalStyles } from '../../styles/globalStyles';

// ── KpiBox ────────────────────────────────────────────────────────────────
interface KpiBoxProps {
  label: string;
  value: number | string;
  sub: string;
  /** Renders with red accent to signal an alert condition */
  isAlert?: boolean;
}

export const KpiBox = ({ label, value, sub, isAlert = false }: KpiBoxProps) => (
  <View style={[
    globalStyles.kpiMini,
    isAlert && { borderColor: Colors.red, backgroundColor: Colors.redLight },
  ]}>
    <Text style={globalStyles.kpiLabel}>{label}</Text>
    <Text style={[globalStyles.kpiValue, isAlert && { color: Colors.red }]}>{value}</Text>
    <Text style={globalStyles.kpiSub}>{sub}</Text>
  </View>
);

// ── KpiChip ───────────────────────────────────────────────────────────────
interface KpiChipProps {
  label: string;
  val: string | number;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color?: string;
}

export const KpiChip = ({ label, val, icon, color = Colors.dark }: KpiChipProps) => (
  <View style={{
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    minWidth: 80,
  }}>
    <Ionicons name={icon} size={14} color={color} style={{ marginBottom: 4 }} />
    <Text style={{ fontSize: 18, fontWeight: '700', color, marginBottom: 2 }}>{val}</Text>
    <Text style={{ fontSize: 10, color: Colors.gray, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
  </View>
);

// ── ListRow ───────────────────────────────────────────────────────────────
interface ListRowProps {
  title: string;
  sub?: string;
  value: string | number;
  border?: boolean;
  valueAlert?: boolean;
}

export const ListRow = ({ title, sub, value, border = true, valueAlert = false }: ListRowProps) => (
  <View style={{
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: border ? 1 : 0,
    borderBottomColor: Colors.border,
  }}>
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.dark }}>{title}</Text>
      {sub ? <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>{sub}</Text> : null}
    </View>
    <Text style={{ fontSize: 13, fontWeight: '700', color: valueAlert ? Colors.orange : Colors.dark }}>
      {value}
    </Text>
  </View>
);
