import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Modal, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  createAssessorAction,
  fetchAssessorBatchHomestays,
  fetchAssessorOwnerMessages,
  fetchAssessorTrainingBatches,
  fetchJourneyDetail,
  logMentorVisit,
  updateAssessorActionStatus,
} from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

// ── Types ────────────────────────────────────────────────────
interface Batch {
  id: number; batch_code: string; title: string; status: string;
  start_date: string; end_date: string; venue: string;
  enrolled_count: number; completed_count: number;
}
interface BatchHomestay {
  id: number; homestay_name: string; homestay_status: string;
  owner_name: string; village_name: string; cluster_name: string;
  training_status: string; attendance_days: number; total_days: number;
  outcome_notes: string; latest_score: number; score_band: string;
  total_actions: number; done_actions: number; open_actions: number;
  visit_count: number; last_visit_date: string; actions: Action[];
  support_status?: string; // ongoing | completed | dropped_out | action_required
  assigned_at?: string;
}
interface Action {
  id: number; action_point: string; action_type: string;
  action_owner: string; status: string; due_date: string;
}
interface OwnerMessage {
  id: number; subject: string; category: string; status: string;
  owner_name: string; hours_open: number; message_count: number;
  messages: Array<{ sender_role: string; sender_name: string; message: string; created_at: string }>;
}

// ── Helpers ───────────────────────────────────────────────────
const scoreColor = (s: number) => s >= 75 ? Colors.green : s >= 50 ? Colors.yellow : s > 0 ? Colors.orange : Colors.grayLight;
const actionStatusColor = (s: string) => {
  if (s === 'completed') return { bg: Colors.greenLight, fg: Colors.green };
  if (s === 'in_progress') return { bg: Colors.blueLight, fg: Colors.blue };
  if (s === 'overdue') return { bg: Colors.redLight, fg: Colors.red };
  return { bg: Colors.orangeLight, fg: Colors.orange };
};
const fmtDate = (d: string) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—';
const ACTION_STATUSES = ['pending', 'in_progress', 'completed', 'overdue'];

// Grouping logic for sidebar
type JourneyGroup = 'newly_assigned' | 'active' | 'past';
const getGroup = (h: BatchHomestay): JourneyGroup => {
  const s = (h.support_status ?? '').toLowerCase();
  const ts = (h.training_status ?? '').toLowerCase();
  if (s === 'completed' || ts === 'completed') return 'past';
  if (!h.visit_count && !h.done_actions) return 'newly_assigned';
  return 'active';
};

const GROUP_META: Record<JourneyGroup, { label: string; color: string; icon: string }> = {
  newly_assigned: { label: 'Newly Assigned', color: Colors.blue, icon: 'star-outline' },
  active: { label: 'Currently Active', color: Colors.teal, icon: 'pulse-outline' },
  past: { label: 'Past (6M Completed)', color: Colors.gray, icon: 'checkmark-done-outline' },
};

