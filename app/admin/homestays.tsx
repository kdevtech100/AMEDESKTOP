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
  addHomestaySupport,
  assignAssessorToHomestay,
  assignHomestayTraining,
  createHomestay,
  fetchAllHomestays,
  fetchAssessors,
  fetchClusters,
  fetchHomestayFilters,
  fetchTrainingBatches,
  fetchVillages,
  updateHomestayStatus,
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

// ── TYPES ──
type ModalType = 'none' | 'export' | 'create' | 'filter' | 'action' |
                 'assign_mentor' | 'update_status' | 'add_support_action' | 'assign_training';

interface Homestay {
  id: number;
  name: string;
  registration_number?: string;
  district?: string;
  owner_name: string;
  cluster_name?: string;
  village_name?: string;
  assessor_name?: string;
  assessor_id?: number;
  latest_score: number;
  score_band: string;
  status: string;
  workflow_stage?: string;
  workflow_desc?: string;
  evidence_count: number;
  evidence_total: number;
  total_assessments: number;
  last_assessment_date?: string;
}

interface FilterState {
  search:        string;
  district:      string;
  cluster_id:    number;
  cluster_name:  string;
  village_id:    number;
  village_name:  string;
  assessor_id:   number;
  assessor_name: string;
  status:        string;
  score_band:    string;
}

const DEFAULT_FILTERS: FilterState = {
  search: '', district: '', cluster_id: 0, cluster_name: '',
  village_id: 0, village_name: '', assessor_id: 0, assessor_name: '',
  status: '', score_band: '',
};

const SCORE_BAND_COLORS: Record<string, { bg: string; text: string }> = {
  'Market Ready':       { bg: Colors.greenLight,  text: Colors.green },
  'Minor Fix':          { bg: Colors.blueLight,   text: Colors.blue },
  'Moderate Support':   { bg: Colors.yellowLight, text: Colors.yellow },
  'Major Intervention': { bg: Colors.orangeLight, text: Colors.orange },
  'Not Ready':          { bg: Colors.redLight,    text: Colors.red },
  'Not Assessed':       { bg: Colors.bg,          text: Colors.gray },
};

