/**
 * app/admin/assessment-queue.tsx
 * Assessment Queue — filterable list of all submitted assessments pending admin review
 */

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { apiRequest } from '../../src/api/client';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
interface QueueItem {
  id: number;
  assessment_number: string;
  status: string;
  assessment_type: string;
  overall_score: number;
  score_band: string | null;
  submitted_at: string | null;
  created_at: string;
  homestay_name: string;
  owner_name: string;
  cluster_name: string;
  assessor_name: string;
  reassessment_flag: number;
  // AI review data (joined)
  ai_score?: number | null;
  ai_confidence?: number | null;
  ai_verdict?: string | null;
  evidence_count?: number;
  // district / block / village from homestay
  district?: string;
  village?: string;
}

interface FilterState {
  search: string;
  status: string;
  district: string;
  cluster: string;
  assessor: string;
  score_band: string;
  ai_confidence: string;
  evidence_pct: string;
  date_from: string;
  date_to: string;
}

const EMPTY_FILTERS: FilterState = {
  search: '', status: '', district: '', cluster: '',
  assessor: '', score_band: '', ai_confidence: '', evidence_pct: '',
  date_from: '', date_to: '',
};

const STATUS_OPTIONS = [
  'Submitted', 'Under Review', 'Approved', 'Approved with Conditions',
  'Rejected', 'Mentor Follow-up Required',
];

const SCORE_BAND_OPTIONS = [
  'Excellent / Market Ready',
  'Good / Ready with Minor Improvements',
  'Moderate / Needs Support Before Promotion',
  'Weak / Major Improvement Required',
  'Not Ready / Intensive Support Required',
];

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
const statusColor = (s: string) => {
  if (s === 'Approved')                        return { bg: Colors.greenLight,  text: Colors.green };
  if (s === 'Approved with Conditions')        return { bg: '#EEF2FF',           text: '#4F46E5' };
  if (s === 'Rejected')                        return { bg: Colors.redLight,    text: Colors.red };
  if (s === 'Under Review')                    return { bg: Colors.blueLight,   text: Colors.blue };
  if (s === 'Mentor Follow-up Required')       return { bg: '#FFF7ED',          text: Colors.orange };
  return { bg: Colors.yellowLight, text: Colors.yellowDark };
};

const bandColor = (b: string | null) => {
  if (!b) return Colors.gray;
  if (b.includes('Excellent'))  return Colors.green;
  if (b.includes('Good'))       return Colors.blue;
  if (b.includes('Moderate'))   return Colors.yellow;
  if (b.includes('Weak'))       return Colors.orange;
  return Colors.red;
};

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const evidencePctFromCount = (n?: number) => Math.min(100, (n ?? 0) * 10);

