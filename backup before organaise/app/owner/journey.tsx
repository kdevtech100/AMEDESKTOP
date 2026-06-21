import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, View
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchOwnerJourney } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getOwnerCache, saveOwnerCache } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'2-digit' }) : '—';

const actionStatusMeta = (s: string) => {
  if (s === 'completed')   return { bg: Colors.greenLight,  fg: Colors.green,  label: 'Completed'   };
  if (s === 'in_progress') return { bg: Colors.blueLight,   fg: Colors.blue,   label: 'In Progress' };
  if (s === 'overdue')     return { bg: Colors.redLight,    fg: Colors.red,    label: 'Overdue'     };
  return { bg: Colors.orangeLight, fg: Colors.orange, label: 'Pending' };
};

const ownerLabel = (o: string) => {
  if (o === 'admin')    return { icon: 'business-outline',  label: 'Admin Team'    };
  if (o === 'assessor') return { icon: 'person-outline',    label: 'Your Mentor'   };
  if (o === 'owner')    return { icon: 'home-outline',      label: 'You'           };
  return { icon: 'ellipse-outline', label: o };
};

type Tab = 'journey' | 'training' | 'visits';

export default function OwnerJourney() {
  const router = useRouter();
  const { isOnline } = useNetwork();

  const [data,       setData]       = useState<any>(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache,  setFromCache]  = useState(false);
  const [activeTab,  setActiveTab]  = useState<Tab>('journey');
  const [expandedAction, setExpandedAction] = useState<number | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      if (isOnline !== false) {
        const res = await fetchOwnerJourney();
        setData(res.data);
        const db = await getDB();
        await saveOwnerCache(db, 'owner_journey', res.data);
        setFromCache(false);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB();
      const cached = await getOwnerCache(db, 'owner_journey');
      if (cached) { setData(cached); setFromCache(true); }
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOnline]);

  useEffect(() => { load(); }, [load]);

  const actions:     any[] = data?.action_points  ?? [];
  const training:    any[] = data?.training        ?? [];
  const visits:      any[] = data?.visits          ?? [];
  const support      = data?.support_status        ?? null;

  const pendingActions   = actions.filter(a => a.status !== 'completed');
  const completedActions = actions.filter(a => a.status === 'completed');

  if (loading) return (
    <AppShell currentRole="owner">
      <View style={{ flex:1, alignItems:'center', justifyContent:'center' }}>
        <ActivityIndicator size="large" color={Colors.orange} />
      </View>
    </AppShell>
  );

  return (
    <AppShell currentRole="owner">
      {fromCache && (
        <View style={{ flexDirection:'row', alignItems:'center', gap:8, backgroundColor:Colors.orange, paddingHorizontal:20, paddingVertical:10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize:12, color:Colors.white, fontWeight:'600', flex:1 }}>Offline — cached data.</Text>
        </View>
      )}

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.orange} />}>

        {/* Hero KPI strip */}
        <View style={S.heroStrip}>
          <KpiItem icon="checkmark-done-outline" val={String(completedActions.length)} label="Done" color={Colors.green} />
          <KpiItem icon="alert-circle-outline"   val={String(pendingActions.length)}   label="Open"     color={pendingActions.length > 0 ? Colors.orange : Colors.gray} />
          <KpiItem icon="school-outline"         val={String(training.length)}         label="Trainings" color={Colors.teal} />
          <KpiItem icon="calendar-outline"       val={String(visits.length)}           label="Visits"   color={Colors.blue} />
          <Pressable style={S.askBtn} onPress={() => router.push('/owner/request' as any)}>
            <Ionicons name="chatbubble-outline" size={14} color={Colors.white} />
            <Text style={S.askBtnText}>Ask Mentor</Text>
          </Pressable>
        </View>

        {/* Support status banner */}
        {support && support.support_status && (
          <View style={[S.supportBanner, {
            backgroundColor: support.support_status === 'completed' ? Colors.greenLight :
                             support.support_status === 'action_required' ? Colors.redLight : Colors.blueLight,
            borderColor: support.support_status === 'completed' ? Colors.green :
                         support.support_status === 'action_required' ? Colors.red : Colors.blue,
          }]}>
            <Ionicons
              name={support.support_status === 'completed' ? 'checkmark-circle' : support.support_status === 'action_required' ? 'alert-circle' : 'ribbon-outline'}
              size={16}
              color={support.support_status === 'completed' ? Colors.green : support.support_status === 'action_required' ? Colors.red : Colors.blue}
            />
            <View style={{ flex: 1 }}>
              <Text style={[S.supportBannerTitle, {
                color: support.support_status === 'completed' ? Colors.green : support.support_status === 'action_required' ? Colors.red : Colors.blue
              }]}>
                Support Status: {support.support_status.replace('_', ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())}
              </Text>
              {support.mentor_name && <Text style={{ fontSize:11, color:Colors.gray, marginTop:2 }}>Mentor: {support.mentor_name}{support.mentor_phone ? ` · ${support.mentor_phone}` : ''}</Text>}
            </View>
          </View>
        )}

        {/* Tabs */}
        <View style={S.tabRow}>
          {([
            { id: 'journey',  label: 'Action Points', icon: 'list-outline'    },
            { id: 'training', label: 'My Training',   icon: 'school-outline'  },
            { id: 'visits',   label: 'Mentor Visits', icon: 'calendar-outline'},
          ] as {id:Tab;label:string;icon:string}[]).map(t => (
            <Pressable key={t.id} style={[S.tab, activeTab === t.id && S.tabActive]} onPress={() => setActiveTab(t.id)}>
              <Ionicons name={t.icon as any} size={13} color={activeTab === t.id ? Colors.white : Colors.gray} />
              <Text style={[S.tabText, activeTab === t.id && S.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* ── ACTION POINTS TAB ── */}
        {activeTab === 'journey' && (
          <View style={{ gap: 14 }}>
            {actions.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="checkmark-circle-outline" size={44} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>No action points yet</Text>
                <Text style={globalStyles.emptyDesc}>Your mentor will assign action points during your support journey.</Text>
              </View>
            ) : (
              <>
                {pendingActions.length > 0 && (
                  <View style={S.card}>
                    <Text style={S.cardTitle}>Open Actions ({pendingActions.length})</Text>
                    {pendingActions.map((a, idx) => {
                      const sm    = actionStatusMeta(a.status);
                      const ol    = ownerLabel(a.action_owner);
                      const isExp = expandedAction === a.id;
                      return (
                        <Pressable key={a.id} style={[S.actionRow, idx === pendingActions.length - 1 && { borderBottomWidth: 0 }]}
                          onPress={() => setExpandedAction(isExp ? null : a.id)}>
                          <View style={{ flex: 1 }}>
                            <Text style={S.actionTitle}>{a.action_point}</Text>
                            <View style={{ flexDirection:'row', gap:8, marginTop:5, flexWrap:'wrap', alignItems:'center' }}>
                              <View style={[S.smBadge, { backgroundColor: sm.bg }]}>
                                <Text style={[S.smBadgeText, { color: sm.fg }]}>{sm.label}</Text>
                              </View>
                              <View style={{ flexDirection:'row', alignItems:'center', gap:4 }}>
                                <Ionicons name={ol.icon as any} size={11} color={Colors.gray} />
                                <Text style={S.actionMeta}>{ol.label}</Text>
                              </View>
                              {a.due_date && (
                                <Text style={[S.actionMeta, a.status === 'overdue' && { color: Colors.red }]}>
                                  · Due {fmtDate(a.due_date)}
                                </Text>
                              )}
                            </View>
                            {isExp && a.proof_rule && a.proof_rule !== 'None' && (
                              <View style={[S.notesBox, { marginTop: 8 }]}>
                                <Text style={S.notesLabel}>WHAT IS NEEDED</Text>
                                <Text style={S.notesText}>{a.proof_rule}</Text>
                              </View>
                            )}
                          </View>
                          <Ionicons name={isExp ? 'chevron-up' : 'chevron-down'} size={14} color={Colors.gray} />
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                {completedActions.length > 0 && (
                  <View style={S.card}>
                    <Text style={S.cardTitle}>Completed ({completedActions.length})</Text>
                    {completedActions.map((a, idx) => (
                      <View key={a.id} style={[S.actionRow, { opacity: 0.7 }, idx === completedActions.length - 1 && { borderBottomWidth: 0 }]}>
                        <Ionicons name="checkmark-circle" size={16} color={Colors.green} style={{ marginRight: 8, marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={[S.actionTitle, { textDecorationLine: 'line-through', color: Colors.gray }]}>{a.action_point}</Text>
                          <Text style={S.actionMeta}>{fmtDate(a.due_date)}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}
          </View>
        )}

        {/* ── TRAINING TAB ── */}
        {activeTab === 'training' && (
          training.length === 0 ? (
            <View style={globalStyles.emptyState}>
              <Ionicons name="school-outline" size={44} color={Colors.grayLight} />
              <Text style={globalStyles.emptyTitle}>No training records yet</Text>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {training.map((t: any, idx: number) => {
                const attPct = t.total_days > 0 ? Math.round((t.attendance_days / t.total_days) * 100) : 0;
                return (
                  <View key={idx} style={S.card}>
                    <View style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'flex-start', marginBottom:12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={S.cardTitle}>{t.batch_title}</Text>
                        <Text style={{ fontSize:11, color:Colors.gray }}>{t.batch_code} · {t.training_type}</Text>
                      </View>
                      <View style={[S.smBadge, { backgroundColor: t.training_status === 'completed' ? Colors.greenLight : Colors.blueLight }]}>
                        <Text style={[S.smBadgeText, { color: t.training_status === 'completed' ? Colors.green : Colors.blue }]}>
                          {(t.training_status ?? '').replace('_', ' ')}
                        </Text>
                      </View>
                    </View>
                    <Row label="Venue"       value={t.venue ?? '—'} />
                    <Row label="Dates"       value={`${fmtDate(t.start_date)} – ${fmtDate(t.end_date)}`} />
                    <Row label="Lead Mentor" value={t.lead_mentor ?? '—'} />
                    <Row label="Attendance"  value={`${t.attendance_days} of ${t.total_days} days (${attPct}%)`} />
                    {t.outcome_notes && (
                      <View style={[S.notesBox, { marginTop: 12 }]}>
                        <Text style={S.notesLabel}>MENTOR NOTES</Text>
                        <Text style={S.notesText}>{t.outcome_notes}</Text>
                      </View>
                    )}
                    {/* Attendance bar */}
                    <View style={{ height:6, backgroundColor:Colors.bg, borderRadius:3, marginTop:12, overflow:'hidden' }}>
                      <View style={{ height:6, width:`${attPct}%` as any, backgroundColor: attPct >= 75 ? Colors.green : attPct >= 50 ? Colors.orange : Colors.red, borderRadius:3 }} />
                    </View>
                  </View>
                );
              })}
            </View>
          )
        )}

        {/* ── MENTOR VISITS TAB ── */}
        {activeTab === 'visits' && (
          visits.length === 0 ? (
            <View style={globalStyles.emptyState}>
              <Ionicons name="calendar-outline" size={44} color={Colors.grayLight} />
              <Text style={globalStyles.emptyTitle}>No mentor visits logged yet</Text>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {visits.map((v: any, idx: number) => (
                <View key={idx} style={S.card}>
                  <View style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center', marginBottom:12 }}>
                    <Text style={S.cardTitle}>{fmtDate(v.visit_date)}</Text>
                    <View style={[S.smBadge, { backgroundColor: v.mode === 'field_visit' ? Colors.greenLight : Colors.blueLight }]}>
                      <Text style={[S.smBadgeText, { color: v.mode === 'field_visit' ? Colors.green : Colors.blue }]}>
                        {(v.mode ?? '').replace('_', ' ')}
                      </Text>
                    </View>
                  </View>
                  {v.mentor_name  && <Row label="Mentor"            value={v.mentor_name} />}
                  {v.objective    && <Row label="Objective"         value={v.objective} />}
                  {v.improvements && (
                    <View style={[S.notesBox, { marginTop: 8 }]}>
                      <Text style={S.notesLabel}>IMPROVEMENTS NOTED</Text>
                      <Text style={S.notesText}>{v.improvements}</Text>
                    </View>
                  )}
                  {v.next_steps   && (
                    <View style={[S.notesBox, { borderLeftColor: Colors.orange, backgroundColor: Colors.orangeLight, marginTop: 8 }]}>
                      <Text style={[S.notesLabel, { color: Colors.orange }]}>NEXT STEPS</Text>
                      <Text style={S.notesText}>{v.next_steps}</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
          )
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </AppShell>
  );
}

const KpiItem = ({ icon, val, label, color }: any) => (
  <View style={S.kpiItem}>
    <Ionicons name={icon} size={14} color={color} />
    <Text style={[S.kpiVal, { color }]}>{val}</Text>
    <Text style={S.kpiLabel}>{label}</Text>
  </View>
);
const Row = ({ label, value }: { label: string; value: string }) => (
  <View style={S.row}>
    <Text style={S.rowLabel}>{label}</Text>
    <Text style={S.rowValue}>{value}</Text>
  </View>
);

const S = StyleSheet.create({
  heroStrip:    { flexDirection:'row', backgroundColor:Colors.white, borderRadius:14, borderWidth:1, borderColor:Colors.border, padding:12, marginBottom:14, alignItems:'center', gap:4 },
  kpiItem:      { flex:1, alignItems:'center', gap:2 },
  kpiVal:       { fontSize:16, fontWeight:'900' },
  kpiLabel:     { fontSize:9, fontWeight:'700', color:Colors.gray, textTransform:'uppercase' },
  askBtn:       { flexDirection:'row', alignItems:'center', gap:6, backgroundColor:Colors.orange, paddingHorizontal:12, paddingVertical:8, borderRadius:8 },
  askBtnText:   { fontSize:12, fontWeight:'700', color:Colors.white },
  supportBanner:{ flexDirection:'row', alignItems:'flex-start', gap:10, borderRadius:10, padding:14, marginBottom:14, borderWidth:1 },
  supportBannerTitle: { fontSize:13, fontWeight:'700' },
  tabRow:       { flexDirection:'row', gap:8, marginBottom:14 },
  tab:          { flex:1, flexDirection:'row', alignItems:'center', justifyContent:'center', gap:5, paddingVertical:9, borderRadius:10, borderWidth:1, borderColor:Colors.border, backgroundColor:Colors.white },
  tabActive:    { backgroundColor:Colors.orange, borderColor:Colors.orange },
  tabText:      { fontSize:12, fontWeight:'600', color:Colors.gray },
  tabTextActive:{ color:Colors.white },
  card:         { backgroundColor:Colors.white, borderRadius:12, borderWidth:1, borderColor:Colors.border, padding:16 },
  cardTitle:    { fontSize:13, fontWeight:'800', color:Colors.dark, marginBottom:12, textTransform:'uppercase', letterSpacing:0.4 },
  actionRow:    { flexDirection:'row', alignItems:'flex-start', gap:10, paddingVertical:14, borderBottomWidth:1, borderBottomColor:Colors.border },
  actionTitle:  { fontSize:13, fontWeight:'600', color:Colors.dark, lineHeight:18 },
  actionMeta:   { fontSize:11, color:Colors.gray },
  smBadge:      { borderRadius:6, paddingHorizontal:8, paddingVertical:3 },
  smBadgeText:  { fontSize:10, fontWeight:'700' },
  notesBox:     { borderLeftWidth:3, borderLeftColor:Colors.teal, backgroundColor:Colors.bg, padding:10, borderRadius:4 },
  notesLabel:   { fontSize:9, fontWeight:'800', color:Colors.gray, textTransform:'uppercase', letterSpacing:0.5, marginBottom:3 },
  notesText:    { fontSize:12, color:Colors.dark, lineHeight:17 },
  row:          { flexDirection:'row', justifyContent:'space-between', paddingVertical:8, borderBottomWidth:1, borderBottomColor:Colors.bg },
  rowLabel:     { fontSize:12, color:Colors.gray, flex:1 },
  rowValue:     { fontSize:12, fontWeight:'700', color:Colors.dark, flex:1, textAlign:'right' },
});