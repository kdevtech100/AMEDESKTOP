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
  createAssessment,
  deleteAssessmentDraft,
  fetchAssessorForms,
  fetchMyAssessments,
} from '../../src/api/service';
import { getDB } from '../../src/db';
import { getAssessments, getForms } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
interface Assessment {
  id: number;
  assessment_number: string;
  assessment_type: string;
  visit_mode: string;
  status: 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Rejected';
  sync_status: 'synced' | 'pending' | 'offline_draft';
  overall_score: number;
  score_band: string;
  assessor_notes: string;
  created_at: string;
  submitted_at?: string;
  homestay_name: string;
  homestay_id: number;
  village_name?: string;
  district?: string;
  cluster_name: string;
  form_title: string;
  form_id?: number;
  answers_count: number;
  media_count: number;
  // Admin reassessment flag
  reassessment_flag?: number;
  reassessment_reason?: string;
  reassessment_flagged_at?: string;
}

interface Form {
  id: number;
  title: string;
  target?: string;
  version: string;
}

type FilterTab = 'drafts' | 'reassessments' | 'completed' | 'all';

const REASSESSMENT_TYPES = [
  'Reassessment',
  'Follow-up Visit',
  'Operational Verification',
  'Mentor Support Visit',
  'Programme Exit Review',
];

const STATUS_META: Record<string, { bg: string; color: string }> = {
  Draft:          { bg: Colors.tealLight,   color: Colors.teal },
  Submitted:      { bg: Colors.blueLight,   color: Colors.blue },
  'Under Review': { bg: Colors.yellowLight, color: Colors.yellowDark },
  Approved:       { bg: Colors.greenLight,  color: Colors.green },
  Rejected:       { bg: Colors.redLight,    color: Colors.red },
};

const SCORE_BAND_COLOR: Record<string, string> = {
  'Market Ready':       Colors.green,
  'Minor Fix':          Colors.blue,
  'Moderate Support':   Colors.yellow,
  'Major Intervention': Colors.orange,
  'Not Ready':          Colors.red,
};

// ─────────────────────────────────────────────
// COMPONENT
// ─────────────────────────────────────────────

