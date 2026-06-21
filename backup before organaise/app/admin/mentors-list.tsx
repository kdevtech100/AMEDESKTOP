import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { fetchAssessors, fetchClusters } from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

const SPECIALIZATION_OPTIONS = [
  'Hospitality & Guest Experience',
  'Rural Tourism Development',
  'Food Safety & Kitchen Hygiene',
  'Digital Marketing & OTA Listing',
  'Infrastructure & Room Readiness',
  'Community & Cultural Engagement',
];

const STATUS_OPTIONS = ['active', 'idle', 'suspended'];

interface Assessor {
  id: number;
  name: string;
  email: string;
  phone?: string;
  specialization?: string;
  photo_url?: string;
  status: string;
  cluster_name?: string;
  cluster_id?: number;
  total_homestays: number;
  avg_score: number;
  open_tasks: number;
}

interface Cluster { id: number; name: string; }

// ── Status badge ───────────────────────────────────────────
const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { bg: string; fg: string }> = {
    active:    { bg: Colors.greenLight,  fg: Colors.green },
    idle:      { bg: Colors.yellowLight, fg: Colors.yellow },
    suspended: { bg: Colors.redLight,    fg: Colors.red },
  };
  const c = map[status] ?? { bg: Colors.bg, fg: Colors.gray };
  return (
    <View style={[S.statusBadge, { backgroundColor: c.bg }]}>
      <Text style={[S.statusBadgeText, { color: c.fg }]}>{status.toUpperCase()}</Text>
    </View>
  );
};

// ── Score colour ───────────────────────────────────────────
const scoreColor = (s: number) => s >= 75 ? Colors.green : s >= 50 ? Colors.yellow : s > 0 ? Colors.orange : Colors.grayLight;

// ── Initials avatar ────────────────────────────────────────
const Avatar = ({ name }: { name: string }) => {
  const initials = name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
  return (
    <View style={S.avatar}>
      <Text style={S.avatarText}>{initials}</Text>
    </View>
  );
};