export default function AdminHomestays() {
  const router = useRouter();

  // ── Data State ──
  const [homestays, setHomestays]     = useState<Homestay[]>([]);
  const [kpis, setKpis]               = useState<any>(null);
  const [totalCount, setTotalCount]   = useState(0);
  const [loading, setLoading]         = useState(true);
  const [refreshing, setRefreshing]   = useState(false);
  const [saving, setSaving]           = useState(false);

  // ── Filter State ──
  const [filters, setFilters]           = useState<FilterState>(DEFAULT_FILTERS);
  const [pendingFilters, setPendingFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [searchText, setSearchText]     = useState('');
  const [searchDebounce, setSearchDebounce] = useState('');
  const [activeFilterKey, setActiveFilterKey] = useState('');

  // ── Filter Options from API ──
  const [filterOptions, setFilterOptions] = useState<any>({});
  const [villages, setVillages]           = useState<any[]>([]);

  // ── Modal State ──
  const [activeModal, setActiveModal]     = useState<ModalType>('none');
  const [selectedHomestay, setSelectedHomestay] = useState<Homestay | null>(null);

  // ── Action Forms ──
  const [assessorList, setAssessorList]   = useState<any[]>([]);
  const [clusterList, setClusterList]     = useState<any[]>([]);
  const [mentorSearch, setMentorSearch]   = useState('');
  const [trainingBatches, setTrainingBatches] = useState<any[]>([]);
  const [batchSearch, setBatchSearch]     = useState('');

  // Create form
  const [createForm, setCreateForm] = useState({
    name: '', owner_name: '', contact: '', registration_number: '',
    district: '', cluster_id: '', village_id: '',
  });

  // Assign assessor form
  const [assignMentorForm, setAssignMentorForm] = useState({
    assessor_id: 0, assessor_name: '', note: '',
  });

  // Update status form
  const [statusForm, setStatusForm] = useState({
    status: '', risk_level: 'Normal', workflow_stage: '', notes: '',
  });

  // Support action form
  const [supportForm, setSupportForm] = useState({
    action_point: '', action_owner: 'owner', due_date: '',
  });

  // Training form
  const [trainingForm, setTrainingForm] = useState({
    training_batch: '', mode: 'Physical',
    start_date: '', completion_requirement: '',
  });

  // ── Debounce search ──
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounce(searchText), 400);
    return () => clearTimeout(t);
  }, [searchText]);

  // ── Load filter options once ──
  useEffect(() => {
    fetchHomestayFilters()
      .then(res => setFilterOptions(res.data))
      .catch(() => {});
    fetchAssessors()
      .then(res => setAssessorList(res.data))
      .catch(() => {});
    fetchClusters()
      .then(res => setClusterList(res.data))
      .catch(() => {});
    fetchTrainingBatches()
      .then(res => setTrainingBatches(res.data ?? []))
      .catch(() => {});
  }, []);

  // ── Load villages when cluster filter changes ──
  useEffect(() => {
    if (pendingFilters.cluster_id) {
      fetchVillages(pendingFilters.cluster_id)
        .then(res => setVillages(res.data))
        .catch(() => {});
    } else {
      setVillages([]);
    }
  }, [pendingFilters.cluster_id]);

  // ── Reload when filters/search change ──
  useEffect(() => {
    loadHomestays();
  }, [filters, searchDebounce]);

  const loadHomestays = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetchAllHomestays({
        search:      searchDebounce    || undefined,
        district:    filters.district  || undefined,
        cluster_id:  filters.cluster_id || undefined,
        village_id:  filters.village_id || undefined,
        assessor_id: filters.assessor_id || undefined,
        status:      filters.status    || undefined,
        score_band:  filters.score_band || undefined,
      });
      setHomestays(res.data);
      setTotalCount(res.meta.total);
      setKpis(res.kpis);
    } catch {
      Alert.alert('Error', 'Failed to load homestays.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filters, searchDebounce]);

  const applyFilters = () => {
    setFilters(pendingFilters);
    setActiveModal('none');
  };

  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setPendingFilters(DEFAULT_FILTERS);
    setSearchText('');
  };

  const hasActiveFilters = Object.entries(filters).some(([k, v]) =>
    k !== 'search' && v !== '' && v !== 0
  ) || searchDebounce !== '';

  const openAction = (hs: Homestay) => {
    setSelectedHomestay(hs);
    setStatusForm({
      status:         hs.status,
      risk_level:     'Normal',
      workflow_stage: hs.workflow_stage ?? '',
      notes:          '',
    });
    setActiveModal('action');
  };

  // ── SAVE HANDLERS ──

  const handleCreate = async () => {
    if (!createForm.name.trim() || !createForm.owner_name.trim()) {
      Alert.alert('Required', 'Homestay name and owner name are required.');
      return;
    }
    setSaving(true);
    try {
      const clusterId = createForm.cluster_id ? parseInt(createForm.cluster_id) : undefined;
      await createHomestay(clusterId ?? 0, {
        name:                createForm.name.trim(),
        owner_name:          createForm.owner_name.trim(),
        contact:             createForm.contact.trim()             || undefined,
        registration_number: createForm.registration_number.trim() || undefined,
        village_id:          createForm.village_id ? parseInt(createForm.village_id) : undefined,
      });
      setActiveModal('none');
      setCreateForm({ name:'', owner_name:'', contact:'', registration_number:'', district:'', cluster_id:'', village_id:'' });
      await loadHomestays();
      Alert.alert('✅ Created', 'Homestay added successfully.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to create homestay.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignMentor = async () => {
    if (!selectedHomestay || !assignMentorForm.assessor_id) {
      Alert.alert('Required', 'Please select a mentor.');
      return;
    }
    setSaving(true);
    try {
      await assignAssessorToHomestay(selectedHomestay.id, assignMentorForm.assessor_id);
      setActiveModal('none');
      setMentorSearch('');
      await loadHomestays();
      Alert.alert('✅ Assigned', `Mentor assigned to ${selectedHomestay.name}.`);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to assign mentor.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (!selectedHomestay || !statusForm.status) {
      Alert.alert('Required', 'Please select a status.');
      return;
    }
    setSaving(true);
    try {
      await updateHomestayStatus(selectedHomestay.id, {
        status:         statusForm.status,
        risk_level:     statusForm.risk_level,
        workflow_stage: statusForm.workflow_stage || undefined,
        notes:          statusForm.notes          || undefined,
      });
      setActiveModal('none');
      await loadHomestays();
      Alert.alert('✅ Updated', 'Status updated successfully.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to update status.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSupport = async () => {
    if (!selectedHomestay || !supportForm.action_point.trim()) {
      Alert.alert('Required', 'Action point is required.');
      return;
    }
    setSaving(true);
    try {
      await addHomestaySupport(selectedHomestay.id, {
        action_point: supportForm.action_point.trim(),
        action_owner: supportForm.action_owner,
        due_date:     supportForm.due_date || undefined,
      });
      setActiveModal('none');
      setSupportForm({ action_point:'', action_owner:'owner', due_date:'' });
      Alert.alert('✅ Added', 'Support action added.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to add action.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignTraining = async () => {
    if (!selectedHomestay || !trainingForm.training_batch.trim()) {
      Alert.alert('Required', 'Please select a training batch.');
      return;
    }
    setSaving(true);
    try {
      await assignHomestayTraining(selectedHomestay.id, {
        training_batch:         trainingForm.training_batch.trim(),
        mode:                   trainingForm.mode,
        start_date:             trainingForm.start_date    || undefined,
        completion_requirement: trainingForm.completion_requirement || undefined,
      });
      setActiveModal('none');
      setBatchSearch('');
      setTrainingForm({ training_batch:'', mode:'Physical', start_date:'', completion_requirement:'' });
      await loadHomestays();
      Alert.alert('✅ Assigned', 'Training assigned successfully.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to assign training.');
    } finally {
      setSaving(false);
    }
  };

  const getScoreBadge = (band: string) => {
    const c = SCORE_BAND_COLORS[band] ?? { bg: Colors.bg, text: Colors.gray };
    return { bg: c.bg, text: c.text };
  };

  const getModalTitle = () => {
    switch (activeModal) {
      case 'export':             return 'Export Report';
      case 'create':             return 'Create Homestay';
      case 'action':             return selectedHomestay?.name ?? 'Actions';
      case 'assign_mentor':    return 'Assign Mentor';
      case 'assign_training':    return 'Assign Training';
      case 'update_status':      return 'Update Status';
      case 'add_support_action': return 'Add Mentor Action';
      case 'filter':             return activeFilterKey ? `Filter: ${activeFilterKey}` : 'Filters';
      default:                   return '';
    }
  };

  const getSaveLabel = () => {
    switch (activeModal) {
      case 'export':             return 'Generate';
      case 'create':             return 'Create';
      case 'assign_mentor':    return 'Assign';
      case 'assign_training':    return 'Assign Training';
      case 'update_status':      return 'Save Status';
      case 'add_support_action': return 'Add Action';
      default:                   return 'Confirm';
    }
  };

  const handleSave = () => {
    switch (activeModal) {
      case 'create':             return handleCreate();
      case 'assign_mentor':    return handleAssignMentor();
      case 'update_status':      return handleUpdateStatus();
      case 'add_support_action': return handleAddSupport();
      case 'assign_training':    return handleAssignTraining();
      default:                   setActiveModal('none');
    }
  };

  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadHomestays(true)} />
        }
      >

        {/* ── ACTION BUTTONS ── */}
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <Pressable
            style={[globalStyles.btn, globalStyles.btnOutline]}
            onPress={() => setActiveModal('create')}
          >
            <Ionicons name="add" size={18} color={Colors.dark} />
            <Text style={globalStyles.btnOutlineText}>Create</Text>
          </Pressable>
          <Pressable
            style={[globalStyles.btn, globalStyles.btnPrimary]}
            onPress={() => setActiveModal('export')}
          >
            <Ionicons name="download-outline" size={18} color={Colors.white} />
            <Text style={globalStyles.btnPrimaryText}>Export</Text>
          </Pressable>
        </View>

        {/* ── SEARCH BAR ── */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={Colors.gray} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, owner, registration..."
            placeholderTextColor={Colors.grayLight}
            value={searchText}
            onChangeText={setSearchText}
          />
          {searchText.length > 0 && (
            <Pressable onPress={() => setSearchText('')}>
              <Ionicons name="close-circle" size={18} color={Colors.gray} />
            </Pressable>
          )}
        </View>

        {/* ── FILTER CHIPS ── */}
        <View style={{ marginBottom: 16 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Pressable
              style={[styles.filterChipActive, hasActiveFilters && { backgroundColor: Colors.orange }]}
              onPress={clearFilters}
            >
              <Ionicons name="options" size={15} color={Colors.white} />
              <Text style={{ color: Colors.white, fontSize: 12, fontWeight: '600' }}>
                {hasActiveFilters ? 'Clear' : 'Filters'}
              </Text>
            </Pressable>

            {[
              { key: 'district',   label: filters.district      || 'District' },
              { key: 'cluster',    label: filters.cluster_name  || 'Cluster' },
              { key: 'village',    label: filters.village_name  || 'Village' },
              { key: 'assessor',   label: filters.assessor_name || 'Assessor' },
              { key: 'score_band', label: filters.score_band    || 'Score Band' },
              { key: 'status',     label: filters.status        || 'Status' },
            ].map(f => (
              <Pressable
                key={f.key}
                style={[
                  styles.filterChip,
                  (filters as any)[f.key] && { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
                ]}
                onPress={() => {
                  setPendingFilters(filters);
                  setActiveFilterKey(f.key);
                  setActiveModal('filter');
                }}
              >
                <Text style={[
                  styles.filterChipText,
                  (filters as any)[f.key] && { color: Colors.orange },
                ]}>
                  {f.label}
                </Text>
                <Ionicons name="chevron-down" size={13} color={(filters as any)[f.key] ? Colors.orange : Colors.gray} />
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* ── KPI STRIP ── */}
        {kpis && (
          <View style={styles.kpiStrip}>
            <View style={styles.kpiItem}>
              <Text style={styles.kpiVal}>{kpis.total ?? 0}</Text>
              <Text style={styles.kpiLab}>Total</Text>
            </View>
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: Colors.green }]}>{kpis.hhsf ?? 0}</Text>
              <Text style={styles.kpiLab}>Recommend for HHSF</Text>
            </View>
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: Colors.green }]}>{kpis.market_ready ?? 0}</Text>
              <Text style={styles.kpiLab}>Market Ready</Text>
            </View>
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: Colors.orange }]}>{kpis.pending ?? 0}</Text>
              <Text style={styles.kpiLab}>Pending</Text>
            </View>
            <View style={styles.kpiItem}>
              <Text style={[styles.kpiVal, { color: Colors.blue }]}>{kpis.avg_score ?? 0}%</Text>
              <Text style={styles.kpiLab}>Avg Score</Text>
            </View>
          </View>
        )}

        {/* ── COUNT ── */}
        <View style={{ marginBottom: 12 }}>
          <Text style={{ fontWeight: '700', color: Colors.dark, fontSize: 14 }}>
            {loading ? 'Loading...' : `${homestays.length} of ${totalCount} homestays`}
          </Text>
          <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>
            Click Manage to take action on any homestay.
          </Text>
        </View>

        {/* ── DATA TABLE ── */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />
        ) : homestays.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="home-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>No homestays found</Text>
            <Text style={globalStyles.emptyDesc}>Try clearing your filters or creating a new one.</Text>
          </View>
        ) : (
          <View style={globalStyles.card}>
            <View>

                {/* Header */}
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableHeaderCell, { flex: 3 }]}>Homestay</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Geography</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Score / Band</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Status</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Workflow</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Assessor</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Assessments</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Actions</Text>
                </View>

                {/* Rows */}
                {homestays.map((hs, i) => {
                  const scoreBadge = getScoreBadge(hs.score_band);
                  return (
                    <View
                      key={hs.id}
                      style={[styles.tableRow, i === homestays.length - 1 && { borderBottomWidth: 0 }]}
                    >
                      {/* Homestay */}
                      <View style={[styles.tableCell, { flex: 3 }]}>
                        <Text style={styles.cellTitle} numberOfLines={1}>{hs.name}</Text>
                        <Text style={styles.cellSub}>{hs.registration_number ?? '—'} · {hs.owner_name}</Text>
                      </View>

                      {/* Geography */}
                      <View style={[styles.tableCell, { flex: 2 }]}>
                        <Text style={styles.cellText}>{hs.district ?? '—'}</Text>
                        <Text style={styles.cellSub}>
                          {hs.cluster_name ?? '—'}{hs.village_name ? ` · ${hs.village_name}` : ''}
                        </Text>
                      </View>

                      {/* Score */}
                      <View style={[styles.tableCell, { flex: 2 }]}>
                        <View style={[styles.badge, { backgroundColor: scoreBadge.bg }]}>
                          <Text style={[styles.badgeText, { color: scoreBadge.text }]}>
                            {hs.latest_score > 0 ? `${hs.latest_score}%` : 'N/A'}
                          </Text>
                        </View>
                        <Text style={styles.cellSub}>{hs.score_band}</Text>
                      </View>

                      {/* Status */}
                      <View style={[styles.tableCell, { flex: 2 }]}>
                        <View style={[styles.badge, {
                          backgroundColor: hs.status === 'Market Ready' ? Colors.greenLight
                            : hs.status === 'Pending' ? Colors.orangeLight
                            : Colors.redLight
                        }]}>
                          <Text style={[styles.badgeText, {
                            color: hs.status === 'Market Ready' ? Colors.green
                              : hs.status === 'Pending' ? Colors.orange
                              : Colors.red
                          }]}>
                            {hs.status}
                          </Text>
                        </View>
                      </View>

                      {/* Workflow */}
                      <View style={[styles.tableCell, { flex: 2 }]}>
                        <Text style={styles.cellText}>{hs.workflow_stage ?? '—'}</Text>
                        <Text style={styles.cellSub}>{hs.workflow_desc ?? ''}</Text>
                      </View>

                      {/* Assessor */}
                      <View style={[styles.tableCell, { flex: 2 }]}>
                        <Text style={styles.cellText}>{hs.assessor_name ?? 'Unassigned'}</Text>
                      </View>

                      {/* Assessments */}
                      <View style={[styles.tableCell, { flex: 2 }]}>
                        <Text style={styles.cellText}>{hs.total_assessments} assessment(s)</Text>
                        <Text style={styles.cellSub}>
                          {hs.evidence_count}/{hs.evidence_total} evidence
                        </Text>
                      </View>

                      {/* Actions */}
                      <View style={[styles.tableCell, { flex: 1 }]}>
                        <Pressable style={styles.actionBtn} onPress={() => openAction(hs)}>
                          <Text style={styles.actionBtnText}>Manage</Text>
                          <Ionicons name="chevron-forward" size={13} color={Colors.dark} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ════════════════════════════════════
          MODAL ENGINE
      ════════════════════════════════════ */}
      <Modal
        visible={activeModal !== 'none'}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>

            {/* Header */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{getModalTitle()}</Text>
              <Pressable onPress={() => setActiveModal('none')} style={{ padding: 4 }}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

              {/* ── ACTION MENU ── */}
              {activeModal === 'action' && (
                <View style={{ gap: 10 }}>
                  <ActionButton
                    icon="eye-outline"
                    label="View Full Profile"
                    onPress={() => {
                      setActiveModal('none');
                      setTimeout(() => router.push({
                        pathname: '/admin/profile' as any,
                        params: { id: String(selectedHomestay?.id) },
                      }), 150);
                    }}
                  />
                  <ActionButton icon="person-outline"          label="Assign Mentor"    onPress={() => setActiveModal('assign_mentor')} />
                  <ActionButton icon="school-outline"          label="Assign Training"    onPress={() => setActiveModal('assign_training')} />
                  <ActionButton icon="checkmark-circle-outline" label="Update Status"     onPress={() => setActiveModal('update_status')} />
                  <ActionButton icon="add-circle-outline"      label="Add Support Action" onPress={() => setActiveModal('add_support_action')} />
                </View>
              )}

              {/* ── FILTER MODAL ── */}
              {activeModal === 'filter' && (
                <View>
                  {/* District */}
                  {activeFilterKey === 'district' && (
                    <View>
                      <FilterOption label="All Districts" active={!pendingFilters.district}
                        onPress={() => setPendingFilters({ ...pendingFilters, district: '' })} />
                      {(filterOptions.districts ?? []).map((d: string) => (
                        <FilterOption key={d} label={d} active={pendingFilters.district === d}
                          onPress={() => setPendingFilters({ ...pendingFilters, district: d })} />
                      ))}
                    </View>
                  )}

                  {/* Cluster */}
                  {activeFilterKey === 'cluster' && (
                    <View>
                      <FilterOption label="All Clusters" active={!pendingFilters.cluster_id}
                        onPress={() => setPendingFilters({ ...pendingFilters, cluster_id: 0, cluster_name: '', village_id: 0, village_name: '' })} />
                      {(filterOptions.clusters ?? []).map((c: any) => (
                        <FilterOption key={c.id} label={c.name} active={pendingFilters.cluster_id === c.id}
                          onPress={() => setPendingFilters({ ...pendingFilters, cluster_id: c.id, cluster_name: c.name })} />
                      ))}
                    </View>
                  )}

                  {/* Village */}
                  {activeFilterKey === 'village' && (
                    <View>
                      <FilterOption label="All Villages" active={!pendingFilters.village_id}
                        onPress={() => setPendingFilters({ ...pendingFilters, village_id: 0, village_name: '' })} />
                      {villages.map((v: any) => (
                        <FilterOption key={v.id} label={v.name} active={pendingFilters.village_id === v.id}
                          onPress={() => setPendingFilters({ ...pendingFilters, village_id: v.id, village_name: v.name })} />
                      ))}
                      {villages.length === 0 && (
                        <Text style={{ color: Colors.gray, textAlign: 'center', padding: 20 }}>
                          Select a cluster first to see villages.
                        </Text>
                      )}
                    </View>
                  )}

                  {/* Assessor */}
                  {activeFilterKey === 'assessor' && (
                    <View>
                      <FilterOption label="All Assessors" active={!pendingFilters.assessor_id}
                        onPress={() => setPendingFilters({ ...pendingFilters, assessor_id: 0, assessor_name: '' })} />
                      {assessorList.map((a: any) => (
                        <FilterOption key={a.id} label={a.name} active={pendingFilters.assessor_id === a.id}
                          onPress={() => setPendingFilters({ ...pendingFilters, assessor_id: a.id, assessor_name: a.name })} />
                      ))}
                    </View>
                  )}

                  {/* Score Band — range selector */}
                  {activeFilterKey === 'score_band' && (
                    <View>
                      <FilterOption label="All Score Bands" active={!pendingFilters.score_band}
                        onPress={() => setPendingFilters({ ...pendingFilters, score_band: '' })} />
                      {(['<40', '40-50', '51-60', '61-80', '80-90', '90+'] as string[]).map((r) => (
                        <FilterOption key={r} label={r} active={pendingFilters.score_band === r}
                          onPress={() => setPendingFilters({ ...pendingFilters, score_band: r })} />
                      ))}
                    </View>
                  )}

                  {/* Status */}
                  {activeFilterKey === 'status' && (
                    <View>
                      <FilterOption label="All Statuses" active={!pendingFilters.status}
                        onPress={() => setPendingFilters({ ...pendingFilters, status: '' })} />
                      {([
                        'Recommended For HHSF',
                        'Market Ready',
                        'Training Assigned',
                        'Non operational',
                        'Pending Assessment',
                        'Not Ready',
                      ] as string[]).map((s) => (
                        <FilterOption key={s} label={s} active={pendingFilters.status === s}
                          onPress={() => setPendingFilters({ ...pendingFilters, status: s })} />
                      ))}
                    </View>
                  )}


                </View>
              )}

              {/* ── ASSIGN ASSESSOR ── */}
              {activeModal === 'assign_mentor' && (() => {
                const filtered = assessorList.filter(a =>
                  a.name.toLowerCase().includes(mentorSearch.toLowerCase())
                );
                return (
                  <View>
                    <Text style={styles.formLabel}>Select Mentor</Text>
                    {/* Search box */}
                    <View style={[styles.searchBar, { marginBottom: 12 }]}>
                      <Ionicons name="search" size={16} color={Colors.gray} />
                      <TextInput
                        style={[styles.searchInput, { fontSize: 13 }]}
                        placeholder="Search by name..."
                        placeholderTextColor={Colors.grayLight}
                        value={mentorSearch}
                        onChangeText={setMentorSearch}
                      />
                      {mentorSearch.length > 0 && (
                        <Pressable onPress={() => setMentorSearch('')}>
                          <Ionicons name="close-circle" size={16} color={Colors.gray} />
                        </Pressable>
                      )}
                    </View>
                    <ScrollView style={{ maxHeight: 220, marginBottom: 16 }}>
                      {filtered.length === 0
                        ? <Text style={{ color: Colors.gray, textAlign: 'center', padding: 16 }}>No mentors found.</Text>
                        : filtered.map((a: any) => (
                          <FilterOption
                            key={a.id}
                            label={`${a.name}${a.cluster_name ? ` · ${a.cluster_name}` : ''}`}
                            active={assignMentorForm.assessor_id === a.id}
                            onPress={() => setAssignMentorForm({ ...assignMentorForm, assessor_id: a.id, assessor_name: a.name })}
                          />
                        ))
                      }
                    </ScrollView>
                    <View style={globalStyles.formGroup}>
                      <Text style={globalStyles.label}>Assignment Note (optional)</Text>
                      <TextInput
                        style={[globalStyles.input, { height: 80, textAlignVertical: 'top' }]}
                        multiline
                        value={assignMentorForm.note}
                        onChangeText={v => setAssignMentorForm({ ...assignMentorForm, note: v })}
                        placeholder="Add context for the mentor..."
                        placeholderTextColor={Colors.grayLight}
                      />
                    </View>
                  </View>
                );
              })()}

              {/* ── UPDATE STATUS ── */}
              {activeModal === 'update_status' && (
                <View>
                  <Text style={styles.formLabel}>Operational Status</Text>
                  <View style={{ gap: 8, marginBottom: 16 }}>
                    {([
                      'Recommended For HHSF',
                      'Market Ready',
                      'Training Assigned',
                      'Non operational',
                      'Pending Assessment',
                      'Not Ready',
                    ] as string[]).map(s => (
                      <FilterOption key={s} label={s} active={statusForm.status === s}
                        onPress={() => setStatusForm({ ...statusForm, status: s })} />
                    ))}
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Decision Note</Text>
                    <TextInput
                      style={[globalStyles.input, { height: 100, textAlignVertical: 'top' }]}
                      multiline
                      value={statusForm.notes}
                      onChangeText={v => setStatusForm({ ...statusForm, notes: v })}
                      placeholder="Add classification reason..."
                      placeholderTextColor={Colors.grayLight}
                    />
                  </View>
                </View>
              )}

              {/* ── ADD SUPPORT ACTION ── */}
              {activeModal === 'add_support_action' && (
                <View>
                  <Text style={styles.formLabel}>Action Owner</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                    {['owner', 'mentor', 'assessor', 'admin'].map(o => (
                      <Pressable
                        key={o}
                        style={[styles.ownerChip, supportForm.action_owner === o && styles.ownerChipActive]}
                        onPress={() => setSupportForm({ ...supportForm, action_owner: o })}
                      >
                        <Text style={[styles.ownerChipText, supportForm.action_owner === o && { color: Colors.orange }]}>
                          {o.charAt(0).toUpperCase() + o.slice(1)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Due Date</Text>
                    <TextInput
                      style={globalStyles.input}
                      value={supportForm.due_date}
                      onChangeText={v => setSupportForm({ ...supportForm, due_date: v })}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={Colors.grayLight}
                    />
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Action Point</Text>
                    <TextInput
                      style={[globalStyles.input, { height: 100, textAlignVertical: 'top' }]}
                      multiline
                      value={supportForm.action_point}
                      onChangeText={v => setSupportForm({ ...supportForm, action_point: v })}
                      placeholder="Describe the action required..."
                      placeholderTextColor={Colors.grayLight}
                    />
                  </View>
                </View>
              )}

              {/* ── ASSIGN TRAINING ── */}
              {activeModal === 'assign_training' && (() => {
                const filteredBatches = trainingBatches.filter((b: any) =>
                  b.title.toLowerCase().includes(batchSearch.toLowerCase()) ||
                  b.batch_code.toLowerCase().includes(batchSearch.toLowerCase())
                );
                return (
                  <View>
                    <Text style={styles.formLabel}>Select Training Batch</Text>
                    <View style={[styles.searchBar, { marginBottom: 12 }]}>
                      <Ionicons name="search" size={16} color={Colors.gray} />
                      <TextInput
                        style={[styles.searchInput, { fontSize: 13 }]}
                        placeholder="Search by title or batch code..."
                        placeholderTextColor={Colors.grayLight}
                        value={batchSearch}
                        onChangeText={setBatchSearch}
                      />
                      {batchSearch.length > 0 && (
                        <Pressable onPress={() => setBatchSearch('')}>
                          <Ionicons name="close-circle" size={16} color={Colors.gray} />
                        </Pressable>
                      )}
                    </View>
                    <ScrollView style={{ maxHeight: 180, marginBottom: 12 }}>
                      {trainingBatches.length === 0
                        ? <Text style={{ color: Colors.gray, textAlign: 'center', padding: 16 }}>No training batches found. Create one first.</Text>
                        : filteredBatches.length === 0
                          ? <Text style={{ color: Colors.gray, textAlign: 'center', padding: 16 }}>No matches.</Text>
                          : filteredBatches.map((b: any) => (
                            <Pressable
                              key={b.id}
                              onPress={() => {
                                setTrainingForm({
                                  training_batch:         b.title,
                                  mode:                   b.mode ?? 'Physical',
                                  start_date:             b.start_date ?? '',
                                  completion_requirement: b.completion_requirement ?? '',
                                });
                                setBatchSearch(b.title);
                              }}
                              style={{
                                paddingVertical: 12, paddingHorizontal: 8,
                                borderBottomWidth: 1, borderBottomColor: Colors.border,
                                borderRadius: 6,
                                backgroundColor: trainingForm.training_batch === b.title ? Colors.orangeLight : 'transparent',
                              }}
                            >
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>{b.title}</Text>
                                  <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>
                                    {b.batch_code} · {b.mode} · {b.status}
                                  </Text>
                                </View>
                                {trainingForm.training_batch === b.title && (
                                  <Ionicons name="checkmark-circle" size={18} color={Colors.orange} />
                                )}
                              </View>
                            </Pressable>
                          ))
                      }
                    </ScrollView>
                    {trainingForm.training_batch !== '' && (
                      <View style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 14, gap: 8 }}>
                        <Text style={styles.formLabel}>Batch Details</Text>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: Colors.gray }}>Mode</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.dark }}>{trainingForm.mode || '—'}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: Colors.gray }}>Start Date</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.dark }}>{trainingForm.start_date || '—'}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 12, color: Colors.gray }}>Completion Requirement</Text>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.dark, flex: 1, textAlign: 'right' }}>{trainingForm.completion_requirement || '—'}</Text>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })()}


              {/* ── EXPORT ── */}
              {activeModal === 'export' && (
                <View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Report Type</Text>
                    <View style={[globalStyles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                      <Text style={{ color: Colors.dark }}>Detailed Homestay Report</Text>
                      <Ionicons name="chevron-down" size={16} color={Colors.gray} />
                    </View>
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Format</Text>
                    <View style={[globalStyles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                      <Text style={{ color: Colors.dark }}>Excel (.xlsx)</Text>
                      <Ionicons name="chevron-down" size={16} color={Colors.gray} />
                    </View>
                  </View>
                </View>
              )}

              {/* ── CREATE ── */}
              {activeModal === 'create' && (
                <View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Homestay Name *</Text>
                    <TextInput style={globalStyles.input} value={createForm.name}
                      onChangeText={v => setCreateForm({ ...createForm, name: v })}
                      placeholder="e.g. Himalayan Retreat" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Owner Name *</Text>
                    <TextInput style={globalStyles.input} value={createForm.owner_name}
                      onChangeText={v => setCreateForm({ ...createForm, owner_name: v })}
                      placeholder="e.g. Tsering Namgyal" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Registration Number</Text>
                    <TextInput style={globalStyles.input} value={createForm.registration_number}
                      onChangeText={v => setCreateForm({ ...createForm, registration_number: v })}
                      placeholder="e.g. TRM/PGH-92-2017" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Contact</Text>
                    <TextInput style={globalStyles.input} value={createForm.contact}
                      onChangeText={v => setCreateForm({ ...createForm, contact: v })}
                      keyboardType="phone-pad" placeholder="+91 XXXXX XXXXX" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>District</Text>
                    <TextInput style={globalStyles.input} value={createForm.district}
                      onChangeText={v => setCreateForm({ ...createForm, district: v })}
                      placeholder="e.g. Leh" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <Text style={styles.formLabel}>Cluster</Text>
                  <ScrollView style={{ maxHeight: 150, marginBottom: 16 }}>
                    <FilterOption label="No cluster" active={!createForm.cluster_id}
                      onPress={() => setCreateForm({ ...createForm, cluster_id: '' })} />
                    {clusterList.map((c: any) => (
                      <FilterOption key={c.id} label={c.name} active={createForm.cluster_id === String(c.id)}
                        onPress={() => setCreateForm({ ...createForm, cluster_id: String(c.id) })} />
                    ))}
                  </ScrollView>
                </View>
              )}

            </ScrollView>

            {/* Footer */}
            {activeModal !== 'action' && (
              <View style={styles.modalFooter}>
                <Pressable
                  style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                  onPress={() => setActiveModal('none')}
                  disabled={saving}
                >
                  <Text style={globalStyles.btnOutlineText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.6 }]}
                  onPress={activeModal === 'filter' ? applyFilters : handleSave}
                  disabled={saving}
                >
                  {saving
                    ? <ActivityIndicator color="#fff" size="small" />
                    : <Text style={globalStyles.btnPrimaryText}>
                        {activeModal === 'filter' ? 'Apply Filter' : getSaveLabel()}
                      </Text>
                  }
                </Pressable>
              </View>
            )}

          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ── HELPER COMPONENTS ──
const ActionButton = ({ icon, label, onPress }: any) => (
  <Pressable
    onPress={onPress}
    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, backgroundColor: Colors.bg }}
  >
    <Ionicons name={icon} size={18} color={Colors.dark} />
    <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.dark, flex: 1 }}>{label}</Text>
    <Ionicons name="chevron-forward" size={14} color={Colors.grayLight} />
  </Pressable>
);