// ── SelectPill: Modal-based dropdown ──────────────────────────
function SelectPill({ label, value, options, onSelect, onClear }: {
  label: string; value: string; options: string[];
  onSelect: (v: string) => void; onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const btnRef = React.useRef<any>(null);
  const [pos, setPos] = useState<{ x: number; y: number; w: number } | null>(null);

  const handleOpen = () => {
    btnRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      setPos({ x, y: y + h + 4, w });
      setOpen(true);
    });
  };

  return (
    <>
      <Pressable ref={btnRef} style={[styles.selectPill, value ? styles.selectPillActive : null]} onPress={handleOpen}>
        <Text style={[styles.selectPillText, value ? { color: Colors.teal } : null]} numberOfLines={1}>{value || label}</Text>
        <Ionicons name="chevron-down" size={11} color={value ? Colors.teal : Colors.gray} />
      </Pressable>
      <Modal visible={open} transparent animationType="none" statusBarTranslucent hardwareAccelerated>
        <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)}>
          {pos && (
            <View style={[styles.selectMenu, { position: 'absolute', top: pos.y, left: pos.x, minWidth: Math.max(pos.w, 200) }]}>
              <Pressable style={styles.selectMenuItem} onPress={() => { onClear(); setOpen(false); }}>
                <Text style={[styles.selectMenuItemText, !value && styles.selectMenuItemActive]}>All</Text>
              </Pressable>
              <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
                {options.map(o => (
                  <Pressable key={o} style={styles.selectMenuItem} onPress={() => { onSelect(o); setOpen(false); }}>
                    <Text style={[styles.selectMenuItemText, value === o && styles.selectMenuItemActive]}>{o}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}
        </Pressable>
      </Modal>
    </>
  );
}

export default function AssessorReassessments() {
  const router = useRouter();
  const { isOnline } = useNetwork();

  const [allAssessments, setAllAssessments] = useState<Assessment[]>([]);
  const [fromCache,      setFromCache]      = useState(false);
  const [forms,          setForms]          = useState<Form[]>([]);
  const [loading,        setLoading]        = useState(true);
  const [refreshing,     setRefreshing]     = useState(false);
  const [starting,       setStarting]       = useState(false);
  const [deleting,       setDeleting]       = useState(false);
  const [activeTab,      setActiveTab]      = useState<FilterTab>('drafts');

  // Reassessment start modal
  const [reassessModal, setReassessModal] = useState<{
    visible: boolean;
    assessment: Assessment | null;
    selectedType: string;
    selectedFormId: number | null;
  }>({ visible: false, assessment: null, selectedType: 'Reassessment', selectedFormId: null });

  // Delete confirm modal
  const [deleteModal, setDeleteModal] = useState<{
    visible: boolean;
    assessment: Assessment | null;
  }>({ visible: false, assessment: null });

  // Filters
  const [search,         setSearch]         = useState('');
  const [filterHomestay, setFilterHomestay] = useState('');
  const [filterVillage,  setFilterVillage]  = useState('');

  const homestayOptions = Array.from(new Set(allAssessments.map(a => a.homestay_name))).sort() as string[];
  const villageOptions  = Array.from(new Set(allAssessments.map(a => a.village_name ?? '').filter(Boolean))).sort() as string[];

  const applyFilters = (list: Assessment[]) => list.filter(a => {
    if (search && !a.homestay_name.toLowerCase().includes(search.toLowerCase()) &&
        !(a.assessment_number ?? '').toLowerCase().includes(search.toLowerCase())) return false;
    if (filterHomestay && a.homestay_name !== filterHomestay) return false;
    if (filterVillage  && (a.village_name ?? '') !== filterVillage) return false;
    return true;
  });

  // ─────────────────────────────────────────────
  // LOAD
  // ─────────────────────────────────────────────
  useEffect(() => { loadData(); }, [isOnline]);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setFromCache(false);
    try {
      if (isOnline !== false) {
        const [assessRes, formRes] = await Promise.all([
          fetchMyAssessments(),
          fetchAssessorForms().catch(() => ({ data: [] })),
        ]);
        setAllAssessments(assessRes.data ?? []);
        setForms(formRes.data ?? []);
      } else {
        throw new Error('offline');
      }
    } catch {
      // ── Offline fallback: read from SQLite cache ──
      const db = await getDB();
      const [cachedAssessments, cachedForms] = await Promise.all([
        getAssessments(db),
        getForms(db),
      ]);
      setAllAssessments(cachedAssessments);
      setForms(cachedForms);
      setFromCache(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isOnline]);

  // ─────────────────────────────────────────────
  // DERIVED
  // ─────────────────────────────────────────────
  const drafts        = allAssessments.filter(a => a.status === 'Draft');
  const reassessments = allAssessments.filter(a =>
    a.status !== 'Draft' &&
    a.status !== 'Under Review' &&
    (a.reassessment_flag || REASSESSMENT_TYPES.includes(a.assessment_type))
  );
  const completed     = allAssessments.filter(a =>
    a.status === 'Approved' || a.status === 'Submitted' || a.status === 'Under Review'
  );
  const displayed =
    activeTab === 'drafts'        ? applyFilters(drafts) :
    activeTab === 'reassessments' ? applyFilters(reassessments) :
    activeTab === 'completed'     ? applyFilters(completed) :
    applyFilters(allAssessments);

  // ─────────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────────
  const handleResume = (a: Assessment) => {
    router.push({
      pathname: '/assessor/start-assessment' as any,
      params: {
        assessmentId:     String(a.id),
        assessmentNumber: a.assessment_number,
        formId:           String(a.form_id ?? 0),
        homestayId:       String(a.homestay_id),
        homestayName:     a.homestay_name,
        clusterName:      a.cluster_name,
      },
    });
  };

  const openReassessModal = (a: Assessment) => {
    setReassessModal({
      visible:        true,
      assessment:     a,
      selectedType:   'Reassessment',
      selectedFormId: a.form_id ?? (forms.length > 0 ? forms[0].id : null),
    });
  };

  const handleStartReassessment = async () => {
    const { assessment, selectedType, selectedFormId } = reassessModal;
    if (!assessment || !selectedFormId) {
      Alert.alert('Required', 'Please select an assessment form.');
      return;
    }
    setStarting(true);
    try {
      const res = await createAssessment({
        form_id:         selectedFormId,
        homestay_id:     assessment.homestay_id,
        assessment_type: selectedType,
        visit_mode:      'In-Person Field Visit',
      });
      setReassessModal(s => ({ ...s, visible: false }));
      router.push({
        pathname: '/assessor/start-assessment' as any,
        params: {
          assessmentId:     String(res.data.id),
          assessmentNumber: res.data.assessment_number,
          formId:           String(selectedFormId),
          homestayId:       String(assessment.homestay_id),
          homestayName:     assessment.homestay_name,
          clusterName:      assessment.cluster_name,
        },
      });
    } catch (e: any) {
      console.error(e.message);
    } finally {
      setStarting(false);
    }
  };

  const confirmDelete = (a: Assessment) => {
    setDeleteModal({ visible: true, assessment: a });
  };

  const handleDeleteDraft = async () => {
    const a = deleteModal.assessment;
    if (!a) return;
    setDeleting(true);
    try {
      await deleteAssessmentDraft(a.id);
      setAllAssessments(prev => prev.filter(x => x.id !== a.id));
      setDeleteModal({ visible: false, assessment: null });
    } catch (e: any) {
      console.error(e.message);
    } finally {
      setDeleting(false);
    }
  };

  // ─────────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────────
  const fmtDate = (iso?: string) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
  };

  const fmtScore = (score: number, band: string) => {
    if (!score) return '—';
    const color = SCORE_BAND_COLOR[band] ?? Colors.gray;
    return { score: `${score}%`, band, color };
  };

  // ─────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────
  return (
    <AppShell currentRole="assessor">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} />}
      >

        {/* ── OFFLINE BANNER ── */}
        {fromCache && (
          <View style={styles.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={14} color={Colors.orange} />
            <Text style={styles.offlineBannerText}>Offline — showing cached data. Reassessments require a connection to start.</Text>
          </View>
        )}

        {/* ── FILTER BAR ── */}
        <View style={styles.filterBar}>
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={14} color={Colors.gray} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search homestay or assessment no…"
              placeholderTextColor={Colors.grayLight}
              value={search}
              onChangeText={setSearch}
            />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable> : null}
          </View>
          <SelectPill label="Homestay" value={filterHomestay} options={homestayOptions} onSelect={setFilterHomestay} onClear={() => setFilterHomestay('')} />
          <SelectPill label="Village"  value={filterVillage}  options={villageOptions}  onSelect={setFilterVillage}  onClear={() => setFilterVillage('')} />
          {(search || filterHomestay || filterVillage) && (
            <Pressable style={styles.clearBtn} onPress={() => { setSearch(''); setFilterHomestay(''); setFilterVillage(''); }}>
              <Ionicons name="close" size={13} color={Colors.red} />
              <Text style={styles.clearBtnText}>Clear</Text>
            </Pressable>
          )}
        </View>

        {/* ── KPI STRIP ── */}
        <View style={styles.kpiStrip}>
          <View style={styles.kpiItem}>
            <Text style={[styles.kpiVal, { color: Colors.teal }]}>{drafts.length}</Text>
            <Text style={styles.kpiLab}>Drafts</Text>
          </View>
          <View style={styles.kpiDiv} />
          <View style={styles.kpiItem}>
            <Text style={[styles.kpiVal, { color: Colors.orange }]}>{reassessments.length}</Text>
            <Text style={styles.kpiLab}>Reassessments</Text>
          </View>
          <View style={styles.kpiDiv} />
          <View style={styles.kpiItem}>
            <Text style={[styles.kpiVal, { color: Colors.green }]}>{completed.length}</Text>
            <Text style={styles.kpiLab}>Completed</Text>
          </View>
          <View style={styles.kpiDiv} />
          <View style={styles.kpiItem}>
            <Text style={styles.kpiVal}>{allAssessments.length}</Text>
            <Text style={styles.kpiLab}>Total</Text>
          </View>
        </View>

        {/* ── FILTER TABS ── */}
        <View style={styles.tabRow}>
          {([
            { key: 'drafts',        label: 'Drafts',        count: drafts.length },
            { key: 'reassessments', label: 'Reassessments', count: reassessments.length },
            { key: 'completed',     label: 'Completed',     count: completed.length },
            { key: 'all',           label: 'All',           count: allAssessments.length },
          ] as { key: FilterTab; label: string; count: number }[]).map(tab => (
            <Pressable
              key={tab.key}
              style={[styles.tab, activeTab === tab.key && styles.tabActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
                {tab.label}
              </Text>
              <View style={[styles.tabBadge, activeTab === tab.key && styles.tabBadgeActive]}>
                <Text style={[styles.tabBadgeText, activeTab === tab.key && { color: Colors.white }]}>
                  {tab.count}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>

        {/* ── TABLE ── */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} />
        ) : displayed.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons
              name={activeTab === 'drafts' ? 'document-outline' : 'refresh-circle-outline'}
              size={48}
              color={Colors.grayLight}
            />
            <Text style={globalStyles.emptyTitle}>
              {activeTab === 'drafts'
                ? 'No saved drafts'
                : activeTab === 'reassessments'
                ? 'No reassessments pending'
                : activeTab === 'completed'
                ? 'No completed assessments'
                : 'No assessments yet'}
            </Text>
            <Text style={globalStyles.emptyDesc}>
              {activeTab === 'drafts'
                ? 'All your work has been submitted.'
                : activeTab === 'reassessments'
                ? 'No follow-up visits are due right now.'
                : activeTab === 'completed'
                ? 'Submitted and approved assessments will appear here.'
                : 'Start a new assessment from the gateway.'}
            </Text>
            <Pressable
              style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 16 }]}
              onPress={() => router.push('/assessor/new-assessment' as any)}
            >
              <Text style={globalStyles.btnPrimaryText}>+ New Assessment</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.tableCard}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ minWidth: 980 }}>

                {/* Header */}
                <View style={styles.tableHeader}>
                  <Text style={[styles.th, { width: 200 }]}>Homestay</Text>
                  <Text style={[styles.th, { width: 130 }]}>Assessment No.</Text>
                  <Text style={[styles.th, { width: 150 }]}>Type</Text>
                  <Text style={[styles.th, { width: 90  }]}>Status</Text>
                  <Text style={[styles.th, { width: 110 }]}>Score / Band</Text>
                  <Text style={[styles.th, { width: 100 }]}>Date</Text>
                  <Text style={[styles.th, { width: 60  }]}>Data</Text>
                  <Text style={[styles.th, { width: 200 }]}>Actions</Text>
                </View>

                {/* Rows */}
                {displayed.map((item, idx) => {
                  const statusMeta = STATUS_META[item.status] ?? { bg: Colors.bg, color: Colors.gray };
                  const isDraft    = item.status === 'Draft';
                  const bandColor  = SCORE_BAND_COLOR[item.score_band] ?? Colors.gray;
                  const isLast     = idx === displayed.length - 1;

                  return (
                    <View key={item.id} style={[styles.tableRow, isLast && { borderBottomWidth: 0 }]}>

                      {/* Homestay */}
                      <View style={[styles.td, { width: 200 }]}>
                        <Text style={styles.tdTitle} numberOfLines={1}>{item.homestay_name}</Text>
                        <Text style={styles.tdSub} numberOfLines={1}>
                          {item.village_name ? `${item.village_name} · ` : ''}{item.cluster_name}{item.district ? ` · ${item.district}` : ''}
                        </Text>
                      </View>

                      {/* Assessment No. */}
                      <View style={[styles.td, { width: 130 }]}>
                        <Text style={styles.tdMono}>{item.assessment_number}</Text>
                      </View>

                      {/* Type */}
                      <View style={[styles.td, { width: 150 }]}>
                        <Text style={styles.tdText} numberOfLines={2}>{item.assessment_type}</Text>
                        <Text style={styles.tdSub}>{item.visit_mode}</Text>
                      </View>

                      {/* Status */}
                      <View style={[styles.td, { width: 90 }]}>
                        <View style={[styles.pill, { backgroundColor: statusMeta.bg }]}>
                          <Text style={[styles.pillText, { color: statusMeta.color }]}>{item.status}</Text>
                        </View>
                        {!!item.reassessment_flag && (
                          <View style={[styles.pill, { backgroundColor: Colors.orangeLight, marginTop: 4 }]}>
                            <Text style={[styles.pillText, { color: Colors.orange }]}>↻ Reassess</Text>
                          </View>
                        )}
                      </View>

                      {/* Score / Band */}
                      <View style={[styles.td, { width: 110 }]}>
                        {item.overall_score > 0 ? (
                          <>
                            <Text style={[styles.tdScore, { color: bandColor }]}>{item.overall_score}%</Text>
                            <Text style={[styles.tdSub, { color: bandColor }]} numberOfLines={1}>{item.score_band}</Text>
                          </>
                        ) : isDraft ? (
                          <Text style={styles.tdSub}>In progress</Text>
                        ) : (
                          <Text style={styles.tdSub}>—</Text>
                        )}
                      </View>

                      {/* Date */}
                      <View style={[styles.td, { width: 100 }]}>
                        <Text style={styles.tdText}>{fmtDate(item.submitted_at || item.created_at)}</Text>
                        <Text style={styles.tdSub}>{item.submitted_at ? 'Submitted' : 'Created'}</Text>
                      </View>

                      {/* Data (answers + media) */}
                      <View style={[styles.td, { width: 60 }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                          <Ionicons name="create-outline" size={11} color={Colors.gray} />
                          <Text style={styles.tdSub}>{item.answers_count}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 }}>
                          <Ionicons name="image-outline" size={11} color={Colors.gray} />
                          <Text style={styles.tdSub}>{item.media_count}</Text>
                        </View>
                      </View>

                      {/* Actions */}
                      <View style={[styles.td, { width: 200, gap: 5 }]}>
                        {isDraft ? (
                          /* ── DRAFT: Resume + Delete ── */
                          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <Pressable style={styles.btnResume} onPress={() => handleResume(item)}>
                              <Ionicons name="play" size={12} color={Colors.white} />
                              <Text style={styles.btnResumeText}>Resume</Text>
                            </Pressable>
                            <Pressable style={styles.btnDelete} onPress={() => confirmDelete(item)}>
                              <Ionicons name="trash-outline" size={14} color={Colors.red} />
                            </Pressable>
                          </View>
                        ) : (
                          /* ── SUBMITTED / REVIEWED ── */
                          <View style={{ gap: 5 }}>
                            {/* View Filled Assessment → start-assessment (read-only) */}
                            <Pressable
                              style={styles.btnViewFilled}
                              onPress={() => router.push({
                                pathname: '/assessor/start-assessment' as any,
                                params: {
                                  assessmentId:     String(item.id),
                                  assessmentNumber: item.assessment_number,
                                  formId:           String(item.form_id ?? 0),
                                  homestayId:       String(item.homestay_id),
                                  homestayName:     item.homestay_name,
                                  clusterName:      item.cluster_name,
                                  readOnly:         'true',
                                },
                              })}
                            >
                              <Ionicons name="document-text-outline" size={11} color={Colors.blue} />
                              <Text style={styles.btnViewFilledText}>View Filled Assessment</Text>
                            </Pressable>

                            {/* View Assessment → dedicated read-only view page */}
                            <Pressable
                              style={styles.btnReassess}
                              onPress={() => router.push({
                                pathname: '/assessor/view-assessment' as any,
                                params: {
                                  assessmentId:     String(item.id),
                                  assessmentNumber: item.assessment_number,
                                  homestayName:     item.homestay_name,
                                },
                              })}
                            >
                              <Ionicons name="eye-outline" size={11} color={Colors.dark} />
                              <Text style={styles.btnReassessText}>View Assessment</Text>
                            </Pressable>

                            {/* Reassess — ONLY if admin flagged reassessment */}
                            {!!item.reassessment_flag && (
                              <Pressable
                                style={[styles.btnReassessFlag, isOnline === false && { opacity: 0.4 }]}
                                onPress={() => isOnline !== false && openReassessModal(item)}
                                disabled={isOnline === false}
                              >
                                <Ionicons name="refresh-circle-outline" size={11} color={Colors.orange} />
                                <Text style={styles.btnReassessFlagText}>Start Reassessment</Text>
                              </Pressable>
                            )}
                          </View>
                        )}

                        {/* View Homestay — always visible */}
                        <Pressable style={styles.btnViewHomestay}
                          onPress={() => router.push({ pathname: '/assessor/homestay-profile' as any, params: { id: String(item.homestay_id) } })}>
                          <Ionicons name="home-outline" size={11} color={Colors.teal} />
                          <Text style={styles.btnViewHomestayText}>View Homestay</Text>
                        </Pressable>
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

      {/* ═══════════════════════════════════════════
          DELETE CONFIRM MODAL
      ═══════════════════════════════════════════ */}
      <Modal
        visible={deleteModal.visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setDeleteModal({ visible: false, assessment: null })}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Delete Draft</Text>
              <Pressable onPress={() => setDeleteModal({ visible: false, assessment: null })} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <View style={{ padding: 20 }}>
              <View style={styles.warningBox}>
                <Ionicons name="warning-outline" size={22} color={Colors.red} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.warningTitle}>This cannot be undone</Text>
                  <Text style={styles.warningText}>
                    Draft <Text style={{ fontWeight: '700' }}>{deleteModal.assessment?.assessment_number}</Text> for{' '}
                    <Text style={{ fontWeight: '700' }}>{deleteModal.assessment?.homestay_name}</Text> will be permanently
                    deleted along with {deleteModal.assessment?.answers_count} saved answers and{' '}
                    {deleteModal.assessment?.media_count} media files.
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.modalFooter}>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                onPress={() => setDeleteModal({ visible: false, assessment: null })}
                disabled={deleting}
              >
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, backgroundColor: Colors.red }, deleting && { opacity: 0.6 }]}
                onPress={handleDeleteDraft}
                disabled={deleting}
              >
                {deleting
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <><Ionicons name="trash-outline" size={15} color={Colors.white} /><Text style={[globalStyles.btnPrimaryText, { marginLeft: 6 }]}>Delete Draft</Text></>
                }
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ═══════════════════════════════════════════
          START REASSESSMENT MODAL
      ═══════════════════════════════════════════ */}
      <Modal
        visible={reassessModal.visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setReassessModal(s => ({ ...s, visible: false }))}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Start Reassessment</Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }} numberOfLines={1}>
                  {reassessModal.assessment?.homestay_name}
                </Text>
              </View>
              <Pressable onPress={() => setReassessModal(s => ({ ...s, visible: false }))} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

              {/* Previous score context */}
              {reassessModal.assessment?.overall_score ? (
                <View style={styles.prevScoreBox}>
                  <View>
                    <Text style={styles.prevLabel}>Previous Score</Text>
                    <Text style={[styles.prevScore, { color: SCORE_BAND_COLOR[reassessModal.assessment.score_band] ?? Colors.dark }]}>
                      {reassessModal.assessment.overall_score}%
                    </Text>
                    <Text style={styles.prevBand}>{reassessModal.assessment.score_band}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.prevLabel}>Last Submitted</Text>
                    <Text style={styles.prevDate}>{fmtDate(reassessModal.assessment.submitted_at)}</Text>
                    <Text style={styles.prevBand}>{reassessModal.assessment.assessment_type}</Text>
                  </View>
                </View>
              ) : null}

              {/* Admin reassessment reason — show if flagged */}
              {!!reassessModal.assessment?.reassessment_flag && reassessModal.assessment.reassessment_reason && (
                <View style={{ flexDirection: 'row', gap: 10, backgroundColor: Colors.orangeLight, borderRadius: 10, padding: 14, marginBottom: 20, borderWidth: 1, borderColor: Colors.orange }}>
                  <Ionicons name="refresh-circle-outline" size={18} color={Colors.orange} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: Colors.orange, marginBottom: 4 }}>Admin Reason for Reassessment</Text>
                    <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 19 }}>{reassessModal.assessment.reassessment_reason}</Text>
                  </View>
                </View>
              )}

              {/* Type selection */}
              <Text style={styles.sectionLabel}>Reassessment Type</Text>
              <View style={{ gap: 8, marginBottom: 20 }}>
                {REASSESSMENT_TYPES.map(type => (
                  <Pressable
                    key={type}
                    style={[styles.radioRow, reassessModal.selectedType === type && styles.radioRowActive]}
                    onPress={() => setReassessModal(s => ({ ...s, selectedType: type }))}
                  >
                    <View style={[styles.radioOuter, reassessModal.selectedType === type && styles.radioOuterActive]}>
                      {reassessModal.selectedType === type && <View style={styles.radioInner} />}
                    </View>
                    <Text style={[styles.radioLabel, reassessModal.selectedType === type && { color: Colors.orange, fontWeight: '700' }]}>
                      {type}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {/* Form selection */}
              <Text style={styles.sectionLabel}>Assessment Form</Text>
              {forms.length === 0 ? (
                <View style={styles.noFormsBox}>
                  <Ionicons name="warning-outline" size={18} color={Colors.orange} />
                  <Text style={{ fontSize: 13, color: Colors.orange, flex: 1 }}>No published forms available.</Text>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  {forms.map(form => (
                    <Pressable
                      key={form.id}
                      style={[styles.radioRow, reassessModal.selectedFormId === form.id && styles.radioRowActive]}
                      onPress={() => setReassessModal(s => ({ ...s, selectedFormId: form.id }))}
                    >
                      <View style={[styles.radioOuter, reassessModal.selectedFormId === form.id && styles.radioOuterActive]}>
                        {reassessModal.selectedFormId === form.id && <View style={styles.radioInner} />}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.radioLabel, reassessModal.selectedFormId === form.id && { color: Colors.orange, fontWeight: '700' }]}>
                          {form.title}
                        </Text>
                        {form.target
                          ? <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>{form.target} · {form.version}</Text>
                          : null}
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}

              <View style={{ height: 10 }} />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                onPress={() => setReassessModal(s => ({ ...s, visible: false }))}
                disabled={starting}
              >
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 2 }, (starting || !reassessModal.selectedFormId) && { opacity: 0.6 }]}
                onPress={handleStartReassessment}
                disabled={starting || !reassessModal.selectedFormId}
              >
                {starting
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <><Ionicons name="play-circle-outline" size={15} color={Colors.white} /><Text style={[globalStyles.btnPrimaryText, { marginLeft: 6 }]}>Start Reassessment</Text></>
                }
              </Pressable>
            </View>

          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const styles = StyleSheet.create({
  offlineBanner:     { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orangeLight, borderWidth: 1, borderColor: Colors.orange, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
  offlineBannerText: { fontSize: 12, color: Colors.orange, fontWeight: '600', flex: 1, lineHeight: 18 },
  kpiStrip: { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 16, overflow: 'hidden' },
  kpiItem:  { flex: 1, padding: 14, alignItems: 'center' },
  kpiDiv:   { width: 1, backgroundColor: Colors.border, marginVertical: 10 },
  kpiVal:   { fontSize: 20, fontWeight: '900', color: Colors.dark },
  kpiLab:   { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 3, textAlign: 'center' },

  tabRow:         { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tab:            { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  tabActive:      { backgroundColor: Colors.dark, borderColor: Colors.dark },
  tabText:        { fontSize: 12, fontWeight: '700', color: Colors.gray },
  tabTextActive:  { color: Colors.white },
  tabBadge:       { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  tabBadgeActive: { backgroundColor: 'rgba(255,255,255,0.2)' },
  tabBadgeText:   { fontSize: 10, fontWeight: '800', color: Colors.gray },

  tableCard:   { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 8 },
  tableHeader: { flexDirection: 'row', backgroundColor: Colors.bg, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:          { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4, paddingRight: 8 },
  tableRow:    { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td:          { paddingRight: 8, justifyContent: 'center' },

  tdTitle:  { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 3 },
  tdText:   { fontSize: 12, fontWeight: '500', color: Colors.dark, marginBottom: 3 },
  tdSub:    { fontSize: 11, color: Colors.gray },
  tdMono:   { fontSize: 12, fontWeight: '700', color: Colors.dark, fontVariant: ['tabular-nums'] },
  tdScore:  { fontSize: 15, fontWeight: '900', marginBottom: 2 },

  pill:     { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  pillText: { fontSize: 10, fontWeight: '700' },

  btnResume:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.orange, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6 },
  btnResumeText: { fontSize: 11, fontWeight: '700', color: Colors.white },
  btnDelete:     { padding: 7, borderRadius: 6, borderWidth: 1, borderColor: Colors.redLight, backgroundColor: Colors.redLight },
  btnReassess:   { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6 },
  btnReassessText: { fontSize: 11, fontWeight: '700', color: Colors.dark },
  btnViewFilled:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.blueLight, borderWidth: 1, borderColor: Colors.blue + '40', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 6 },
  btnViewFilledText: { fontSize: 11, fontWeight: '700', color: Colors.blue },
  btnReassessFlag:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.orangeLight, borderWidth: 1, borderColor: Colors.orange, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 6 },
  btnReassessFlagText: { fontSize: 11, fontWeight: '700', color: Colors.orange },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet:   { backgroundColor: Colors.white, width: '100%', maxWidth: 600, borderRadius: 16, maxHeight: 680, overflow: 'hidden' },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:   { fontSize: 17, fontWeight: '800', color: Colors.dark },
  modalFooter:  { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },

  warningBox:   { flexDirection: 'row', gap: 14, backgroundColor: Colors.redLight, padding: 16, borderRadius: 12, alignItems: 'flex-start' },
  warningTitle: { fontSize: 14, fontWeight: '800', color: Colors.red, marginBottom: 6 },
  warningText:  { fontSize: 13, color: Colors.red, lineHeight: 20 },

  prevScoreBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.bg, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: Colors.border, marginBottom: 20 },
  prevLabel:    { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 4 },
  prevScore:    { fontSize: 24, fontWeight: '900' },
  prevBand:     { fontSize: 11, color: Colors.gray, marginTop: 2 },
  prevDate:     { fontSize: 14, fontWeight: '700', color: Colors.dark, marginTop: 2 },
  sectionLabel: { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  radioRow:       { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  radioRowActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  radioLabel:     { fontSize: 14, color: Colors.dark, fontWeight: '500', flex: 1 },
  radioOuter:      { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  radioOuterActive:{ borderColor: Colors.orange },
  radioInner:      { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.orange },
  noFormsBox:      { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: Colors.orangeLight, padding: 14, borderRadius: 10, marginBottom: 16 },
  selectPill:         { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  selectPillActive:   { borderColor: Colors.teal, backgroundColor: Colors.tealLight },
  selectPillText:     { fontSize: 12, color: Colors.gray, fontWeight: '500', maxWidth: 160 },
  selectMenu:         { backgroundColor: Colors.white, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, maxHeight: 240, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 16, elevation: 12, overflow: 'hidden' },
  selectMenuItem:     { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  selectMenuItemText: { fontSize: 13, color: Colors.dark },
  selectMenuItemActive:{ color: Colors.teal, fontWeight: '700' },
  filterBar:          { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' },
  searchWrap:         { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, maxWidth: 320, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  searchInput:        { flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  clearBtn:           { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  clearBtnText:       { fontSize: 12, color: Colors.red, fontWeight: '600' },
  btnViewHomestay:    { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.tealLight, borderWidth: 1, borderColor: Colors.teal + '40', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 6 },
  btnViewHomestayText:{ fontSize: 11, fontWeight: '700', color: Colors.teal },

});