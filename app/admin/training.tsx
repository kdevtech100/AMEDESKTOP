import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  createTrainingBatch,
  fetchAssessors,
  fetchClusterFilters,
  fetchTrainingBatches,
  updateTrainingBatchStatus,
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────
interface Batch {
  id: number;
  batch_code: string;
  title: string;
  training_type: string;
  mode: string;
  venue?: string;
  location?: string;
  start_date?: string;
  end_date?: string;
  lead_mentor?: string;
  completion_requirement?: string;
  status: 'upcoming' | 'in_progress' | 'completed' | 'cancelled';
  cluster_name?: string;
  participant_count: number;
  schedule_days: number;
  total_attendance_sheets: number;
  avg_attendance_pct: number;
}
interface Kpis {
  total: number; running: number; upcoming: number; completed: number; total_participants: number;
}
interface DayForm {
  day_number: number; session_date: string; topic: string;
  facilitator: string; time_slot: string; track: string; description: string;
}
type StatusFilter = 'all' | 'in_progress' | 'upcoming' | 'completed';

const STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  upcoming:    { bg: Colors.yellowLight, text: Colors.yellowDark, label: 'Upcoming' },
  in_progress: { bg: Colors.orangeLight, text: Colors.orange,     label: 'Running' },
  completed:   { bg: Colors.greenLight,  text: Colors.green,      label: 'Completed' },
  cancelled:   { bg: Colors.redLight,    text: Colors.red,        label: 'Cancelled' },
};

// Updated Training Types based on your provided list
const TRAINING_TYPES = [
  'Holistic Homestay Support program',
  'PM - Juga',
  'Refresher Training',
  'General Training',
  'Digital Listing Sprint',
  'Experience Curation Bootcamp',
  'Others'
];

const COMPLETION_REQUIREMENTS = ['100% Attendance','Attendance + Project','Attendance + 6 Months Journey','Other'];
const MODES  = ['Physical','Online','Hybrid'];
const TRACKS = ['Core operations','Advanced / follow-up','Special session'];

const fmtDate = (d?: string | null) => d
  ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  : '—';