export default function AdminMentorsList() {
  const router = useRouter();

  const [assessors, setAssessors]     = useState<Assessor[]>([]);
  const [clusters, setClusters]       = useState<Cluster[]>([]);
  const [loading, setLoading]         = useState(true);
  const [refreshing, setRefreshing]   = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const [search, setSearch]           = useState('');
  const [searchDebounce, setSearchDebounce] = useState('');

  // Filter dropdown state
  const [openDropdown, setOpenDropdown] = useState<'status' | 'cluster' | 'specialization' | null>(null);
  const [dropdownAnchor, setDropdownAnchor] = useState<{ x: number; y: number } | null>(null);
  const statusBtnRef = useRef<any>(null);
  const clusterBtnRef = useRef<any>(null);
  const specBtnRef = useRef<any>(null);

  const [activeFilters, setActiveFilters] = useState({
    status: '', cluster_id: 0, cluster_name: '', specialization: '',
  });

  // ── Debounce search ──
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounce(search), 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    fetchClusters().then(res => setClusters(res.data)).catch(() => {});
  }, []);

  useEffect(() => { loadAssessors(); }, [searchDebounce, activeFilters]);

  const loadAssessors = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setError(null);
    try {
      const res = await fetchAssessors({
        search:         searchDebounce || undefined,
        status:         activeFilters.status || undefined,
        cluster_id:     activeFilters.cluster_id || undefined,
        specialization: activeFilters.specialization || undefined,
      });
      setAssessors(res.data);
    } catch {
      setError('Failed to load assessors.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [searchDebounce, activeFilters]);

  const openDropdownAt = (which: typeof openDropdown, ref: any) => {
    if (openDropdown === which) { setOpenDropdown(null); setDropdownAnchor(null); return; }
    ref.current?.measureInWindow((x: number, y: number, _w: number, h: number) => {
      setDropdownAnchor({ x, y: y + h + 4 });
      setOpenDropdown(which);
    });
  };

  const closeDropdown = () => { setOpenDropdown(null); setDropdownAnchor(null); };

  const setFilter = (key: string, value: any, label?: string) => {
    setActiveFilters(prev => {
      if (key === 'cluster_id') {
        return { ...prev, cluster_id: prev.cluster_id === value ? 0 : value, cluster_name: prev.cluster_id === value ? '' : (label ?? '') };
      }
      return { ...prev, [key]: (prev as any)[key] === value ? '' : value };
    });
    closeDropdown();
  };

  const clearFilters = () => {
    setActiveFilters({ status: '', cluster_id: 0, cluster_name: '', specialization: '' });
    setSearch('');
  };

  const hasActiveFilters = activeFilters.status !== '' || activeFilters.cluster_id !== 0 || activeFilters.specialization !== '' || search !== '';

  return (
    <View style={{ flex: 1 }}>
    <AppShell currentRole="admin">
      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAssessors(true)} />}
      >
        {/* Page header */}
        <View style={S.pageHeader}>
          <View>
            <Text style={S.pageTitle}>Assessors & Mentors</Text>
            <Text style={S.pageSubtitle}>{assessors.length} people</Text>
          </View>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={() => router.push('/admin/add-mentor' as any)}>
            <Ionicons name="add" size={16} color={Colors.white} />
            <Text style={globalStyles.btnPrimaryText}>Add Assessor</Text>
          </Pressable>
        </View>

        {/* Error banner */}
        {error && (
          <View style={S.errorBanner}>
            <Ionicons name="alert-circle" size={16} color={Colors.red} />
            <Text style={S.errorText}>{error}</Text>
            <Pressable onPress={() => setError(null)} hitSlop={8}>
              <Ionicons name="close" size={14} color={Colors.red} />
            </Pressable>
          </View>
        )}

        {/* KPI strip */}
        <View style={S.kpiStrip}>
          <KpiChip label="Total" val={assessors.length} />
          <KpiChip label="Active" val={assessors.filter(a => a.status === 'active').length} color={Colors.green} />
          <KpiChip label="Idle" val={assessors.filter(a => a.status === 'idle').length} color={Colors.yellow} />
          <KpiChip label="Suspended" val={assessors.filter(a => a.status === 'suspended').length} color={Colors.red} />
        </View>

        {/* Filter + search bar */}
        <View style={S.filterBar}>
          {/* Search */}
          <View style={S.searchWrap}>
            <Ionicons name="search-outline" size={15} color={Colors.gray} />
            <TextInput
              style={S.searchInput}
              placeholder="Search name or email..."
              placeholderTextColor={Colors.grayLight}
              value={search}
              onChangeText={setSearch}
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} hitSlop={8}>
                <Ionicons name="close-circle" size={15} color={Colors.gray} />
              </Pressable>
            ) : null}
          </View>

          {/* Status filter */}
          <Pressable
            ref={statusBtnRef}
            style={[S.filterBtn, activeFilters.status ? S.filterBtnActive : null]}
            onPress={() => openDropdownAt('status', statusBtnRef)}
          >
            <Text style={[S.filterBtnText, activeFilters.status ? { color: Colors.orange } : null]}>
              {activeFilters.status ? activeFilters.status.charAt(0).toUpperCase() + activeFilters.status.slice(1) : 'Status'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={activeFilters.status ? Colors.orange : Colors.gray} />
          </Pressable>

          {/* Cluster filter */}
          <Pressable
            ref={clusterBtnRef}
            style={[S.filterBtn, activeFilters.cluster_id ? S.filterBtnActive : null]}
            onPress={() => openDropdownAt('cluster', clusterBtnRef)}
          >
            <Text style={[S.filterBtnText, activeFilters.cluster_id ? { color: Colors.orange } : null]}>
              {activeFilters.cluster_name || 'Cluster'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={activeFilters.cluster_id ? Colors.orange : Colors.gray} />
          </Pressable>

          {/* Specialization filter */}
          <Pressable
            ref={specBtnRef}
            style={[S.filterBtn, activeFilters.specialization ? S.filterBtnActive : null]}
            onPress={() => openDropdownAt('specialization', specBtnRef)}
          >
            <Text style={[S.filterBtnText, activeFilters.specialization ? { color: Colors.orange } : null]} numberOfLines={1}>
              {activeFilters.specialization || 'Specialization'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={activeFilters.specialization ? Colors.orange : Colors.gray} />
          </Pressable>

          {hasActiveFilters && (
            <Pressable style={S.clearBtn} onPress={clearFilters}>
              <Ionicons name="close" size={13} color={Colors.red} />
              <Text style={S.clearBtnText}>Clear</Text>
            </Pressable>
          )}
        </View>

        {/* Active filter pills */}
        {hasActiveFilters && (
          <View style={S.pillRow}>
            {activeFilters.status ? (
              <View style={S.pill}>
                <Text style={S.pillText}>{activeFilters.status}</Text>
                <Pressable onPress={() => setFilter('status', activeFilters.status)} hitSlop={6}>
                  <Ionicons name="close" size={11} color={Colors.orange} />
                </Pressable>
              </View>
            ) : null}
            {activeFilters.cluster_name ? (
              <View style={S.pill}>
                <Text style={S.pillText}>{activeFilters.cluster_name}</Text>
                <Pressable onPress={() => setFilter('cluster_id', activeFilters.cluster_id)} hitSlop={6}>
                  <Ionicons name="close" size={11} color={Colors.orange} />
                </Pressable>
              </View>
            ) : null}
            {activeFilters.specialization ? (
              <View style={S.pill}>
                <Text style={S.pillText}>{activeFilters.specialization}</Text>
                <Pressable onPress={() => setFilter('specialization', activeFilters.specialization)} hitSlop={6}>
                  <Ionicons name="close" size={11} color={Colors.orange} />
                </Pressable>
              </View>
            ) : null}
          </View>
        )}

        {/* Table */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} />
        ) : assessors.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="people-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>No assessors found</Text>
            <Text style={globalStyles.emptyDesc}>
              {hasActiveFilters ? 'Try clearing your filters.' : 'Tap + Add Assessor to get started.'}
            </Text>
          </View>
        ) : (
          <View style={S.tableCard}>
            {/* Header */}
            <View style={S.tableHeader}>
              <Th label="NAME" flex={3} />
              <Th label="CONTACT" flex={3} />
              <Th label="CLUSTER" flex={2} />
              <Th label="SPECIALIZATION" flex={3} />
              <Th label="HOMESTAYS" flex={1} align="right" />
              <Th label="AVG SCORE" flex={1} align="right" />
              <Th label="OPEN TASKS" flex={1} align="right" />
              <Th label="STATUS" flex={1} align="center" />
              <Th label="" flex={1} align="right" />
            </View>

            {assessors.map((a, idx) => (
              <Pressable
                key={a.id}
                style={[S.tableRow, idx === assessors.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() => router.push(`/admin/mentor-profile?id=${a.id}` as any)}
              >
                {/* Name */}
                <View style={[S.td, { flex: 3, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                  <Avatar name={a.name} />
                  <View>
                    <Text style={S.nameText}>{a.name}</Text>
                  </View>
                </View>

                {/* Contact */}
                <View style={[S.td, { flex: 3 }]}>
                  <Text style={S.bodyText}>{a.email}</Text>
                  {a.phone ? <Text style={S.subText}>{a.phone}</Text> : null}
                </View>

                {/* Cluster */}
                <View style={[S.td, { flex: 2 }]}>
                  <Text style={S.bodyText}>{a.cluster_name || '—'}</Text>
                </View>

                {/* Specialization */}
                <View style={[S.td, { flex: 3 }]}>
                  <Text style={S.bodyText} numberOfLines={2}>{a.specialization || '—'}</Text>
                </View>

                {/* Homestays */}
                <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                  <Text style={S.numText}>{a.total_homestays}</Text>
                </View>

                {/* Avg Score */}
                <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                  <Text style={[S.numText, { color: scoreColor(a.avg_score) }]}>
                    {a.avg_score > 0 ? `${a.avg_score}%` : '—'}
                  </Text>
                </View>

                {/* Open Tasks */}
                <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                  <Text style={[S.numText, { color: a.open_tasks > 0 ? Colors.orange : Colors.gray }]}>
                    {a.open_tasks}
                  </Text>
                </View>

                {/* Status */}
                <View style={[S.td, { flex: 1, alignItems: 'center' }]}>
                  <StatusBadge status={a.status} />
                </View>

                {/* View */}
                <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                  <View style={S.viewBtn}>
                    <Text style={S.viewBtnText}>View</Text>
                    <Ionicons name="arrow-forward" size={12} color={Colors.orange} />
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Floating dropdowns */}
      {openDropdown && dropdownAnchor && (
        <>
          <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000 }} onPress={closeDropdown} />
          <View style={[S.floatingDropdown, { top: dropdownAnchor.y, left: dropdownAnchor.x }]}>
            {openDropdown === 'status' && (
              <>
                <Pressable style={S.ddItem} onPress={() => setFilter('status', '')}>
                  <Text style={[S.ddText, !activeFilters.status && S.ddTextActive]}>All Statuses</Text>
                </Pressable>
                {STATUS_OPTIONS.map(s => (
                  <Pressable key={s} style={S.ddItem} onPress={() => setFilter('status', s)}>
                    <Text style={[S.ddText, activeFilters.status === s && S.ddTextActive]}>
                      {s.charAt(0).toUpperCase() + s.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </>
            )}
            {openDropdown === 'cluster' && (
              <>
                <Pressable style={S.ddItem} onPress={() => setFilter('cluster_id', 0)}>
                  <Text style={[S.ddText, !activeFilters.cluster_id && S.ddTextActive]}>All Clusters</Text>
                </Pressable>
                {clusters.map(c => (
                  <Pressable key={c.id} style={S.ddItem} onPress={() => setFilter('cluster_id', c.id, c.name)}>
                    <Text style={[S.ddText, activeFilters.cluster_id === c.id && S.ddTextActive]}>{c.name}</Text>
                  </Pressable>
                ))}
              </>
            )}
            {openDropdown === 'specialization' && (
              <>
                <Pressable style={S.ddItem} onPress={() => setFilter('specialization', '')}>
                  <Text style={[S.ddText, !activeFilters.specialization && S.ddTextActive]}>All Specializations</Text>
                </Pressable>
                {SPECIALIZATION_OPTIONS.map(sp => (
                  <Pressable key={sp} style={S.ddItem} onPress={() => setFilter('specialization', sp)}>
                    <Text style={[S.ddText, activeFilters.specialization === sp && S.ddTextActive]}>{sp}</Text>
                  </Pressable>
                ))}
              </>
            )}
          </View>
        </>
      )}
    </AppShell>
    </View>
  );
}

// ── Helper components ──────────────────────────────────────
const KpiChip = ({ label, val, color = Colors.dark }: any) => (
  <View style={S.kpiChip}>
    <Text style={[S.kpiVal, { color }]}>{val}</Text>
    <Text style={S.kpiLab}>{label}</Text>
  </View>
);

const Th = ({ label, flex = 1, align = 'left' }: { label: string; flex?: number; align?: 'left' | 'right' | 'center' }) => (
  <View style={[S.th, { flex }]}>
    <Text style={[S.thText, { textAlign: align }]}>{label}</Text>
  </View>
);

// ── Styles ─────────────────────────────────────────────────
const S = StyleSheet.create({
  pageHeader:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  pageTitle:    { fontSize: 22, fontWeight: '800', color: Colors.dark },
  pageSubtitle: { fontSize: 12, color: Colors.gray, marginTop: 2 },

  errorBanner:  { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.redLight, borderRadius: 8, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: Colors.red + '40' },
  errorText:    { flex: 1, fontSize: 13, color: Colors.red, fontWeight: '600' },

  kpiStrip:     { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 16, overflow: 'hidden' },
  kpiChip:      { flex: 1, alignItems: 'center', padding: 14, borderRightWidth: 1, borderRightColor: Colors.border },
  kpiVal:       { fontSize: 20, fontWeight: '800', color: Colors.dark },
  kpiLab:       { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2 },

  filterBar:    { flexDirection: 'row', gap: 10, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' },
  searchWrap:   { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, flex: 1, maxWidth: 340 },
  searchInput:  { flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterBtn:    { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 200 },
  filterBtnActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  filterBtnText:   { fontSize: 13, color: Colors.gray, fontWeight: '500' },
  clearBtn:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 8 },
  clearBtnText: { fontSize: 13, color: Colors.red, fontWeight: '600' },

  pillRow:  { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  pill:     { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.orangeLight, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.orange + '40' },
  pillText: { fontSize: 12, color: Colors.orange, fontWeight: '600' },

  tableCard:   { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 16 },
  tableHeader: { flexDirection: 'row', backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:          { paddingVertical: 10, paddingHorizontal: 12 },
  thText:      { fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.6 },
  tableRow:    { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.bg, alignItems: 'center' },
  td:          { paddingVertical: 14, paddingHorizontal: 12 },

  nameText: { fontSize: 13, fontWeight: '700', color: Colors.dark },
  bodyText: { fontSize: 13, color: Colors.dark },
  subText:  { fontSize: 11, color: Colors.gray, marginTop: 2 },
  numText:  { fontSize: 13, fontWeight: '700', color: Colors.dark },

  avatar:     { width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.orangeLight, justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontSize: 12, fontWeight: '800', color: Colors.orange },

  statusBadge:     { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3 },
  statusBadgeText: { fontSize: 10, fontWeight: '700' },

  viewBtn:     { flexDirection: 'row', alignItems: 'center', gap: 4 },
  viewBtnText: { fontSize: 12, fontWeight: '700', color: Colors.orange },

  floatingDropdown: {
    position: 'absolute', zIndex: 9999,
    backgroundColor: Colors.white, borderRadius: 10,
    borderWidth: 1, borderColor: Colors.border,
    minWidth: 200, maxHeight: 300,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, elevation: 10,
    overflow: 'hidden',
  },
  ddItem:       { paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  ddText:       { fontSize: 13, color: Colors.dark },
  ddTextActive: { color: Colors.orange, fontWeight: '700' },
});