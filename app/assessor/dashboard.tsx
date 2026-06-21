import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchAssessorDashboard } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getAssessments, getHomestays } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────
interface AssessorInfo {
  id: number;
  name: string;
  photo?: string;
  status: string;
  cluster_id?: number;
}

interface AssessmentKpis {
  total_assigned: number;
  gps_pending: number;
  baseline_due: number;
  reassessments: number;
  partial_sync: number;
  critical_gaps: number;
}

interface MentorKpis {
  active_cases: number;
  visits_due: number;
  calls_due: number;
  overdue_logs: number;
}

interface HomestayRow {
  id: number;
  name: string;
  owner_name: string;
  contact?: string;
  status: string;
  latest_score: number;
  workflow_stage?: string;
  cluster_name?: string;
  village_name?: string;
  active_assessment_id?: number;
  pending_type?: string;
  needs_gps: number;
}

interface MentorAction {
  id: number;
  action_type: 'call' | 'visit' | 'task';
  action_point: string;
  due_date: string;
  status: string;
  homestay_id: number;
  homestay_name: string;
  support_month?: string;
  days_until_due: number;
}

interface DashboardData {
  assessor: AssessorInfo;
  kpis: AssessmentKpis;
  homestays: HomestayRow[];
  mentor_kpis: MentorKpis;
  mentor_queue: MentorAction[];
}

// ─────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────
const dueBadge = (days: number) => {
  if (days < 0)  return { bg: Colors.redLight,    fg: Colors.red,    label: 'Overdue' };
  if (days === 0) return { bg: Colors.redLight,    fg: Colors.red,    label: 'Due Today' };
  if (days === 1) return { bg: Colors.orangeLight, fg: Colors.orange, label: 'Due Tomorrow' };
  return           { bg: Colors.blueLight,         fg: Colors.blue,   label: `${days}d` };
};

const actionIcon = (type: string): any => {
  if (type === 'visit') return 'walk-outline';
  if (type === 'call')  return 'call-outline';
  return 'checkbox-outline';
};

const statusColor = (status: string) => {
  if (status === 'Operational')  return Colors.green;
  if (status === 'Non-operational') return Colors.red;
  return Colors.orange;
};

