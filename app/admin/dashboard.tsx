import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { BASE_URL } from '../../src/api/client';
import {
  createHomestay,
  createKnowledgeResource,
  fetchAdminDashboard,
  fetchClusters,
  fetchHomestayFilters,
  fetchVillages,
} from '../../src/api/services';
import { getToken } from '../../src/storage/secureStore';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────
type ModalType = 'none' | 'export' | 'knowledge' | 'homestay' | 'filter';

interface DashboardKpis {
  total_homestays: number;
  operational: number;
  non_operational: number;
  training_tracked: number;
  support_active: number;
  sync_risk: number;
}
interface ClusterRow {
  id: number; name: string; region: string | null;
  villages: number; homestays: number; assessor_name: string | null;
}
interface GeoHealth {
  gps_started: number; pending_geo_proof: number;
  partial_sync: number; photo_backlog: number; commercial_mapped: number;
}
interface QueueItem {
  id: number; homestay_name: string | null;
  subject: string; status: string; priority: string; age_hours: number;
}
interface DashboardData {
  kpis: DashboardKpis;
  clusters: ClusterRow[];
  geo_health: GeoHealth;
  priority_queue: QueueItem[];
}
interface FilterOptions {
  districts: string[];
  clusters: { id: number; name: string }[];
  assessors: { id: number; name: string }[];
  score_bands: string[];
  statuses: string[];
  sync_statuses: string[];
  workflow_stages: string[];
}
interface ActiveFilter {
  label: string;
  key: string;
  value: string;
  id?: number;
}

