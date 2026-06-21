import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchAssessmentDetail, fetchMyAssessments } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getAssessments, saveAssessments } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

interface Assessment {
  id: number; assessment_number: string; assessment_type: string; visit_mode?: string;
  status: 'Draft'|'Submitted'|'Under Review'|'Approved'|'Rejected';
  overall_score: number; score_band?: string; assessor_notes?: string; sync_status?: string;
  created_at: string; submitted_at?: string; homestay_name: string; homestay_id: number;
  village_name?: string; district?: string; cluster_name?: string;
  form_title?: string; form_id?: number; media_count: number; answers_count: number;
}
interface Counts { total: number; completed: number; drafts: number; ai_pending: number; pending_sync: number; }
interface AssessmentDetail extends Assessment {
  recommendation?: string; gps_lat?: string; gps_lng?: string; owner_present?: string;
  answers: Array<{ field_id: number; value: string; score?: number; label?: string; type?: string }>;
  media:   Array<{ id: number; media_type: string; file_path: string; url?: string; field_label?: string }>;
}

type ActiveTab = 'all' | 'submitted' | 'review' | 'drafts';

const STATUS_META: Record<string, { bg: string; color: string }> = {
  Draft:          { bg: Colors.yellowLight, color: Colors.yellowDark },
  Submitted:      { bg: Colors.blueLight,   color: Colors.blue       },
  'Under Review': { bg: Colors.orangeLight, color: Colors.orange     },
  Approved:       { bg: Colors.greenLight,  color: Colors.green      },
  Rejected:       { bg: Colors.redLight,    color: Colors.red        },
};
const scoreColor = (s: number) => s >= 75 ? Colors.green : s >= 50 ? Colors.orange : Colors.red;
const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—';

type PickerTarget = { key: string; title: string; options: { value: string; label: string }[] } | null;