const FilterOption = ({ label, active, onPress }: any) => (
  <Pressable
    onPress={onPress}
    style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.bg }}
  >
    <Text style={{ fontSize: 15, color: active ? Colors.orange : Colors.dark, fontWeight: active ? '700' : '500' }}>
      {label}
    </Text>
    {active && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
  </Pressable>
);

// ── STYLES ──
const styles = StyleSheet.create({
  searchBar:        { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 12, height: 48, borderWidth: 1, borderColor: Colors.border, gap: 8, marginBottom: 12 },
  searchInput:      { flex: 1, fontSize: 14, color: Colors.dark },
  filterChip:       { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 99 },
  filterChipText:   { fontSize: 12, fontWeight: '600', color: Colors.dark },
  filterChipActive: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: Colors.dark, borderRadius: 99 },
  kpiStrip:         { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 14, overflow: 'hidden' },
  kpiItem:          { flex: 1, padding: 14, alignItems: 'center', borderRightWidth: 1, borderRightColor: Colors.border },
  kpiVal:           { fontSize: 20, fontWeight: '800', color: Colors.dark },
  kpiLab:           { fontSize: 8, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2, textAlign: 'center' },
  tableHeaderRow:   { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 12, backgroundColor: Colors.bg, paddingHorizontal: 14 },
  tableHeaderCell:  { fontSize: 11, fontWeight: '700', color: Colors.gray, paddingRight: 10 },
  tableRow:         { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 14, paddingHorizontal: 14, alignItems: 'center' },
  tableCell:        { paddingRight: 10, justifyContent: 'center' },
  cellTitle:        { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 3 },
  cellText:         { fontSize: 12, fontWeight: '500', color: Colors.dark, marginBottom: 3 },
  cellSub:          { fontSize: 11, color: Colors.gray },
  badge:            { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginBottom: 3 },
  badgeText:        { fontSize: 11, fontWeight: '700' },
  actionBtn:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 6 },
  actionBtnText:    { fontSize: 11, fontWeight: '700', color: Colors.dark },
  modalOverlay:     { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard:        { backgroundColor: Colors.white,
    width: '100%', maxWidth: 560, borderRadius: 16, overflow: 'hidden', maxHeight: 680 },
  modalHeader:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle:       { fontSize: 16, fontWeight: '700', color: Colors.dark, flex: 1 },
  modalFooter:      { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border },
  formLabel:        { fontSize: 12, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  ownerChip:        { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg, alignItems: 'center' },
  ownerChipActive:  { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  ownerChipText:    { fontSize: 12, fontWeight: '700', color: Colors.gray },
});