// ─────────────────────────────────────────
// COMPONENT
// ─────────────────────────────────────────
export default function AdminTraining() {
  const router = useRouter();

  const [batches,    setBatches]    = useState<Batch[]>([]);
  const [kpis,       setKpis]       = useState<Kpis | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter,     setFilter]     = useState<StatusFilter>('all');
  const [saving,     setSaving]     = useState(false);

  // ── Create-batch modal ──
  const [createModal, setCreateModal] = useState(false);
  const [form, setForm] = useState({
    title: '', training_type: 'Holistic Homestay Support program', training_type_custom: '',
    mode: 'Physical', venue: '', location: '',
    start_date: '', end_date: '', lead_mentor: '', lead_mentor_id: 0,
    completion_requirement_type: '', completion_requirement_custom: '',
    expected_outcomes: '',
  });
  // Location dropdown state
  const [locationSearch, setLocationSearch]     = useState('');
  const [showLocationDrop, setShowLocationDrop] = useState(false);
  const [locationOptions, setLocationOptions]   = useState<string[]>([]);
  // Lead mentor dropdown state
  const [mentorSearch, setMentorSearch]         = useState('');
  const [showMentorDrop, setShowMentorDrop]     = useState(false);
  const [mentorList, setMentorList]             = useState<{ id: number; name: string; specialization?: string }[]>([]);
  const [days, setDays] = useState<DayForm[]>([
    { day_number:1, session_date:'', topic:'', facilitator:'', time_slot:'', track:'Core operations', description:'' },
  ]);

  // ── Sub-picker modal (type / mode / track) ──
  const [picker, setPicker] = useState<{
    visible: boolean; field: string; options: string[]; current: string; dayIdx?: number;
  }>({ visible: false, field: '', options: [], current: '' });

  // ─────────────────────────────────────────
  // LOAD
  // ─────────────────────────────────────────
  useEffect(() => { load(); }, []);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetchTrainingBatches();
      setBatches(res.data ?? []);
      setKpis(res.kpis ?? null);
    } catch {
      Alert.alert('Error', 'Failed to load training batches.');
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  // ─────────────────────────────────────────
  // DERIVED
  // ─────────────────────────────────────────
  const displayed = filter === 'all' ? batches : batches.filter(b => b.status === filter);

  // ─────────────────────────────────────────
  // DAY HELPERS
  // ─────────────────────────────────────────
  const addDay = () => setDays(d => [
    ...d,
    { day_number: d.length + 1, session_date:'', topic:'', facilitator:'', time_slot:'', track:'Core operations', description:'' },
  ]);
  const removeDay = (i: number) => setDays(d =>
    d.filter((_, idx) => idx !== i).map((x, idx) => ({ ...x, day_number: idx + 1 }))
  );
  const setDay = (i: number, k: keyof DayForm, v: string | number) =>
    setDays(d => d.map((x, idx) => idx === i ? { ...x, [k]: v } : x));

  // ─────────────────────────────────────────
  // OPEN PICKER
  // ─────────────────────────────────────────
  const openPicker = (field: string, options: string[], current: string, dayIdx?: number) =>
    setPicker({ visible: true, field, options, current, dayIdx });

  const confirmPicker = (val: string) => {
    if (picker.field === 'training_type') setForm(f => ({ ...f, training_type: val }));
    else if (picker.field === 'mode') setForm(f => ({ ...f, mode: val }));
    else if (picker.field === 'completion_requirement_type') setForm(f => ({ ...f, completion_requirement_type: val }));
    else if (picker.field === 'track' && picker.dayIdx !== undefined) setDay(picker.dayIdx, 'track', val);
    setPicker(p => ({ ...p, visible: false }));
  };

  // ─────────────────────────────────────────
  // CREATE BATCH
  // ─────────────────────────────────────────
  const openCreate = async () => {
    // Load districts for location dropdown
    try {
      const res = await fetchClusterFilters();
      const dists = (res?.data?.districts ?? []).map((d: any) => d.name);
      setLocationOptions(dists.length ? dists : ['Leh','Kargil','Nubra','Zanskar','Drass']);
    } catch { setLocationOptions(['Leh','Kargil','Nubra','Zanskar','Drass']); }
    setLocationSearch('');
    setShowLocationDrop(false);
    setMentorSearch('');
    setShowMentorDrop(false);
    // Load mentors
    try {
      const res = await fetchAssessors({ is_mentor: 1 } as any);
      setMentorList(res.data ?? []);
    } catch { setMentorList([]); }
    
    // Updated default training type
    setForm({
      title: '', training_type: 'Holistic Homestay Support program', training_type_custom: '',
      mode: 'Physical', venue: '', location: '',
      start_date: '', end_date: '', lead_mentor: '', lead_mentor_id: 0,
      completion_requirement_type: '', completion_requirement_custom: '',
      expected_outcomes: '',
    });
    setDays([{ day_number:1, session_date:'', topic:'', facilitator:'', time_slot:'', track:'Core operations', description:'' }]);
    setCreateModal(true);
  };

  const handleCreate = async () => {
    if (!form.title.trim()) { Alert.alert('Required', 'Batch title is required.'); return; }
    const validDays = days.filter(d => d.topic.trim());
    setSaving(true);
    try {
      const finalCompReq = form.completion_requirement_type === 'Other'
        ? form.completion_requirement_custom.trim()
        : form.completion_requirement_type;
      const finalType = form.training_type === 'Others'
        ? form.training_type_custom.trim() || 'Others'
        : form.training_type;
      await createTrainingBatch({ ...form,
        training_type: finalType,
        completion_requirement: finalCompReq,
        schedule: validDays
      });
      setCreateModal(false);
      await load();
      Alert.alert('✅ Created', 'Training batch created successfully.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to create batch.');
    } finally { setSaving(false); }
  };

  // ─────────────────────────────────────────
  // STATUS TRANSITION
  // ─────────────────────────────────────────
  const handleStatus = async (batch: Batch, newStatus: string) => {
    try {
      await updateTrainingBatchStatus(batch.id, newStatus);
      setBatches(prev => prev.map(b => b.id === batch.id ? { ...b, status: newStatus as any } : b));
      if (kpis) setKpis({ ...kpis,
        running:   newStatus === 'in_progress' ? kpis.running + 1 : kpis.running   - (batch.status === 'in_progress' ? 1 : 0),
        completed: newStatus === 'completed'   ? kpis.completed + 1 : kpis.completed,
      });
    } catch (e: any) { Alert.alert('Error', e.message || 'Failed to update status.'); }
  };

  // ─────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────
  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      >
        {/* ── Action button ── */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <View>
            <Text style={globalStyles.h2}>Training Management</Text>
            <Text style={globalStyles.textLight}>Manage training batches and schedules</Text>
          </View>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={openCreate}>
            <Ionicons name="add" size={16} color={Colors.white} />
            <Text style={globalStyles.btnPrimaryText}>Add Training Batch</Text>
          </Pressable>
        </View>

        {/* ── KPI strip ── */}
        {kpis && (
          <View style={S.kpiStrip}>
            {[
              { label:'Total',        val: String(kpis.total),              color: Colors.dark },
              { label:'Running',      val: String(kpis.running),            color: Colors.orange },
              { label:'Upcoming',     val: String(kpis.upcoming),           color: Colors.yellowDark },
              { label:'Completed',    val: String(kpis.completed),          color: Colors.green },
              { label:'Participants', val: String(kpis.total_participants), color: Colors.blue },
            ].map((k, i, arr) => (
              <React.Fragment key={k.label}>
                <View style={S.kpiItem}>
                  <Text style={[S.kpiVal, { color: k.color }]}>{k.val}</Text>
                  <Text style={S.kpiLab}>{k.label}</Text>
                </View>
                {i < arr.length - 1 && <View style={S.kpiDiv} />}
              </React.Fragment>
            ))}
          </View>
        )}

        {/* ── Filter tabs ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingBottom: 14 }}>
          {([
            { key:'all',         label:`All (${batches.length})` },
            { key:'in_progress', label:`Running (${kpis?.running ?? 0})` },
            { key:'upcoming',    label:`Upcoming (${kpis?.upcoming ?? 0})` },
            { key:'completed',   label:`Completed (${kpis?.completed ?? 0})` },
          ] as { key: StatusFilter; label: string }[]).map(t => (
            <Pressable key={t.key}
              style={[S.filterTab, filter === t.key && S.filterTabActive]}
              onPress={() => setFilter(t.key)}>
              <Text style={[S.filterTabTxt, filter === t.key && S.filterTabTxtActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* ── Table ── */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} size="large" />
        ) : displayed.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="school-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>No training batches</Text>
            <Text style={globalStyles.emptyDesc}>Tap Add New Training Batch to create one.</Text>
          </View>
        ) : (
          <View style={S.tableCard}>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={{ minWidth: 1060 }}>
                {/* Header */}
                <View style={S.thead}>
                  {[
                    [260,'Batch'], [95,'Status'], [130,'Location / Mode'],
                    [130,'Lead Mentor'], [70,'Days'], [90,'Participants'], [90,'Avg Att.%'], [180,'Actions'],
                  ].map(([w, lbl]) => (
                    <Text key={String(lbl)} style={[S.th, { width: Number(w) }]}>{lbl}</Text>
                  ))}
                </View>
                {/* Rows */}
                {displayed.map((b, idx) => {
                  const sc = STATUS_COLORS[b.status] ?? STATUS_COLORS.upcoming;
                  return (
                    <View key={b.id} style={[S.tr, idx === displayed.length - 1 && { borderBottomWidth: 0 }]}>

                      <View style={{ width: 260, paddingRight: 10 }}>
                        <Text style={S.tdBold} numberOfLines={1}>{b.batch_code} · {b.title}</Text>
                        <Text style={S.tdSub}>
                          {fmtDate(b.start_date)}{b.end_date ? ` – ${fmtDate(b.end_date)}` : ''}
                        </Text>
                        <View style={{ flexDirection:'row', gap:4, marginTop:4, flexWrap:'wrap' }}>
                          {b.training_type ? <View style={S.pill}><Text style={S.pillTxt}>{b.training_type}</Text></View> : null}
                          {b.location ? <View style={S.pill}><Text style={S.pillTxt}>{b.location}</Text></View> : null}
                        </View>
                      </View>

                      <View style={{ width: 95 }}>
                        <View style={[S.badge, { backgroundColor: sc.bg }]}>
                          <Text style={[S.badgeTxt, { color: sc.text }]}>{sc.label}</Text>
                        </View>
                      </View>

                      <View style={{ width: 130, paddingRight: 8 }}>
                        <Text style={S.tdText}>{b.location ?? '—'}</Text>
                        <Text style={S.tdSub}>{b.mode}</Text>
                      </View>

                      <Text style={[S.tdText, { width: 130, paddingRight: 8 }]} numberOfLines={2}>
                        {b.lead_mentor ?? '—'}
                      </Text>

                      <View style={{ width: 70 }}>
                        <Text style={S.tdBold}>{b.schedule_days}</Text>
                        <Text style={S.tdSub}>days</Text>
                      </View>

                      <View style={{ width: 90 }}>
                        <Text style={S.tdBold}>{b.participant_count}</Text>
                        <Text style={S.tdSub}>{b.total_attendance_sheets} sheets</Text>
                      </View>

                      <View style={{ width: 90 }}>
                        <Text style={[S.tdBold, { color: (b.avg_attendance_pct ?? 0) >= 75 ? Colors.green : (b.avg_attendance_pct ?? 0) >= 50 ? Colors.orange : Colors.grayLight }]}>
                          {b.avg_attendance_pct ?? 0}%
                        </Text>
                        <Text style={S.tdSub}>avg attendance</Text>
                      </View>

                      <View style={{ width: 180, flexDirection:'row', gap:6, flexWrap:'wrap' }}>
                        <Pressable style={S.btnSm}
                          onPress={() => router.push({ pathname:'/admin/training-detail' as any, params:{ id: String(b.id) } })}>
                          <Text style={S.btnSmTxt}>Open</Text>
                        </Pressable>
                        {b.status === 'upcoming' && (
                          <Pressable style={[S.btnSm, { borderColor: Colors.orange }]}
                            onPress={() => handleStatus(b, 'in_progress')}>
                            <Text style={[S.btnSmTxt, { color: Colors.orange }]}>Start</Text>
                          </Pressable>
                        )}
                        {b.status === 'in_progress' && (
                          <Pressable style={[S.btnSm, { borderColor: Colors.green }]}
                            onPress={() => handleStatus(b, 'completed')}>
                            <Text style={[S.btnSmTxt, { color: Colors.green }]}>Complete</Text>
                          </Pressable>
                        )}
                      </View>

                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ══════════════════════════════════════════
          CREATE BATCH MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={createModal} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={() => setCreateModal(false)}>
        <View style={S.overlay}>
          <View style={S.sheet}>

            <View style={S.mHeader}>
              <Text style={S.mTitle}>New Training Batch</Text>
              <Pressable onPress={() => setCreateModal(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled">

              <Lbl>BATCH INFO</Lbl>
              <FI label="Batch Title *" placeholder="e.g. 21-Day Structured Homestay Training"
                value={form.title} onChange={(v: string) => setForm(f => ({ ...f, title: v }))} />

              <PickerRow label="Training Type" value={form.training_type}
                onPress={() => openPicker('training_type', TRAINING_TYPES, form.training_type)} />
              
              {/* Optional: Render custom input if "Others" is selected */}
              {form.training_type === 'Others' && (
                <FI label="Custom Training Type" placeholder="Specify other training type..."
                  value={form.training_type_custom}
                  onChange={(v: string) => setForm(f => ({ ...f, training_type_custom: v }))} />
              )}

              <PickerRow label="Mode" value={form.mode}
                onPress={() => openPicker('mode', MODES, form.mode)} />

              <FI label="Venue / Campus" placeholder="e.g. SIHM Leh Campus"
                value={form.venue} onChange={(v: string) => setForm(f => ({ ...f, venue: v }))} />

              <View style={{ flexDirection:'row', gap:10 }}>
                <View style={{ flex:1 }}>
                  <View style={{ marginBottom:14 }}>
                    <Text style={{ fontSize:11, fontWeight:'700', color:Colors.gray, textTransform:'uppercase', letterSpacing:0.4, marginBottom:6 }}>LOCATION</Text>
                    <Pressable style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center', backgroundColor:Colors.bg, borderRadius:8, paddingHorizontal:12, paddingVertical:10, borderWidth:1, borderColor:Colors.border }}
                      onPress={() => setShowLocationDrop(v => !v)}>
                      <Text style={{ fontSize:14, color: form.location ? Colors.dark : Colors.grayLight }}>{form.location || 'Select district / area…'}</Text>
                      <Ionicons name="chevron-down" size={14} color={Colors.gray} />
                    </Pressable>
                    {showLocationDrop && (
                      <View style={{ backgroundColor:Colors.white, borderWidth:1, borderColor:Colors.border, borderRadius:8, marginTop:4, maxHeight:180, overflow:'hidden', zIndex:100 }}>
                        <View style={{ paddingHorizontal:10, paddingVertical:8, borderBottomWidth:1, borderBottomColor:Colors.border }}>
                          <TextInput style={{ fontSize:13, color:Colors.dark }} placeholder="Search…" placeholderTextColor={Colors.grayLight}
                            value={locationSearch} onChangeText={setLocationSearch} />
                        </View>
                        <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                          {locationOptions.filter(l => !locationSearch || l.toLowerCase().includes(locationSearch.toLowerCase())).map(loc => (
                            <Pressable key={loc} style={{ paddingHorizontal:14, paddingVertical:10, borderBottomWidth:1, borderBottomColor:Colors.bg }}
                              onPress={() => { setForm(f => ({ ...f, location: loc })); setShowLocationDrop(false); setLocationSearch(''); }}>
                              <Text style={{ fontSize:13, color: form.location === loc ? Colors.orange : Colors.dark, fontWeight: form.location === loc ? '700' : '400' }}>{loc}</Text>
                            </Pressable>
                          ))}
                          <Pressable style={{ paddingHorizontal:14, paddingVertical:10 }}
                            onPress={() => { setForm(f => ({ ...f, location: locationSearch.trim() || form.location })); setShowLocationDrop(false); }}>
                            <Text style={{ fontSize:12, color:Colors.teal, fontWeight:'600' }}>+ Use "{locationSearch || form.location}" as custom</Text>
                          </Pressable>
                        </ScrollView>
                      </View>
                    )}
                  </View>
                </View>
                <View style={{ flex:1 }}>
                  <View style={{ marginBottom:14 }}>
                    <Text style={{ fontSize:11, fontWeight:'700', color:Colors.gray, textTransform:'uppercase', letterSpacing:0.4, marginBottom:6 }}>LEAD MENTOR</Text>
                    <Pressable style={{ flexDirection:'row', justifyContent:'space-between', alignItems:'center', backgroundColor:Colors.bg, borderRadius:8, paddingHorizontal:12, paddingVertical:10, borderWidth:1, borderColor:Colors.border }}
                      onPress={() => setShowMentorDrop(v => !v)}>
                      <Text style={{ fontSize:14, color: form.lead_mentor ? Colors.dark : Colors.grayLight }} numberOfLines={1}>
                        {form.lead_mentor || 'Select mentor…'}
                      </Text>
                      <Ionicons name={showMentorDrop ? 'chevron-up' : 'chevron-down'} size={14} color={Colors.gray} />
                    </Pressable>
                    {showMentorDrop && (
                      <View style={{ backgroundColor:Colors.white, borderWidth:1, borderColor:Colors.border, borderRadius:8, marginTop:4, overflow:'hidden', zIndex:100 }}>
                        <View style={{ paddingHorizontal:10, paddingVertical:8, borderBottomWidth:1, borderBottomColor:Colors.border }}>
                          <TextInput style={{ fontSize:13, color:Colors.dark, outlineStyle:'none' } as any}
                            placeholder="Search mentor…" placeholderTextColor={Colors.grayLight}
                            value={mentorSearch} onChangeText={setMentorSearch} />
                        </View>
                        <ScrollView style={{ maxHeight:200 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                          {mentorList.length === 0 && (
                            <Text style={{ padding:14, fontSize:12, color:Colors.gray }}>No mentors found. Add assessors with the Field Mentor designation.</Text>
                          )}
                          {mentorList
                            .filter(m => !mentorSearch || m.name.toLowerCase().includes(mentorSearch.toLowerCase()))
                            .map(m => (
                              <Pressable key={m.id}
                                style={{ paddingHorizontal:14, paddingVertical:11, borderBottomWidth:1, borderBottomColor:Colors.bg, backgroundColor: form.lead_mentor_id === m.id ? Colors.orangeLight : 'transparent' }}
                                onPress={() => { setForm(f => ({ ...f, lead_mentor: m.name, lead_mentor_id: m.id })); setShowMentorDrop(false); setMentorSearch(''); }}>
                                <Text style={{ fontSize:13, fontWeight: form.lead_mentor_id === m.id ? '700' : '500', color: form.lead_mentor_id === m.id ? Colors.orange : Colors.dark }}>{m.name}</Text>
                                {m.specialization ? <Text style={{ fontSize:11, color:Colors.gray, marginTop:2 }}>{m.specialization}</Text> : null}
                              </Pressable>
                            ))
                          }
                        </ScrollView>
                      </View>
                    )}
                  </View>
                </View>
              </View>

              <View style={{ flexDirection:'row', gap:10 }}>
                <View style={{ flex:1 }}>
                  <FI label="Start Date" placeholder="YYYY-MM-DD"
                    value={form.start_date} onChange={(v: string) => setForm(f => ({ ...f, start_date: v }))} />
                </View>
                <View style={{ flex:1 }}>
                  <FI label="End Date" placeholder="YYYY-MM-DD"
                    value={form.end_date} onChange={(v: string) => setForm(f => ({ ...f, end_date: v }))} />
                </View>
              </View>

              <PickerRow label="Completion Requirement"
                value={form.completion_requirement_type || ''}
                onPress={() => openPicker('completion_requirement_type', COMPLETION_REQUIREMENTS, form.completion_requirement_type)} />
              {form.completion_requirement_type === 'Other' && (
                <FI label="Describe Requirement" placeholder="Describe the custom completion requirement…"
                  value={form.completion_requirement_custom}
                  onChange={(v: string) => setForm(f => ({ ...f, completion_requirement_custom: v }))} multiline />
              )}
              <FI label="Expected Outcomes" placeholder="Key skills and improvements..."
                value={form.expected_outcomes} onChange={(v: string) => setForm(f => ({ ...f, expected_outcomes: v }))} multiline />

              <Lbl>DAY-WISE SCHEDULE</Lbl>

              {days.map((day, i) => (
                <View key={i} style={S.dayCard}>
                  <View style={S.dayCardTop}>
                    <Text style={S.dayCardNum}>Day {day.day_number}</Text>
                    {days.length > 1 && (
                      <Pressable onPress={() => removeDay(i)} hitSlop={8}>
                        <Ionicons name="trash-outline" size={15} color={Colors.red} />
                      </Pressable>
                    )}
                  </View>

                  <View style={{ flexDirection:'row', gap:10 }}>
                    <View style={{ flex:1 }}>
                      <FI label="Date" placeholder="YYYY-MM-DD"
                        value={day.session_date} onChange={(v: string) => setDay(i, 'session_date', v)} />
                    </View>
                    <View style={{ flex:1 }}>
                      <FI label="Time Slot" placeholder="10:00–11:30"
                        value={day.time_slot} onChange={(v: string) => setDay(i, 'time_slot', v)} />
                    </View>
                  </View>

                  <FI label="Session Topic *" placeholder="e.g. Orientation + Framework"
                    value={day.topic} onChange={(v: string) => setDay(i, 'topic', v)} />
                  <FI label="Facilitator" placeholder="Facilitator name"
                    value={day.facilitator} onChange={(v: string) => setDay(i, 'facilitator', v)} />

                  <PickerRow label="Track" value={day.track}
                    onPress={() => openPicker('track', TRACKS, day.track, i)} />

                  <FI label="Description / Outcome" placeholder="Session objectives..."
                    value={day.description} onChange={(v: string) => setDay(i, 'description', v)} multiline />
                </View>
              ))}

              <Pressable style={S.addDayBtn} onPress={addDay}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.blue} />
                <Text style={{ fontSize:13, fontWeight:'700', color: Colors.blue }}>Add Another Day</Text>
              </Pressable>

              <View style={{ height:10 }} />
            </ScrollView>

            <View style={S.mFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex:1 }]}
                onPress={() => setCreateModal(false)} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex:1 }, saving && { opacity:0.7 }]}
                onPress={handleCreate} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>Create Batch</Text>}
              </Pressable>
            </View>

          </View>
        </View>
      </Modal>

      {/* ── Picker sub-modal ── */}
      <Modal visible={picker.visible} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated
        onRequestClose={() => setPicker(p => ({ ...p, visible:false }))}>
        <View style={S.overlay}>
          <View style={[S.sheet, { maxHeight:420 }]}>
            <View style={S.mHeader}>
              <Text style={S.mTitle}>Select {picker.field.replace('_',' ')}</Text>
              <Pressable onPress={() => setPicker(p => ({ ...p, visible:false }))} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>
            <ScrollView style={{ padding:16 }} showsVerticalScrollIndicator={false}>
              {picker.options.map(opt => (
                <Pressable key={opt} style={S.pickerRow} onPress={() => confirmPicker(opt)}>
                  <Text style={[S.pickerTxt, picker.current === opt && { color:Colors.orange, fontWeight:'700' }]}>{opt}</Text>
                  {picker.current === opt && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────
// MINI COMPONENTS
// ─────────────────────────────────────────
const Lbl = ({ children }: { children: string }) => (
  <Text style={{ fontSize:10, fontWeight:'800', color:Colors.gray, textTransform:'uppercase',
    letterSpacing:0.6, marginBottom:10, marginTop:8 }}>{children}</Text>
);

const FI = ({ label, placeholder, value, onChange, multiline }: any) => (
  <View style={{ marginBottom:14 }}>
    <Text style={{ fontSize:11, fontWeight:'700', color:Colors.gray, textTransform:'uppercase',
      letterSpacing:0.4, marginBottom:6 }}>{label}</Text>
    <TextInput
      style={[{ backgroundColor:Colors.bg, borderRadius:8, paddingHorizontal:12, paddingVertical:10,
        fontSize:14, borderWidth:1, borderColor:Colors.border, color:Colors.dark },
        multiline && { minHeight:72, textAlignVertical:'top' }]}
      placeholder={placeholder} placeholderTextColor={Colors.grayLight}
      value={value} onChangeText={onChange} multiline={!!multiline} />
  </View>
);

const PickerRow = ({ label, value, onPress }: { label:string; value:string; onPress:()=>void }) => (
  <View style={{ marginBottom:14 }}>
    <Text style={{ fontSize:11, fontWeight:'700', color:Colors.gray, textTransform:'uppercase',
      letterSpacing:0.4, marginBottom:6 }}>{label}</Text>
    <Pressable onPress={onPress} style={{ flexDirection:'row', justifyContent:'space-between',
      alignItems:'center', backgroundColor:Colors.bg, borderRadius:8, paddingHorizontal:12,
      paddingVertical:10, borderWidth:1, borderColor:Colors.border }}>
      <Text style={{ fontSize:14, color:value ? Colors.dark : Colors.grayLight }}>{value || 'Select…'}</Text>
      <Ionicons name="chevron-down" size={15} color={Colors.gray} />
    </Pressable>
  </View>
);

// ─────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────
const S = StyleSheet.create({
  kpiStrip: { flexDirection:'row', backgroundColor:Colors.white, borderRadius:12, borderWidth:1,
    borderColor:Colors.border, marginBottom:16, overflow:'hidden' },
  kpiItem:  { flex:1, paddingVertical:12, alignItems:'center' },
  kpiDiv:   { width:1, backgroundColor:Colors.border, marginVertical:8 },
  kpiVal:   { fontSize:17, fontWeight:'900' },
  kpiLab:   { fontSize:8, fontWeight:'700', color:Colors.gray, textTransform:'uppercase', marginTop:2, textAlign:'center' },

  filterTab:       { paddingHorizontal:12, paddingVertical:7, borderRadius:20, borderWidth:1,
    borderColor:Colors.border, backgroundColor:Colors.white },
  filterTabActive: { backgroundColor:Colors.dark, borderColor:Colors.dark },
  filterTabTxt:    { fontSize:11, fontWeight:'700', color:Colors.gray },
  filterTabTxtActive: { color:Colors.white },

  tableCard: { backgroundColor:Colors.white, borderRadius:12, borderWidth:1, borderColor:Colors.border,
    overflow:'hidden', marginBottom:8 },
  thead: { flexDirection:'row', backgroundColor:Colors.bg, paddingVertical:10, paddingHorizontal:14,
    borderBottomWidth:1, borderBottomColor:Colors.border },
  th:    { fontSize:10, fontWeight:'700', color:Colors.gray, textTransform:'uppercase',
    letterSpacing:0.4, paddingRight:8 },
  tr:    { flexDirection:'row', paddingVertical:14, paddingHorizontal:14, borderBottomWidth:1,
    borderBottomColor:Colors.border, alignItems:'center' },
  tdBold:  { fontSize:13, fontWeight:'700', color:Colors.dark, marginBottom:2 },
  tdText:  { fontSize:12, color:Colors.dark, marginBottom:2 },
  tdSub:   { fontSize:11, color:Colors.gray },
  badge:   { alignSelf:'flex-start', paddingHorizontal:8, paddingVertical:3, borderRadius:20 },
  badgeTxt:{ fontSize:10, fontWeight:'700' },
  pill:    { backgroundColor:Colors.bg, paddingHorizontal:6, paddingVertical:2, borderRadius:4,
    borderWidth:1, borderColor:Colors.border },
  pillTxt: { fontSize:9, fontWeight:'600', color:Colors.gray },
  btnSm:   { paddingHorizontal:10, paddingVertical:6, borderRadius:6, borderWidth:1,
    borderColor:Colors.border, backgroundColor:Colors.white },
  btnSmTxt:{ fontSize:11, fontWeight:'700', color:Colors.dark },

  dayCard:    { backgroundColor:Colors.bg, borderRadius:10, padding:14, borderWidth:1,
    borderColor:Colors.border, marginBottom:12 },
  dayCardTop: { flexDirection:'row', justifyContent:'space-between', alignItems:'center', marginBottom:12 },
  dayCardNum: { fontSize:13, fontWeight:'800', color:Colors.dark },
  addDayBtn:  { flexDirection:'row', alignItems:'center', gap:6, padding:12, borderRadius:8,
    borderWidth:1, borderStyle:'dashed', borderColor:Colors.blue,
    backgroundColor:Colors.blueLight, marginBottom:4 },

  overlay: { flex:1, backgroundColor:'rgba(0,0,0,0.55)', justifyContent:'center', alignItems:'center', padding:24 },
  sheet:   { backgroundColor:Colors.white, borderRadius:16, overflow:'hidden', width:'100%', maxWidth:600, maxHeight:'90%' },
  mHeader: { flexDirection:'row', justifyContent:'space-between', alignItems:'center', padding:20,
    borderBottomWidth:1, borderBottomColor:Colors.border },
  mTitle:  { fontSize:17, fontWeight:'800', color:Colors.dark },
  mFooter: { flexDirection:'row', gap:10, padding:16, borderTopWidth:1, borderTopColor:Colors.border,
    backgroundColor:Colors.white },

  pickerRow: { flexDirection:'row', justifyContent:'space-between', alignItems:'center',
    paddingVertical:15, borderBottomWidth:1, borderBottomColor:Colors.bg },
  pickerTxt: { fontSize:15, color:Colors.dark, fontWeight:'500' },
});