// ─────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────
export default function AdminAssessmentQueue() {
  const router = useRouter();

  const [items,      setItems]      = useState<QueueItem[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filters,    setFilters]    = useState<FilterState>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [openFilter,  setOpenFilter]  = useState<string | null>(null);

  // Derived unique values for filter dropdowns
  const [districts, setDistricts] = useState<string[]>([]);
  const [clusters,  setClusters]  = useState<string[]>([]);
  const [assessors, setAssessors] = useState<string[]>([]);

  // ── Load ──────────────────────────────────
  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const res = await apiRequest('/api/admin/assessments/queue');
      const data: QueueItem[] = res.data ?? [];
      setItems(data);
      // Build filter dropdown options from data
      setDistricts([...new Set(data.map(d => d.district).filter(Boolean) as string[])].sort());
      setClusters([...new Set(data.map(d => d.cluster_name).filter(Boolean) as string[])].sort());
      setAssessors([...new Set(data.map(d => d.assessor_name).filter(Boolean) as string[])].sort());
    } catch {
      // silent
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Filter logic ──────────────────────────
  const filtered = useMemo(() => {
    return items.filter(item => {
      if (filters.search) {
        const q = filters.search.toLowerCase();
        const match = item.homestay_name?.toLowerCase().includes(q)
          || item.assessment_number?.toLowerCase().includes(q)
          || item.owner_name?.toLowerCase().includes(q)
          || item.assessor_name?.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (filters.status    && item.status       !== filters.status)    return false;
      if (filters.district  && item.district     !== filters.district)  return false;
      if (filters.cluster   && item.cluster_name !== filters.cluster)   return false;
      if (filters.assessor  && item.assessor_name !== filters.assessor) return false;
      if (filters.score_band && item.score_band  !== filters.score_band) return false;

      if (filters.ai_confidence) {
        const conf = item.ai_confidence ?? 0;
        if (filters.ai_confidence === 'high'   && conf < 75) return false;
        if (filters.ai_confidence === 'medium' && (conf < 50 || conf >= 75)) return false;
        if (filters.ai_confidence === 'low'    && conf >= 50) return false;
      }

      if (filters.evidence_pct) {
        const pct = evidencePctFromCount(item.evidence_count);
        if (filters.evidence_pct === '90plus' && pct < 90)  return false;
        if (filters.evidence_pct === '70to89' && (pct < 70 || pct >= 90)) return false;
        if (filters.evidence_pct === 'below70' && pct >= 70) return false;
      }

      if (filters.date_from && item.submitted_at) {
        if (new Date(item.submitted_at) < new Date(filters.date_from)) return false;
      }
      if (filters.date_to && item.submitted_at) {
        if (new Date(item.submitted_at) > new Date(filters.date_to + 'T23:59:59')) return false;
      }

      return true;
    });
  }, [items, filters]);

  const activeFilterCount = useMemo(() =>
    Object.entries(filters).filter(([k, v]) => k !== 'search' && v !== '').length,
  [filters]);

  const clearFilters = () => setFilters(EMPTY_FILTERS);

  const setFilter = (key: keyof FilterState, value: string) =>
    setFilters(prev => ({ ...prev, [key]: value }));

  // ── KPI counts ───────────────────────────
  const kpis = useMemo(() => ({
    total:       items.length,
    submitted:   items.filter(i => i.status === 'Submitted').length,
    underReview: items.filter(i => i.status === 'Under Review').length,
    approved:    items.filter(i => i.status?.startsWith('Approved')).length,
    returned:    items.filter(i => i.reassessment_flag === 1).length,
  }), [items]);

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

        {/* ── PAGE HEADER ── */}
        <View style={S.pageHeader}>
          <View>
            <Text style={S.pageTitle}>Assessment Queue</Text>
            <Text style={S.pageSubtitle}>Review and score submitted homestay assessments</Text>
          </View>
        </View>

        {/* ── KPI STRIP ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, marginBottom: 20 }}>
          <KpiCard label="Total"         value={kpis.total}       />
          <KpiCard label="Pending Review" value={kpis.submitted}  color={Colors.yellowDark} />
          <KpiCard label="Under Review"  value={kpis.underReview} color={Colors.blue} />
          <KpiCard label="Approved"      value={kpis.approved}    color={Colors.green} />
          <KpiCard label="Reassessment"  value={kpis.returned}    color={Colors.orange} />
        </ScrollView>

        {/* ── SEARCH + FILTER BAR ── */}
        <View style={S.searchBar}>
          <View style={S.searchInput}>
            <Ionicons name="search-outline" size={16} color={Colors.gray} />
            <TextInput
              style={{ flex: 1, fontSize: 13, color: Colors.dark, marginLeft: 8 }}
              placeholder="Search by homestay, assessment ID, owner, or assessor…"
              placeholderTextColor={Colors.grayLight}
              value={filters.search}
              onChangeText={v => setFilter('search', v)}
            />
            {filters.search ? (
              <Pressable onPress={() => setFilter('search', '')} hitSlop={8}>
                <Ionicons name="close" size={14} color={Colors.gray} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            style={[S.filterToggleBtn, showFilters && S.filterToggleBtnActive]}
            onPress={() => setShowFilters(v => !v)}
          >
            <Ionicons name="options-outline" size={16}
              color={showFilters ? Colors.white : Colors.dark} />
            <Text style={[S.filterToggleTxt, showFilters && { color: Colors.white }]}>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Text>
          </Pressable>

          {activeFilterCount > 0 && (
            <Pressable style={S.clearBtn} onPress={clearFilters}>
              <Ionicons name="close-circle" size={14} color={Colors.red} />
              <Text style={S.clearBtnTxt}>Clear</Text>
            </Pressable>
          )}
        </View>

        {/* ── FILTER PANEL ── */}
        {showFilters && (
          <View style={S.filterPanel}>
            <View style={S.filterGrid}>

              <FilterDropdown
                id="status"
                openFilter={openFilter}
                setOpenFilter={setOpenFilter}
                label="Status"
                value={filters.status}
                options={['', ...STATUS_OPTIONS]}
                labels={['All statuses', ...STATUS_OPTIONS]}
                onChange={v => setFilter('status', v)}
              />

              <FilterDropdown
                id="district"
                openFilter={openFilter}
                setOpenFilter={setOpenFilter}
                label="District"
                value={filters.district}
                options={['', ...districts]}
                labels={['All districts', ...districts]}
                onChange={v => setFilter('district', v)}
              />

              <FilterDropdown
                id="cluster"
                openFilter={openFilter}
                setOpenFilter={setOpenFilter}
                label="Cluster"
                value={filters.cluster}
                options={['', ...clusters]}
                labels={['All clusters', ...clusters]}
                onChange={v => setFilter('cluster', v)}
              />

              <FilterDropdown
                id="assessor"
                openFilter={openFilter}
                setOpenFilter={setOpenFilter}
                label="Assessor"
                value={filters.assessor}
                options={['', ...assessors]}
                labels={['All assessors', ...assessors]}
                onChange={v => setFilter('assessor', v)}
              />

              <FilterDropdown
                id="score_band"
                openFilter={openFilter}
                setOpenFilter={setOpenFilter}
                label="Score Band"
                value={filters.score_band}
                options={['', ...SCORE_BAND_OPTIONS]}
                labels={['All bands', ...SCORE_BAND_OPTIONS.map(b => b.split(' /')[0])]}
                onChange={v => setFilter('score_band', v)}
              />

              <FilterDropdown
                id="ai_confidence"
                openFilter={openFilter}
                setOpenFilter={setOpenFilter}
                label="AI Confidence"
                value={filters.ai_confidence}
                options={['', 'high', 'medium', 'low']}
                labels={['Any confidence', 'High (75%+)', 'Medium (50–74%)', 'Low (<50%)']}
                onChange={v => setFilter('ai_confidence', v)}
              />

              <FilterDropdown
                id="evidence_pct"
                openFilter={openFilter}
                setOpenFilter={setOpenFilter}
                label="Evidence %"
                value={filters.evidence_pct}
                options={['', '90plus', '70to89', 'below70']}
                labels={['Any evidence level', '90% and above', '70–89%', 'Below 70%']}
                onChange={v => setFilter('evidence_pct', v)}
              />

              <View style={{ flex: 1, minWidth: 180 }}>
                <Text style={S.filterLabel}>Date From</Text>
                <TextInput style={S.filterInput}
                  placeholder="YYYY-MM-DD"
                  value={filters.date_from}
                  onChangeText={v => setFilter('date_from', v)}
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              <View style={{ flex: 1, minWidth: 180 }}>
                <Text style={S.filterLabel}>Date To</Text>
                <TextInput style={S.filterInput}
                  placeholder="YYYY-MM-DD"
                  value={filters.date_to}
                  onChangeText={v => setFilter('date_to', v)}
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

            </View>
          </View>
        )}

        {/* ── RESULTS COUNT ── */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 8 }}>
          <Text style={{ fontSize: 13, color: Colors.gray, fontWeight: '500' }}>
            {loading ? 'Loading…' : `${filtered.length} assessment${filtered.length !== 1 ? 's' : ''}`}
            {activeFilterCount > 0 || filters.search ? ` matching filters` : ''}
          </Text>
        </View>

        {/* ── TABLE ── */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} />
        ) : filtered.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="clipboard-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>No assessments found</Text>
            <Text style={globalStyles.emptyDesc}>
              {activeFilterCount > 0 ? 'Try adjusting your filters.' : 'No submitted assessments yet.'}
            </Text>
            {activeFilterCount > 0 && (
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { marginTop: 16 }]} onPress={clearFilters}>
                <Text style={globalStyles.btnOutlineText}>Clear Filters</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={[globalStyles.card, { padding: 0 }]}>
            {/* Table header */}
            <View style={S.tblHead}>
              <Text style={[S.th, { flex: 3 }]}>Homestay</Text>
              <Text style={[S.th, { flex: 2 }]}>Assessor / Cluster</Text>
              <Text style={[S.th, { flex: 1, textAlign: 'center' }]}>Status</Text>
              <Text style={[S.th, { width: 80, textAlign: 'center' }]}>Evidence</Text>
              <Text style={[S.th, { width: 80, textAlign: 'center' }]}>AI</Text>
              <Text style={[S.th, { width: 80, textAlign: 'center' }]}>Score</Text>
              <Text style={[S.th, { flex: 1, textAlign: 'right' }]}>Submitted</Text>
              <Text style={[S.th, { width: 120, textAlign: 'center' }]}>Actions</Text>
            </View>

            {filtered.map((item, idx) => {
              const sc   = statusColor(item.status);
              const evPct = evidencePctFromCount(item.evidence_count);
              const evColor = evPct >= 90 ? Colors.green : evPct >= 70 ? Colors.orange : Colors.red;
              const aiColor = (item.ai_confidence ?? 0) >= 75 ? Colors.green
                : (item.ai_confidence ?? 0) >= 50 ? Colors.orange : Colors.red;
              const scoreColor = bandColor(item.score_band);

              return (
                <View
                  key={item.id}
                  style={[S.tblRow, idx === filtered.length - 1 && { borderBottomWidth: 0 }]}
                >
                  {/* Homestay */}
                  <View style={[S.td, { flex: 3 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                      {item.reassessment_flag === 1 && (
                        <Ionicons name="refresh-circle" size={13} color={Colors.orange} />
                      )}
                      <Text style={S.cellTitle} numberOfLines={1}>{item.homestay_name}</Text>
                    </View>
                    <Text style={S.cellSub}>{item.assessment_number}</Text>
                    <Text style={S.cellSub}>{item.owner_name}</Text>
                  </View>

                  {/* Assessor / Cluster */}
                  <View style={[S.td, { flex: 2 }]}>
                    <Text style={S.cellText} numberOfLines={1}>{item.assessor_name}</Text>
                    <Text style={S.cellSub}  numberOfLines={1}>{item.cluster_name}</Text>
                    {item.district && <Text style={S.cellSub}>{item.district}</Text>}
                  </View>

                  {/* Status */}
                  <View style={[S.td, { flex: 1, alignItems: 'center' }]}>
                    <View style={[S.badge, { backgroundColor: sc.bg }]}>
                      <Text style={[S.badgeText, { color: sc.text }]} numberOfLines={2}>
                        {item.status}
                      </Text>
                    </View>
                  </View>

                  {/* Evidence */}
                  <View style={[S.td, { width: 80, alignItems: 'center' }]}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: evColor }}>{evPct}%</Text>
                    <Text style={S.cellSub}>{item.evidence_count ?? 0} photos</Text>
                  </View>

                  {/* AI */}
                  <View style={[S.td, { width: 80, alignItems: 'center' }]}>
                    {item.ai_confidence != null ? (
                      <>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: aiColor }}>
                          {item.ai_confidence}%
                        </Text>
                        <Text style={S.cellSub}>
                          {(item.ai_confidence ?? 0) >= 75 ? 'High' : (item.ai_confidence ?? 0) >= 50 ? 'Med' : 'Low'}
                        </Text>
                      </>
                    ) : (
                      <Text style={S.cellSub}>—</Text>
                    )}
                  </View>

                  {/* Score */}
                  <View style={[S.td, { width: 80, alignItems: 'center' }]}>
                    {item.overall_score > 0 ? (
                      <>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: scoreColor }}>
                          {item.overall_score}%
                        </Text>
                        {item.score_band && (
                          <Text style={[S.cellSub, { color: scoreColor }]} numberOfLines={2}>
                            {item.score_band.split(' /')[0]}
                          </Text>
                        )}
                      </>
                    ) : (
                      <Text style={S.cellSub}>—</Text>
                    )}
                  </View>

                  {/* Submitted */}
                  <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                    <Text style={S.cellText}>{fmtDate(item.submitted_at)}</Text>
                    <Text style={S.cellSub}>{item.assessment_type}</Text>
                  </View>

                  {/* Actions */}
                  <View style={[S.td, { width: 120, alignItems: 'center', flexDirection: 'row', gap: 6 }]}>
                    <Pressable
                      style={S.actionBtn}
                      onPress={() => router.push({
                        pathname: '/admin/assessment-review' as any,
                        params: { id: String(item.id) },
                      })}
                    >
                      <Ionicons name="eye-outline" size={14} color={Colors.dark} />
                      <Text style={S.actionBtnText}>Review</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </AppShell>
  );
}

// ─────────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────────

const KpiCard = ({ label, value, color = Colors.dark }: { label: string; value: number; color?: string }) => (
  <View style={S.kpiCard}>
    <Text style={S.kpiLabel}>{label}</Text>
    <Text style={[S.kpiValue, { color }]}>{value}</Text>
  </View>
);

const FilterDropdown = ({
  id, openFilter, setOpenFilter, label, value, options, labels, onChange,
}: {
  id: string;
  openFilter: string | null;
  setOpenFilter: (v: string | null) => void;
  label: string;
  value: string;
  options: string[];
  labels: string[];
  onChange: (v: string) => void;
}) => {
  const open = openFilter === id;
  const displayLabel = labels[options.indexOf(value)] ?? value;
  const triggerRef = React.useRef<View>(null);
  const [dropPos, setDropPos] = React.useState({ top: 0, left: 0, width: 0 });

  const openDropdown = () => {
    triggerRef.current?.measureInWindow((x, y, w, h) => {
      setDropPos({ top: y + h + 4, left: x, width: w });
      setOpenFilter(id);
    });
  };

  return (
    <View style={{ flex: 1, minWidth: 180 }}>
      <Text style={S.filterLabel}>{label}</Text>
      <Pressable
        ref={triggerRef as any}
        style={[S.filterInput, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
        onPress={open ? () => setOpenFilter(null) : openDropdown}
      >
        <Text style={{ fontSize: 13, color: value ? Colors.dark : Colors.gray, flex: 1 }} numberOfLines={1}>
          {displayLabel || labels[0]}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={Colors.gray} />
      </Pressable>

      {/* Modal-based dropdown — floats above all content, no z-index/overflow issues */}
      <Modal
        visible={open}
        transparent
        animationType="none"
        onRequestClose={() => setOpenFilter(null)}
      >
        <Pressable style={{ flex: 1 }} onPress={() => setOpenFilter(null)}>
          <View
            style={[
              S.dropdownList,
              {
                position: 'absolute',
                top: dropPos.top,
                left: dropPos.left,
                width: Math.max(dropPos.width, 220),
              },
            ]}
          >
            <ScrollView
              style={{ maxHeight: 240 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {options.map((opt, i) => (
                <Pressable
                  key={opt || '_all'}
                  style={[S.dropdownItem, value === opt && S.dropdownItemActive]}
                  onPress={() => { onChange(opt); setOpenFilter(null); }}
                >
                  <Text style={[S.dropdownItemText, value === opt && { color: Colors.orange, fontWeight: '700' }]}>
                    {labels[i]}
                  </Text>
                  {value === opt && <Ionicons name="checkmark" size={12} color={Colors.orange} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const S = StyleSheet.create({
  pageHeader:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  pageTitle:          { fontSize: 24, fontWeight: '800', color: Colors.dark, marginBottom: 2 },
  pageSubtitle:       { fontSize: 13, color: Colors.gray },
  kpiCard:            { backgroundColor: Colors.white, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, minWidth: 140 },
  kpiLabel:           { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  kpiValue:           { fontSize: 28, fontWeight: '800', color: Colors.dark },
  searchBar:          { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  searchInput:        { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  filterToggleBtn:    { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, backgroundColor: Colors.white },
  filterToggleBtnActive: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  filterToggleTxt:    { fontSize: 13, fontWeight: '600', color: Colors.dark },
  clearBtn:           { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 10 },
  clearBtnTxt:        { fontSize: 12, fontWeight: '600', color: Colors.red },
  filterPanel:        { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, padding: 16, marginBottom: 16 },
  filterGrid:         { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  filterLabel:        { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6 },
  filterInput:        { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, color: Colors.dark, backgroundColor: Colors.bg },
  dropdownList:       { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 8 },
  dropdownItem:       { paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: Colors.bg },
  dropdownItemActive: { backgroundColor: Colors.orangeLight },
  dropdownItemText:   { fontSize: 13, color: Colors.dark },
  tblHead:            { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:                 { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4, paddingRight: 8 },
  tblRow:             { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td:                 { paddingRight: 10, justifyContent: 'center' },
  cellTitle:          { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  cellText:           { fontSize: 13, color: Colors.dark },
  cellSub:            { fontSize: 11, color: Colors.gray, marginTop: 1 },
  badge:              { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: 'center' },
  badgeText:          { fontSize: 10, fontWeight: '700', textAlign: 'center' },
  actionBtn:          { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: Colors.border, borderRadius: 7 },
  actionBtnText:      { fontSize: 11, fontWeight: '700', color: Colors.dark },
});