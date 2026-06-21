import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { apiRequest } from '../../src/api/client';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// This page is the admin's PROGRAMME HEALTH MONITOR.
// It shows:
//   - Assessment submission stats (totals, by status)
//   - Recent submissions (last 10)
//   - Assessments stuck in Draft for >7 days
//   - Assessors with no recent activity
//
// It does NOT show a sync queue — that's a field device
// concern (assessor/sync.tsx). The admin monitors outcomes,
// not device-level sync operations.
// ─────────────────────────────────────────────

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const fmtDateTime = (d?: string | null) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const statusColor = (status: string) => {
  if (status === 'Submitted') return { bg: Colors.blueLight,   fg: Colors.blue };
  if (status === 'Approved')  return { bg: Colors.greenLight,  fg: Colors.green };
  if (status === 'Rejected')  return { bg: Colors.redLight,    fg: Colors.red };
  if (status === 'Draft')     return { bg: Colors.yellowLight, fg: Colors.yellowDark };
  return                             { bg: Colors.bg,          fg: Colors.gray };
};

const bandColor = (band: string) => {
  if (band === 'Market Ready')       return Colors.green;
  if (band === 'Minor Fix')          return Colors.blue;
  if (band === 'Moderate Support')   return Colors.yellow;
  if (band === 'Major Intervention') return Colors.orange;
  if (band === 'Not Ready')          return Colors.red;
  return Colors.gray;
};