export default function AssessorAssessments() {
  const router = useRouter();
  const { isOnline } = useNetwork();

  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [counts,      setCounts]      = useState<Counts | null>(null);
  const [batchOptions, setBatchOptions] = useState<{ batch_code: string; title: string }[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [fromCache,   setFromCache]   = useState(false);
  const [activeTab,   setActiveTab]   = useState<ActiveTab>('all');

  // Filters
  const [search,          setSearch]          = useState('');
  const [filterBatch,     setFilterBatch]     = useState('');
  const [filterLocation,  setFilterLocation]  = useState('');
  const [filterDateFrom,  setFilterDateFrom]  = useState('');
  const [filterDateTo,    setFilterDateTo]    = useState('');

  // Picker modal
  const [pickerModal, setPickerModal] = useState<PickerTarget>(null);

  // Detail modal
  const [detailModal, setDetailModal] = useState<{ visible: boolean; assessment: AssessmentDetail | null; loading: boolean }>({ visible: false, assessment: null, loading: false });

  const loadAssessments = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      if (isOnline !== false) {
        const res = await fetchMyAssessments({
          training_batch: filterBatch   || undefined,
          location:       filterLocation || undefined,
          date_from:      filterDateFrom || undefined,
          date_to:        filterDateTo   || undefined,
        });
        const data = res.data ?? [];
        setAssessments(data);
        setCounts(res.counts ?? null);
        setBatchOptions(res.batch_options ?? []);
        const db = await getDB();
        if (data.length > 0) saveAssessments(db, data);
        setFromCache(false);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB();
      setAssessments(await getAssessments(db));
      setFromCache(true);
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOnline, filterBatch, filterLocation, filterDateFrom, filterDateTo]);

  useEffect(() => { loadAssessments(); }, [loadAssessments]);

  const openDetail = async (a: Assessment) => {
    setDetailModal({ visible: true, assessment: null, loading: true });
    try {
      const res = await fetchAssessmentDetail(a.id);
      setDetailModal({ visible: true, assessment: res.data, loading: false });
    } catch {
      setDetailModal({ visible: false, assessment: null, loading: false });
      Alert.alert('Error', 'Failed to load assessment details.');
    }
  };

  const handleResumeDraft = (a: Assessment) => {
    router.push({ pathname: '/assessor/start-assessment' as any, params: {
      assessmentId: String(a.id), assessmentNumber: a.assessment_number,
      formId: String(a.form_id ?? 0), homestayId: String(a.homestay_id),
      homestayName: a.homestay_name, clusterName: a.cluster_name ?? '',
    }});
  };

  const submitted = assessments.filter(a => a.status === 'Submitted');
  const inReview  = assessments.filter(a => ['Under Review','Approved','Rejected'].includes(a.status));
  const drafts    = assessments.filter(a => a.status === 'Draft');

  const applySearch = (list: Assessment[]) =>
    search ? list.filter(a =>
      a.homestay_name.toLowerCase().includes(search.toLowerCase()) ||
      (a.assessment_number ?? '').toLowerCase().includes(search.toLowerCase())
    ) : list;

  const displayed =
    activeTab === 'submitted' ? applySearch(submitted) :
    activeTab === 'review'    ? applySearch(inReview) :
    activeTab === 'drafts'    ? applySearch(drafts) :
    applySearch(assessments);

  const hasFilters = !!(search || filterBatch || filterLocation || filterDateFrom || filterDateTo);
  const clearFilters = () => { setSearch(''); setFilterBatch(''); setFilterLocation(''); setFilterDateFrom(''); setFilterDateTo(''); };

  const locationOptions = Array.from(new Set([
    ...assessments.map(a => a.cluster_name ?? '').filter(Boolean),
    ...assessments.map(a => a.district ?? '').filter(Boolean),
  ])).sort();

  const renderRow = (item: Assessment, idx: number, arr: Assessment[]) => {
    const sm = STATUS_META[item.status] ?? { bg: Colors.bg, color: Colors.gray };
    const isDraft = item.status === 'Draft';
    return (
      <View key={item.id} style={[S.tr, idx === arr.length - 1 && { borderBottomWidth: 0 }]}>
        <View style={[S.td, { flex: 3 }]}>
          <Text style={S.tdTitle} numberOfLines={1}>{item.homestay_name}</Text>
          <Text style={S.tdSub}>{item.village_name ? `${item.village_name} · ` : ''}{item.cluster_name ?? '—'}</Text>
        </View>
        <View style={[S.td, { flex: 2 }]}>
          <Text style={S.tdMono}>{item.assessment_number}</Text>
          <Text style={S.tdSub}>{item.assessment_type}</Text>
        </View>
        <View style={[S.td, { flex: 2 }]}>
          <Text style={S.tdText}>{fmtDate(item.submitted_at || item.created_at)}</Text>
          <Text style={S.tdSub}>{item.submitted_at ? 'Submitted' : 'Created'}</Text>
        </View>
        <View style={[S.td, { flex: 2 }]}>
          <View style={[S.pill, { backgroundColor: sm.bg }]}>
            <Text style={[S.pillText, { color: sm.color }]}>{item.status}</Text>
          </View>
        </View>
        <View style={[S.td, { flex: 1 }]}>
          {item.overall_score > 0 ? (
            <Text style={[S.tdScore, { color: scoreColor(item.overall_score) }]}>{item.overall_score}%</Text>
          ) : isDraft ? (
            <Text style={S.tdSub}>{item.answers_count} ans</Text>
          ) : <Text style={S.tdSub}>—</Text>}
        </View>
        <View style={[S.td, { flex: 2, gap: 5 }]}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {isDraft ? (
              <Pressable style={S.btnResume} onPress={() => handleResumeDraft(item)}>
                <Ionicons name="play" size={11} color={Colors.white} />
                <Text style={S.btnResumeText}>Resume</Text>
              </Pressable>
            ) : (
              <Pressable style={S.btnView} onPress={() => openDetail(item)}>
                <Ionicons name="eye-outline" size={12} color={Colors.dark} />
                <Text style={S.btnViewText}>View</Text>
              </Pressable>
            )}
          </View>
          <Pressable style={S.btnHomestay}
            onPress={() => router.push({ pathname: '/assessor/homestay-profile' as any, params: { id: String(item.homestay_id) } })}>
            <Ionicons name="home-outline" size={11} color={Colors.teal} />
            <Text style={S.btnHomestayText}>Homestay</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  if (loading) return (
    <AppShell currentRole="assessor">
      <ActivityIndicator color={Colors.orange} size="large" style={{ marginTop: 100 }} />
    </AppShell>
  );

  return (
    <AppShell currentRole="assessor">
      {fromCache && (
        <View style={{ flexDirection:'row', alignItems:'center', gap:8, backgroundColor:Colors.orange, paddingHorizontal:20, paddingVertical:10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize:12, color:Colors.white, fontWeight:'600', flex:1 }}>Offline — showing cached assessments.</Text>
        </View>
      )}

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAssessments(true)} />}>

        {/* Filter bar */}
        <View style={S.filterBar}>
          <View style={S.searchWrap}>
            <Ionicons name="search-outline" size={14} color={Colors.gray} />
            <TextInput style={S.searchInput} placeholder="Search homestay or assessment no…"
              placeholderTextColor={Colors.grayLight} value={search} onChangeText={setSearch} />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable> : null}
          </View>

          <Pressable style={[S.filterBtn, !!filterBatch && S.filterBtnActive]}
            onPress={() => setPickerModal({ key: 'batch', title: 'Training Batch', options: [
              { value: '', label: 'All Batches' },
              ...batchOptions.map(b => ({ value: b.batch_code, label: `${b.batch_code} · ${b.title}` })),
            ]})}>
            <Text style={[S.filterBtnText, !!filterBatch && { color: Colors.teal }]} numberOfLines={1}>{filterBatch || 'Batch'}</Text>
            <Ionicons name="chevron-down" size={11} color={!!filterBatch ? Colors.teal : Colors.gray} />
          </Pressable>

          <Pressable style={[S.filterBtn, !!filterLocation && S.filterBtnActive]}
            onPress={() => setPickerModal({ key: 'location', title: 'Location / Cluster', options: [
              { value: '', label: 'All Locations' },
              ...locationOptions.map(l => ({ value: l, label: l })),
            ]})}>
            <Text style={[S.filterBtnText, !!filterLocation && { color: Colors.teal }]} numberOfLines={1}>{filterLocation || 'Location'}</Text>
            <Ionicons name="chevron-down" size={11} color={!!filterLocation ? Colors.teal : Colors.gray} />
          </Pressable>

          <View style={S.dateWrap}>
            <TextInput style={S.dateInput} placeholder="From" placeholderTextColor={Colors.grayLight}
              value={filterDateFrom} onChangeText={setFilterDateFrom} />
            <Text style={{ color: Colors.gray }}>–</Text>
            <TextInput style={S.dateInput} placeholder="To" placeholderTextColor={Colors.grayLight}
              value={filterDateTo} onChangeText={setFilterDateTo} />
          </View>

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
            {filterBatch    && <FilterPill label={`Batch: ${filterBatch}`}       onRemove={() => setFilterBatch('')} />}
            {filterLocation && <FilterPill label={`Location: ${filterLocation}`} onRemove={() => setFilterLocation('')} />}
            {(filterDateFrom || filterDateTo) && <FilterPill label={`${filterDateFrom || '…'} → ${filterDateTo || '…'}`} onRemove={() => { setFilterDateFrom(''); setFilterDateTo(''); }} />}
          </View>
        )}

        {/* New Assessment */}
        <View style={{ marginBottom: 14, alignItems: 'flex-start' }}>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]}
            onPress={() => router.push('/assessor/new-assessment' as any)}>
            <Ionicons name="add" size={16} color={Colors.white} />
            <Text style={globalStyles.btnPrimaryText}>New Assessment</Text>
          </Pressable>
        </View>

        {/* KPI strip */}
        {counts && (
          <View style={S.kpiStrip}>
            <KpiItem val={counts.total}       label="Total" />
            <View style={S.kpiDiv} />
            <KpiItem val={counts.completed}   label="Submitted" color={Colors.green} />
            <View style={S.kpiDiv} />
            <KpiItem val={inReview.length}    label="In Review" color={Colors.orange} />
            <View style={S.kpiDiv} />
            <KpiItem val={counts.drafts}      label="Drafts" color={Colors.yellow} />
          </View>
        )}

        {/* Tabs — no Compare */}
        <View style={globalStyles.tabNav}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
            {([
              { key: 'all',       label: `All (${assessments.length})` },
              { key: 'submitted', label: `Submitted (${submitted.length})` },
              { key: 'review',    label: `In Review (${inReview.length})` },
              { key: 'drafts',    label: `Drafts (${drafts.length})` },
            ] as { key: ActiveTab; label: string }[]).map(tab => (
              <Pressable key={tab.key}
                style={[globalStyles.tabItem, activeTab === tab.key && globalStyles.tabItemActive]}
                onPress={() => setActiveTab(tab.key)}>
                <Text style={[S.tabText, activeTab === tab.key && S.tabTextActive]}>{tab.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Table */}
        {displayed.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="clipboard-outline" size={44} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>
              {activeTab === 'drafts' ? 'No drafts' :
               activeTab === 'review' ? 'No assessments under review' :
               activeTab === 'submitted' ? 'No submitted assessments yet' : 'No assessments yet'}
            </Text>
            <Text style={globalStyles.emptyDesc}>
              {hasFilters ? 'Try clearing your filters.' : 'Tap New Assessment to get started.'}
            </Text>
          </View>
        ) : (
          <View style={S.tableCard}>
            <View style={S.thead}>
              <Text style={[S.th, { flex: 3 }]}>Homestay</Text>
              <Text style={[S.th, { flex: 2 }]}>Assessment No.</Text>
              <Text style={[S.th, { flex: 2 }]}>Date</Text>
              <Text style={[S.th, { flex: 2 }]}>Status</Text>
              <Text style={[S.th, { flex: 1 }]}>Score</Text>
              <Text style={[S.th, { flex: 2 }]}>Action</Text>
            </View>
            {displayed.map((item, idx) => renderRow(item, idx, displayed))}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Picker modal */}
      <Modal visible={!!pickerModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated onRequestClose={() => setPickerModal(null)}>
        <Pressable style={S.overlay} onPress={() => setPickerModal(null)}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <View style={S.sheetHeader}>
              <Text style={S.sheetTitle}>{pickerModal?.title}</Text>
              <Pressable onPress={() => setPickerModal(null)} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>
            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              {pickerModal?.options.map((opt, i) => {
                const cur = pickerModal.key === 'batch' ? filterBatch : filterLocation;
                const active = opt.value === cur;
                return (
                  <Pressable key={i} style={[S.pickerRow, active && { backgroundColor: Colors.tealLight }]}
                    onPress={() => {
                      if (pickerModal.key === 'batch')    setFilterBatch(opt.value);
                      if (pickerModal.key === 'location') setFilterLocation(opt.value);
                      setPickerModal(null);
                    }}>
                    <Text style={[S.pickerText, active && { color: Colors.teal, fontWeight: '700' }]}>{opt.label}</Text>
                    {active && <Ionicons name="checkmark-circle" size={16} color={Colors.teal} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Detail modal */}
      <Modal visible={detailModal.visible} transparent animationType="fade" statusBarTranslucent hardwareAccelerated
        onRequestClose={() => setDetailModal({ visible: false, assessment: null, loading: false })}>
        <View style={S.overlay}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <View style={S.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={S.sheetTitle} numberOfLines={1}>{detailModal.assessment?.homestay_name ?? 'Loading...'}</Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>{detailModal.assessment?.assessment_number}</Text>
              </View>
              <Pressable onPress={() => setDetailModal({ visible: false, assessment: null, loading: false })} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>
            {detailModal.loading ? (
              <ActivityIndicator color={Colors.orange} style={{ marginVertical: 60 }} />
            ) : detailModal.assessment ? (
              <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false}>
                {(() => {
                  const a = detailModal.assessment!;
                  const sm = STATUS_META[a.status] ?? { bg: Colors.bg, color: Colors.gray };
                  return (
                    <>
                      <View style={S.detailHero}>
                        <View style={{ flex: 1 }}>
                          <View style={[S.pill, { backgroundColor: sm.bg, alignSelf: 'flex-start', marginBottom: 8 }]}>
                            <Text style={[S.pillText, { color: sm.color }]}>{a.status}</Text>
                          </View>
                          <Text style={S.detailHomestay}>{a.homestay_name}</Text>
                          <Text style={{ fontSize: 12, color: Colors.gray }}>{a.cluster_name}</Text>
                        </View>
                        {a.overall_score > 0 && (
                          <Text style={[S.detailScore, { color: scoreColor(a.overall_score) }]}>{a.overall_score}%</Text>
                        )}
                      </View>
                      {[
                        { label: 'Assessment No.', value: a.assessment_number },
                        { label: 'Type',           value: a.assessment_type },
                        { label: 'Visit Mode',     value: a.visit_mode ?? '—' },
                        { label: 'Owner Present',  value: a.owner_present ?? '—' },
                        { label: 'Created',        value: fmtDate(a.created_at) },
                        { label: 'Submitted',      value: fmtDate(a.submitted_at) },
                        { label: 'Answers Saved',  value: String(a.answers?.length ?? 0) },
                        { label: 'Media Files',    value: String(a.media?.length ?? 0) },
                        { label: 'GPS',            value: a.gps_lat ? `${parseFloat(a.gps_lat).toFixed(5)}, ${parseFloat((a as any).gps_lng ?? '0').toFixed(5)}` : 'Not captured' },
                      ].map(row => (
                        <View key={row.label} style={S.detailRow}>
                          <Text style={S.detailLabel}>{row.label}</Text>
                          <Text style={S.detailValue}>{row.value}</Text>
                        </View>
                      ))}
                      {a.assessor_notes ? (
                        <View style={S.notesBox}>
                          <Text style={S.notesLabel}>Assessor Notes</Text>
                          <Text style={S.notesText}>{a.assessor_notes}</Text>
                        </View>
                      ) : null}
                      {a.recommendation ? (
                        <View style={[S.notesBox, { borderColor: Colors.green, backgroundColor: Colors.greenLight }]}>
                          <Text style={[S.notesLabel, { color: Colors.green }]}>Recommendation</Text>
                          <Text style={[S.notesText, { color: Colors.green }]}>{a.recommendation}</Text>
                        </View>
                      ) : null}
                      <View style={{ height: 20 }} />
                    </>
                  );
                })()}
              </ScrollView>
            ) : null}
            {!detailModal.loading && detailModal.assessment && (
              <View style={S.sheetFooter}>
                {detailModal.assessment.status === 'Draft' && (
                  <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]}
                    onPress={() => { setDetailModal(s => ({ ...s, visible: false })); setTimeout(() => handleResumeDraft(detailModal.assessment!), 100); }}>
                    <Ionicons name="play-circle-outline" size={15} color={Colors.white} />
                    <Text style={[globalStyles.btnPrimaryText, { marginLeft: 6 }]}>Resume Draft</Text>
                  </Pressable>
                )}
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                  onPress={() => setDetailModal({ visible: false, assessment: null, loading: false })}>
                  <Text style={globalStyles.btnOutlineText}>Close</Text>
                </Pressable>
              </View>
            )}
          </Pressable>
        </View>
      </Modal>
    </AppShell>
  );
}

const KpiItem = ({ val, label, color = Colors.dark }: any) => (
  <View style={S.kpiItem}>
    <Text style={[S.kpiVal, { color }]}>{val}</Text>
    <Text style={S.kpiLab}>{label}</Text>
  </View>
);
const FilterPill = ({ label, onRemove }: any) => (
  <View style={S.activePill}>
    <Text style={S.activePillText}>{label}</Text>
    <Pressable onPress={onRemove} hitSlop={6}><Ionicons name="close" size={11} color={Colors.teal} /></Pressable>
  </View>
);

const S = StyleSheet.create({
  filterBar:  { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, maxWidth: 280, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  searchInput:{ flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterBtn:  { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 11, paddingVertical: 7, maxWidth: 150 },
  filterBtnActive: { borderColor: Colors.teal, backgroundColor: Colors.tealLight },
  filterBtnText:   { fontSize: 12, color: Colors.gray, fontWeight: '500' },
  dateWrap:   { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  dateInput:  { fontSize: 12, color: Colors.dark, width: 72, outlineStyle: 'none' } as any,
  clearBtn:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  clearBtnText: { fontSize: 12, color: Colors.red, fontWeight: '600' },
  pillRow:    { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  activePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.tealLight, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.teal + '40' },
  activePillText: { fontSize: 11, color: Colors.teal, fontWeight: '600' },
  kpiStrip:   { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 14, overflow: 'hidden' },
  kpiItem:    { flex: 1, paddingVertical: 12, alignItems: 'center' },
  kpiDiv:     { width: 1, backgroundColor: Colors.border, marginVertical: 8 },
  kpiVal:     { fontSize: 17, fontWeight: '900', color: Colors.dark },
  kpiLab:     { fontSize: 8, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2 },
  tabText:    { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabTextActive: { color: Colors.dark, fontWeight: '700' },
  tableCard:  { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 16 },
  thead:      { flexDirection: 'row', backgroundColor: Colors.bg, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:         { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4, paddingRight: 8 },
  tr:         { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td:         { paddingRight: 8, justifyContent: 'center' },
  tdTitle:    { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 3 },
  tdText:     { fontSize: 12, color: Colors.dark, marginBottom: 3 },
  tdSub:      { fontSize: 11, color: Colors.gray },
  tdMono:     { fontSize: 12, fontWeight: '700', color: Colors.dark, marginBottom: 3 },
  tdScore:    { fontSize: 15, fontWeight: '900' },
  pill:       { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  pillText:   { fontSize: 10, fontWeight: '700' },
  btnResume:  { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.orange, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  btnResumeText: { fontSize: 11, fontWeight: '700', color: Colors.white },
  btnView:    { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  btnViewText:{ fontSize: 11, fontWeight: '700', color: Colors.dark },
  btnHomestay:{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.tealLight, borderWidth: 1, borderColor: Colors.teal + '40', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6 },
  btnHomestayText: { fontSize: 11, fontWeight: '700', color: Colors.teal },
  overlay:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet:      { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 600, maxHeight: '85%', overflow: 'hidden' },
  sheetHeader:{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: Colors.dark },
  sheetFooter:{ flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border },
  pickerRow:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  pickerText: { fontSize: 14, color: Colors.dark, fontWeight: '500', flex: 1 },
  detailHero: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', backgroundColor: Colors.bg, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 16 },
  detailHomestay: { fontSize: 16, fontWeight: '800', color: Colors.dark },
  detailScore:    { fontSize: 28, fontWeight: '900' },
  detailRow:  { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  detailLabel:{ fontSize: 13, color: Colors.gray },
  detailValue:{ fontSize: 13, color: Colors.dark, fontWeight: '700', textAlign: 'right', flex: 1, marginLeft: 16 },
  notesBox:   { backgroundColor: Colors.bg, borderRadius: 10, padding: 14, marginTop: 14, borderWidth: 1, borderColor: Colors.border },
  notesLabel: { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 6 },
  notesText:  { fontSize: 13, color: Colors.dark, lineHeight: 20 },
});