// ── Component ─────────────────────────────────────────────────
export default function AssessorJourneys() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchPickerOpen, setBatchPickerOpen] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState<Batch | null>(null);
  const [homestays, setHomestays] = useState<BatchHomestay[]>([]);
  const [selectedHomestay, setSelectedHomestay] = useState<BatchHomestay | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [ownerMessages, setOwnerMessages] = useState<OwnerMessage[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [loadingHomestays, setLoadingHomestays] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<JourneyGroup | ''>('');
  const [activeTab, setActiveTab] = useState<'overview' | 'actions' | 'visits' | 'messages'>('overview');
  const [updatingAction, setUpdatingAction] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Modals
  const [statusPickerAction, setStatusPickerAction] = useState<Action | null>(null);
  const [logModal, setLogModal] = useState(false);
  const [logForm, setLogForm] = useState({ visit_date: '', mode: 'field_visit', objective: '', improvements: '', next_steps: '', escalation: 'None' });
  const [savingLog, setSavingLog] = useState(false);
  const [actionModal, setActionModal] = useState(false);
  const [newAction, setNewAction] = useState({ action_point: '', action_type: 'task', action_owner: 'assessor' as 'admin' | 'assessor' | 'owner', due_date: '' });
  const [savingAction, setSavingAction] = useState(false);
  const [expandedMsg, setExpandedMsg] = useState<number | null>(null);

  const [locationFilter, setLocationFilter] = useState('');
  const [timeFilter, setTimeFilter] = useState('');

  // Modals for the dropdowns
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);

  // Extract unique clusters from the loaded homestays for the dropdown
  const uniqueLocations = Array.from(new Set(homestays.map(h => h.cluster_name).filter(Boolean)));

  const loadBatches = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoadingBatches(true);
    try {
      const res = await fetchAssessorTrainingBatches();
      const list: Batch[] = res.data ?? [];
      setBatches(list);
      if (!selectedBatch && list.length > 0) setSelectedBatch(list[0]);
    } catch { setFeedback({ type: 'error', msg: 'Failed to load batches.' }); }
    finally { setLoadingBatches(false); setRefreshing(false); }
  }, []);

  useEffect(() => { loadBatches(); }, []);

  useEffect(() => {
    if (!selectedBatch) return;
    setSelectedHomestay(null); setDetail(null); setOwnerMessages([]);
    loadBatchHomestays(selectedBatch.id);
  }, [selectedBatch]);

  const loadBatchHomestays = async (batchId: number) => {
    setLoadingHomestays(true);
    try {
      const res = await fetchAssessorBatchHomestays(batchId);
      setHomestays(res.data ?? []);
    } catch { setHomestays([]); }
    finally { setLoadingHomestays(false); }
  };

  useEffect(() => {
    if (!selectedHomestay) return;
    loadDetail(selectedHomestay.id);
    if (activeTab === 'messages') loadMessages(selectedHomestay.id);
  }, [selectedHomestay]);

  useEffect(() => {
    if (activeTab === 'messages' && selectedHomestay) loadMessages(selectedHomestay.id);
  }, [activeTab]);

  const loadDetail = async (id: number) => {
    setLoadingDetail(true);
    try { const res = await fetchJourneyDetail(id); setDetail(res.data); }
    catch { setDetail(null); }
    finally { setLoadingDetail(false); }
  };

  const loadMessages = async (id: number) => {
    setLoadingMessages(true);
    try { const res = await fetchAssessorOwnerMessages(id); setOwnerMessages(res.data ?? []); }
    catch { setOwnerMessages([]); }
    finally { setLoadingMessages(false); }
  };

  const handleActionStatus = async (action: Action, newStatus: string) => {
    setUpdatingAction(action.id);
    try {
      await updateAssessorActionStatus(action.id, newStatus);
      setSelectedHomestay(prev => prev ? { ...prev, actions: prev.actions.map(a => a.id === action.id ? { ...a, status: newStatus } : a) } : prev);
      setFeedback({ type: 'success', msg: `Action marked ${newStatus}.` });
      setTimeout(() => setFeedback(null), 3000);
    } catch (e: any) { setFeedback({ type: 'error', msg: e.message || 'Update failed.' }); }
    finally { setUpdatingAction(null); setStatusPickerAction(null); }
  };

  const handleCreateAction = async () => {
    if (!selectedHomestay || !newAction.action_point.trim()) {
      setFeedback({ type: 'error', msg: 'Action point is required.' }); return;
    }
    setSavingAction(true);
    try {
      await createAssessorAction(selectedHomestay.id, newAction);
      setActionModal(false);
      setNewAction({ action_point: '', action_type: 'task', action_owner: 'assessor', due_date: '' });
      await loadDetail(selectedHomestay.id);
      // Refresh actions in selected homestay
      const res = await fetchAssessorBatchHomestays(selectedBatch!.id);
      const updated = (res.data ?? []).find((h: BatchHomestay) => h.id === selectedHomestay.id);
      if (updated) setSelectedHomestay(updated);
      setFeedback({ type: 'success', msg: 'Action point created.' });
      setTimeout(() => setFeedback(null), 3000);
    } catch (e: any) { setFeedback({ type: 'error', msg: e.message || 'Failed to create action.' }); }
    finally { setSavingAction(false); }
  };

  const handleLogVisit = async () => {
    if (!selectedHomestay || !logForm.visit_date || !logForm.mode) {
      setFeedback({ type: 'error', msg: 'Visit date and mode are required.' }); return;
    }
    setSavingLog(true);
    try {
      await logMentorVisit(selectedHomestay.id, logForm as any);
      setLogModal(false);
      setLogForm({ visit_date: '', mode: 'field_visit', objective: '', improvements: '', next_steps: '', escalation: 'None' });
      await loadDetail(selectedHomestay.id);
      setFeedback({ type: 'success', msg: 'Visit logged.' });
    } catch (e: any) { setFeedback({ type: 'error', msg: e.message || 'Failed.' }); }
    finally { setSavingLog(false); }
  };

  // Sidebar grouping
  // Sidebar grouping & filtering
  const grouped: Record<JourneyGroup, BatchHomestay[]> = { newly_assigned: [], active: [], past: [] };

  homestays.filter(h => {
    // 1. Text Search
    if (search && !h.homestay_name.toLowerCase().includes(search.toLowerCase()) && !h.owner_name?.toLowerCase().includes(search.toLowerCase())) return false;

    // 2. Status Group Filter

    // 3. Location Filter
    if (locationFilter && h.cluster_name !== locationFilter) return false;

    // 4. Time Period Filter (Based on last visit)
    if (timeFilter) {
      const daysSinceVisit = h.last_visit_date
        ? (new Date().getTime() - new Date(h.last_visit_date).getTime()) / (1000 * 3600 * 24)
        : Infinity; // Infinity means never visited

      if (timeFilter === 'last_7' && daysSinceVisit > 7) return false;
      if (timeFilter === 'last_30' && daysSinceVisit > 30) return false;
      if (timeFilter === 'needs_visit' && daysSinceVisit <= 30) return false; // Hide recently visited
    }

    return true;
  }).forEach(h => grouped[getGroup(h)].push(h));

  const TABS = ['overview', 'actions', 'visits', 'messages'] as const;
  const TAB_LABELS = {
    overview: 'Overview',
    actions: `Actions (${selectedHomestay?.total_actions ?? 0})`,
    visits: `Visits (${selectedHomestay?.visit_count ?? 0})`,
    messages: `Messages (${ownerMessages.length})`,
  };

  return (
    <View style={{ flex: 1 }}>
      <AppShell currentRole="assessor">
        <View style={S.root}>

          {/* ══ LEFT SIDEBAR ══════════════════════════════════════ */}
          <View style={S.sidebar}>
            {/* Batch selector */}
            <View style={S.batchSection}>
              <Text style={S.sectionLabel}>Training Batch</Text>
              {loadingBatches ? <ActivityIndicator color={Colors.teal} style={{ margin: 12 }} /> : (
                <View style={{ paddingHorizontal: 12, marginTop: 4 }}>
                  <Pressable
                    style={[S.dropdownBtn, !batches.length && { opacity: 0.6 }]}
                    onPress={() => batches.length > 0 && setBatchPickerOpen(true)}
                  >
                    <View style={{ flex: 1 }}>
                      {selectedBatch ? (
                        <>
                          <Text style={S.dropdownCode}>{selectedBatch.batch_code}</Text>
                          <Text style={S.dropdownTitle} numberOfLines={1}>{selectedBatch.title}</Text>
                        </>
                      ) : (
                        <Text style={S.dropdownPlaceholder}>
                          {batches.length === 0 ? 'No batches assigned' : 'Select a batch...'}
                        </Text>
                      )}
                    </View>
                    <Ionicons name="chevron-down" size={16} color={Colors.gray} />
                  </Pressable>
                </View>
              )}
            </View>

            {/* Search + group filter */}
            <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, gap: 8 }}>
              <View style={S.searchBar}>
                <Ionicons name="search-outline" size={13} color={Colors.gray} />
                <TextInput style={S.searchInput} placeholder="Search homestay…"
                  placeholderTextColor={Colors.grayLight} value={search} onChangeText={setSearch} />
              </View>
              {/* Group filter pills */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable style={[S.groupPill, !groupFilter && S.groupPillActive]}
                    onPress={() => setGroupFilter('')}>
                    <Text style={[S.groupPillText, !groupFilter && S.groupPillTextActive]}>All</Text>
                  </Pressable>
                  {(Object.keys(GROUP_META) as JourneyGroup[]).map(g => {
                    const meta = GROUP_META[g];
                    const count = grouped[g].length;
                    const isActive = groupFilter === g;
                    return (
                      <Pressable key={g} style={[S.groupPill, isActive && { backgroundColor: meta.color + '20', borderColor: meta.color }]}
                        onPress={() => setGroupFilter(g === groupFilter ? '' : g)}>
                        <Ionicons name={meta.icon as any} size={10} color={isActive ? meta.color : Colors.gray} />
                        <Text style={[S.groupPillText, isActive && { color: meta.color, fontWeight: '700' }]}>
                          {g === 'newly_assigned' ? 'New' : g === 'active' ? 'Active' : 'Past'} ({count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>


            {/* Filter Dropdown Row */}
            <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: Colors.border }}>
              <Pressable style={[S.dropdownBtn, { flex: 1 }]}
                onPress={() => setLocationPickerOpen(true)}>
                <Text style={[S.dropdownPlaceholder, locationFilter && { color: Colors.teal, fontWeight: '700' }]} numberOfLines={1}>
                  {locationFilter ? locationFilter : 'All Locations'}
                </Text>
                <Ionicons name="chevron-down" size={12} color={locationFilter ? Colors.teal : Colors.gray} />
              </Pressable>

              <Pressable style={[S.dropdownBtn, { flex: 1 }]}
                onPress={() => setTimePickerOpen(true)}>
                <Text style={[S.dropdownPlaceholder, timeFilter && { color: Colors.teal, fontWeight: '700' }]} numberOfLines={1}>
                  {timeFilter === 'last_7' ? 'Visited (7d)' : timeFilter === 'last_30' ? 'Visited (30d)' : timeFilter === 'needs_visit' ? 'Needs Visit' : 'Any Time'}
                </Text>
                <Ionicons name="chevron-down" size={12} color={timeFilter ? Colors.teal : Colors.gray} />
              </Pressable>
            </View>

            {/* Group filter pills (Active/Past/New) remain here... */}



            {/* Grouped homestay list */}
            <ScrollView style={{ flex: 1, marginTop: 8 }} showsVerticalScrollIndicator={false}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadBatches(true)} tintColor={Colors.teal} />}>
              {loadingHomestays ? (
                <ActivityIndicator color={Colors.teal} style={{ marginTop: 40 }} />
              ) : (
                (Object.keys(GROUP_META) as JourneyGroup[]).map(g => {
                  // ✅ ADD THIS LINE: If a filter is selected and it doesn't match this group, skip it
                  if (groupFilter && groupFilter !== g) return null;

                  const items = grouped[g];
                  if (items.length === 0) return null;
                  const meta = GROUP_META[g];

                  return (
                    <View key={g}>
                      <View style={[S.groupHeader, { borderLeftColor: meta.color }]}>
                        <Ionicons name={meta.icon as any} size={11} color={meta.color} />
                        <Text style={[S.groupHeaderText, { color: meta.color }]}>{meta.label} · {items.length}</Text>
                      </View>
                      {items.map(h => {
                        const isActive = h.id === selectedHomestay?.id;
                        const pendingActions = h.actions?.filter(a => a.status !== 'completed').length ?? 0;
                        return (
                          <Pressable key={h.id} style={[S.homestayRow, isActive && S.homestayRowActive]}
                            onPress={() => { setSelectedHomestay(h); setActiveTab('overview'); }}>
                            <View style={{ flex: 1 }}>
                              <Text style={[S.homestayName, isActive && { color: Colors.teal }]} numberOfLines={1}>{h.homestay_name}</Text>
                              <Text style={S.homestayMeta}>{h.village_name} · {h.cluster_name}</Text>
                              <View style={{ flexDirection: 'row', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                                {h.latest_score > 0 && (
                                  <View style={[S.miniTag, { backgroundColor: Colors.bg }]}>
                                    <Text style={[S.miniTagText, { color: scoreColor(h.latest_score) }]}>{h.latest_score}%</Text>
                                  </View>
                                )}
                                {pendingActions > 0 && (
                                  <View style={[S.miniTag, { backgroundColor: Colors.orangeLight }]}>
                                    <Text style={[S.miniTagText, { color: Colors.orange }]}>{pendingActions} open</Text>
                                  </View>
                                )}
                              </View>
                            </View>
                            <Text style={S.attendText}>{h.attendance_days}/{h.total_days}d</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  );
                })
              )}
              {!loadingHomestays && homestays.length === 0 && (
                <View style={{ alignItems: 'center', padding: 32 }}>
                  <Ionicons name="home-outline" size={36} color={Colors.grayLight} />
                  <Text style={{ color: Colors.gray, fontSize: 12, marginTop: 8 }}>
                    {selectedBatch ? 'No homestays in this batch' : 'Select a batch'}
                  </Text>
                </View>
              )}
              <View style={{ height: 20 }} />
            </ScrollView>
          </View>

          {/* ══ RIGHT DETAIL PANE ═════════════════════════════════ */}
          <View style={S.detail}>
            {!selectedHomestay ? (
              <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
                <Ionicons name="home-outline" size={52} color={Colors.grayLight} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.gray }}>Select a homestay</Text>
                <Text style={{ fontSize: 12, color: Colors.grayLight }}>Choose a batch then a homestay to view its journey</Text>
              </View>
            ) : (
              <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
                {/* Header */}
                <View style={S.detailHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={S.detailName}>{selectedHomestay.homestay_name}</Text>
                    <Text style={S.detailMeta}>{selectedHomestay.owner_name} · {selectedHomestay.village_name} · {selectedHomestay.cluster_name}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable style={[globalStyles.btn, { backgroundColor: Colors.teal, borderRadius: 8, gap: 6, paddingHorizontal: 12, paddingVertical: 8 }]}
                      onPress={() => { setActionModal(true); }}>
                      <Ionicons name="add-circle-outline" size={14} color={Colors.white} />
                      <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.white }}>Add Action</Text>
                    </Pressable>
                    <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => setLogModal(true)}>
                      <Ionicons name="calendar-outline" size={14} color={Colors.dark} />
                      <Text style={globalStyles.btnOutlineText}>Log Visit</Text>
                    </Pressable>
                  </View>
                </View>

                {/* Feedback */}
                {feedback && (
                  <View style={[S.feedbackBanner, { backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight }]}>
                    <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={14} color={feedback.type === 'success' ? Colors.green : Colors.red} />
                    <Text style={[S.feedbackText, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>{feedback.msg}</Text>
                    <Pressable onPress={() => setFeedback(null)} hitSlop={8}><Ionicons name="close" size={13} color={feedback.type === 'success' ? Colors.green : Colors.red} /></Pressable>
                  </View>
                )}

                {/* KPI strip */}
                <View style={S.kpiStrip}>
                  <KpiChip label="Score" val={selectedHomestay.latest_score > 0 ? `${selectedHomestay.latest_score}%` : '—'} color={scoreColor(selectedHomestay.latest_score)} />
                  <KpiChip label="Attendance" val={`${selectedHomestay.attendance_days}/${selectedHomestay.total_days}`} />
                  <KpiChip label="Actions Done" val={`${selectedHomestay.done_actions}/${selectedHomestay.total_actions}`} color={Colors.teal} />
                  <KpiChip label="Open" val={String(selectedHomestay.open_actions)} color={selectedHomestay.open_actions > 0 ? Colors.orange : Colors.green} />
                  <KpiChip label="Visits" val={String(selectedHomestay.visit_count)} />
                  <KpiChip label="Messages" val={String(ownerMessages.length)} color={ownerMessages.length > 0 ? Colors.blue : Colors.gray} />
                </View>

                {/* Tabs */}
                <View style={S.tabs}>
                  {TABS.map(t => (
                    <Pressable key={t} style={[S.tab, activeTab === t && S.tabActive]} onPress={() => setActiveTab(t)}>
                      <Text style={[S.tabText, activeTab === t && S.tabTextActive]}>{TAB_LABELS[t]}</Text>
                    </Pressable>
                  ))}
                </View>

                {/* ── OVERVIEW ── */}
                {activeTab === 'overview' && (
                  <View style={S.tabBody}>
                    <View style={S.infoCard}>
                      <Text style={S.cardTitle}>Training Progress</Text>
                      <InfoRow label="Batch" val={selectedBatch?.title ?? '—'} />
                      <InfoRow label="Status" val={selectedHomestay.training_status?.replace('_', ' ') ?? '—'} />
                      <InfoRow label="Attendance" val={`${selectedHomestay.attendance_days} of ${selectedHomestay.total_days} days`} />
                      {selectedHomestay.outcome_notes ? <InfoRow label="Notes" val={selectedHomestay.outcome_notes} /> : null}
                    </View>
                    <View style={S.infoCard}>
                      <Text style={S.cardTitle}>Assessment History</Text>
                      {loadingDetail ? <ActivityIndicator color={Colors.teal} /> : (
                        !detail?.scores?.length ? <Text style={S.emptyText}>No assessments yet</Text> :
                          detail.scores.map((sc: any, i: number) => (
                            <View key={i} style={S.scoreRow}>
                              <Text style={S.scoreRowType}>{sc.assessment_type ?? 'Assessment'}</Text>
                              <Text style={[S.scoreRowVal, { color: scoreColor(Number(sc.overall_score)) }]}>{sc.overall_score}%</Text>
                              <Text style={S.scoreRowDate}>{fmtDate(sc.submitted_at)}</Text>
                            </View>
                          ))
                      )}
                    </View>
                  </View>
                )}

                {/* ── ACTIONS ── */}
                {activeTab === 'actions' && (
                  <View style={S.tabBody}>
                    <View style={[S.infoCard, { gap: 0 }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                        <Text style={S.cardTitle}>Action Points</Text>
                        <Pressable style={[S.addBtn]} onPress={() => setActionModal(true)}>
                          <Ionicons name="add" size={13} color={Colors.teal} />
                          <Text style={S.addBtnText}>Create Action</Text>
                        </Pressable>
                      </View>
                      {!selectedHomestay.actions?.length ? (
                        <View style={{ alignItems: 'center', paddingVertical: 30 }}>
                          <Ionicons name="checkmark-circle-outline" size={36} color={Colors.grayLight} />
                          <Text style={S.emptyText}>No action points yet</Text>
                          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 12 }]} onPress={() => setActionModal(true)}>
                            <Ionicons name="add" size={14} color={Colors.white} />
                            <Text style={globalStyles.btnPrimaryText}>Create First Action</Text>
                          </Pressable>
                        </View>
                      ) : selectedHomestay.actions.map((action, i) => {
                        const ac = actionStatusColor(action.status);
                        const isUpdating = updatingAction === action.id;
                        return (
                          <View key={action.id} style={[S.actionRow, i === selectedHomestay.actions.length - 1 && { borderBottomWidth: 0 }]}>
                            <View style={{ flex: 1 }}>
                              <Text style={[S.actionTitle, action.status === 'completed' && { textDecorationLine: 'line-through', color: Colors.gray }]}>{action.action_point}</Text>
                              <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                                {action.action_type && <Text style={S.actionMeta}>{action.action_type}</Text>}
                                {action.action_owner && <Text style={S.actionMeta}>· {action.action_owner}</Text>}
                                {action.due_date && <Text style={[S.actionMeta, action.status === 'overdue' && { color: Colors.red }]}>· Due {fmtDate(action.due_date)}</Text>}
                              </View>
                            </View>
                            <View style={{ alignItems: 'flex-end', gap: 6 }}>
                              <View style={[S.statusBadge, { backgroundColor: ac.bg }]}>
                                <Text style={[S.statusBadgeText, { color: ac.fg }]}>{action.status.replace('_', ' ')}</Text>
                              </View>
                              {isUpdating ? <ActivityIndicator size="small" color={Colors.teal} /> : (
                                <Pressable style={S.updateBtn} onPress={() => setStatusPickerAction(action)}>
                                  <Text style={S.updateBtnText}>Update</Text>
                                  <Ionicons name="chevron-down" size={11} color={Colors.teal} />
                                </Pressable>
                              )}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* ── VISITS ── */}
                {activeTab === 'visits' && (
                  <View style={S.tabBody}>
                    {loadingDetail ? <ActivityIndicator color={Colors.teal} style={{ marginTop: 40 }} /> : (
                      !detail?.visit_logs?.length ? (
                        <View style={{ alignItems: 'center', padding: 40 }}>
                          <Ionicons name="calendar-outline" size={40} color={Colors.grayLight} />
                          <Text style={S.emptyText}>No visits logged yet</Text>
                          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 16 }]} onPress={() => setLogModal(true)}>
                            <Ionicons name="add" size={14} color={Colors.white} />
                            <Text style={globalStyles.btnPrimaryText}>Log First Visit</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <View style={S.infoCard}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 }}>
                            <Text style={S.cardTitle}>Visit & Call Log</Text>
                            <Pressable style={S.addBtn} onPress={() => setLogModal(true)}>
                              <Ionicons name="add" size={13} color={Colors.teal} />
                              <Text style={S.addBtnText}>Log Visit</Text>
                            </Pressable>
                          </View>
                          {detail.visit_logs.map((v: any, i: number) => (
                            <View key={i} style={[S.visitRow, i === detail.visit_logs.length - 1 && { borderBottomWidth: 0 }]}>
                              <View style={S.visitDateBox}>
                                <Text style={S.visitDate}>{fmtDate(v.visit_date)}</Text>
                                <View style={[S.miniTag, { backgroundColor: v.mode === 'field_visit' ? Colors.greenLight : Colors.orangeLight }]}>
                                  <Text style={[S.miniTagText, { color: v.mode === 'field_visit' ? Colors.green : Colors.orange }]}>{v.mode?.replace('_', ' ')}</Text>
                                </View>
                              </View>
                              <View style={{ flex: 1, gap: 4 }}>
                                {v.objective && <Text style={S.visitField}><Text style={S.visitFieldLabel}>Objective: </Text>{v.objective}</Text>}
                                {v.improvements && <Text style={S.visitField}><Text style={S.visitFieldLabel}>Observed: </Text>{v.improvements}</Text>}
                                {v.next_steps && <Text style={S.visitField}><Text style={S.visitFieldLabel}>Next: </Text>{v.next_steps}</Text>}
                              </View>
                            </View>
                          ))}
                        </View>
                      )
                    )}
                  </View>
                )}

                {/* ── MESSAGES (from owner) ── */}
                {activeTab === 'messages' && (
                  <View style={S.tabBody}>
                    {loadingMessages ? <ActivityIndicator color={Colors.teal} style={{ marginTop: 40 }} /> : (
                      ownerMessages.length === 0 ? (
                        <View style={{ alignItems: 'center', padding: 40 }}>
                          <Ionicons name="chatbubble-ellipses-outline" size={40} color={Colors.grayLight} />
                          <Text style={S.emptyText}>No messages from this homestay owner</Text>
                        </View>
                      ) : (
                        <View style={{ gap: 12 }}>
                          {ownerMessages.map(req => (
                            <Pressable key={req.id} style={S.msgCard}
                              onPress={() => setExpandedMsg(expandedMsg === req.id ? null : req.id)}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                <View style={{ flex: 1 }}>
                                  <Text style={S.msgCardTitle}>{req.subject}</Text>
                                  <Text style={S.msgCardMeta}>{req.category} · {req.owner_name} · {req.hours_open < 24 ? `${req.hours_open}h ago` : `${Math.round(req.hours_open / 24)}d ago`}</Text>
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                  <View style={[S.statusBadge, { backgroundColor: req.status === 'resolved' ? Colors.greenLight : Colors.blueLight }]}>
                                    <Text style={[S.statusBadgeText, { color: req.status === 'resolved' ? Colors.green : Colors.blue }]}>{req.status.replace('_', ' ')}</Text>
                                  </View>
                                  <Ionicons name={expandedMsg === req.id ? 'chevron-up' : 'chevron-down'} size={14} color={Colors.gray} />
                                </View>
                              </View>
                              {expandedMsg === req.id && req.messages.length > 0 && (
                                <View style={{ marginTop: 14, gap: 10 }}>
                                  {req.messages.map((msg, i) => {
                                    const isOwner = msg.sender_role === 'owner';
                                    return (
                                      <View key={i} style={[isOwner ? S.msgBubbleOwner : S.msgBubbleAssessor]}>
                                        <Text style={S.msgBubbleSender}>{msg.sender_name} · {new Date(msg.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                                        <Text style={S.msgBubbleText}>{msg.message}</Text>
                                      </View>
                                    );
                                  })}
                                </View>
                              )}
                            </Pressable>
                          ))}
                        </View>
                      )
                    )}
                  </View>
                )}

                <View style={{ height: 40 }} />
              </ScrollView>
            )}
          </View>
        </View>

        {/* ── CREATE ACTION MODAL ── */}
        <Modal visible={actionModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
          <Pressable style={S.overlay} onPress={() => setActionModal(false)}>
            <Pressable style={[S.sheet, { maxWidth: 500 }]} onPress={() => { }}>
              <View style={S.sheetHeader}>
                <Text style={S.sheetTitle}>Create Action Point</Text>
                <Pressable onPress={() => setActionModal(false)} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
              </View>
              <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <View style={{ gap: 14 }}>
                  <View>
                    <Text style={S.fieldLabel}>Action Point *</Text>
                    <TextInput style={[S.fieldInput, { minHeight: 70, textAlignVertical: 'top' }]}
                      value={newAction.action_point} onChangeText={v => setNewAction(p => ({ ...p, action_point: v }))}
                      multiline placeholder="Describe the action to be taken…" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <View>
                    <Text style={S.fieldLabel}>Action Type</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {(['task', 'call', 'visit'] as const).map(t => (
                        <Pressable key={t} style={[S.modeChip, newAction.action_type === t && S.modeChipActive]}
                          onPress={() => setNewAction(p => ({ ...p, action_type: t }))}>
                          <Text style={[{ fontSize: 12, fontWeight: '600', color: Colors.dark }, newAction.action_type === t && { color: Colors.white }]}>{t}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                  <View>
                    <Text style={S.fieldLabel}>Assign To</Text>
                    <View style={{ gap: 8 }}>
                      {([
                        ['admin', '🏢 Admin', 'Escalate to admin team'],
                        ['assessor', '👤 Self (Me)', 'I will handle this'],
                        ['owner', '🏠 Homestay Owner', 'Owner needs to act on this'],
                      ] as const).map(([val, label, desc]) => (
                        <Pressable key={val}
                          style={[S.ownerOption, newAction.action_owner === val && S.ownerOptionActive]}
                          onPress={() => setNewAction(p => ({ ...p, action_owner: val }))}>
                          <View style={[S.radio, newAction.action_owner === val && S.radioActive]}>
                            {newAction.action_owner === val && <View style={S.radioDot} />}
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[S.ownerOptionLabel, newAction.action_owner === val && { color: Colors.teal, fontWeight: '700' }]}>{label}</Text>
                            <Text style={S.ownerOptionDesc}>{desc}</Text>
                          </View>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                  <View>
                    <Text style={S.fieldLabel}>Due Date (optional)</Text>
                    <TextInput style={S.fieldInput} value={newAction.due_date}
                      onChangeText={v => setNewAction(p => ({ ...p, due_date: v }))}
                      placeholder="YYYY-MM-DD" placeholderTextColor={Colors.grayLight} />
                  </View>
                </View>
              </ScrollView>
              <View style={S.sheetFooter}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setActionModal(false)}>
                  <Text style={globalStyles.btnOutlineText}>Cancel</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, savingAction && { opacity: 0.7 }]}
                  onPress={handleCreateAction} disabled={savingAction}>
                  {savingAction ? <ActivityIndicator color="#fff" size="small" /> : <Text style={globalStyles.btnPrimaryText}>Create Action</Text>}
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>

        {/* ── ACTION STATUS PICKER ── */}
        <Modal visible={!!statusPickerAction} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
          <Pressable style={S.overlay} onPress={() => setStatusPickerAction(null)}>
            <Pressable style={[S.sheet, { maxWidth: 340 }]} onPress={() => { }}>
              <View style={S.sheetHeader}>
                <Text style={S.sheetTitle}>Update Status</Text>
                <Pressable onPress={() => setStatusPickerAction(null)} hitSlop={8}><Ionicons name="close" size={20} color={Colors.gray} /></Pressable>
              </View>
              <View style={{ padding: 12, gap: 8 }}>
                {statusPickerAction && <Text style={{ fontSize: 12, color: Colors.gray, paddingBottom: 8 }} numberOfLines={2}>{statusPickerAction.action_point}</Text>}
                {ACTION_STATUSES.map(s => {
                  const ac = actionStatusColor(s);
                  const isCurrent = statusPickerAction?.status === s;
                  return (
                    <Pressable key={s} style={[S.statusOption, isCurrent && { borderColor: ac.fg, borderWidth: 2 }]}
                      onPress={() => statusPickerAction && handleActionStatus(statusPickerAction, s)}>
                      <View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: ac.fg }]} />
                      <Text style={[S.statusOptionText, isCurrent && { fontWeight: '800', color: ac.fg }]}>
                        {s.replace('_', ' ').charAt(0).toUpperCase() + s.replace('_', ' ').slice(1)}
                      </Text>
                      {isCurrent && <Ionicons name="checkmark-circle" size={16} color={ac.fg} />}
                    </Pressable>
                  );
                })}
              </View>
            </Pressable>
          </Pressable>
        </Modal>

        {/* ── LOG VISIT MODAL ── */}
        <Modal visible={logModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
          <Pressable style={S.overlay} onPress={() => setLogModal(false)}>
            <Pressable style={[S.sheet, { maxWidth: 540 }]} onPress={() => { }}>
              <View style={S.sheetHeader}>
                <Text style={S.sheetTitle}>Log Mentor Visit / Call</Text>
                <Pressable onPress={() => setLogModal(false)} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
              </View>
              <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                  <View style={{ flex: 1, minWidth: 140 }}>
                    <Text style={S.fieldLabel}>Visit Date *</Text>
                    <TextInput style={S.fieldInput} placeholder="YYYY-MM-DD" placeholderTextColor={Colors.grayLight}
                      value={logForm.visit_date} onChangeText={v => setLogForm(f => ({ ...f, visit_date: v }))} />
                  </View>
                  <View style={{ flex: 1, minWidth: 140 }}>
                    <Text style={S.fieldLabel}>Mode *</Text>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {[{ val: 'field_visit', label: 'Field Visit' }, { val: 'phone_call', label: 'Phone' }, { val: 'video_call', label: 'Video' }].map(opt => (
                        <Pressable key={opt.val} style={[S.modeChip, logForm.mode === opt.val && S.modeChipActive]}
                          onPress={() => setLogForm(f => ({ ...f, mode: opt.val }))}>
                          <Text style={[{ fontSize: 12, fontWeight: '600', color: Colors.dark }, logForm.mode === opt.val && { color: Colors.white }]}>{opt.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                </View>
                {[
                  { key: 'objective', label: 'Objective', placeholder: 'Purpose of this visit…' },
                  { key: 'improvements', label: 'Improvements Observed', placeholder: 'What has improved?' },
                  { key: 'next_steps', label: 'Next Steps', placeholder: 'What needs to happen before next visit?' },
                ].map(f => (
                  <View key={f.key} style={{ marginTop: 12 }}>
                    <Text style={S.fieldLabel}>{f.label}</Text>
                    <TextInput style={[S.fieldInput, { minHeight: 56, textAlignVertical: 'top' }]} multiline
                      placeholder={f.placeholder} placeholderTextColor={Colors.grayLight}
                      value={(logForm as any)[f.key]} onChangeText={v => setLogForm(prev => ({ ...prev, [f.key]: v }))} />
                  </View>
                ))}
              </ScrollView>
              <View style={S.sheetFooter}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setLogModal(false)}>
                  <Text style={globalStyles.btnOutlineText}>Cancel</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, savingLog && { opacity: 0.7 }]}
                  onPress={handleLogVisit} disabled={savingLog}>
                  {savingLog ? <ActivityIndicator color="#fff" size="small" /> : <Text style={globalStyles.btnPrimaryText}>Save Log</Text>}
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>

        {/* ── BATCH PICKER MODAL ── */}
        <Modal visible={batchPickerOpen} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
          <Pressable style={S.overlay} onPress={() => setBatchPickerOpen(false)}>
            <Pressable style={[S.sheet, { maxWidth: 340, maxHeight: 400 }]} onPress={() => { }}>
              <View style={S.sheetHeader}>
                <Text style={S.sheetTitle}>Select Training Batch</Text>
                <Pressable onPress={() => setBatchPickerOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={20} color={Colors.gray} />
                </Pressable>
              </View>
              <ScrollView showsVerticalScrollIndicator={false}>
                {batches.map(b => {
                  const isCurrent = selectedBatch?.id === b.id;
                  return (
                    <Pressable
                      key={b.id}
                      style={[S.batchOption, isCurrent && S.batchOptionActive]}
                      onPress={() => { setSelectedBatch(b); setBatchPickerOpen(false); }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[S.batchChipCode, isCurrent && { color: Colors.teal }]}>{b.batch_code}</Text>
                        <Text style={[S.dropdownTitle, isCurrent && { color: Colors.teal }]}>{b.title}</Text>
                      </View>
                      {isCurrent && <Ionicons name="checkmark-circle" size={20} color={Colors.teal} />}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        {/* ── LOCATION PICKER MODAL ── */}
        <Modal visible={locationPickerOpen} transparent animationType="fade" statusBarTranslucent>
          <Pressable style={S.overlay} onPress={() => setLocationPickerOpen(false)}>
            <Pressable style={[S.sheet, { maxWidth: 300, maxHeight: 400 }]} onPress={() => { }}>
              <View style={S.sheetHeader}>
                <Text style={S.sheetTitle}>Filter by Location</Text>
                <Pressable onPress={() => setLocationPickerOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={20} color={Colors.gray} />
                </Pressable>
              </View>
              <ScrollView showsVerticalScrollIndicator={false}>
                <Pressable style={[S.batchOption, !locationFilter && S.batchOptionActive]} onPress={() => { setLocationFilter(''); setLocationPickerOpen(false); }}>
                  <Text style={[S.dropdownTitle, !locationFilter && { color: Colors.teal }]}>All Locations</Text>
                  {!locationFilter && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                </Pressable>
                {uniqueLocations.map(loc => (
                  <Pressable key={loc} style={[S.batchOption, locationFilter === loc && S.batchOptionActive]} onPress={() => { setLocationFilter(loc); setLocationPickerOpen(false); }}>
                    <Text style={[S.dropdownTitle, locationFilter === loc && { color: Colors.teal }]}>{loc}</Text>
                    {locationFilter === loc && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                  </Pressable>
                ))}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        {/* ── TIME PERIOD PICKER MODAL ── */}
        <Modal visible={timePickerOpen} transparent animationType="fade" statusBarTranslucent>
          <Pressable style={S.overlay} onPress={() => setTimePickerOpen(false)}>
            <Pressable style={[S.sheet, { maxWidth: 300 }]} onPress={() => { }}>
              <View style={S.sheetHeader}>
                <Text style={S.sheetTitle}>Filter by Visit Time</Text>
                <Pressable onPress={() => setTimePickerOpen(false)} hitSlop={8}>
                  <Ionicons name="close" size={20} color={Colors.gray} />
                </Pressable>
              </View>
              <View style={{ padding: 8 }}>
                {[
                  { val: '', label: 'Any Time (All)' },
                  { val: 'last_7', label: 'Visited in last 7 days' },
                  { val: 'last_30', label: 'Visited in last 30 days' },
                  { val: 'needs_visit', label: 'Needs Visit (>30 days or never)' }
                ].map(opt => (
                  <Pressable key={opt.val} style={[S.batchOption, timeFilter === opt.val && S.batchOptionActive, { borderBottomWidth: 0, borderRadius: 8 }]} onPress={() => { setTimeFilter(opt.val); setTimePickerOpen(false); }}>
                    <Text style={[S.dropdownTitle, timeFilter === opt.val && { color: Colors.teal }]}>{opt.label}</Text>
                    {timeFilter === opt.val && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                  </Pressable>
                ))}
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </AppShell>
    </View>
  );
}

const KpiChip = ({ label, val, color = Colors.dark }: any) => (
  <View style={S.kpiChip}><Text style={[S.kpiChipVal, { color }]}>{val}</Text><Text style={S.kpiChipLabel}>{label}</Text></View>
);
const InfoRow = ({ label, val }: { label: string; val: string }) => (
  <View style={S.infoRow}><Text style={S.infoLabel}>{label}</Text><Text style={S.infoVal}>{val}</Text></View>
);

const S = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  sidebar: { width: 310, borderRightWidth: 1, borderRightColor: Colors.border, backgroundColor: Colors.white, flexDirection: 'column' },
  batchSection: { borderBottomWidth: 1, borderBottomColor: Colors.border, paddingBottom: 10 },
  sectionLabel: { fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', paddingHorizontal: 12, paddingTop: 12, marginBottom: 4 },
  batchChip: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 10, maxWidth: 160 },
  batchChipActive: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  batchChipCode: { fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase' },
  batchChipTitle: { fontSize: 12, fontWeight: '600', color: Colors.dark, marginTop: 2 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.bg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: Colors.border },
  searchInput: { flex: 1, fontSize: 12, color: Colors.dark, outlineStyle: 'none' } as any,
  groupPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  groupPillActive: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  groupPillText: { fontSize: 11, fontWeight: '600', color: Colors.gray },
  groupPillTextActive: { color: Colors.white },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border, borderLeftWidth: 3 },
  groupHeaderText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  homestayRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  homestayRowActive: { backgroundColor: Colors.tealLight },
  homestayName: { fontSize: 13, fontWeight: '700', color: Colors.dark },
  homestayMeta: { fontSize: 11, color: Colors.gray, marginTop: 2 },
  attendText: { fontSize: 12, fontWeight: '700', color: Colors.gray, marginLeft: 8 },
  miniTag: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  miniTagText: { fontSize: 10, fontWeight: '700' },
  detail: { flex: 1, backgroundColor: Colors.bg },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, flexWrap: 'wrap' },
  detailName: { fontSize: 18, fontWeight: '800', color: Colors.dark },
  detailMeta: { fontSize: 12, color: Colors.gray, marginTop: 2 },
  kpiStrip: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, paddingHorizontal: 8 },
  kpiChip: { alignItems: 'center', padding: 12, minWidth: 72 },
  kpiChipVal: { fontSize: 15, fontWeight: '800', color: Colors.dark },
  kpiChipLabel: { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2 },
  tabs: { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tab: { flex: 1, paddingVertical: 11, alignItems: 'center' },
  tabActive: { borderBottomWidth: 2, borderBottomColor: Colors.teal },
  tabText: { fontSize: 11, fontWeight: '600', color: Colors.gray },
  tabTextActive: { color: Colors.teal, fontWeight: '800' },
  tabBody: { padding: 14, gap: 14 },
  infoCard: { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, padding: 16 },
  cardTitle: { fontSize: 13, fontWeight: '800', color: Colors.dark, marginBottom: 14 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  infoLabel: { fontSize: 13, color: Colors.gray },
  infoVal: { fontSize: 13, fontWeight: '600', color: Colors.dark, flex: 1, textAlign: 'right' },
  emptyText: { fontSize: 13, color: Colors.gray, textAlign: 'center', marginTop: 8 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  scoreRowType: { flex: 1, fontSize: 13, color: Colors.dark },
  scoreRowVal: { fontSize: 15, fontWeight: '800', marginRight: 12 },
  scoreRowDate: { fontSize: 11, color: Colors.gray },
  actionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  actionTitle: { fontSize: 13, fontWeight: '600', color: Colors.dark, lineHeight: 18 },
  actionMeta: { fontSize: 11, color: Colors.gray },
  statusBadge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  statusBadgeText: { fontSize: 10, fontWeight: '700' },
  updateBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  updateBtnText: { fontSize: 12, fontWeight: '700', color: Colors.teal },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: Colors.teal, backgroundColor: Colors.tealLight },
  addBtnText: { fontSize: 12, fontWeight: '700', color: Colors.teal },
  visitRow: { flexDirection: 'row', gap: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  visitDateBox: { width: 90, gap: 6 },
  visitDate: { fontSize: 12, fontWeight: '700', color: Colors.dark },
  visitField: { fontSize: 12, color: Colors.dark, lineHeight: 18 },
  visitFieldLabel: { fontWeight: '700', color: Colors.gray },
  msgCard: { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, padding: 14 },
  msgCardTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 3 },
  msgCardMeta: { fontSize: 11, color: Colors.gray },
  msgBubbleOwner: { backgroundColor: Colors.bg, borderRadius: 10, borderBottomLeftRadius: 3, padding: 10, alignSelf: 'flex-start', maxWidth: '80%' },
  msgBubbleAssessor: { backgroundColor: Colors.tealLight, borderRadius: 10, borderBottomRightRadius: 3, padding: 10, alignSelf: 'flex-end', maxWidth: '80%' },
  msgBubbleSender: { fontSize: 10, fontWeight: '700', color: Colors.gray, marginBottom: 4 },
  msgBubbleText: { fontSize: 13, color: Colors.dark, lineHeight: 18 },
  feedbackBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, margin: 12, borderRadius: 8 },
  feedbackText: { flex: 1, fontSize: 12, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 32 },
  sheet: { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 480, overflow: 'hidden', maxHeight: '88%' },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: Colors.dark },
  sheetFooter: { flexDirection: 'row', gap: 10, padding: 20, borderTopWidth: 1, borderTopColor: Colors.border },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 6 },
  fieldInput: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, fontSize: 13, color: Colors.dark, backgroundColor: Colors.bg },
  modeChip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  modeChipActive: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  statusOption: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  statusOptionText: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.dark },
  ownerOption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  ownerOptionActive: { borderColor: Colors.teal, backgroundColor: Colors.tealLight },
  ownerOptionLabel: { fontSize: 13, fontWeight: '600', color: Colors.dark },
  ownerOptionDesc: { fontSize: 11, color: Colors.gray, marginTop: 2 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: Colors.teal },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.teal },

  // Add these alongside your other styles
  dropdownBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, padding: 10, borderRadius: 8 },
  dropdownCode: { fontSize: 10, fontWeight: '800', color: Colors.teal, textTransform: 'uppercase', marginBottom: 2 },
  dropdownTitle: { fontSize: 13, fontWeight: '600', color: Colors.dark },
  dropdownPlaceholder: { fontSize: 13, color: Colors.gray },
  batchOption: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  batchOptionActive: { backgroundColor: Colors.tealLight },
});