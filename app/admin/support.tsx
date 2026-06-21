import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  fetchAssessors,
  fetchSupportBatches,
  updateSupportStatus,
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

// ─── types ───────────────────────────────────────────────────
interface SupportParticipant {
  id: number;
  homestay_id: number;
  homestay_name: string;
  owner_name?: string;
  village_name?: string;
  mentor_name?: string;
  mentor_id?: number;
  support_status: 'ongoing' | 'action_required' | 'completed' | 'dropped_out';
  attendance_pct: number;
  total_actions: number;
  completed_actions: number;
  pending_actions: number;
  last_interaction?: string;
  outcome_notes?: string;
  visits?: number;
  calls?: number;
  tickets_raised?: number;
  tickets_resolved?: number;
}

interface SupportBatch {
  id: number;
  batch_code: string;
  title: string;
  training_type: string;
  location?: string;
  lead_mentor?: string;
  start_date?: string;
  end_date?: string;
  total_participants: number;
  ongoing: number;
  completed: number;
  dropped_out: number;
  action_required: number;
  avg_attendance_pct: number;
  participants: SupportParticipant[];
}

interface Kpis {
  total_participants: number;
  ongoing: number;
  completed: number;
  action_required: number;
  dropped_out: number;
  avg_attendance: number;
  total_visits: number;
  total_calls: number;
  tickets_raised: number;
  tickets_resolved: number;
  avg_resolution_time: string;
}

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const SUPPORT_STATUSES: { value: string; label: string; bg: string; fg: string }[] = [
  { value: 'ongoing',         label: 'Ongoing Support', bg: Colors.blueLight,   fg: Colors.blue   },
  { value: 'action_required', label: 'Action Required', bg: Colors.orangeLight, fg: Colors.orange },
  { value: 'completed',       label: 'Completed',       bg: Colors.greenLight,  fg: Colors.green  },
  { value: 'dropped_out',     label: 'Drop Out',        bg: Colors.redLight,    fg: Colors.red    },
];

const statusStyle = (v: string) =>
  SUPPORT_STATUSES.find(s => s.value === v) ?? { label: v, bg: Colors.bg, fg: Colors.gray };

