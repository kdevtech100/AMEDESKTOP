import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Modal, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchAssessorHomestays } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getHomestays, saveHomestays } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

// ── Types ─────────────────────────────────────────────────────
interface Homestay {
  id: number;
  name: string;
  owner_name: string;
  contact?: string;
  registration_number?: string;
  village_name?: string;
  cluster_name?: string;
  homestay_status: string;
  latest_score: number;
  assessment_status?: string;
  last_submitted_at?: string;
  last_form_id?: number;
  last_form_title?: string;
  due_reassessment: number;
  training_status?: string;
  training_batch_title?: string;
}

interface FilterForm { id: number; title: string; }

// ── Status configs ─────────────────────────────────────────────
const HOMESTAY_STATUS_OPTS = [
  { val: '',                                                  label: 'All Status' },
  { val: 'Market Ready',                                      label: 'Market Ready' },
  { val: 'Recommend for Holistic Homestay Support Framework', label: 'Recommend for HHSF' },
  { val: 'Pending',                                           label: 'Pending' },
  { val: 'Non-operational',                                   label: 'Non-Operational' },
  { val: 'Correction',                                        label: 'Correction' },
];

const ASSESSMENT_STATUS_OPTS = [
  { val: '',                 label: 'All Assessments' },
  { val: 'not_assessed',     label: 'Not Assessed' },
  { val: 'Submitted',        label: 'Submitted' },
  { val: 'Under Review',     label: 'Under Review' },
  { val: 'Approved',         label: 'Approved' },
  { val: 'due_reassessment', label: 'Due Reassessment' },
];

const TRAINING_STATUS_OPTS = [
  { val: '',            label: 'All Training' },
  { val: 'assigned',    label: 'Assigned' },
  { val: 'in_progress', label: 'In Progress' },
  { val: 'completed',   label: 'Completed' },
  { val: 'dropped',     label: 'Dropped' },
];

// ── Helpers ────────────────────────────────────────────────────
const scoreColor = (s: number) =>
  s >= 75 ? Colors.green : s >= 50 ? Colors.yellow : s > 0 ? Colors.orange : Colors.grayLight;

const assessmentStatusBadge = (status?: string) => {
  if (!status)                   return { bg: Colors.bg,          fg: Colors.gray,   label: 'Not Assessed' };
  if (status === 'Submitted')    return { bg: Colors.blueLight,   fg: Colors.blue,   label: 'Submitted' };
  if (status === 'Under Review') return { bg: Colors.yellowLight, fg: Colors.yellow, label: 'Under Review' };
  if (status === 'Approved')     return { bg: Colors.greenLight,  fg: Colors.green,  label: 'Approved' };
  if (status === 'Rejected')     return { bg: Colors.redLight,    fg: Colors.red,    label: 'Rejected' };
  return { bg: Colors.bg, fg: Colors.gray, label: status };
};

const homestayStatusBadge = (s?: string) => {
  if (s === 'Market Ready')    return { bg: Colors.greenLight,  fg: Colors.green };
  if (s === 'Recommend for Holistic Homestay Support Framework')
                               return { bg: Colors.tealLight,   fg: Colors.teal };
  if (s === 'Pending')         return { bg: Colors.orangeLight, fg: Colors.orange };
  if (s === 'Non-operational') return { bg: Colors.redLight,    fg: Colors.red };
  if (s === 'Correction')      return { bg: Colors.yellowLight, fg: Colors.yellow };
  return { bg: Colors.bg, fg: Colors.gray };
};

const trainingStatusBadge = (s?: string) => {
  if (s === 'completed')    return { bg: Colors.greenLight,  fg: Colors.green };
  if (s === 'in_progress')  return { bg: Colors.blueLight,   fg: Colors.blue };
  if (s === 'assigned')     return { bg: Colors.orangeLight, fg: Colors.orange };
  if (s === 'dropped')      return { bg: Colors.redLight,    fg: Colors.red };
  return null;
};