export default function AdminProgrammeMonitor() {
  const router = useRouter();
  const [data,       setData]       = useState<any>(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await apiRequest('/api/admin/programme-monitor');
      setData(res.data);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to load programme data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <AppShell currentRole="admin">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={Colors.orange} />
        </View>
      </AppShell>
    );
  }

  const kpis      = data?.kpis      ?? {};
  const recent    = data?.recent    ?? [];
  const stale     = data?.stale_drafts ?? [];
  const inactive  = data?.inactive_assessors ?? [];
  const byBand    = data?.by_band   ?? [];
  const byCluster = data?.by_cluster ?? [];

  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      >

        {/* ── SUBMISSION KPIs ── */}
        <View style={S.kpiGrid}>
          <KpiCard label="Total Assessments" value={kpis.total ?? 0}         color={Colors.dark} />
          <KpiCard label="Submitted / Review" value={kpis.submitted ?? 0}     color={Colors.blue} />
          <KpiCard label="Approved"          value={kpis.approved ?? 0}      color={Colors.green} />
          <KpiCard label="Active Drafts"     value={kpis.draft ?? 0}         color={Colors.orange} sub={`${kpis.stale_drafts ?? 0} stale >7d`} />
          <KpiCard label="Flagged Reassess"  value={kpis.flagged ?? 0}       color={Colors.red} />
          <KpiCard label="Avg Score"         value={kpis.avg_score ? `${kpis.avg_score}%` : '—'} color={Colors.teal} />
        </View>

        {/* ── SCORE BAND DISTRIBUTION ── */}
        {byBand.length > 0 && (
          <View style={[globalStyles.card, { padding: 0, marginBottom: 16 }]}>
            <View style={S.cardHeader}>
              <Text style={S.cardTitle}>Score Band Distribution</Text>
              <Text style={S.cardSub}>Submitted + Under Review</Text>
            </View>
            <View style={{ padding: 16, gap: 10 }}>
              {byBand.map((b: any) => (
                <View key={b.band} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.dark }}>{b.band}</Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: bandColor(b.band) }}>{b.count}</Text>
                  </View>
                  <View style={{ height: 6, backgroundColor: Colors.bg, borderRadius: 3, overflow: 'hidden' }}>
                    <View style={{
                      height: '100%', borderRadius: 3,
                      backgroundColor: bandColor(b.band),
                      width: kpis.submitted > 0 ? `${Math.round((b.count / kpis.submitted) * 100)}%` : '0%',
                    }} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* ── BY CLUSTER ── */}
        {byCluster.length > 0 && (
          <View style={[globalStyles.card, { padding: 0, marginBottom: 16 }]}>
            <View style={S.cardHeader}>
              <Text style={S.cardTitle}>By Cluster</Text>
            </View>
            
            {/* Added contentContainerStyle={{ flexGrow: 1 }} here */}
            <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1 }}>
              {/* Added flex: 1 here */}
              <View style={{ minWidth: 600, flex: 1 }}>
                <View style={S.tblHeader}>
                  {['Cluster', 'Total', 'Submitted', 'Approved', 'Draft', 'Avg Score'].map((h, i) => (
                    // Replaced fixed 150 width with flex: 1 for the first column
                    <Text key={i} style={[S.th, i === 0 ? { flex: 1, minWidth: 150 } : { width: [0, 70, 90, 80, 70, 90][i] }]}>{h}</Text>
                  ))}
                </View>
                {byCluster.map((c: any, i: number) => (
                  <View key={i} style={[S.tblRow, i === byCluster.length - 1 && { borderBottomWidth: 0 }]}>
                    {/* Replaced fixed 150 width with flex: 1 for the first column */}
                    <Text style={[S.td, S.tdBold, { flex: 1, minWidth: 150 }]} numberOfLines={1}>{c.cluster_name}</Text>
                    <Text style={[S.td, { width: 70 }]}>{c.total}</Text>
                    <Text style={[S.td, { width: 90, color: Colors.blue }]}>{c.submitted}</Text>
                    <Text style={[S.td, { width: 80, color: Colors.green }]}>{c.approved}</Text>
                    <Text style={[S.td, { width: 70, color: Colors.orange }]}>{c.draft}</Text>
                    <Text style={[S.td, { width: 90, fontWeight: '700' }]}>
                      {c.avg_score ? `${Math.round(c.avg_score)}%` : '—'}
                    </Text>
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        )}

        {/* ── RECENT SUBMISSIONS ── */}
        <View style={[globalStyles.card, { padding: 0, marginBottom: 16 }]}>
          <View style={S.cardHeader}>
            <Text style={S.cardTitle}>Recent Submissions</Text>
            <Text style={S.cardSub}>Last 10</Text>
          </View>
          {recent.length === 0 ? (
            <View style={S.emptyMini}>
              <Text style={{ color: Colors.gray, fontSize: 13 }}>No submitted assessments yet.</Text>
            </View>
          ) : recent.map((a: any, i: number) => {
            const sc = statusColor(a.status);
            return (
              <Pressable
                key={a.id}
                style={[S.recentRow, i === recent.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() => router.push({ pathname: '/admin/assessment-detail' as any, params: { id: String(a.id) } })}
              >
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <Text style={S.recentNumber}>{a.assessment_number}</Text>
                    <View style={[S.pill, { backgroundColor: sc.bg }]}>
                      <Text style={[S.pillText, { color: sc.fg }]}>{a.status}</Text>
                    </View>
                    {a.reassessment_flag ? (
                      <View style={[S.pill, { backgroundColor: Colors.orangeLight }]}>
                        <Text style={[S.pillText, { color: Colors.orange }]}>↻ Reassess</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={S.recentHomestay} numberOfLines={1}>{a.homestay_name}</Text>
                  <Text style={S.recentMeta}>{a.assessor_name} · {fmtDateTime(a.submitted_at)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  {a.overall_score > 0 && (
                    <Text style={{ fontSize: 16, fontWeight: '900', color: bandColor(a.score_band ?? '') }}>
                      {a.overall_score}%
                    </Text>
                  )}
                  <Ionicons name="chevron-forward" size={14} color={Colors.gray} />
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* ── STALE DRAFTS ── */}
        {stale.length > 0 && (
          <View style={[globalStyles.card, { padding: 0, marginBottom: 16, borderColor: Colors.orangeLight, borderWidth: 1 }]}>
            <View style={S.cardHeader}>
              <Text style={[S.cardTitle, { color: Colors.orange }]}>⚠ Stale Drafts ({stale.length})</Text>
              <Text style={S.cardSub}>In draft &gt;7 days</Text>
            </View>
            {stale.map((a: any, i: number) => (
              <View key={a.id} style={[S.recentRow, i === stale.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={S.recentNumber}>{a.assessment_number}</Text>
                  <Text style={S.recentHomestay} numberOfLines={1}>{a.homestay_name}</Text>
                  <Text style={S.recentMeta}>{a.assessor_name} · started {fmtDate(a.created_at)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <View style={[S.pill, { backgroundColor: Colors.orangeLight }]}>
                    <Text style={[S.pillText, { color: Colors.orange }]}>{a.days_old}d old</Text>
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* ── INACTIVE ASSESSORS ── */}
        {inactive.length > 0 && (
          <View style={[globalStyles.card, { padding: 0, marginBottom: 40, borderColor: Colors.redLight, borderWidth: 1 }]}>
            <View style={S.cardHeader}>
              <Text style={[S.cardTitle, { color: Colors.red }]}>Inactive Assessors ({inactive.length})</Text>
              <Text style={S.cardSub}>No submission in 14+ days</Text>
            </View>
            {inactive.map((a: any, i: number) => (
              <View key={a.assessor_id} style={[S.recentRow, i === inactive.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[S.recentNumber, { fontSize: 14 }]}>{a.assessor_name}</Text>
                  <Text style={S.recentMeta}>{a.cluster_name ?? 'Unassigned'} · {a.total_assessments} assessments total</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 12, color: Colors.gray }}>
                    Last: {a.last_submission ? fmtDate(a.last_submission) : 'Never'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

      </ScrollView>
    </AppShell>
  );
}

// ─────────────────────────────────────────────
// SUB COMPONENTS
// ─────────────────────────────────────────────
const KpiCard = ({ label, value, color, sub }: any) => (
  <View style={[S.kpiCard, { borderTopColor: color }]}>
    <Text style={[S.kpiVal, { color }]}>{value}</Text>
    <Text style={S.kpiLabel}>{label}</Text>
    {sub ? <Text style={S.kpiSub}>{sub}</Text> : null}
  </View>
);

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const S = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  kpiCard: { width: '30%', flexGrow: 1, backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, borderTopWidth: 4, padding: 14 },
  kpiVal:  { fontSize: 22, fontWeight: '900', marginBottom: 4 },
  kpiLabel:{ fontSize: 11, fontWeight: '600', color: Colors.gray },
  kpiSub:  { fontSize: 10, color: Colors.orange, marginTop: 3 },

  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  cardTitle:  { fontSize: 14, fontWeight: '700', color: Colors.dark },
  cardSub:    { fontSize: 11, color: Colors.gray },

  tblHeader: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  th:        { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4, paddingRight: 8 },
  tblRow:    { flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td:        { fontSize: 12, color: Colors.dark, paddingRight: 8 },
  tdBold:    { fontWeight: '700' },

  recentRow:    { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10 },
  recentNumber: { fontSize: 13, fontWeight: '800', color: Colors.dark, marginBottom: 2 },
  recentHomestay: { fontSize: 14, fontWeight: '600', color: Colors.dark, marginBottom: 2 },
  recentMeta:   { fontSize: 11, color: Colors.gray },

  pill:     { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  pillText: { fontSize: 10, fontWeight: '700' },

  emptyMini: { padding: 20, alignItems: 'center' },
});