// ─────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────
export default function AssessorDashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'assessment' | 'mentor'>('assessment');
  const [data, setData] = useState<DashboardData | null>(null);
  const { isOnline } = useNetwork();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    try {
      isRefresh ? setRefreshing(true) : setLoading(true);
      setError(null);
      if (isOnline !== false) {
        const res = await fetchAssessorDashboard();
        setData(res.data);
        setFromCache(false);
      } else {
        throw new Error('offline');
      }
    } catch {
      // Build a dashboard summary from local cache
      const db = await getDB();
      const cachedAssessments = await getAssessments(db);
      const cachedHomestays   = await getHomestays(db);
      if (cachedAssessments.length > 0 || cachedHomestays.length > 0) {
        const drafts   = cachedAssessments.filter((a: any) => a.status === 'Draft');
        const pending  = cachedAssessments.filter((a: any) => a.sync_status !== 'synced');
        setData({
          assessor:     { id: 0, name: 'Offline', status: 'active' },
          kpis: {
            total_assigned:  cachedHomestays.length,
            gps_pending:     drafts.filter((a: any) => !a.gps_lat).length,
            baseline_due:    drafts.length,
            reassessments:   cachedAssessments.filter((a: any) => a.assessment_type === 'Reassessment').length,
            partial_sync:    pending.length,
            critical_gaps:   0,
          },
          homestays:    cachedHomestays.slice(0, 8).map((h: any) => ({
            id: h.id, name: h.name, owner_name: h.owner_name,
            status: h.status, latest_score: h.latest_score,
            village_name: h.village_name, cluster_name: h.cluster_name,
            needs_gps: 0, active_assessment_id: undefined,
          })),
          mentor_kpis:  { active_cases: 0, visits_due: 0, calls_due: 0, overdue_logs: 0 },
          mentor_queue: [],
        });
        setFromCache(true);
      } else {
        setError('No network and no cached data. Log in online first.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isOnline]);

  useEffect(() => { load(); }, [load]);

  // ── Loading ──
  if (loading) {
    return (
      <AppShell currentRole="assessor">
        <View style={S.centred}>
          <ActivityIndicator size="large" color={Colors.teal} />
          <Text style={[globalStyles.textLight, { marginTop: 10 }]}>Loading field console…</Text>
        </View>
      </AppShell>
    );
  }

  // ── Error ──
  if (error || !data) {
    return (
      <AppShell currentRole="assessor">
        <View style={S.centred}>
          <Ionicons name="cloud-offline-outline" size={48} color={Colors.gray} />
          <Text style={S.errorTitle}>Could not load dashboard</Text>
          <Text style={[globalStyles.textLight, { textAlign: 'center', marginBottom: 20 }]}>{error}</Text>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={() => load()}>
            <Text style={globalStyles.btnPrimaryText}>Retry</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const { assessor, kpis, homestays, mentor_kpis, mentor_queue } = data;

  // Split homestays into two lists for the route stops
  const gpsFirst  = homestays.filter(h => h.needs_gps === 1);
  const readyList = homestays.filter(h => h.needs_gps !== 1);

  return (
    <AppShell currentRole="assessor">

      {/* Offline / cache banner */}
      {(isOnline === false || fromCache) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: fromCache ? Colors.orange : Colors.orange, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 }}>
            {fromCache ? 'Offline — showing cached data. Pull to refresh when online.' : 'No network — cached data shown.'}
          </Text>
        </View>
      )}

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.teal} />
        }
      >

        {/* ── ACTION BUTTON ── */}
        <Pressable
          style={[globalStyles.btn, globalStyles.btnPrimary, { marginBottom: 16 }]}
          onPress={() => router.push('/assessor/new-assessment' as any)}
        >
          <Ionicons name="add-circle-outline" size={18} color={Colors.white} />
          <Text style={globalStyles.btnPrimaryText}>Start Assessment</Text>
        </Pressable>

        {/* ── MODE SELECTOR ── */}
        <View style={S.card}>
          <View style={S.modeHeader}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={S.h3}>Field mode selector</Text>
              <Text style={S.muted}>
                Assessment mode focuses on baseline. Mentor mode focuses on monthly support tasks.
              </Text>
            </View>
            <View style={globalStyles.tabNav}>
              <Pressable
                style={[globalStyles.tabItem, activeTab === 'assessment' && globalStyles.tabItemActive]}
                onPress={() => setActiveTab('assessment')}
              >
                <Text style={[S.tabText, activeTab === 'assessment' && S.tabTextActive]}>Assessment</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.tabItem, activeTab === 'mentor' && globalStyles.tabItemActive]}
                onPress={() => setActiveTab('mentor')}
              >
                <Text style={[S.tabText, activeTab === 'mentor' && S.tabTextActive]}>Mentor</Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* ══════════════════════════════════════════════
            ASSESSMENT MODE
        ══════════════════════════════════════════════ */}
        {activeTab === 'assessment' && (
          <View>

            {/* KPI Grid */}
            <View style={S.kpiGrid}>
              <KpiCard label="Assigned"      value={kpis.total_assigned} sub="Enrolled cases" />
              <KpiCard label="GPS pending"   value={kpis.gps_pending}    sub="Geo-proof first" isAlert={kpis.gps_pending > 0} />
              <KpiCard label="Baseline due"  value={kpis.baseline_due}   sub="Not submitted" />
              <KpiCard label="Reassessments" value={kpis.reassessments}  sub="Post-training" />
              <KpiCard label="Partial sync"  value={kpis.partial_sync}   sub="Waiting upload" isAlert={kpis.partial_sync > 0} />
              <KpiCard label="Critical gaps" value={kpis.critical_gaps}  sub="Safety / washroom" isAlert={kpis.critical_gaps > 0} />
            </View>

            {/* Route / assigned homestays */}
            <View style={S.card}>
              <View style={S.cardHeader}>
                <Text style={S.cardTitle}>Assigned homestays</Text>
                <Pressable onPress={() => router.push('/assessor/homestays' as any)}>
                  <Text style={S.seeAll}>See all</Text>
                </Pressable>
              </View>

              {homestays.length === 0 ? (
                <View style={S.emptyBox}>
                  <Ionicons name="home-outline" size={32} color={Colors.gray} />
                  <Text style={[S.muted, { marginTop: 8, textAlign: 'center' }]}>
                    No homestays assigned to you yet.
                  </Text>
                </View>
              ) : (
                <View style={{ padding: 16 }}>
                  {/* GPS-first strip if any */}
                  {gpsFirst.length > 0 && (
                    <View style={S.alertStrip}>
                      <Ionicons name="location-outline" size={14} color={Colors.orange} />
                      <Text style={S.alertStripText}>
                        {gpsFirst.length} homestay{gpsFirst.length > 1 ? 's' : ''} need GPS capture before the form can open
                      </Text>
                    </View>
                  )}

                  {/* Horizontal scroll of route stops */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                    {homestays.slice(0, 8).map(h => (
                      <Pressable
                        key={h.id}
                        style={[S.stopCard, h.needs_gps === 1 && { borderColor: Colors.orange, borderWidth: 1.5 }]}
                        onPress={() => {
                          if (h.active_assessment_id) {
                            router.push({
                              pathname: '/assessor/start-assessment' as any,
                              params: {
                                assessmentId: String(h.active_assessment_id),
                                formId:       '0',
                                homestayId:   String(h.id),
                                homestayName: h.name ?? '',
                                clusterName:  h.cluster_name ?? '',
                                isOffline:    '0',
                              },
                            });
                          } else {
                            router.push((`/assessor/new-assessment?homestay_id=${h.id}`) as any);
                          }
                        }}
                      >
                        {h.needs_gps === 1 && (
                          <View style={S.gpsTag}>
                            <Ionicons name="location" size={10} color={Colors.orange} />
                            <Text style={S.gpsTagText}>GPS first</Text>
                          </View>
                        )}
                        <Text style={S.stopTitle} numberOfLines={1}>{h.name}</Text>
                        <Text style={S.stopSub} numberOfLines={1}>{h.village_name ?? h.cluster_name ?? '—'}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 }}>
                          <View style={[S.dot, { backgroundColor: statusColor(h.status) }]} />
                          <Text style={S.stopStatus}>{h.pending_type ?? h.status}</Text>
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}
            </View>

            {/* Operating logic — static, stays as reference */}
            <View style={S.card}>
              <View style={S.cardHeader}>
                <Text style={S.cardTitle}>Assessment operating logic</Text>
              </View>
              <View style={{ padding: 16 }}>
                <LogicRow label="Eligibility" value="Training or HHSP enrolled homestays only" />
                <LogicRow label="First capture" value="GPS + timestamp + live entrance photo" />
                <LogicRow label="Commercial fields" value="Filled by assessor in field, not owner" />
                <LogicRow label="Village contacts" value="Auto-pulled from cluster master" />
                <LogicRow label="Output" value="Mapped owner profile + admin report + mentor tasks" />
                <LogicRow label="Close form after" value="Geo-proof → sections → scorecard → pathway" noBorder />
              </View>
            </View>

          </View>
        )}

        {/* ══════════════════════════════════════════════
            MENTOR MODE
        ══════════════════════════════════════════════ */}
        {activeTab === 'mentor' && (
          <View>

            {/* Mentor KPI Grid */}
            <View style={S.kpiGrid}>
              <KpiCard label="Active cases"  value={mentor_kpis.active_cases} sub="Month 1–6 support" />
              <KpiCard label="Visits due"    value={mentor_kpis.visits_due}   sub="This week" isAlert={mentor_kpis.visits_due > 0} />
              <KpiCard label="Calls due"     value={mentor_kpis.calls_due}    sub="Today / tomorrow" isAlert={mentor_kpis.calls_due > 0} />
              <KpiCard label="Overdue logs"  value={mentor_kpis.overdue_logs} sub="Entry pending" isAlert={mentor_kpis.overdue_logs > 0} />
            </View>

            {/* Mentor queue */}
            <View style={S.card}>
              <View style={S.cardHeader}>
                <Text style={S.cardTitle}>Mentor queue</Text>
              </View>

              {mentor_queue.length === 0 ? (
                <View style={S.emptyBox}>
                  <Ionicons name="checkmark-circle-outline" size={32} color={Colors.green} />
                  <Text style={[S.muted, { marginTop: 8, textAlign: 'center' }]}>
                    All caught up — no pending mentor actions
                  </Text>
                </View>
              ) : (
                mentor_queue.map((action, i) => {
                  const badge = dueBadge(Number(action.days_until_due));
                  const isLast = i === mentor_queue.length - 1;
                  return (
                    <View key={action.id} style={[S.queueItem, !isLast && S.queueBorder]}>
                      <View style={S.actionIconWrap}>
                        <Ionicons name={actionIcon(action.action_type)} size={16} color={Colors.teal} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={S.queueTitle}>{action.homestay_name}</Text>
                        {action.support_month && (
                          <Text style={S.muted}>{action.support_month}</Text>
                        )}
                        <Text style={S.queueDesc} numberOfLines={2}>{action.action_point}</Text>
                      </View>
                      <View style={[S.badge, { backgroundColor: badge.bg }]}>
                        <Text style={[S.badgeText, { color: badge.fg }]}>{badge.label}</Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>

          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </AppShell>
  );
}

// ─────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────
const KpiCard = ({ label, value, sub, isAlert = false }: {
  label: string; value: number; sub: string; isAlert?: boolean;
}) => (
  <View style={[S.kpiMini, isAlert && { borderColor: Colors.orange, backgroundColor: Colors.orangeLight }]}>
    <Text style={S.kpiLabel}>{label}</Text>
    <Text style={[S.kpiValue, isAlert && { color: Colors.orange }]}>{value}</Text>
    <Text style={S.kpiSub}>{sub}</Text>
  </View>
);

const LogicRow = ({ label, value, noBorder }: { label: string; value: string; noBorder?: boolean }) => (
  <View style={[S.logicRow, noBorder && { borderBottomWidth: 0 }]}>
    <Text style={S.logicLabel}>{label}</Text>
    <Text style={S.logicValue}>{value}</Text>
  </View>
);

// ─────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────
const S = StyleSheet.create({
  centred: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30 },
  errorTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark, marginTop: 12, marginBottom: 6, textAlign: 'center' },

  card: {
    backgroundColor: Colors.white, borderRadius: 12,
    borderWidth: 1, borderColor: Colors.border, marginBottom: 16, overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark },
  seeAll: { fontSize: 12, fontWeight: '600', color: Colors.teal },

  modeHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', flexWrap: 'wrap', gap: 14, padding: 16,
  },
  h3: { fontSize: 16, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  muted: { fontSize: 12, color: Colors.gray },
  tabText: { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabTextActive: { color: Colors.dark },

  // KPI
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  kpiMini: {
    flex: 1, minWidth: '45%', backgroundColor: Colors.white,
    padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border,
  },
  kpiLabel: { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase' },
  kpiValue: { fontSize: 22, fontWeight: '800', color: Colors.dark, marginVertical: 4 },
  kpiSub: { fontSize: 11, color: Colors.gray },

  // Route stops
  alertStrip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.orangeLight, borderRadius: 8, padding: 10, marginBottom: 12,
  },
  alertStripText: { fontSize: 12, color: Colors.orange, fontWeight: '600', flex: 1 },

  stopCard: {
    backgroundColor: Colors.white, padding: 12, borderRadius: 10,
    borderWidth: 1, borderColor: Colors.border, width: 150,
  },
  gpsTag: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    marginBottom: 6,
  },
  gpsTagText: { fontSize: 9, fontWeight: '700', color: Colors.orange, textTransform: 'uppercase' },
  stopTitle: { fontSize: 12, fontWeight: '700', color: Colors.dark },
  stopSub: { fontSize: 11, color: Colors.gray, marginTop: 2 },
  stopStatus: { fontSize: 10, color: Colors.gray },
  dot: { width: 6, height: 6, borderRadius: 3 },

  emptyBox: {
    alignItems: 'center', padding: 30,
  },

  // Logic rows
  logicRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10,
  },
  logicLabel: { flex: 1, fontSize: 13, color: Colors.gray },
  logicValue: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.dark, textAlign: 'right' },

  // Mentor queue
  queueItem: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 16 },
  queueBorder: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  actionIconWrap: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: Colors.tealLight, alignItems: 'center', justifyContent: 'center',
    marginTop: 2,
  },
  queueTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  queueDesc: { fontSize: 12, color: Colors.dark2, marginTop: 4 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, marginTop: 2 },
  badgeText: { fontSize: 10, fontWeight: '700' },
});