const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '—';

const Badge = ({ bg, fg, label }: { bg: string; fg: string; label: string }) => (
  <View style={[S.badge, { backgroundColor: bg }]}>
    <Text style={[S.badgeText, { color: fg }]} numberOfLines={1}>{label}</Text>
  </View>
);

const Th = ({ label, flex = 1, align = 'left' }: { label: string; flex?: number; align?: string }) => (
  <View style={[S.th, { flex }]}>
    <Text style={[S.thText, { textAlign: align as any }]}>{label}</Text>
  </View>
);

// ── Main ──────────────────────────────────────────────────────
export default function AssessorHomestays() {
  const router = useRouter();
  const { isOnline } = useNetwork();

  const [homestays,   setHomestays]   = useState<Homestay[]>([]);
  const [formOptions, setFormOptions] = useState<FilterForm[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [fromCache,   setFromCache]   = useState(false);
  const [filterModal, setFilterModal] = useState(false);

  // Applied filters (what gets sent to API)
  const [search,           setSearch]           = useState('');
  const [filterForm,       setFilterForm]       = useState<number>(0);
  const [filterAssessment, setFilterAssessment] = useState('');
  const [filterTraining,   setFilterTraining]   = useState('');
  const [filterStatus,     setFilterStatus]     = useState('');

  // Pending filters (inside modal before Apply)
  const [pendingForm,       setPendingForm]       = useState<number>(0);
  const [pendingAssessment, setPendingAssessment] = useState('');
  const [pendingTraining,   setPendingTraining]   = useState('');
  const [pendingStatus,     setPendingStatus]     = useState('');
  const [activeSection,     setActiveSection]     = useState<'form' | 'assessment' | 'training' | 'status'>('assessment');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    const db = await getDB();
    try {
      if (isOnline !== false) {
        const res = await fetchAssessorHomestays({
          form_id:           filterForm       || undefined,
          assessment_status: filterAssessment || undefined,
          training_status:   filterTraining   || undefined,
          homestay_status:   filterStatus     || undefined,
          search:            search           || undefined,
        });
        const data = res.data ?? [];
        setHomestays(data);
        setFormOptions(res.meta?.forms ?? []);
        if (data.length > 0) saveHomestays(db, data);
        setFromCache(false);
      } else { throw new Error('offline'); }
    } catch {
      setHomestays(await getHomestays(db));
      setFromCache(true);
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOnline, filterForm, filterAssessment, filterTraining, filterStatus, search]);

  useEffect(() => { load(); }, [load]);

  const openFilterModal = () => {
    setPendingForm(filterForm);
    setPendingAssessment(filterAssessment);
    setPendingTraining(filterTraining);
    setPendingStatus(filterStatus);
    setFilterModal(true);
  };

  const applyFilters = () => {
    setFilterForm(pendingForm);
    setFilterAssessment(pendingAssessment);
    setFilterTraining(pendingTraining);
    setFilterStatus(pendingStatus);
    setFilterModal(false);
  };

  const clearFilters = () => {
    setFilterForm(0); setFilterAssessment('');
    setFilterTraining(''); setFilterStatus(''); setSearch('');
    setPendingForm(0); setPendingAssessment('');
    setPendingTraining(''); setPendingStatus('');
  };

  const activeFilterCount = [filterForm, filterAssessment, filterTraining, filterStatus].filter(Boolean).length;
  const hasFilters = activeFilterCount > 0 || !!search;

  const labelFor = (val: any, opts: { val: any; label: string }[]) =>
    opts.find(o => String(o.val) === String(val))?.label ?? String(val);

  return (
    <AppShell currentRole="assessor">

      {fromCache && (
        <View style={S.offlineBanner}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={S.offlineBannerText}>Offline — showing cached data.</Text>
        </View>
      )}

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.teal} />}
      >
        {/* Header */}
        <View style={S.pageHeader}>
          <View>
            <Text style={globalStyles.h2}>My Homestays</Text>
            <Text style={globalStyles.textLight}>{homestays.length} assigned</Text>
          </View>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]}
            onPress={() => router.push('/assessor/new-assessment' as any)}>
            <Ionicons name="add-circle-outline" size={15} color={Colors.white} />
            <Text style={globalStyles.btnPrimaryText}>Start Assessment</Text>
          </Pressable>
        </View>

        {/* Search + Filter bar */}
        <View style={S.filterBar}>
          <View style={S.searchWrap}>
            <Ionicons name="search-outline" size={14} color={Colors.gray} />
            <TextInput
              style={S.searchInput}
              placeholder="Search name, owner, village, cluster…"
              placeholderTextColor={Colors.grayLight}
              value={search}
              onChangeText={setSearch}
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <Ionicons name="close-circle" size={14} color={Colors.gray} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            style={[S.filterBtn, activeFilterCount > 0 && S.filterBtnActive]}
            onPress={openFilterModal}
          >
            <Ionicons name="options-outline" size={15} color={activeFilterCount > 0 ? Colors.teal : Colors.gray} />
            <Text style={[S.filterBtnText, activeFilterCount > 0 && { color: Colors.teal }]}>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Text>
          </Pressable>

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
            {filterForm > 0 && (
              <View style={S.pill}>
                <Text style={S.pillText}>{formOptions.find(f => f.id === filterForm)?.title ?? 'Form'}</Text>
                <Pressable onPress={() => setFilterForm(0)} hitSlop={6}><Ionicons name="close" size={10} color={Colors.teal} /></Pressable>
              </View>
            )}
            {filterAssessment && (
              <View style={[S.pill, filterAssessment === 'due_reassessment' && { backgroundColor: Colors.redLight, borderColor: Colors.red + '40' }]}>
                <Text style={[S.pillText, filterAssessment === 'due_reassessment' && { color: Colors.red }]}>
                  {labelFor(filterAssessment, ASSESSMENT_STATUS_OPTS)}
                </Text>
                <Pressable onPress={() => setFilterAssessment('')} hitSlop={6}>
                  <Ionicons name="close" size={10} color={filterAssessment === 'due_reassessment' ? Colors.red : Colors.teal} />
                </Pressable>
              </View>
            )}
            {filterTraining && (
              <View style={S.pill}>
                <Text style={S.pillText}>{labelFor(filterTraining, TRAINING_STATUS_OPTS)}</Text>
                <Pressable onPress={() => setFilterTraining('')} hitSlop={6}><Ionicons name="close" size={10} color={Colors.teal} /></Pressable>
              </View>
            )}
            {filterStatus && (
              <View style={S.pill}>
                <Text style={S.pillText}>{labelFor(filterStatus, HOMESTAY_STATUS_OPTS)}</Text>
                <Pressable onPress={() => setFilterStatus('')} hitSlop={6}><Ionicons name="close" size={10} color={Colors.teal} /></Pressable>
              </View>
            )}
          </View>
        )}

        {/* Table */}
        {loading ? (
          <ActivityIndicator color={Colors.teal} style={{ marginTop: 48 }} />
        ) : homestays.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="home-outline" size={44} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>{hasFilters ? 'No homestays match filters' : 'No homestays assigned'}</Text>
            <Text style={globalStyles.emptyDesc}>{hasFilters ? 'Adjust or clear your filters.' : 'Contact your admin to get assignments.'}</Text>
          </View>
        ) : (
          <View style={S.tableCard}>
            <View style={S.tableHeader}>
              <Th label="HOMESTAY"        flex={3} />
              <Th label="LOCATION"        flex={2} />
              <Th label="SCORE"           flex={1} align="right" />
              <Th label="HOMESTAY STATUS" flex={2} align="center" />
              <Th label="ASSESSMENT"      flex={2} align="center" />
              <Th label="FORM USED"       flex={2} />
              <Th label="TRAINING"        flex={2} align="center" />
              <Th label="LAST ASSESSED"   flex={1} align="right" />
              <Th label="ACTIONS"         flex={2} align="right" />
            </View>

            {homestays.map((h, idx) => {
              const ab  = assessmentStatusBadge(h.assessment_status);
              const hb  = homestayStatusBadge(h.homestay_status);
              const tb  = trainingStatusBadge(h.training_status);
              const isDue = Number(h.due_reassessment) === 1;
              const shortHStatus = h.homestay_status === 'Recommend for Holistic Homestay Support Framework'
                ? 'Rec. HHSF' : h.homestay_status;
              return (
                <View key={h.id} style={[S.tableRow, idx === homestays.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={[S.td, { flex: 3 }]}>
                    <Text style={S.nameTxt}>{h.name}</Text>
                    <Text style={S.subTxt}>{h.owner_name}</Text>
                    {h.registration_number ? <Text style={S.regTxt}>{h.registration_number}</Text> : null}
                  </View>
                  <View style={[S.td, { flex: 2 }]}>
                    {h.village_name ? <Text style={S.bodyTxt}>{h.village_name}</Text> : null}
                    {h.cluster_name ? <Text style={S.subTxt}>{h.cluster_name}</Text> : null}
                  </View>
                  <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                    <Text style={[S.scoreTxt, { color: scoreColor(h.latest_score) }]}>
                      {h.latest_score > 0 ? `${h.latest_score}%` : '—'}
                    </Text>
                  </View>
                  <View style={[S.td, { flex: 2, alignItems: 'center' }]}>
                    <Badge bg={hb.bg} fg={hb.fg} label={shortHStatus ?? '—'} />
                  </View>
                  <View style={[S.td, { flex: 2, alignItems: 'center', gap: 4 }]}>
                    <Badge bg={ab.bg} fg={ab.fg} label={ab.label} />
                    {isDue && (
                      <View style={S.duePill}>
                        <Ionicons name="refresh-circle-outline" size={9} color={Colors.red} />
                        <Text style={S.duePillText}>Reassessment Due</Text>
                      </View>
                    )}
                  </View>
                  <View style={[S.td, { flex: 2 }]}>
                    <Text style={S.bodyTxt} numberOfLines={2}>{h.last_form_title ?? '—'}</Text>
                  </View>
                  <View style={[S.td, { flex: 2, alignItems: 'center' }]}>
                    {tb
                      ? <Badge bg={tb.bg} fg={tb.fg} label={(h.training_status ?? '').replace('_', ' ')} />
                      : <Text style={S.subTxt}>—</Text>
                    }
                  </View>
                  <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                    <Text style={S.dateTxt}>{fmtDate(h.last_submitted_at)}</Text>
                  </View>
                  <View style={[S.td, { flex: 2, alignItems: 'flex-end', gap: 6 }]}>
                    <Pressable style={S.actionBtn}
                      onPress={() => router.push({ pathname: '/assessor/new-assessment' as any, params: { homestayId: String(h.id) } })}>
                      <Ionicons name="clipboard-outline" size={12} color={Colors.dark} />
                      <Text style={S.actionBtnText}>Assess</Text>
                    </Pressable>
                    <Pressable style={[S.actionBtn, { borderColor: Colors.teal }]}
                      onPress={() => router.push({ pathname: '/assessor/homestay-profile' as any, params: { id: String(h.id) } })}>
                      <Ionicons name="eye-outline" size={12} color={Colors.teal} />
                      <Text style={[S.actionBtnText, { color: Colors.teal }]}>View</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ── FILTER MODAL ──────────────────────────────────────── */}
      <Modal visible={filterModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.modalOverlay} onPress={() => setFilterModal(false)} />
        <View style={S.modalWrapper} pointerEvents="box-none">
          <View style={S.modalSheet}>
            {/* Modal header */}
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>Filter Homestays</Text>
              <Pressable onPress={() => setFilterModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            <View style={S.modalBody}>
              {/* Left nav */}
              <View style={S.modalNav}>
                {([
                  { key: 'assessment', label: 'Assessment', icon: 'clipboard-outline' },
                  { key: 'form',       label: 'Form Used',  icon: 'document-text-outline' },
                  { key: 'training',   label: 'Training',   icon: 'school-outline' },
                  { key: 'status',     label: 'Status',     icon: 'home-outline' },
                ] as const).map(s => (
                  <Pressable
                    key={s.key}
                    style={[S.navItem, activeSection === s.key && S.navItemActive]}
                    onPress={() => setActiveSection(s.key)}
                  >
                    <Ionicons name={s.icon} size={14} color={activeSection === s.key ? Colors.teal : Colors.gray} />
                    <Text style={[S.navItemText, activeSection === s.key && { color: Colors.teal, fontWeight: '700' }]}>
                      {s.label}
                    </Text>
                    {/* Active indicator dot */}
                    {(s.key === 'assessment' && pendingAssessment) ||
                     (s.key === 'form' && pendingForm) ||
                     (s.key === 'training' && pendingTraining) ||
                     (s.key === 'status' && pendingStatus) ? (
                      <View style={S.activeDot} />
                    ) : null}
                  </Pressable>
                ))}
              </View>

              {/* Right options */}
              <ScrollView style={S.modalOptions} showsVerticalScrollIndicator={false}>
                {activeSection === 'assessment' && ASSESSMENT_STATUS_OPTS.map(o => (
                  <Pressable
                    key={o.val}
                    style={[S.optionRow, pendingAssessment === o.val && S.optionRowActive]}
                    onPress={() => setPendingAssessment(o.val)}
                  >
                    <Text style={[S.optionText, pendingAssessment === o.val && { color: Colors.teal, fontWeight: '700' }]}>
                      {o.label}
                    </Text>
                    {pendingAssessment === o.val && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                  </Pressable>
                ))}

                {activeSection === 'form' && (
                  <>
                    <Pressable
                      style={[S.optionRow, pendingForm === 0 && S.optionRowActive]}
                      onPress={() => setPendingForm(0)}
                    >
                      <Text style={[S.optionText, pendingForm === 0 && { color: Colors.teal, fontWeight: '700' }]}>All Forms</Text>
                      {pendingForm === 0 && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                    </Pressable>
                    {formOptions.map(f => (
                      <Pressable
                        key={f.id}
                        style={[S.optionRow, pendingForm === f.id && S.optionRowActive]}
                        onPress={() => setPendingForm(f.id)}
                      >
                        <Text style={[S.optionText, pendingForm === f.id && { color: Colors.teal, fontWeight: '700' }]}>
                          {f.title}
                        </Text>
                        {pendingForm === f.id && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                      </Pressable>
                    ))}
                  </>
                )}

                {activeSection === 'training' && TRAINING_STATUS_OPTS.map(o => (
                  <Pressable
                    key={o.val}
                    style={[S.optionRow, pendingTraining === o.val && S.optionRowActive]}
                    onPress={() => setPendingTraining(o.val)}
                  >
                    <Text style={[S.optionText, pendingTraining === o.val && { color: Colors.teal, fontWeight: '700' }]}>
                      {o.label}
                    </Text>
                    {pendingTraining === o.val && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                  </Pressable>
                ))}

                {activeSection === 'status' && HOMESTAY_STATUS_OPTS.map(o => (
                  <Pressable
                    key={o.val}
                    style={[S.optionRow, pendingStatus === o.val && S.optionRowActive]}
                    onPress={() => setPendingStatus(o.val)}
                  >
                    <Text style={[S.optionText, pendingStatus === o.val && { color: Colors.teal, fontWeight: '700' }]}>
                      {o.label}
                    </Text>
                    {pendingStatus === o.val && <Ionicons name="checkmark-circle" size={18} color={Colors.teal} />}
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {/* Footer */}
            <View style={S.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                onPress={() => {
                  setPendingForm(0); setPendingAssessment('');
                  setPendingTraining(''); setPendingStatus('');
                }}>
                <Text style={globalStyles.btnOutlineText}>Reset</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 2 }]} onPress={applyFilters}>
                <Ionicons name="checkmark" size={14} color={Colors.white} />
                <Text style={globalStyles.btnPrimaryText}>
                  Apply Filters{[pendingForm, pendingAssessment, pendingTraining, pendingStatus].filter(Boolean).length > 0
                    ? ` (${[pendingForm, pendingAssessment, pendingTraining, pendingStatus].filter(Boolean).length})`
                    : ''}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ── Styles ─────────────────────────────────────────────────────
const S = StyleSheet.create({
  pageHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  offlineBanner:     { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orange, paddingHorizontal: 20, paddingVertical: 10 },
  offlineBannerText: { fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 },

  filterBar:   { flexDirection: 'row', gap: 8, marginBottom: 10, alignItems: 'center' },
  searchWrap:  { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, flex: 1 },
  searchInput: { flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterBtn:   { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  filterBtnActive: { borderColor: Colors.teal, backgroundColor: Colors.tealLight },
  filterBtnText:   { fontSize: 13, color: Colors.gray, fontWeight: '500' },
  clearBtn:    { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  clearBtnText:{ fontSize: 12, color: Colors.red, fontWeight: '600' },

  pillRow: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  pill:    { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.tealLight, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.teal + '40' },
  pillText:{ fontSize: 11, color: Colors.teal, fontWeight: '600' },

  tableCard:   { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 16 },
  tableHeader: { flexDirection: 'row', backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:          { paddingVertical: 10, paddingHorizontal: 10 },
  thText:      { fontSize: 9, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
  tableRow:    { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td:          { paddingVertical: 12, paddingHorizontal: 10 },

  nameTxt:  { fontSize: 13, fontWeight: '700', color: Colors.dark },
  subTxt:   { fontSize: 11, color: Colors.gray, marginTop: 2 },
  regTxt:   { fontSize: 10, color: Colors.gray, fontFamily: 'monospace', marginTop: 2 },
  bodyTxt:  { fontSize: 12, color: Colors.dark },
  scoreTxt: { fontSize: 14, fontWeight: '800' },
  dateTxt:  { fontSize: 11, color: Colors.gray },

  badge:     { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 10, fontWeight: '700' },

  duePill:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.redLight, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' },
  duePillText: { fontSize: 9, fontWeight: '800', color: Colors.red },

  actionBtn:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  actionBtnText: { fontSize: 11, fontWeight: '600', color: Colors.dark },

  // Modal
  modalOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  modalWrapper: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', padding: 32 },
  modalSheet:   { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 560, overflow: 'hidden', maxHeight: '80%' },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:   { fontSize: 16, fontWeight: '800', color: Colors.dark },
  modalBody:    { flexDirection: 'row', flex: 1, minHeight: 320 },
  modalNav:     { width: 140, borderRightWidth: 1, borderRightColor: Colors.border, backgroundColor: Colors.bg, paddingVertical: 8 },
  navItem:      { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  navItemActive:{ backgroundColor: Colors.white, borderRightWidth: 2, borderRightColor: Colors.teal },
  navItemText:  { fontSize: 13, color: Colors.gray, fontWeight: '500', flex: 1 },
  activeDot:    { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.teal },
  modalOptions: { flex: 1 },
  optionRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  optionRowActive: { backgroundColor: Colors.tealLight },
  optionText:   { fontSize: 13, color: Colors.dark, flex: 1 },
  modalFooter:  { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border },
});