// ─── component ───────────────────────────────────────────────
export default function AdminSupport() {
  const router = useRouter();

  const [batches,    setBatches]    = useState<SupportBatch[]>([]);
  const [kpis,       setKpis]       = useState<Kpis | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving,     setSaving]     = useState(false);

  const [expandedBatch, setExpandedBatch] = useState<number | null>(null);

  // Filters
  const [search,          setSearch]          = useState('');
  const [filterBatch,     setFilterBatch]     = useState('');
  const [filterStatus,    setFilterStatus]    = useState('');
  const [filterMentor,    setFilterMentor]    = useState('');
  const [filterLocation,  setFilterLocation]  = useState('');
  const [filterVisits,    setFilterVisits]    = useState('');
  const [filterCalls,     setFilterCalls]     = useState('');
  const [filterTickets,   setFilterTickets]   = useState('');
  const [filterActions,   setFilterActions]   = useState('');

  const [mentorList,    setMentorList]    = useState<any[]>([]);
  const [locationList,  setLocationList]  = useState<string[]>([]);
  const [pickerModal,   setPickerModal]   = useState<{
    key: string; label: string; options: { label: string; value: string }[];
  } | null>(null);

  const [statusModal,          setStatusModal]          = useState(false);
  const [selectedParticipant,  setSelectedParticipant]  = useState<SupportParticipant | null>(null);
  const [newStatus,            setNewStatus]            = useState('');
  const [statusNotes,          setStatusNotes]          = useState('');

  // ── load ──────────────────────────────────────────────────
  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const [batchRes, mentorRes] = await Promise.all([
        fetchSupportBatches(),
        fetchAssessors({ is_mentor: 1 } as any),
      ]);
      const batchData: SupportBatch[] = batchRes.data ?? [];
      setBatches(batchData);
      setKpis(batchRes.kpis ?? null);
      setMentorList(mentorRes.data ?? []);

      // Derive unique locations from batches
      const locs = [...new Set(batchData.map(b => b.location).filter(Boolean))] as string[];
      setLocationList(locs);
    } catch {
      // silent — pull-to-refresh will retry
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── derived: unique mentor names across all participants ──
  const allMentorNames = React.useMemo(() => {
    const names = new Set<string>();
    batches.forEach(b => b.participants.forEach(p => { if (p.mentor_name) names.add(p.mentor_name); }));
    return [...names].sort();
  }, [batches]);

  // ── participant filter (applied per-participant, not per-batch) ──
  const participantMatchesFilters = (p: SupportParticipant): boolean => {
    if (filterStatus && p.support_status !== filterStatus) return false;

    // Mentor filter — matches participant's assigned mentor, not batch lead_mentor
    if (filterMentor && (p.mentor_name ?? '') !== filterMentor) return false;

    if (filterVisits === 'has_visits' && !(p.visits && p.visits > 0)) return false;
    if (filterVisits === 'no_visits'  &&   p.visits && p.visits > 0)  return false;

    if (filterCalls === 'has_calls' && !(p.calls && p.calls > 0)) return false;
    if (filterCalls === 'no_calls'  &&   p.calls && p.calls > 0)  return false;

    if (filterTickets === 'has_open'      && (p.tickets_raised ?? 0) === (p.tickets_resolved ?? 0)) return false;
    if (filterTickets === 'all_resolved'  && (p.tickets_raised ?? 0) !== (p.tickets_resolved ?? 0)) return false;

    if (filterActions === 'has_pending'   && p.pending_actions === 0)                      return false;
    if (filterActions === 'all_completed' && (p.pending_actions > 0 || p.total_actions === 0)) return false;

    if (search) {
      const q = search.toLowerCase();
      if (!p.homestay_name.toLowerCase().includes(q) && !(p.owner_name ?? '').toLowerCase().includes(q)) return false;
    }

    return true;
  };

  // ── batch filter (batch-level fields only) ──────────────
  const displayedBatches = batches.filter(b => {
    if (filterBatch    && b.batch_code !== filterBatch)     return false;
    if (filterLocation && b.location   !== filterLocation)  return false;
    return true;
  });

  // Flat list for filtered view (when any participant-level filter is active)
  const isParticipantFiltered = !!(filterStatus || filterMentor || filterVisits || filterCalls || filterTickets || filterActions || search);

  const allParticipants = displayedBatches.flatMap(b =>
    b.participants
      .filter(participantMatchesFilters)
      .map(p => ({ ...p, _batch: b }))
  );

  // ── picker helpers ────────────────────────────────────────
  const openPicker = (key: string, label: string, options: { label: string; value: string }[]) =>
    setPickerModal({ key, label, options });
  const closePicker = () => setPickerModal(null);

  const getPickerValue = (key: string) => {
    const map: Record<string, string> = {
      batch: filterBatch, status: filterStatus, mentor: filterMentor,
      location: filterLocation, visits: filterVisits, calls: filterCalls,
      tickets: filterTickets, actions: filterActions,
    };
    return map[key] ?? '';
  };

  const setPickerValue = (key: string, value: string) => {
    if (key === 'batch')    setFilterBatch(value);
    if (key === 'status')   setFilterStatus(value);
    if (key === 'mentor')   setFilterMentor(value);
    if (key === 'location') setFilterLocation(value);
    if (key === 'visits')   setFilterVisits(value);
    if (key === 'calls')    setFilterCalls(value);
    if (key === 'tickets')  setFilterTickets(value);
    if (key === 'actions')  setFilterActions(value);
  };

  // ── status modal ──────────────────────────────────────────
  const openStatusModal = (p: SupportParticipant) => {
    setSelectedParticipant(p);
    setNewStatus(p.support_status);
    setStatusNotes('');
    setStatusModal(true);
  };

  const handleSaveStatus = async () => {
    if (!selectedParticipant) return;
    setSaving(true);
    try {
      await updateSupportStatus(selectedParticipant.homestay_id, newStatus);
      setStatusModal(false);
      await load();
    } catch { }
    finally { setSaving(false); }
  };

  const hasFilters = !!(search || filterBatch || filterStatus || filterMentor || filterLocation || filterVisits || filterCalls || filterTickets || filterActions);

  const clearFilters = () => {
    setSearch(''); setFilterBatch(''); setFilterStatus(''); setFilterMentor('');
    setFilterLocation(''); setFilterVisits(''); setFilterCalls('');
    setFilterTickets(''); setFilterActions('');
  };

  // ─────────────────────────────────────────────────────────
  return (
    <View style={{ flex: 1 }}>
    <AppShell currentRole="admin">

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}>

        {/* Header */}
        <View style={S.pageHeader}>
          <View>
            <Text style={S.pageTitle}>Post-Training Support</Text>
            <Text style={S.pageSub}>6-Month Handholding Programme — by Training Batch</Text>
          </View>
        </View>

        {/* KPI Strip */}
        {kpis && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}
            contentContainerStyle={S.kpiStripContent}>
            <KpiChip label="Total"         val={String(kpis.total_participants)}   icon="people-outline"           color={Colors.dark}   />
            <KpiChip label="Ongoing"       val={String(kpis.ongoing)}              icon="ribbon-outline"           color={Colors.blue}   />
            <KpiChip label="Action!"       val={String(kpis.action_required)}      icon="alert-circle-outline"     color={Colors.orange} />
            <KpiChip label="Completed"     val={String(kpis.completed)}            icon="checkmark-circle-outline" color={Colors.green}  />
            <KpiChip label="Dropped"       val={String(kpis.dropped_out)}          icon="close-circle-outline"     color={Colors.red}    />
            <KpiChip label="Avg Attend."   val={`${kpis.avg_attendance}%`}         icon="analytics-outline"        color={Colors.teal}   />
            <View style={{ width: 1, backgroundColor: Colors.border, marginVertical: 8 }} />
            <KpiChip label="Visits"        val={String(kpis.total_visits ?? 0)}    icon="walk-outline"             color={Colors.dark}   />
            <KpiChip label="Calls"         val={String(kpis.total_calls ?? 0)}     icon="call-outline"             color={Colors.blue}   />
            <KpiChip label="Tickets"       val={`${kpis.tickets_raised ?? 0}/${kpis.tickets_resolved ?? 0}`} icon="chatbubbles-outline" color={Colors.orange} />
            <KpiChip label="Avg Res."      val={kpis.avg_resolution_time ?? '—'}   icon="time-outline"             color={Colors.teal}   />
          </ScrollView>
        )}

        {/* Filter Bar */}
        <View style={S.filterBar}>
          <View style={S.searchBox}>
            <Ionicons name="search-outline" size={14} color={Colors.gray} />
            <TextInput style={S.searchInput} placeholder="Search homestay or owner…"
              placeholderTextColor={Colors.grayLight} value={search} onChangeText={setSearch} />
            {!!search && <Pressable onPress={() => setSearch('')} hitSlop={8}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable>}
          </View>

          <FilterBtn label={filterBatch   || 'Batch'}    isActive={!!filterBatch}
            onPress={() => openPicker('batch', 'Training Batch', [
              { label: 'All Batches', value: '' },
              ...batches.map(b => ({ label: `${b.batch_code} · ${b.title}`, value: b.batch_code })),
            ])} />

          <FilterBtn label={filterStatus ? (SUPPORT_STATUSES.find(s => s.value === filterStatus)?.label ?? filterStatus) : 'Status'} isActive={!!filterStatus}
            onPress={() => openPicker('status', 'Support Status', [
              { label: 'All Statuses', value: '' },
              ...SUPPORT_STATUSES.map(s => ({ label: s.label, value: s.value })),
            ])} />

          {/* Mentor filter — uses participant mentor_name, not batch lead_mentor */}
          <FilterBtn label={filterMentor  || 'Mentor'}   isActive={!!filterMentor}
            onPress={() => openPicker('mentor', 'Assigned Mentor', [
              { label: 'All Mentors', value: '' },
              ...allMentorNames.map(n => ({ label: n, value: n })),
            ])} />

          {locationList.length > 0 && (
            <FilterBtn label={filterLocation || 'Location'} isActive={!!filterLocation}
              onPress={() => openPicker('location', 'Location', [
                { label: 'All Locations', value: '' },
                ...locationList.map(l => ({ label: l, value: l })),
              ])} />
          )}

          <FilterBtn label={filterVisits  ? `Visits: ${filterVisits.replace('_', ' ')}`   : 'Visits'}   isActive={!!filterVisits}
            onPress={() => openPicker('visits', 'Site Visits', [
              { label: 'All',                value: ''          },
              { label: 'Has Logged Visits',  value: 'has_visits'},
              { label: 'No Visits Yet',      value: 'no_visits' },
            ])} />

          <FilterBtn label={filterCalls   ? `Calls: ${filterCalls.replace('_', ' ')}`     : 'Calls'}    isActive={!!filterCalls}
            onPress={() => openPicker('calls', 'Support Calls', [
              { label: 'All',               value: ''         },
              { label: 'Has Logged Calls',  value: 'has_calls'},
              { label: 'No Calls Yet',      value: 'no_calls' },
            ])} />

          <FilterBtn label={filterTickets ? `Tickets: ${filterTickets.replace('_', ' ')}` : 'Tickets'}  isActive={!!filterTickets}
            onPress={() => openPicker('tickets', 'Support Tickets', [
              { label: 'All',             value: ''            },
              { label: 'Has Open Tickets',value: 'has_open'    },
              { label: 'All Resolved',    value: 'all_resolved'},
            ])} />

          <FilterBtn label={filterActions ? `Actions: ${filterActions.replace('_', ' ')}` : 'Actions'}  isActive={!!filterActions}
            onPress={() => openPicker('actions', 'Action Points', [
              { label: 'All',                 value: ''            },
              { label: 'Has Pending Actions', value: 'has_pending' },
              { label: 'All Completed',       value: 'all_completed'},
            ])} />

          {hasFilters && (
            <Pressable style={S.clearBtn} onPress={clearFilters}>
              <Ionicons name="close" size={13} color={Colors.red} />
              <Text style={S.clearBtnText}>Clear</Text>
            </Pressable>
          )}
        </View>

        {/* Active filter pills */}
        {hasFilters && (
          <View style={S.pillRow}>
            {filterBatch    && <Pill label={`Batch: ${filterBatch}`}          onClose={() => setFilterBatch('')} />}
            {filterStatus   && <Pill label={SUPPORT_STATUSES.find(s => s.value === filterStatus)?.label ?? filterStatus} onClose={() => setFilterStatus('')} />}
            {filterMentor   && <Pill label={`Mentor: ${filterMentor}`}        onClose={() => setFilterMentor('')} />}
            {filterLocation && <Pill label={`Location: ${filterLocation}`}    onClose={() => setFilterLocation('')} />}
            {filterVisits   && <Pill label={`Visits: ${filterVisits.replace('_', ' ')}`}   onClose={() => setFilterVisits('')} />}
            {filterCalls    && <Pill label={`Calls: ${filterCalls.replace('_', ' ')}`}     onClose={() => setFilterCalls('')} />}
            {filterTickets  && <Pill label={`Tickets: ${filterTickets.replace('_', ' ')}`} onClose={() => setFilterTickets('')} />}
            {filterActions  && <Pill label={`Actions: ${filterActions.replace('_', ' ')}`} onClose={() => setFilterActions('')} />}
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} size="large" />
        ) : isParticipantFiltered ? (

          /* ── Flat table when participant-level filter active ── */
          <View style={S.tableCard}>
            <View style={S.tableHeader}>
              {([['HOMESTAY',3],['BATCH',2],['MENTOR',2],['ATTEND.',1],['ACTIONS',1],['STATUS',2],['',1]] as [string,number][]).map(([l,f],i) => (
                <View key={i} style={[S.th, { flex: f }]}>
                  <Text style={S.thText}>{l}</Text>
                </View>
              ))}
            </View>
            {allParticipants.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="people-outline" size={40} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>No participants match filters</Text>
              </View>
            ) : allParticipants.map((p: any, idx: number) => {
              const ss = statusStyle(p.support_status);
              return (
                <View key={p.id} style={[S.tr, idx === allParticipants.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={[S.td, { flex: 3 }]}>
                    <Text style={S.tdBold} numberOfLines={1}>{p.homestay_name}</Text>
                    <Text style={S.tdSub}>{p.owner_name ?? '—'} · {p.village_name ?? '—'}</Text>
                  </View>
                  <View style={[S.td, { flex: 2 }]}>
                    <Text style={S.tdText} numberOfLines={1}>{p._batch.batch_code}</Text>
                    <Text style={S.tdSub} numberOfLines={1}>{p._batch.title}</Text>
                  </View>
                  <View style={[S.td, { flex: 2 }]}>
                    <Text style={S.tdText}>{p.mentor_name ?? '—'}</Text>
                  </View>
                  <View style={[S.td, { flex: 1 }]}>
                    <Text style={[S.tdBold, { color: p.attendance_pct >= 75 ? Colors.green : p.attendance_pct >= 50 ? Colors.orange : Colors.red }]}>
                      {p.attendance_pct}%
                    </Text>
                  </View>
                  <View style={[S.td, { flex: 1 }]}>
                    <Text style={S.tdBold}>{p.completed_actions}/{p.total_actions}</Text>
                    {p.pending_actions > 0 && <Text style={[S.tdSub, { color: Colors.orange }]}>{p.pending_actions} pending</Text>}
                  </View>
                  <View style={[S.td, { flex: 2, alignItems: 'flex-start' }]}>
                    <Pressable onPress={() => openStatusModal(p)} style={[S.statusBadge, { backgroundColor: ss.bg }]}>
                      <Text style={[S.statusBadgeText, { color: ss.fg }]}>{ss.label}</Text>
                      <Ionicons name="chevron-down" size={10} color={ss.fg} />
                    </Pressable>
                  </View>
                  <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                    <Pressable style={S.viewBtn}
                      onPress={() => router.push({ pathname: '/admin/profile' as any, params: { id: String(p.homestay_id) } })}>
                      <Text style={S.viewBtnText}>View</Text>
                      <Ionicons name="arrow-forward" size={11} color={Colors.orange} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>

        ) : (

          /* ── Batch-grouped view ── */
          <View style={{ gap: 12 }}>
            {displayedBatches.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="school-outline" size={48} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>No training batches with support data</Text>
                <Text style={globalStyles.emptyDesc}>Post-training support is generated from training batch outcomes.</Text>
              </View>
            ) : displayedBatches.map(batch => {
              const isOpen = expandedBatch === batch.id;
              return (
                <View key={batch.id} style={S.batchCard}>
                  <Pressable style={S.batchHeader} onPress={() => setExpandedBatch(isOpen ? null : batch.id)}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <Text style={S.batchCode}>{batch.batch_code}</Text>
                        <Text style={S.batchTitle} numberOfLines={1}>{batch.title}</Text>
                        {batch.training_type && (
                          <View style={S.typePill}><Text style={S.typePillText}>{batch.training_type}</Text></View>
                        )}
                      </View>
                      <Text style={S.batchMeta}>
                        {batch.location ? `${batch.location} · ` : ''}
                        {batch.lead_mentor ? `Mentor: ${batch.lead_mentor} · ` : ''}
                        {fmtDate(batch.start_date)}{batch.end_date ? ` – ${fmtDate(batch.end_date)}` : ''}
                      </Text>
                    </View>
                    <View style={S.batchKpiRow}>
                      <MiniKpi label="Total"   val={batch.total_participants}       color={Colors.dark}   />
                      <MiniKpi label="Ongoing" val={batch.ongoing}                 color={Colors.blue}   />
                      <MiniKpi label="Action!" val={batch.action_required}         color={Colors.orange} />
                      <MiniKpi label="Done"    val={batch.completed}               color={Colors.green}  />
                      <MiniKpi label="Dropout" val={batch.dropped_out}             color={Colors.red}    />
                      <MiniKpi label="Att."    val={`${batch.avg_attendance_pct}%`} color={Colors.teal}  />
                    </View>
                    <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.gray} style={{ marginLeft: 12 }} />
                  </Pressable>

                  {isOpen && (
                    <View>
                      <View style={{ height: 1, backgroundColor: Colors.border }} />
                      {batch.participants.length === 0 ? (
                        <View style={{ padding: 20, alignItems: 'center' }}>
                          <Text style={{ color: Colors.gray, fontSize: 13 }}>No support participants yet.</Text>
                        </View>
                      ) : (
                        <ScrollView horizontal showsHorizontalScrollIndicator>
                          <View style={{ minWidth: 900 }}>
                            <View style={[S.tableHeader, { backgroundColor: Colors.bg }]}>
                              {([['HOMESTAY',180],['VILLAGE',120],['MENTOR',140],['ATTEND.',80],['ACTIONS',80],['LAST CONTACT',110],['STATUS',140],['',70]] as [string,number][]).map(([l,w],i) => (
                                <Text key={i} style={[S.thText, { width: w, paddingHorizontal: 12, paddingVertical: 10 }]}>{l}</Text>
                              ))}
                            </View>
                            {batch.participants.map((p, idx) => {
                              const ss = statusStyle(p.support_status);
                              return (
                                <View key={p.id} style={[S.trFixed, idx === batch.participants.length - 1 && { borderBottomWidth: 0 }]}>
                                  <View style={{ width: 180, paddingHorizontal: 12, paddingVertical: 13 }}>
                                    <Text style={S.tdBold} numberOfLines={1}>{p.homestay_name}</Text>
                                    <Text style={S.tdSub}>{p.owner_name ?? '—'}</Text>
                                  </View>
                                  <Text style={[S.tdText, { width: 120, paddingHorizontal: 12, paddingVertical: 13 }]}>{p.village_name ?? '—'}</Text>
                                  <Text style={[S.tdText, { width: 140, paddingHorizontal: 12, paddingVertical: 13 }]}>{p.mentor_name ?? '—'}</Text>
                                  <View style={{ width: 80, paddingHorizontal: 12, paddingVertical: 13 }}>
                                    <Text style={[S.tdBold, { color: p.attendance_pct >= 75 ? Colors.green : p.attendance_pct >= 50 ? Colors.orange : Colors.red }]}>
                                      {p.attendance_pct}%
                                    </Text>
                                  </View>
                                  <View style={{ width: 80, paddingHorizontal: 12, paddingVertical: 13 }}>
                                    <Text style={S.tdBold}>{p.completed_actions}/{p.total_actions}</Text>
                                    {p.pending_actions > 0 && <Text style={[S.tdSub, { color: Colors.orange }]}>{p.pending_actions} pending</Text>}
                                  </View>
                                  <Text style={[S.tdSub, { width: 110, paddingHorizontal: 12, paddingVertical: 13 }]}>{fmtDate(p.last_interaction)}</Text>
                                  <View style={{ width: 140, paddingHorizontal: 12, paddingVertical: 13 }}>
                                    <Pressable onPress={() => openStatusModal(p)} style={[S.statusBadge, { backgroundColor: ss.bg }]}>
                                      <Text style={[S.statusBadgeText, { color: ss.fg }]}>{ss.label}</Text>
                                      <Ionicons name="chevron-down" size={10} color={ss.fg} />
                                    </Pressable>
                                  </View>
                                  <View style={{ width: 70, paddingHorizontal: 12, paddingVertical: 13 }}>
                                    <Pressable style={S.viewBtn}
                                      onPress={() => router.push({ pathname: '/admin/profile' as any, params: { id: String(p.homestay_id) } })}>
                                      <Text style={S.viewBtnText}>View</Text>
                                      <Ionicons name="arrow-forward" size={11} color={Colors.orange} />
                                    </Pressable>
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        </ScrollView>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Filter picker modal */}
      <Modal visible={!!pickerModal} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closePicker}>
        <Pressable style={S.modalOverlay} onPress={closePicker}>
          <View style={[S.modalCard, { maxWidth: 380, maxHeight: 480 }]}>
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>{pickerModal?.label}</Text>
              <Pressable onPress={closePicker} hitSlop={10}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
              {pickerModal?.options.map((opt, i) => {
                const isActive = opt.value === getPickerValue(pickerModal.key);
                return (
                  <Pressable key={i}
                    style={[S.pickerRow, isActive && { backgroundColor: Colors.orangeLight }]}
                    onPress={() => { setPickerValue(pickerModal.key, opt.value); closePicker(); }}>
                    <Text style={[S.pickerRowText, isActive && { color: Colors.orange, fontWeight: '700' }]}>
                      {opt.label}
                    </Text>
                    {isActive && <Ionicons name="checkmark-circle" size={18} color={Colors.orange} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* Status update modal */}
      <Modal visible={statusModal} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={() => setStatusModal(false)}>
        <Pressable style={S.modalOverlay} onPress={() => setStatusModal(false)}>
          <Pressable style={S.modalCard} onPress={() => {}}>
            <View style={S.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={S.modalTitle}>Update Support Status</Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }} numberOfLines={1}>
                  {selectedParticipant?.homestay_name}
                </Text>
              </View>
              <Pressable onPress={() => setStatusModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ padding: 20, gap: 10 }}>
              {SUPPORT_STATUSES.map(s => (
                <Pressable key={s.value}
                  style={[S.statusOption, newStatus === s.value && { borderColor: s.fg, backgroundColor: s.bg }]}
                  onPress={() => setNewStatus(s.value)}>
                  <View style={[S.radioCircle, newStatus === s.value && { borderColor: s.fg }]}>
                    {newStatus === s.value && <View style={[S.radioDot, { backgroundColor: s.fg }]} />}
                  </View>
                  <Text style={[S.statusOptionText, newStatus === s.value && { color: s.fg, fontWeight: '700' }]}>{s.label}</Text>
                </Pressable>
              ))}
              <View style={{ marginTop: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Notes (optional)</Text>
                <TextInput style={S.notesInput} multiline numberOfLines={3}
                  placeholder="Reason for status change…"
                  placeholderTextColor={Colors.grayLight}
                  value={statusNotes} onChangeText={setStatusNotes} />
              </View>
            </View>
            <View style={S.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setStatusModal(false)} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]} onPress={handleSaveStatus} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={globalStyles.btnPrimaryText}>Save Status</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

    </AppShell>
    </View>
  );
}

// ─── helper components ────────────────────────────────────────
const FilterBtn = ({ label, isActive, onPress }: { label: string; isActive: boolean; onPress: () => void }) => (
  <Pressable style={[S.filterBtn, isActive && S.filterBtnActive]} onPress={onPress}>
    <Text style={[S.filterBtnText, isActive && { color: Colors.orange }]} numberOfLines={1}>{label}</Text>
    <Ionicons name="chevron-down" size={12} color={isActive ? Colors.orange : Colors.gray} />
  </Pressable>
);

const KpiChip = ({ label, val, icon, color }: any) => (
  <View style={S.kpiChip}>
    <Ionicons name={icon} size={14} color={color} style={{ marginBottom: 4 }} />
    <Text style={[S.kpiVal, { color }]}>{val}</Text>
    <Text style={S.kpiLab}>{label}</Text>
  </View>
);

const MiniKpi = ({ label, val, color }: any) => (
  <View style={S.miniKpi}>
    <Text style={[S.miniKpiVal, { color }]}>{val}</Text>
    <Text style={S.miniKpiLab}>{label}</Text>
  </View>
);

const Pill = ({ label, onClose }: any) => (
  <View style={S.pill}>
    <Text style={S.pillText}>{label}</Text>
    <Pressable onPress={onClose} hitSlop={6}><Ionicons name="close" size={11} color={Colors.orange} /></Pressable>
  </View>
);

// ─── styles ───────────────────────────────────────────────────
const S = StyleSheet.create({
  pageHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  pageTitle:   { fontSize: 22, fontWeight: '800', color: Colors.dark },
  pageSub:     { fontSize: 12, color: Colors.gray, marginTop: 2 },

  kpiStripContent: { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  kpiChip:     { minWidth: 90, paddingHorizontal: 12, alignItems: 'center', paddingVertical: 14, borderRightWidth: 1, borderRightColor: Colors.border },
  kpiVal:      { fontSize: 18, fontWeight: '800' },
  kpiLab:      { fontSize: 8, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2, textAlign: 'center' },

  filterBar:   { flexDirection: 'row', gap: 8, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' },
  searchBox:   { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, flex: 1, minWidth: 200, maxWidth: 300 },
  searchInput: { flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterBtn:   { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 160 },
  filterBtnActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  filterBtnText:   { fontSize: 12, color: Colors.gray, fontWeight: '500' },
  clearBtn:    { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 8 },
  clearBtnText:{ fontSize: 12, color: Colors.red, fontWeight: '600' },

  pillRow:     { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  pill:        { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.orangeLight, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.orange + '40' },
  pillText:    { fontSize: 12, color: Colors.orange, fontWeight: '600' },

  batchCard:   { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  batchHeader: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  batchCode:   { fontSize: 11, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
  batchTitle:  { fontSize: 14, fontWeight: '700', color: Colors.dark, flex: 1 },
  batchMeta:   { fontSize: 11, color: Colors.gray, marginTop: 4 },
  typePill:    { backgroundColor: Colors.blueLight, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  typePillText:{ fontSize: 10, fontWeight: '600', color: Colors.blue },
  batchKpiRow: { flexDirection: 'row', gap: 6 },
  miniKpi:     { alignItems: 'center', minWidth: 40 },
  miniKpiVal:  { fontSize: 14, fontWeight: '800' },
  miniKpiLab:  { fontSize: 8, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase' },

  tableCard:   { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 8 },
  tableHeader: { flexDirection: 'row', backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:          { paddingVertical: 10, paddingHorizontal: 12 },
  thText:      { fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
  tr:          { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.bg, alignItems: 'center' },
  trFixed:     { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td:          { paddingVertical: 13, paddingHorizontal: 12 },
  tdBold:      { fontSize: 13, fontWeight: '700', color: Colors.dark },
  tdText:      { fontSize: 13, color: Colors.dark },
  tdSub:       { fontSize: 11, color: Colors.gray, marginTop: 2 },

  statusBadge:     { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  statusBadgeText: { fontSize: 10, fontWeight: '700' },
  viewBtn:     { flexDirection: 'row', alignItems: 'center', gap: 3 },
  viewBtnText: { fontSize: 11, fontWeight: '700', color: Colors.orange },

  pickerRow:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  pickerRowText: { fontSize: 14, color: Colors.dark, fontWeight: '500', flex: 1 },
  modalOverlay:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard:     { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 480, overflow: 'hidden' },
  modalHeader:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle:    { fontSize: 16, fontWeight: '800', color: Colors.dark },
  modalFooter:   { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border },
  statusOption:     { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  statusOptionText: { fontSize: 14, color: Colors.dark, fontWeight: '500' },
  radioCircle: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  radioDot:    { width: 10, height: 10, borderRadius: 5 },
  notesInput:  { backgroundColor: Colors.bg, borderRadius: 8, padding: 12, fontSize: 13, borderWidth: 1, borderColor: Colors.border, color: Colors.dark, minHeight: 72, textAlignVertical: 'top' },
});