// ─────────────────────────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const router = useRouter();

  // ── Dashboard data ──
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Modal state ──
  const [activeModal, setActiveModal] = useState<ModalType>('none');
  const [activeFilterKey, setActiveFilterKey] = useState('');
  const [activeFilterLabel, setActiveFilterLabel] = useState('');

  // ── Applied filters (shown as chips) ──
  const [appliedFilters, setAppliedFilters] = useState<ActiveFilter[]>([]);

  // ── Filter options (from API) ──
  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null);
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(false);

  // ── Export state ──
  const REPORT_TYPES = [
    { key: 'programme',   label: 'Programme Overview',    icon: 'globe-outline',          desc: 'Full programme KPIs per homestay — assessments, training, support, tickets' },
    { key: 'homestays',   label: 'Homestays',             icon: 'home-outline',            desc: 'Homestay master list with customisable columns' },
    { key: 'assessments', label: 'Assessments',           icon: 'clipboard-outline',       desc: 'All assessments with scores, bands, recommendations' },
    { key: 'training',    label: 'Training',              icon: 'school-outline',          desc: 'Training batches and participant attendance/outcomes' },
    { key: 'support',     label: '6-Month Support',       icon: 'shield-checkmark-outline',desc: 'Support visits, calls, and action points' },
    { key: 'tickets',     label: 'Support Tickets',       icon: 'chatbubbles-outline',     desc: 'All support requests with resolution times' },
    { key: 'assessors',   label: 'Assessors',             icon: 'people-outline',          desc: 'Assessor activity — assignments, assessments, scores' },
    { key: 'clusters',    label: 'Clusters',              icon: 'layers-outline',          desc: 'Cluster-level summary — homestays, assessors, avg scores' },
  ] as const;

  const HOMESTAY_FIELDS = [
    { key: 'id',                  label: 'ID' },
    { key: 'name',                label: 'Homestay Name' },
    { key: 'registration_number', label: 'Registration No.' },
    { key: 'district',            label: 'District' },
    { key: 'cluster_name',        label: 'Cluster' },
    { key: 'village_name',        label: 'Village' },
    { key: 'owner_name',          label: 'Owner Name' },
    { key: 'contact',             label: 'Contact' },
    { key: 'room_count',          label: 'Rooms' },
    { key: 'status',              label: 'Status' },
    { key: 'operational_stage',   label: 'Operational Stage' },
    { key: 'workflow_stage',      label: 'Workflow Stage' },
    { key: 'risk_level',          label: 'Risk Level' },
    { key: 'latest_score',        label: 'Latest Score' },
    { key: 'recommendation',      label: 'Recommendation' },
    { key: 'assessor_name',       label: 'Assigned Assessor' },
    { key: 'support_status',      label: 'Support Status' },
    { key: 'total_assessments',   label: 'Total Assessments' },
    { key: 'created_at',          label: 'Created Date' },
  ] as const;

  type ReportType = typeof REPORT_TYPES[number]['key'];
  const [expType,       setExpType]       = useState<ReportType>('programme');
  const [expDateFrom,   setExpDateFrom]   = useState('');
  const [expDateTo,     setExpDateTo]     = useState('');
  const [expClusterId,  setExpClusterId]  = useState('');
  const [expVillageId,  setExpVillageId]  = useState('');
  const [expAssessorId, setExpAssessorId] = useState('');
  const [expStatus,     setExpStatus]     = useState('');
  const [expFields,     setExpFields]     = useState<string[]>(HOMESTAY_FIELDS.map(f => f.key));
  const [expGenerating, setExpGenerating] = useState(false);
  const [expDropdownOpen, setExpDropdownOpen] = useState(false);
  const expDateFromRef = React.useRef('');
  const expDateToRef   = React.useRef('');

  const handleExport = async () => {
    setExpGenerating(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      params.set('token', encodeURIComponent(token ?? ''));
      if (expDateFrom)   params.set('date_from',   expDateFrom);
      if (expDateTo)     params.set('date_to',     expDateTo);
      if (expClusterId)  params.set('cluster_id',  expClusterId);
      if (expVillageId)  params.set('village_id',  expVillageId);
      if (expAssessorId) params.set('assessor_id', expAssessorId);
      if (expStatus)     params.set('status',      expStatus);
      if (expType === 'homestays') {
        expFields.forEach(f => params.append('fields[]', f));
      }
      const url = `${BASE_URL}/api/admin/export/${expType}?${params.toString()}`;
      await Linking.openURL(url);
    } catch {
      Alert.alert('Error', 'Could not generate export.');
    } finally {
      setExpGenerating(false);
    }
  };

  // ── Knowledge form ──
  const [kTitle, setKTitle] = useState('');
  const [kType, setKType] = useState('Guide');
  const [kAudience, setKAudience] = useState('Owner');
  const [kStatus, setKStatus] = useState('Draft');
  const [kDesc, setKDesc] = useState('');
  const [kFile, setKFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [kSaving, setKSaving] = useState(false);

  // ── Homestay form ──
  const [clusters, setClusters] = useState<{ id: number; name: string }[]>([]);
  const [clusterVillages, setClusterVillages] = useState<{ id: number; name: string }[]>([]);
  const [hName, setHName] = useState('');
  const [hOwner, setHOwner] = useState('');
  const [hReg, setHReg] = useState('');
  const [hContact, setHContact] = useState('');
  const [hRooms, setHRooms] = useState('');
  const [hClusterId, setHClusterId] = useState<number | null>(null);
  const [hClusterName, setHClusterName] = useState('');
  const [hVillageId, setHVillageId] = useState<number | null>(null);
  const [hVillageName, setHVillageName] = useState('');
  const [hSaving, setHSaving] = useState(false);

  // ─────────────────────────────────────────────────────────────
  // DATA LOAD
  // ─────────────────────────────────────────────────────────────
  const loadWithFilters = useCallback(async (
    filters: ActiveFilter[],
    isRefresh = false,
  ) => {
    try {
      isRefresh ? setRefreshing(true) : setLoading(true);
      setError(null);
      const params: Record<string, string> = {};
      filters.forEach(f => {
        if (f.key === 'cluster')  { params['cluster_id']  = String(f.id ?? ''); return; }
        if (f.key === 'assessor') { params['assessor_id'] = String(f.id ?? ''); return; }
        params[f.key] = f.value;
      });
      const res = await fetchAdminDashboard(params);
      setData(res.data);
    } catch (e: any) {
      setError(e.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const load = useCallback((isRefresh = false) => {
    loadWithFilters(appliedFilters, isRefresh);
  }, [loadWithFilters, appliedFilters]);

  useEffect(() => { loadWithFilters([]); }, [loadWithFilters]);

  // ─────────────────────────────────────────────────────────────
  // FILTER LOGIC
  // ─────────────────────────────────────────────────────────────
  const FILTER_DEFS: { label: string; key: string }[] = [
    { label: 'District',       key: 'district' },
    { label: 'Cluster',        key: 'cluster' },
    { label: 'Assessor',       key: 'assessor' },
    { label: 'Score band',     key: 'score_band' },
    { label: 'Status',         key: 'status' },
    { label: 'Workflow stage', key: 'workflow_stage' },
    { label: 'Sync status',    key: 'sync_status' },
  ];

  const openFilter = async (key: string, label: string) => {
    setActiveFilterKey(key);
    setActiveFilterLabel(label);
    setActiveModal('filter');
    if (!filterOptions) {
      setFilterOptionsLoading(true);
      try {
        const res = await fetchHomestayFilters();
        setFilterOptions(res.data);
      } catch {
        Alert.alert('Error', 'Could not load filter options.');
      } finally {
        setFilterOptionsLoading(false);
      }
    }
  };

  const getFilterOptions = (): { label: string; id?: number }[] => {
    if (!filterOptions) return [];
    switch (activeFilterKey) {
      case 'district':       return filterOptions.districts.map(d => ({ label: d }));
      case 'cluster':        return filterOptions.clusters.map(c => ({ label: c.name, id: c.id }));
      case 'assessor':       return filterOptions.assessors.map(a => ({ label: a.name, id: a.id }));
      case 'score_band':     return filterOptions.score_bands.map(s => ({ label: s }));
      case 'status':         return filterOptions.statuses.map(s => ({ label: s }));
      case 'workflow_stage': return filterOptions.workflow_stages.map(s => ({ label: s }));
      case 'sync_status':    return filterOptions.sync_statuses.map(s => ({ label: s }));
      default: return [];
    }
  };

  const applyFilter = (label: string, id?: number) => {
    const next = [
      ...appliedFilters.filter(f => f.key !== activeFilterKey),
      { label: activeFilterLabel + ': ' + label, key: activeFilterKey, value: label, id },
    ];
    setAppliedFilters(next);
    setActiveModal('none');
    loadWithFilters(next);
  };

  const removeFilter = (key: string) => {
    const next = appliedFilters.filter(f => f.key !== key);
    setAppliedFilters(next);
    loadWithFilters(next);
  };

  const clearAllFilters = () => {
    setAppliedFilters([]);
    loadWithFilters([]);
  };

  // ─────────────────────────────────────────────────────────────
  // KNOWLEDGE MODAL
  // ─────────────────────────────────────────────────────────────
  const resetKnowledge = () => {
    setKTitle(''); setKType('Guide'); setKAudience('Owner');
    setKStatus('Draft'); setKDesc(''); setKFile(null);
  };

  const openKnowledge = () => { resetKnowledge(); setActiveModal('knowledge'); };

  const pickKFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (!result.canceled && result.assets.length > 0) setKFile(result.assets[0]);
    } catch { /* ignore */ }
  };

  const saveKnowledge = async () => {
    if (!kTitle.trim()) { Alert.alert('Required', 'Title is required.'); return; }
    setKSaving(true);
    try {
      const fields: Record<string, string> = {
        title: kTitle.trim(), type: kType,
        audience: kAudience, status: kStatus, desc: kDesc,
      };
      const fileField = kFile ? { fieldName: 'file', uri: kFile.uri } : undefined;
      await createKnowledgeResource(fields, fileField);
      Alert.alert('Success', 'Resource uploaded successfully!');
      setActiveModal('none');
      resetKnowledge();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to upload resource.');
    } finally {
      setKSaving(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // HOMESTAY MODAL
  // ─────────────────────────────────────────────────────────────
  const resetHomestay = () => {
    setHName(''); setHOwner(''); setHReg(''); setHContact('');
    setHRooms(''); setHClusterId(null); setHClusterName('');
    setHVillageId(null); setHVillageName('');
    setClusterVillages([]);
  };

  const openHomestay = async () => {
    resetHomestay();
    setActiveModal('homestay');
    try {
      const res = await fetchClusters();
      setClusters((res.data || []).map((c: any) => ({ id: c.id, name: c.name })));
    } catch { /* silent */ }
  };

  const selectCluster = async (id: number, name: string) => {
    setHClusterId(id); setHClusterName(name);
    setHVillageId(null); setHVillageName('');
    setClusterVillages([]);
    try {
      const res = await fetchVillages(id);
      setClusterVillages((res.data || []).map((v: any) => ({ id: v.id, name: v.name })));
    } catch { /* silent */ }
  };

  const saveHomestay = async () => {
    if (!hName.trim() || !hOwner.trim()) {
      Alert.alert('Required', 'Homestay name and owner name are required.');
      return;
    }
    if (!hClusterId) {
      Alert.alert('Required', 'Please select a cluster.');
      return;
    }
    setHSaving(true);
    try {
      await createHomestay(hClusterId, {
        name: hName.trim(),
        owner_name: hOwner.trim(),
        registration_number: hReg.trim() || undefined,
        contact: hContact.trim() || undefined,
        room_count: hRooms ? parseInt(hRooms) : undefined,
        village_id: hVillageId || undefined,
      });
      Alert.alert('Success', `${hName} has been created.`);
      setActiveModal('none');
      resetHomestay();
      load(true);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to create homestay.');
    } finally {
      setHSaving(false);
    }
  };

  // ─────────────────────────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────────────────────────
  const priorityBadge = (priority: string, status: string) => {
    if (priority === 'urgent') return { bg: Colors.redLight, fg: Colors.red, label: 'Urgent' };
    if (priority === 'high' || status === 'in_progress') return { bg: Colors.orangeLight, fg: Colors.orange, label: 'In Progress' };
    return { bg: Colors.blueLight, fg: Colors.blue, label: 'Open' };
  };

  const ageLabel = (hours: number) => {
    if (hours < 1) return '< 1 hr';
    if (hours < 24) return `${hours} hrs`;
    return `${Math.round(hours / 24)}d`;
  };

  // ─────────────────────────────────────────────────────────────
  // LOADING / ERROR
  // ─────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <AppShell currentRole="admin">
        <View style={S.centred}>
          <ActivityIndicator size="large" color={Colors.teal} />
          <Text style={[globalStyles.textLight, { marginTop: 10 }]}>Loading dashboard…</Text>
        </View>
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell currentRole="admin">
        <View style={S.centred}>
          <Ionicons name="cloud-offline-outline" size={48} color={Colors.gray} />
          <Text style={S.errorTitle}>Could not load dashboard</Text>
          <Text style={[globalStyles.textLight, { textAlign: 'center', marginBottom: 20 }]}>{error}</Text>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { alignSelf: 'center' }]} onPress={() => load()}>
            <Text style={globalStyles.btnPrimaryText}>Retry</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const { kpis, clusters: clusterRows, geo_health, priority_queue } = data;

  // ─────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────
  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.teal} />
        }
      >
        {/* ── PAGE HEADER ── */}
        {(
          <View style={S.pcPageHeader}>
            <View>
              <Text style={S.pcPageSubtitle}>Holistic Homestay Support</Text>
              <Text style={S.pcPageTitle}>Command Centre</Text>
            </View>
          </View>
        )}

        {/* ── TOOLBAR ── */}
        <View style={S.toolbar}>
          <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => setActiveModal('export')}>
            <Ionicons name="document-text-outline" size={16} color={Colors.dark} />
            <Text style={globalStyles.btnOutlineText}>Export Report</Text>
          </Pressable>

          <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={openKnowledge}>
            <Ionicons name="book-outline" size={16} color={Colors.dark} />
            <Text style={globalStyles.btnOutlineText}>Knowledge Resource</Text>
          </Pressable>

          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={openHomestay}>
            <Ionicons name="add-circle-outline" size={16} color={Colors.white} />
            <Text style={globalStyles.btnPrimaryText}>Create Homestay</Text>
          </Pressable>
        </View>

        {/* ── FILTER CHIPS ── */}
        <View style={{ marginBottom: 20 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {appliedFilters.length > 0 && (
              <Pressable style={S.filterChipActive} onPress={clearAllFilters}>
                <Ionicons name="close-circle" size={15} color={Colors.white} />
                <Text style={S.filterChipActiveText}>Clear all</Text>
              </Pressable>
            )}
            {appliedFilters.length === 0 && (
              <View style={S.filterChipActive}>
                <Ionicons name="options" size={15} color={Colors.white} />
                <Text style={S.filterChipActiveText}>Filters</Text>
              </View>
            )}
            {appliedFilters.map(f => (
              <Pressable key={f.key} style={S.filterChipApplied} onPress={() => removeFilter(f.key)}>
                <Text style={S.filterChipAppliedText}>{f.label}</Text>
                <Ionicons name="close" size={12} color={Colors.orange} />
              </Pressable>
            ))}
            {FILTER_DEFS
              .filter(fd => !appliedFilters.find(af => af.key === fd.key))
              .map(fd => (
                <Pressable key={fd.key} style={S.filterChip} onPress={() => openFilter(fd.key, fd.label)}>
                  <Text style={S.filterChipText}>{fd.label}</Text>
                  <Ionicons name="chevron-down" size={13} color={Colors.gray} />
                </Pressable>
              ))}
          </ScrollView>
        </View>

        {/* ── KPI GRID ── */}
        <View style={globalStyles.kpiGrid}>
          <KpiBox label="Homestays in scope"   value={kpis.total_homestays}  sub="Total active records" />
          <KpiBox label="Operational"          value={kpis.operational}      sub="Ready for guest intake" />
          <KpiBox label="Non-operational"      value={kpis.non_operational}  sub="Need corrective action" />
          <KpiBox label="Training tracked"     value={kpis.training_tracked} sub="Assigned or completed" />
          <KpiBox label="Support cycle active" value={kpis.support_active}   sub="Under 6-month handholding" />
          <KpiBox label="Sync / tickets risk"  value={kpis.sync_risk}        sub="Requires admin attention" isAlert={kpis.sync_risk > 0} />
        </View>

        {/* ── SUMMARY CARDS ── */}
        {/* Two-column layout */}
        <View style={[{ marginTop: 20 }, S.pcCardRow]}>

          {/* Left column */}
          <View style={S.pcCardCol}>

            {/* Cluster command view */}
            <View style={globalStyles.card}>
              <View style={globalStyles.cardHeader}>
                <Text style={globalStyles.cardTitle}>Cluster command view</Text>
              </View>
              <View style={globalStyles.cardBody}>
                {clusterRows.length === 0
                  ? <Text style={globalStyles.textLight}>No clusters found.</Text>
                  : clusterRows.map((c, i) => (
                    <Pressable key={c.id} onPress={() => router.push((`/admin/cluster-detail?id=${c.id}`) as any)}>
                      <ListRow
                        title={c.name}
                        sub={`${c.villages} village${c.villages !== 1 ? 's' : ''} · ${c.assessor_name ?? 'No assessor assigned'}`}
                        value={String(c.homestays)}
                        border={i < clusterRows.length - 1}
                      />
                    </Pressable>
                  ))
                }
                <View style={S.noteBox}>
                  <Text style={globalStyles.textLight}>
                    Cluster is the main operating unit — village contacts, assessor route, HHFS stage and sync risk all roll up here.
                  </Text>
                </View>
              </View>
            </View>

            {/* Admin priority queue */}
            <View style={globalStyles.card}>
              <View style={globalStyles.cardHeader}>
                <Text style={globalStyles.cardTitle}>Admin priority queue</Text>
              </View>
              <View style={globalStyles.cardBody}>
                {priority_queue.length === 0 ? (
                  <View style={[S.noteBox, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
                    <Ionicons name="checkmark-circle-outline" size={18} color={Colors.green} />
                    <Text style={globalStyles.textLight}>All clear — no open tickets right now</Text>
                  </View>
                ) : priority_queue.map((item, i) => {
                  const badge = priorityBadge(item.priority, item.status);
                  return (
                    <View key={item.id} style={[S.listRow, i < priority_queue.length - 1 && S.borderBottom]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={S.listTitle}>{item.homestay_name ?? 'Unknown homestay'}</Text>
                        <Text style={S.listSub}>{item.subject} · {ageLabel(item.age_hours)}</Text>
                      </View>
                      <View style={[globalStyles.badgeWrap, { backgroundColor: badge.bg }]}>
                        <Text style={[globalStyles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Right column */}
          <View style={S.pcCardCol}>
            {/* Geo-proof and form health */}
            <View style={globalStyles.card}>
              <View style={globalStyles.cardHeader}>
                <Text style={globalStyles.cardTitle}>Geo-proof and form health</Text>
              </View>
              <View style={globalStyles.cardBody}>
                <ListRow title="GPS-first started"           value={String(geo_health.gps_started)} />
                <ListRow title="Pending geo-proof"           value={String(geo_health.pending_geo_proof)} valueAlert={geo_health.pending_geo_proof > 0} />
                <ListRow title="Partial sync"                value={String(geo_health.partial_sync)} />
                <ListRow title="Photo backlog"               value={String(geo_health.photo_backlog)} valueAlert={geo_health.photo_backlog > 0} />
                <ListRow title="Commercial mapping complete" value={String(geo_health.commercial_mapped)} border={false} />
              </View>
            </View>
          </View>

        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ═══════════════════════════════════════════════ */}
      {/* MODAL: EXPORT REPORT                           */}
      {/* ═══════════════════════════════════════════════ */}
      <AppModal
        visible={activeModal === 'export'}
        title="Export Report"
        onClose={() => setActiveModal('none')}
        footer={
          <>
            <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setActiveModal('none')}>
              <Text style={globalStyles.btnOutlineText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, opacity: expGenerating ? 0.6 : 1 }]}
              onPress={handleExport} disabled={expGenerating}
            >
              {expGenerating
                ? <ActivityIndicator color={Colors.white} size="small" />
                : <><Ionicons name="download-outline" size={15} color={Colors.white} /><Text style={globalStyles.btnPrimaryText}>Download Excel</Text></>
              }
            </Pressable>
          </>
        }
      >
        {/* ── Report Type Dropdown ── */}
        <Text style={[globalStyles.label, { marginBottom: 6 }]}>Report Type</Text>
        {(() => {
          const selected = REPORT_TYPES.find(r => r.key === expType)!;
          return (
            <View style={{ marginBottom: 16 }}>
              <Pressable style={S.expDropdown} onPress={() => setExpDropdownOpen(o => !o)}>
                <View style={[S.expTypeIcon, S.expTypeIconActive, { width: 28, height: 28 }]}>
                  <Ionicons name={selected.icon as any} size={14} color={Colors.white} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={S.expTypeLabel}>{selected.label}</Text>
                  <Text style={S.expTypeDesc} numberOfLines={1}>{selected.desc}</Text>
                </View>
                <Ionicons name={expDropdownOpen ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.gray} />
              </Pressable>
              {expDropdownOpen && (
                <View style={S.expDropdownMenu}>
                  {REPORT_TYPES.map(rt => (
                    <Pressable key={rt.key}
                      style={[S.expDropdownItem, rt.key === expType && S.expDropdownItemActive]}
                      onPress={() => { setExpType(rt.key as ReportType); setExpDropdownOpen(false); }}
                    >
                      <View style={[S.expTypeIcon, { width: 26, height: 26 }, rt.key === expType && S.expTypeIconActive]}>
                        <Ionicons name={rt.icon as any} size={13} color={rt.key === expType ? Colors.white : Colors.gray} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[S.expTypeLabel, { fontSize: 12 }, rt.key === expType && S.expTypeLabelActive]}>{rt.label}</Text>
                        <Text style={S.expTypeDesc} numberOfLines={1}>{rt.desc}</Text>
                      </View>
                      {rt.key === expType && <Ionicons name="checkmark-circle" size={16} color={Colors.teal} />}
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          );
        })()}

        {/* ── Date Range ── */}
        <Text style={[globalStyles.label, { marginBottom: 8 }]}>Date Range (optional)</Text>

        {/* Quick presets */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 10 }}
          contentContainerStyle={{ flexDirection: 'row', gap: 6 }}>
          {[
            { label: 'All time',    from: '',                                                          to: '' },
            { label: 'This month',  from: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),      to: new Date().toISOString().slice(0, 10) },
            { label: 'Last month',  from: new Date(new Date().getFullYear(), new Date().getMonth()-1, 1).toISOString().slice(0, 10),    to: new Date(new Date().getFullYear(), new Date().getMonth(), 0).toISOString().slice(0, 10) },
            { label: 'Last 3 months',from: new Date(new Date().setMonth(new Date().getMonth()-3)).toISOString().slice(0, 10),           to: new Date().toISOString().slice(0, 10) },
            { label: 'Last 6 months',from: new Date(new Date().setMonth(new Date().getMonth()-6)).toISOString().slice(0, 10),           to: new Date().toISOString().slice(0, 10) },
            { label: 'This year',   from: `${new Date().getFullYear()}-01-01`,                         to: new Date().toISOString().slice(0, 10) },
            { label: 'Last year',   from: `${new Date().getFullYear()-1}-01-01`,                       to: `${new Date().getFullYear()-1}-12-31` },
          ].map(p => {
            const isActive = expDateFrom === p.from && expDateTo === p.to;
            return (
              <Pressable key={p.label}
                style={[S.expPill, isActive && S.expPillActive]}
                onPress={() => {
                  expDateFromRef.current = p.from;
                  expDateToRef.current   = p.to;
                  setExpDateFrom(p.from);
                  setExpDateTo(p.to);
                }}
              >
                <Text style={[S.expPillText, isActive && S.expPillTextActive]}>{p.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* From / To inputs — uncontrolled so typing never causes re-renders */}
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
          <View style={{ flex: 1 }}>
            <Text style={S.expFieldLabel}>From</Text>
            <TextInput
              key={expDateFrom}
              style={[globalStyles.input, { fontSize: 12 }]}
              placeholder="YYYY-MM-DD"
              defaultValue={expDateFrom}
              onChangeText={v => { expDateFromRef.current = v; }}
              onBlur={() => setExpDateFrom(expDateFromRef.current)}
              placeholderTextColor={Colors.grayLight}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.expFieldLabel}>To</Text>
            <TextInput
              key={expDateTo}
              style={[globalStyles.input, { fontSize: 12 }]}
              placeholder="YYYY-MM-DD"
              defaultValue={expDateTo}
              onChangeText={v => { expDateToRef.current = v; }}
              onBlur={() => setExpDateTo(expDateToRef.current)}
              placeholderTextColor={Colors.grayLight}
            />
          </View>
        </View>

        {/* Cluster filter */}
        {clusters.length > 0 && (
          <View style={{ marginBottom: 12 }}>
            <Text style={globalStyles.label}>Cluster (optional)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 6 }}
              contentContainerStyle={{ flexDirection: 'row', gap: 6 }}>
              <Pressable style={[S.expPill, !expClusterId && S.expPillActive]} onPress={() => setExpClusterId('')}>
                <Text style={[S.expPillText, !expClusterId && S.expPillTextActive]}>All</Text>
              </Pressable>
              {clusters.map((c: any) => (
                <Pressable key={c.id}
                  style={[S.expPill, expClusterId === String(c.id) && S.expPillActive]}
                  onPress={() => setExpClusterId(String(c.id))}
                >
                  <Text style={[S.expPillText, expClusterId === String(c.id) && S.expPillTextActive]}>{c.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Status filter */}
        <View style={{ marginBottom: 12 }}>
          <Text style={globalStyles.label}>Status (optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 6 }}
            contentContainerStyle={{ flexDirection: 'row', gap: 6 }}>
            {['', 'Pending', 'Approved', 'Rejected', 'Submitted', 'Draft', 'completed', 'in_progress', 'upcoming'].map(st => (
              <Pressable key={st || 'all'}
                style={[S.expPill, expStatus === st && S.expPillActive]}
                onPress={() => setExpStatus(st)}
              >
                <Text style={[S.expPillText, expStatus === st && S.expPillTextActive]}>{st || 'All'}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Homestay column selector */}
        {expType === 'homestays' && (
          <View style={{ marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={globalStyles.label}>Columns to include</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => setExpFields(HOMESTAY_FIELDS.map(f => f.key))}>
                  <Text style={{ fontSize: 11, color: Colors.teal, fontWeight: '700' }}>Select All</Text>
                </Pressable>
                <Pressable onPress={() => setExpFields(['name', 'cluster_name', 'status'])}>
                  <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '700' }}>Reset</Text>
                </Pressable>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {HOMESTAY_FIELDS.map(f => {
                const sel = expFields.includes(f.key);
                return (
                  <Pressable key={f.key}
                    style={[S.expFieldPill, sel && S.expFieldPillActive]}
                    onPress={() => setExpFields(prev => sel ? prev.filter(k => k !== f.key) : [...prev, f.key])}
                  >
                    <Text style={[S.expFieldPillText, sel && S.expFieldPillTextActive]}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={S.infoNote}>
          <Ionicons name="information-circle-outline" size={15} color={Colors.gray} />
          <Text style={[globalStyles.textLight, { flex: 1, fontSize: 11 }]}>
            Report downloads as an Excel (.xls) file. Opens in Excel, Google Sheets, or Numbers.
          </Text>
        </View>
      </AppModal>

      {/* ═══════════════════════════════════════════════ */}
      {/* MODAL: UPLOAD KNOWLEDGE RESOURCE               */}
      {/* ═══════════════════════════════════════════════ */}
      <AppModal
        visible={activeModal === 'knowledge'}
        title="Upload Knowledge Resource"
        onClose={() => { setActiveModal('none'); resetKnowledge(); }}
        footer={
          <>
            <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => { setActiveModal('none'); resetKnowledge(); }}>
              <Text style={globalStyles.btnOutlineText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, opacity: kSaving ? 0.6 : 1 }]}
              disabled={kSaving}
              onPress={saveKnowledge}
            >
              {kSaving
                ? <ActivityIndicator color={Colors.white} size="small" />
                : <Text style={globalStyles.btnPrimaryText}>Upload</Text>
              }
            </Pressable>
          </>
        }
      >
        <View style={globalStyles.formGroup}>
          <Text style={globalStyles.label}>Title *</Text>
          <TextInput
            style={globalStyles.input}
            value={kTitle}
            onChangeText={setKTitle}
            placeholder="e.g. Guest room readiness checklist"
            placeholderTextColor={Colors.grayLight}
            returnKeyType="next"
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <PickerField label="Type"     value={kType}     options={['Guide', 'Video', 'Checklist', 'Document', 'Link']} onChange={setKType} />
          </View>
          <View style={{ flex: 1 }}>
            <PickerField label="Audience" value={kAudience} options={['Owner', 'Assessor', 'Owner + Assessor', 'Mentor', 'All']} onChange={setKAudience} />
          </View>
        </View>

        <PickerField label="Publish status" value={kStatus} options={['Draft', 'Published']} onChange={setKStatus} />

        <View style={globalStyles.formGroup}>
          <Text style={globalStyles.label}>Description</Text>
          <TextInput
            style={[globalStyles.input, { height: 72, textAlignVertical: 'top', paddingTop: 10 }]}
            value={kDesc}
            onChangeText={setKDesc}
            multiline
            placeholder="Brief summary of the resource…"
            placeholderTextColor={Colors.grayLight}
          />
        </View>

        <Pressable
          style={[globalStyles.btn, globalStyles.btnOutline, { borderStyle: 'dashed', marginTop: 4, backgroundColor: kFile ? Colors.greenLight : 'transparent' }]}
          onPress={pickKFile}
        >
          <Ionicons name={kFile ? 'checkmark-circle' : 'cloud-upload-outline'} size={18} color={kFile ? Colors.green : Colors.dark} />
          <Text style={[globalStyles.btnOutlineText, { color: kFile ? Colors.green : Colors.dark }]} numberOfLines={1}>
            {kFile ? kFile.name : 'Attach File / Document (optional)'}
          </Text>
        </Pressable>

        <View style={S.infoNote}>
          <Ionicons name="information-circle-outline" size={16} color={Colors.gray} />
          <Text style={[globalStyles.textLight, { flex: 1 }]}>
            To manage all resources in detail, go to the full Knowledgebase page.
          </Text>
        </View>
      </AppModal>

      {/* ═══════════════════════════════════════════════ */}
      {/* MODAL: CREATE HOMESTAY                         */}
      {/* ═══════════════════════════════════════════════ */}
      <AppModal
        visible={activeModal === 'homestay'}
        title="Create Homestay"
        onClose={() => { setActiveModal('none'); resetHomestay(); }}
        footer={
          <>
            <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => { setActiveModal('none'); resetHomestay(); }}>
              <Text style={globalStyles.btnOutlineText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, opacity: hSaving ? 0.6 : 1 }]}
              disabled={hSaving}
              onPress={saveHomestay}
            >
              {hSaving
                ? <ActivityIndicator color={Colors.white} size="small" />
                : <Text style={globalStyles.btnPrimaryText}>Create</Text>
              }
            </Pressable>
          </>
        }
      >
        <View style={globalStyles.formGroup}>
          <Text style={globalStyles.label}>Homestay name *</Text>
          <TextInput style={globalStyles.input} value={hName} onChangeText={setHName} placeholder="e.g. Mountain Hearth Homestay" placeholderTextColor={Colors.grayLight} />
        </View>

        <View style={globalStyles.formGroup}>
          <Text style={globalStyles.label}>Owner name *</Text>
          <TextInput style={globalStyles.input} value={hOwner} onChangeText={setHOwner} placeholder="Full name of the owner" placeholderTextColor={Colors.grayLight} />
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Registration no.</Text>
              <TextInput style={globalStyles.input} value={hReg} onChangeText={setHReg} placeholder="TRM/76387" placeholderTextColor={Colors.grayLight} />
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Mobile</Text>
              <TextInput style={globalStyles.input} value={hContact} onChangeText={setHContact} placeholder="+91" keyboardType="phone-pad" placeholderTextColor={Colors.grayLight} />
            </View>
          </View>
        </View>

        <View style={globalStyles.formGroup}>
          <Text style={globalStyles.label}>Rooms</Text>
          <TextInput style={globalStyles.input} value={hRooms} onChangeText={setHRooms} placeholder="Number of guest rooms" keyboardType="number-pad" placeholderTextColor={Colors.grayLight} />
        </View>

        <View style={globalStyles.formGroup}>
          <Text style={globalStyles.label}>Cluster *</Text>
          {clusters.length === 0
            ? <View style={[globalStyles.input, { justifyContent: 'center' }]}>
                <Text style={{ color: Colors.grayLight }}>Loading clusters…</Text>
              </View>
            : <View style={S.pickerList}>
                {clusters.map(c => (
                  <Pressable key={c.id} style={[S.pickerOption, hClusterId === c.id && S.pickerOptionActive]} onPress={() => selectCluster(c.id, c.name)}>
                    <Text style={[S.pickerOptionText, hClusterId === c.id && S.pickerOptionTextActive]}>{c.name}</Text>
                    {hClusterId === c.id && <Ionicons name="checkmark" size={14} color={Colors.orange} />}
                  </Pressable>
                ))}
              </View>
          }
        </View>

        {hClusterId && clusterVillages.length > 0 && (
          <View style={globalStyles.formGroup}>
            <Text style={globalStyles.label}>Village (optional)</Text>
            <View style={S.pickerList}>
              <Pressable style={[S.pickerOption, hVillageId === null && S.pickerOptionActive]} onPress={() => { setHVillageId(null); setHVillageName(''); }}>
                <Text style={[S.pickerOptionText, hVillageId === null && S.pickerOptionTextActive]}>— None —</Text>
              </Pressable>
              {clusterVillages.map(v => (
                <Pressable key={v.id} style={[S.pickerOption, hVillageId === v.id && S.pickerOptionActive]} onPress={() => { setHVillageId(v.id); setHVillageName(v.name); }}>
                  <Text style={[S.pickerOptionText, hVillageId === v.id && S.pickerOptionTextActive]}>{v.name}</Text>
                  {hVillageId === v.id && <Ionicons name="checkmark" size={14} color={Colors.orange} />}
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <View style={S.infoNote}>
          <Ionicons name="information-circle-outline" size={16} color={Colors.gray} />
          <Text style={[globalStyles.textLight, { flex: 1 }]}>
            For bulk CSV upload, open a cluster and use the "Bulk Upload" tab.
          </Text>
        </View>
      </AppModal>

      {/* ═══════════════════════════════════════════════ */}
      {/* MODAL: FILTER OPTIONS                          */}
      {/* ═══════════════════════════════════════════════ */}
      <Modal visible={activeModal === 'filter'} transparent animationType="fade">
        <Pressable style={S.filterModalOverlay} onPress={() => setActiveModal('none')}>
          <Pressable style={[S.filterSheet, S.filterSheetPC]} onPress={e => e.stopPropagation()}>
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>{activeFilterLabel}</Text>
              <Pressable onPress={() => setActiveModal('none')} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            {filterOptionsLoading
              ? <View style={{ padding: 30, alignItems: 'center' }}>
                  <ActivityIndicator color={Colors.teal} />
                  <Text style={[globalStyles.textLight, { marginTop: 8 }]}>Loading options…</Text>
                </View>
              : <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
                  <Pressable style={S.filterOption} onPress={() => { removeFilter(activeFilterKey); setActiveModal('none'); }}>
                    <Text style={{ fontSize: 14, color: Colors.gray }}>— All (clear filter) —</Text>
                  </Pressable>
                  {getFilterOptions().map((opt, i) => {
                    const isApplied = appliedFilters.find(af => af.key === activeFilterKey && af.value === opt.label);
                    return (
                      <Pressable
                        key={i}
                        style={[S.filterOption, isApplied && { backgroundColor: Colors.orangeLight }]}
                        onPress={() => applyFilter(opt.label, opt.id)}
                      >
                        <Text style={{ fontSize: 14, color: isApplied ? Colors.orange : Colors.dark, fontWeight: isApplied ? '600' : '400' }}>
                          {opt.label}
                        </Text>
                        {isApplied && <Ionicons name="checkmark" size={16} color={Colors.orange} />}
                      </Pressable>
                    );
                  })}
                  {getFilterOptions().length === 0 && !filterOptionsLoading && (
                    <View style={{ padding: 20 }}>
                      <Text style={globalStyles.textLight}>No options available.</Text>
                    </View>
                  )}
                </ScrollView>
            }
          </Pressable>
        </Pressable>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────────────────────────
// SHARED MODAL WRAPPER
// ─────────────────────────────────────────────────────────────────
function AppModal({
  visible, title, onClose, children, footer,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={S.modalOverlay}>
          <View style={{ width: '100%', maxWidth: 540, justifyContent: 'center' }}>
            <View style={S.modalCard}>
              <View style={S.modalHeader}>
                <Text style={S.modalTitle}>{title}</Text>
                <Pressable onPress={onClose} style={{ padding: 4 }} hitSlop={8}>
                  <Ionicons name="close" size={22} color={Colors.gray} />
                </Pressable>
              </View>
              <ScrollView
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ padding: 20, paddingBottom: 8 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                bounces={false}
              >
                {children}
              </ScrollView>
              {footer && <View style={S.modalFooter}>{footer}</View>}
            </View>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────
// PICKER FIELD
// ─────────────────────────────────────────────────────────────────
function PickerField({ label, value, options, onChange }: {
  label: string; value: string; options: string[]; onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={globalStyles.formGroup}>
      <Text style={globalStyles.label}>{label}</Text>
      <Pressable
        style={[globalStyles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
        onPress={() => setOpen(o => !o)}
      >
        <Text style={{ color: Colors.dark, fontSize: 14 }}>{value}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={Colors.gray} />
      </Pressable>
      {open && (
        <View style={S.dropdownList}>
          {options.map((opt, i) => (
            <Pressable
              key={i}
              style={[S.dropdownItem, i < options.length - 1 && { borderBottomWidth: 1, borderBottomColor: Colors.border }]}
              onPress={() => { onChange(opt); setOpen(false); }}
            >
              <Text style={{ fontSize: 13, color: opt === value ? Colors.orange : Colors.dark, fontWeight: opt === value ? '600' : '400' }}>
                {opt}
              </Text>
              {opt === value && <Ionicons name="checkmark" size={14} color={Colors.orange} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function InlineSelect({ label, value, options }: { label: string; value: string; options: string[] }) {
  const [val, setVal] = useState(value);
  return <PickerField label={label} value={val} options={options} onChange={setVal} />;
}

// ─────────────────────────────────────────────────────────────────
// SMALL DISPLAY COMPONENTS
// ─────────────────────────────────────────────────────────────────
const KpiBox = ({ label, value, sub, isAlert = false }: { label: string; value: number; sub: string; isAlert?: boolean }) => (
  <View style={[globalStyles.kpiMini, isAlert && { borderColor: Colors.red, backgroundColor: Colors.redLight }]}>
    <Text style={globalStyles.kpiLabel}>{label}</Text>
    <Text style={[globalStyles.kpiValue, isAlert && { color: Colors.red }]}>{value}</Text>
    <Text style={globalStyles.kpiSub}>{sub}</Text>
  </View>
);

const ListRow = ({ title, sub, value, border = true, valueAlert = false }: any) => (
  <View style={[S.listRow, border && S.borderBottom]}>
    <View style={{ flex: 1 }}>
      <Text style={S.listTitle}>{title}</Text>
      {sub ? <Text style={S.listSub}>{sub}</Text> : null}
    </View>
    <Text style={[S.listValue, valueAlert && { color: Colors.orange }]}>{value}</Text>
  </View>
);

// ─────────────────────────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────────────────────────
const S = StyleSheet.create({
  centred: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30 },
  errorTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark, marginTop: 12, marginBottom: 6, textAlign: 'center' },

  // ── PC page header ──
  pcPageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 24,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  pcPageTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: Colors.dark,
  },
  pcPageSubtitle: {
    fontSize: 11,
    color: Colors.orange,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 4,
  },

  // ── Toolbar ──
  toolbar: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 24,
    alignItems: 'center',
    flexWrap: 'wrap',
  },

  // ── PC two-column card grid ──
  pcCardRow: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'flex-start',
  },
  pcCardCol: {
    flex: 1,
  },

  // ── Filter chips ──
  filterChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 14,
    backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 99,
  },
  filterChipText: { fontSize: 12, fontWeight: '600', color: Colors.dark },
  filterChipActive: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 14,
    backgroundColor: Colors.dark, borderRadius: 99,
  },
  filterChipActiveText: { fontSize: 12, fontWeight: '600', color: Colors.white },
  filterChipApplied: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 14,
    backgroundColor: Colors.orangeLight, borderWidth: 1, borderColor: Colors.orange, borderRadius: 99,
  },
  filterChipAppliedText: { fontSize: 12, fontWeight: '600', color: Colors.orange },

  // ── List rows ──
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  borderBottom: { borderBottomWidth: 1, borderBottomColor: Colors.border, borderStyle: 'dashed' },
  listTitle: { fontWeight: '600', color: Colors.dark, fontSize: 13 },
  listSub: { fontSize: 12, color: Colors.gray, marginTop: 2 },
  listValue: { fontWeight: '700', fontSize: 14, color: Colors.dark },

  noteBox: {
    padding: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.border,
    borderRadius: 10, backgroundColor: Colors.bg, marginTop: 10,
  },
  // Export modal styles
  expDropdown:        { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.teal, backgroundColor: Colors.tealLight },
  expDropdownMenu:    { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, overflow: 'hidden', marginTop: 4, backgroundColor: Colors.white },
  expDropdownItem:    { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  expDropdownItemActive: { backgroundColor: Colors.tealLight },
  expDateBox:         { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  expDateLabel:       { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase' as const, letterSpacing: 0.5, marginRight: 2 },
  expDateVal:         { fontSize: 12, fontWeight: '700', color: Colors.dark },
  expTypeRow:         { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  expTypeRowActive:   { borderColor: Colors.teal, backgroundColor: Colors.tealLight },
  expTypeIcon:        { width: 32, height: 32, borderRadius: 8, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' },
  expTypeIconActive:  { backgroundColor: Colors.teal },
  expTypeLabel:       { fontSize: 13, fontWeight: '700', color: Colors.dark },
  expTypeLabelActive: { color: Colors.teal },
  expTypeDesc:        { fontSize: 10, color: Colors.gray, marginTop: 1 },
  expFieldLabel:      { fontSize: 11, fontWeight: '600', color: Colors.gray, marginBottom: 4 },
  expPill:            { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  expPillActive:      { backgroundColor: Colors.dark, borderColor: Colors.dark },
  expPillText:        { fontSize: 11, fontWeight: '600', color: Colors.gray },
  expPillTextActive:  { color: Colors.white },
  expFieldPill:       { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  expFieldPillActive: { backgroundColor: Colors.tealLight, borderColor: Colors.teal },
  expFieldPillText:   { fontSize: 11, fontWeight: '600', color: Colors.gray },
  expFieldPillTextActive: { color: Colors.teal, fontWeight: '700' },

  infoNote: {
    flexDirection: 'row', gap: 8, alignItems: 'flex-start',
    backgroundColor: Colors.bg, borderRadius: 8, padding: 10, marginTop: 12,
  },

  // ── Modal ──
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center', alignItems: 'center', padding: 20,
  },
  modalCard: {
    width: '100%', backgroundColor: Colors.white, borderRadius: 16,
    overflow: 'hidden',
    maxHeight: '88%',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg,
  },
  modalTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark, flex: 1, marginRight: 8 },
  modalFooter: {
    flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 16,
    borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white,
  },

  // ── Filter modal ──
  filterModalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterSheet: {
    backgroundColor: Colors.white,
    overflow: 'hidden',
  },
  filterSheetPC: {
    borderRadius: 16,
    width: 380,
    maxHeight: 500,
    paddingBottom: 16,
  },
  filterOption: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 14, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },

  // ── Inline picker ──
  pickerList: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, overflow: 'hidden' },
  pickerOption: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 14,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
    backgroundColor: Colors.white,
  },
  pickerOptionActive: { backgroundColor: Colors.orangeLight },
  pickerOptionText: { fontSize: 13, color: Colors.dark },
  pickerOptionTextActive: { color: Colors.orange, fontWeight: '600' },

  // ── Dropdown ──
  dropdownList: {
    marginTop: 2, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 8, backgroundColor: Colors.white, overflow: 'hidden',
  },
  dropdownItem: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 12,
  },
});