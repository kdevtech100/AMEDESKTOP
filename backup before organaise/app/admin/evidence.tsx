import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
  fetchAIReview,
  fetchEvidenceDetail,
  fetchEvidenceQueue,
  reviewEvidence,
  runAIReview,
} from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

// ── TYPES ──────────────────────────────────────────────────
interface EvidenceRow {
  id: number;
  assessment_number: string;
  assessment_type: string;
  review_status: string;
  homestay_id: number;
  homestay_name: string;
  district?: string;
  homestay_status: string;
  evidence_count: number;
  evidence_total: number;
  cluster_name?: string;
  village_name?: string;
  assessor_id: number;
  assessor_name: string;
  media_count: number;
  ai_path: string;
  ai_status: 'clear' | 'warning' | 'danger' | 'none';
  submitted_at?: string;
}

interface EvidenceDetail extends EvidenceRow {
  owner_name?: string;
  assessor_email?: string;
  overall_score: number;
  score_band?: string;
  media: Array<{
    id: number;
    media_type: string;
    file_path: string;
    url: string;
    field_label?: string;
    field_type?: string;
    gps_lat?: string;
    gps_lng?: string;
    captured_at?: string;
  }>;
}

type ModalType = 'none' | 'manual_review' | 'update_status' | 'review_evidence';

// ── HELPERS ────────────────────────────────────────────────
const reviewStatusLabel = (s: string) => {
  if (s === 'Submitted') return { label: 'Submitted', color: Colors.blue };
  if (s === 'Under Review') return { label: 'Under Review', color: Colors.orange };
  if (s === 'Approved') return { label: 'Approved', color: Colors.green };
  if (s === 'Rejected') return { label: 'Rejected', color: Colors.red };
  return { label: s, color: Colors.gray };
};

// ── MAIN COMPONENT ─────────────────────────────────────────
export default function AdminEvidence() {
  const router = useRouter();

  const [rows, setRows] = useState<EvidenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [activeModal, setActiveModal] = useState<ModalType>('none');
  const [selectedRow, setSelectedRow] = useState<EvidenceRow | null>(null);
  const [detailData, setDetailData] = useState<EvidenceDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [aiReview, setAiReview] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Filter state
  const [filterDistrict, setFilterDistrict] = useState('');
  const [filterAssessor, setFilterAssessor] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [districts, setDistricts] = useState<string[]>([]);
  const [assessors, setAssessors] = useState<{ id: number; name: string }[]>([]);

  // Filter picker sub-modal
  const [filterModal, setFilterModal] = useState<{
    visible: boolean; field: string; options: string[]; current: string;
  }>({ visible: false, field: '', options: [], current: '' });

  // Decision form state
  const [reviewDecision, setReviewDecision] = useState<{
    status: string; review_notes: string; homestay_status: string;
  }>({ status: 'Approved', review_notes: '', homestay_status: '' });

  // Manual review form
  const [manualForm, setManualForm] = useState({ trigger: 'AI low confidence', decision: 'Field revisit required', notes: '' });

  // ── LOAD ───────────────────────────────────────────────────
  useEffect(() => { load(); }, [filterDistrict, filterAssessor, filterStatus]);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const params: any = {};
      if (filterDistrict) params.district = filterDistrict;
      if (filterAssessor) params.assessor_id = Number(filterAssessor);
      if (filterStatus) params.review_status = filterStatus;
      const res = await fetchEvidenceQueue(params);
      setRows(res.data ?? []);
      if (res.districts) setDistricts(res.districts);
      if (res.assessors) setAssessors(res.assessors);
    } catch {
      Alert.alert('Error', 'Failed to load evidence queue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filterDistrict, filterAssessor, filterStatus]);

  // ── OPEN REVIEW EVIDENCE MODAL ─────────────────────────────
  const handleReviewClick = async (row: EvidenceRow) => {
    setSelectedRow(row);
    setReviewDecision({ status: 'Approved', review_notes: '', homestay_status: '' });
    setActiveModal('review_evidence');
    setDetailLoading(true);
    setDetailData(null);
    setAiReview(null);

    // Load evidence detail — must succeed
    try {
      const detailRes = await fetchEvidenceDetail(row.id);
      setDetailData(detailRes.data);
    } catch {
      Alert.alert('Error', 'Failed to load evidence details.');
    } finally {
      setDetailLoading(false);
    }

    // Load existing AI review silently — 404 or empty is expected and normal
    try {
      const aiRes = await fetchAIReview(row.id);
      const review = aiRes?.data;
      // Only set as truthy if the review has actual content
      setAiReview(
        review && (review.summary || review.items?.length > 0 || review.overall_verdict)
          ? review
          : null
      );
    } catch {
      setAiReview(null); // no review yet — Run button will show
    }
  };

  // ── RUN AI REVIEW ON DEMAND ───────────────────────────────
  const handleRunAI = async () => {
    if (!selectedRow) return;
    setAiLoading(true);
    try {
      const res = await runAIReview(selectedRow.id);
      setAiReview(res.data);
      Alert.alert('✅ AI Review Complete', res.data?.summary ?? 'Review done.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'AI review failed.');
    } finally {
      setAiLoading(false);
    }
  };

  // ── OPEN MANUAL REVIEW MODAL ───────────────────────────────
  const handleManualReviewClick = (row: EvidenceRow) => {
    setSelectedRow(row);
    setManualForm({ trigger: 'AI low confidence', decision: 'Field revisit required', notes: '' });
    setActiveModal('manual_review');
  };

  // ── OPEN UPDATE STATUS MODAL ───────────────────────────────
  const handleUpdateStatusClick = (row: EvidenceRow) => {
    setSelectedRow(row);
    setReviewDecision({ status: 'Approved', review_notes: '', homestay_status: 'Market Ready' });
    setActiveModal('update_status');
  };

  // ── SAVE REVIEW EVIDENCE ───────────────────────────────────
  const handleSubmitReview = async () => {
    if (!selectedRow) return;
    setSaving(true);
    try {
      await reviewEvidence(selectedRow.id, {
        status: reviewDecision.status as any,
        review_notes: reviewDecision.review_notes || undefined,
        homestay_status: reviewDecision.homestay_status || undefined,
      });
      setActiveModal('none');
      setRows(prev => prev.map(r => r.id === selectedRow.id
        ? { ...r, review_status: reviewDecision.status } : r));
      Alert.alert('✅ Saved', `Assessment marked as ${reviewDecision.status}.`);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save review.');
    } finally {
      setSaving(false);
    }
  };

  // ── SAVE MANUAL REVIEW ─────────────────────────────────────
  const handleSaveManualReview = async () => {
    if (!selectedRow) return;
    setSaving(true);
    try {
      await reviewEvidence(selectedRow.id, {
        status: 'Under Review',
        review_notes: `Trigger: ${manualForm.trigger}. Decision: ${manualForm.decision}. ${manualForm.notes}`.trim(),
      });
      setActiveModal('none');
      setRows(prev => prev.map(r => r.id === selectedRow.id
        ? { ...r, review_status: 'Under Review' } : r));
      Alert.alert('✅ Saved', 'Manual review decision recorded.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  // ── SAVE UPDATE STATUS ─────────────────────────────────────
  const handleSaveUpdateStatus = async () => {
    if (!selectedRow) return;
    setSaving(true);
    try {
      await reviewEvidence(selectedRow.id, {
        status: reviewDecision.status as any,
        review_notes: reviewDecision.review_notes || undefined,
        homestay_status: reviewDecision.homestay_status || undefined,
      });
      setActiveModal('none');
      setRows(prev => prev.map(r => r.id === selectedRow.id
        ? { ...r, review_status: reviewDecision.status } : r));
      Alert.alert('✅ Saved', 'Status classification saved.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const closeModal = () => {
    setActiveModal('none');
    setDetailData(null);
    setSelectedRow(null);
    setAiReview(null);
  };

  // ── FILTER CHIPS ───────────────────────────────────────────
  const districtLabel = filterDistrict ? `District: ${filterDistrict}` : 'District: All';
  const assessorLabel = filterAssessor ? `Assessor: ${assessors.find(a => String(a.id) === filterAssessor)?.name ?? filterAssessor}` : 'Assessor: All';
  const statusLabel = filterStatus ? `Status: ${filterStatus}` : 'Review Status: All';
  // ── RENDER ─────────────────────────────────────────────────
  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      >
        {/* ACTION STRIP */}
        <View style={styles.headerActions}>
          <Pressable
            style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
            onPress={() => {
              // open first row needing manual review, or show empty manual modal
              const manualRow = rows.find(r => r.ai_status === 'warning' || r.ai_status === 'danger');
              if (manualRow) handleManualReviewClick(manualRow);
              else { setSelectedRow(null); setManualForm({ trigger: 'AI low confidence', decision: 'Field revisit required', notes: '' }); setActiveModal('manual_review'); }
            }}
          >
            <Text style={globalStyles.btnOutlineText}>Open Manual Review Queue</Text>
          </Pressable>
        </View>

        {/* MAIN DATA TABLE */}
        <View style={[globalStyles.card, { padding: 0, marginBottom: 40 }]}>
          {/* Filter strip */}
          <View style={styles.filterStrip}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}>
              <FilterChip
                label={districtLabel}
                active={!!filterDistrict}
                onPress={() => setFilterModal({ visible: true, field: 'district', options: ['', ...districts], current: filterDistrict })}
              />
              <FilterChip
                label={assessorLabel}
                active={!!filterAssessor}
                onPress={() => setFilterModal({ visible: true, field: 'assessor', options: ['', ...assessors.map(a => String(a.id))], current: filterAssessor })}
              />
              <FilterChip
                label={statusLabel}
                active={!!filterStatus}
                onPress={() => setFilterModal({ visible: true, field: 'status', options: ['', 'Submitted', 'Under Review', 'Approved', 'Rejected'], current: filterStatus })}
              />

            </ScrollView>
          </View>

          {loading ? (
            <ActivityIndicator color={Colors.orange} style={{ margin: 40 }} />
          ) : rows.length === 0 ? (
            <View style={[globalStyles.emptyState, { margin: 20 }]}>
              <Ionicons name="images-outline" size={44} color={Colors.grayLight} />
              <Text style={globalStyles.emptyTitle}>No evidence to review</Text>
              <Text style={globalStyles.emptyDesc}>Submitted assessments with media will appear here.</Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={{ minWidth: 1150 }}>
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableHeaderCell, { width: 220 }]}>Homestay / Assessor</Text>
                  <Text style={[styles.tableHeaderCell, { width: 180 }]}>Location</Text>
                  <Text style={[styles.tableHeaderCell, { width: 100 }]}>Evidence</Text>
                  <Text style={[styles.tableHeaderCell, { width: 180 }]}>Operational proof</Text>
                  <Text style={[styles.tableHeaderCell, { width: 180 }]}>AI / manual path</Text>
                  <Text style={[styles.tableHeaderCell, { width: 260 }]}>Action</Text>
                </View>

                {rows.map((row, idx) => {
                  const evidenceStr = row.evidence_total > 0
                    ? `${row.evidence_count}/${row.evidence_total}`
                    : `${row.media_count} files`;
                  const proofStr = buildProofString(row);
                  return (
                    <TableRow
                      key={row.id}
                      title={row.homestay_name}
                      assessor={`${row.assessor_name}${row.cluster_name ? ` · ${row.cluster_name}` : ''}`}
                      location={[row.district, row.village_name].filter(Boolean).join(' / ') || '—'}
                      evidence={evidenceStr}
                      proof={proofStr}
                      aiPath={row.ai_path}
                      aiStatus={row.ai_status}

                      onReview={() => handleReviewClick(row)}
                      onManualReview={() => handleManualReviewClick(row)}
                      onUpdateStatus={() => handleUpdateStatusClick(row)}
                      isLast={idx === rows.length - 1}
                    />
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>
      </ScrollView>

      {/* ═══════════════════════════════════════════
          MODALS ENGINE
      ═══════════════════════════════════════════ */}
      <Modal
        visible={activeModal !== 'none'}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={closeModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>

            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {activeModal === 'manual_review' ? 'Manual Review Decision' :
                  activeModal === 'update_status' ? 'Mark Operational / Non-operational' :
                    'Review AI Evidence'}
              </Text>
              <Pressable onPress={closeModal} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

              {/* ── 1. MANUAL REVIEW ── */}
              {activeModal === 'manual_review' && (
                <View>
                  {selectedRow && (
                    <View style={styles.modalContextBanner}>
                      <Text style={styles.modalContextTitle}>{selectedRow.homestay_name}</Text>
                      <Text style={styles.modalContextSub}>{selectedRow.assessor_name} · {selectedRow.assessment_number}</Text>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <SelectRow
                        label="Trigger"
                        value={manualForm.trigger}
                        options={['AI low confidence', 'Assessor flagged', 'Missing evidence', 'GPS mismatch', 'Admin initiated']}
                        onSelect={v => setManualForm(f => ({ ...f, trigger: v }))}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SelectRow
                        label="Decision"
                        value={manualForm.decision}
                        options={['Field revisit required', 'Request more photos', 'Approve with note', 'Reject', 'Escalate']}
                        onSelect={v => setManualForm(f => ({ ...f, decision: v }))}
                      />
                    </View>
                  </View>

                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Review note</Text>
                    <TextInput
                      style={[globalStyles.input, { height: 100, textAlignVertical: 'top' }]}
                      multiline
                      numberOfLines={4}
                      value={manualForm.notes}
                      onChangeText={v => setManualForm(f => ({ ...f, notes: v }))}
                      placeholder="Use when AI is not sure, or when assessor explicitly marks manual review."
                      placeholderTextColor={Colors.grayLight}
                    />
                  </View>
                </View>
              )}

              {/* ── 2. UPDATE STATUS ── */}
              {activeModal === 'update_status' && (
                <View>
                  {selectedRow && (
                    <View style={styles.modalContextBanner}>
                      <Text style={styles.modalContextTitle}>{selectedRow.homestay_name}</Text>
                      <Text style={styles.modalContextSub}>{selectedRow.assessor_name} · {selectedRow.assessment_number}</Text>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <SelectRow
                        label="Status"
                        value={reviewDecision.status}
                        options={['Approved', 'Under Review', 'Rejected']}
                        onSelect={v => setReviewDecision(d => ({ ...d, status: v }))}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <SelectRow
                        label="Homestay Status"
                        value={reviewDecision.homestay_status || 'No change'}
                        options={['No change', 'Market Ready', 'Pending', 'Non-operational', 'Correction']}
                        onSelect={v => setReviewDecision(d => ({ ...d, homestay_status: v === 'No change' ? '' : v }))}
                      />
                    </View>
                  </View>

                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Decision note</Text>
                    <TextInput
                      style={[globalStyles.input, { height: 100, textAlignVertical: 'top' }]}
                      multiline
                      numberOfLines={4}
                      value={reviewDecision.review_notes}
                      onChangeText={v => setReviewDecision(d => ({ ...d, review_notes: v }))}
                      placeholder="Board, visitor register and guest room proof verified. Keep 6-month support open for experience packaging and digital visibility."
                      placeholderTextColor={Colors.grayLight}
                    />
                  </View>
                </View>
              )}

              {/* ── 3. REVIEW EVIDENCE ── */}
              {activeModal === 'review_evidence' && (
                <View>
                  {selectedRow && (
                    <View style={{ marginBottom: 20 }}>
                      <Text style={{ fontSize: 18, fontWeight: '800', color: Colors.dark }}>{selectedRow.homestay_name}</Text>
                      <Text style={{ fontSize: 13, color: Colors.gray, marginTop: 2 }}>Assessor: {selectedRow.assessor_name}</Text>
                    </View>
                  )}

                  {/* AI Review header + run button */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase' }}>
                      AI Evidence Analysis
                    </Text>
                    {!aiReview && !aiLoading && !detailLoading && (
                      <Pressable
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.blueLight, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                        onPress={handleRunAI}
                      >
                        <Ionicons name="sparkles-outline" size={13} color={Colors.blue} />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.blue }}>Run AI Review</Text>
                      </Pressable>
                    )}
                    {aiLoading && <ActivityIndicator color={Colors.blue} size="small" />}
                  </View>

                  {/* AI overall verdict banner — shown when review exists */}
                  {aiReview && (
                    <View style={[styles.aiResultBox, {
                      marginBottom: 14, width: '100%',
                      backgroundColor: aiReview.overall_verdict === 'pass'
                        ? Colors.greenLight
                        : aiReview.overall_verdict === 'fail'
                          ? Colors.redLight
                          : Colors.yellowLight,
                    }]}>
                      <Ionicons
                        name={aiReview.overall_verdict === 'pass' ? 'checkmark-circle' : aiReview.overall_verdict === 'fail' ? 'close-circle' : 'warning'}
                        size={18}
                        color={aiReview.overall_verdict === 'pass' ? Colors.green : aiReview.overall_verdict === 'fail' ? Colors.red : Colors.yellowDark}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.aiResultText, {
                          color: aiReview.overall_verdict === 'pass' ? Colors.green : aiReview.overall_verdict === 'fail' ? Colors.red : Colors.yellowDark,
                          marginBottom: 2,
                        }]}>
                          {(aiReview.overall_verdict ?? '').toUpperCase()} · Confidence {aiReview.overall_confidence ?? '—'}%
                        </Text>
                        {aiReview.summary ? (
                          <Text style={{ fontSize: 11, color: Colors.dark, lineHeight: 16 }}>{aiReview.summary}</Text>
                        ) : null}
                      </View>
                    </View>
                  )}

                  {detailLoading ? (
                    <ActivityIndicator color={Colors.orange} style={{ marginVertical: 30 }} />
                  ) : detailData && detailData.media.length > 0 ? (
                    detailData.media.map((item) => {
                      // Find the AI item for this media file
                      const aiItem = aiReview?.items?.find((i: any) => i.media_id === item.id);
                      const hasAI = !!aiItem;
                      const isValid = aiItem?.is_valid;
                      const verdict = aiItem?.verdict ?? null;
                      const aiBg = !hasAI ? Colors.blueLight
                        : verdict === 'pass' ? Colors.greenLight
                          : verdict === 'fail' ? Colors.redLight
                            : Colors.yellowLight;
                      const aiColor = !hasAI ? Colors.blue
                        : verdict === 'pass' ? Colors.green
                          : verdict === 'fail' ? Colors.red
                            : Colors.yellowDark;
                      return (
                        <View key={item.id} style={styles.evidenceCard}>
                          <Image source={{ uri: item.url }} style={styles.evidenceImg} />
                          <View style={styles.evidenceDetails}>
                            <Text style={styles.evidenceLabel}>{item.field_label ?? item.media_type}</Text>
                            <View style={[styles.aiResultBox, { backgroundColor: aiBg }]}>
                              <Ionicons
                                name={!hasAI ? 'cloud-outline' : verdict === 'pass' ? 'checkmark-circle' : verdict === 'fail' ? 'close-circle' : 'warning'}
                                size={16}
                                color={aiColor}
                              />
                              <Text style={[styles.aiResultText, { color: aiColor }]}>
                                {hasAI
                                  ? `Confidence ${aiItem.confidence ?? '—'}% – ${aiItem.observation ?? verdict}`
                                  : `${item.media_type} · ${item.captured_at ? new Date(item.captured_at).toLocaleDateString('en-IN') : 'Uploaded'}`
                                }
                              </Text>
                            </View>
                            {(item.gps_lat && item.gps_lng) && (
                              <Text style={{ fontSize: 10, color: Colors.gray, marginTop: 4 }}>
                                📍 {parseFloat(item.gps_lat).toFixed(4)}, {parseFloat(item.gps_lng).toFixed(4)}
                              </Text>
                            )}
                          </View>
                        </View>
                      );
                    })
                  ) : !detailLoading && (
                    <View style={[globalStyles.emptyState, { padding: 20 }]}>
                      <Text style={globalStyles.emptyDesc}>No media files found for this assessment.</Text>
                    </View>
                  )}

                  {/* Admin Decision */}
                  <View style={{ marginTop: 24, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 20 }}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase', marginBottom: 12 }}>
                      Admin Decision
                    </Text>

                    <SelectRow
                      label="Verification Status"
                      value={reviewDecision.status}
                      options={['Approved', 'Under Review', 'Rejected']}
                      onSelect={v => setReviewDecision(d => ({ ...d, status: v }))}
                    />

                    <SelectRow
                      label="Update Homestay Status"
                      value={reviewDecision.homestay_status || 'No change'}
                      options={['No change', 'Market Ready', 'Pending', 'Non-operational', 'Correction']}
                      onSelect={v => setReviewDecision(d => ({ ...d, homestay_status: v === 'No change' ? '' : v }))}
                    />

                    <View style={globalStyles.formGroup}>
                      <Text style={globalStyles.label}>Admin Notes / Feedback</Text>
                      <TextInput
                        style={[globalStyles.input, { height: 80, textAlignVertical: 'top' }]}
                        multiline
                        value={reviewDecision.review_notes}
                        onChangeText={v => setReviewDecision(d => ({ ...d, review_notes: v }))}
                        placeholder="Add notes if overriding AI or requesting field correction..."
                        placeholderTextColor={Colors.grayLight}
                      />
                    </View>
                  </View>
                </View>
              )}

            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]}
                onPress={
                  activeModal === 'manual_review' ? handleSaveManualReview :
                    activeModal === 'update_status' ? handleSaveUpdateStatus :
                      handleSubmitReview
                }
                disabled={saving}
              >
                {saving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>
                    {activeModal === 'manual_review' ? 'Save Decision' :
                      activeModal === 'update_status' ? 'Save Classification' :
                        'Submit Review'}
                  </Text>
                }
              </Pressable>
            </View>

          </View>
        </View>
      </Modal>

      {/* ── FILTER PICKER MODAL ── */}
      <Modal
        visible={filterModal.visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setFilterModal(m => ({ ...m, visible: false }))}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: 420 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {filterModal.field === 'district' ? 'Filter by District' :
                  filterModal.field === 'assessor' ? 'Filter by Assessor' :
                    filterModal.field === 'status' ? 'Filter by Review Status' :
                      'Filter by Review Status'}
              </Text>
              <Pressable onPress={() => setFilterModal(m => ({ ...m, visible: false }))} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>
            <ScrollView style={{ padding: 16 }}>
              {filterModal.options.map((opt, i) => {
                const displayOpt = filterModal.field === 'assessor'
                  ? (opt === '' ? 'All Assessors' : assessors.find(a => String(a.id) === opt)?.name ?? opt)
                  : (opt === '' ? `All ${filterModal.field === 'district' ? 'Districts' : filterModal.field === 'status' ? 'Statuses' : 'Sync States'}` : opt.replace('_', ' '));
                const isCurrent = filterModal.current === opt;
                return (
                  <Pressable
                    key={i}
                    style={[styles.filterPickerRow]}
                    onPress={() => {
                      if (filterModal.field === 'district') setFilterDistrict(opt);
                      if (filterModal.field === 'assessor') setFilterAssessor(opt);
                      if (filterModal.field === 'status') setFilterStatus(opt);
                      setFilterModal(m => ({ ...m, visible: false }));
                    }}
                  >
                    <Text style={[styles.filterPickerText, isCurrent && { color: Colors.orange, fontWeight: '700' }]}>{displayOpt}</Text>
                    {isCurrent && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ── BUILD PROOF STRING from row data ────────────────────────
function buildProofString(row: EvidenceRow): string {
  // We infer from evidence_count / evidence_total
  if (row.evidence_total === 0) return row.media_count > 0 ? `${row.media_count} media files` : 'No media';
  const pct = row.evidence_count / row.evidence_total;
  if (pct >= 1) return 'Board + Visitor register';
  if (pct >= 0.8) return 'Board + Visitor register (partial)';
  if (pct >= 0.5) return 'Board missing + Visitor register';
  return 'Board missing + Visitor register missing';
}

// ── SELECT ROW (replaces FakeSelect but keeps the exact same look) ──
const SelectRow = ({ label, value, options, onSelect }: {
  label: string; value: string; options: string[]; onSelect: (v: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <View style={globalStyles.formGroup}>
      <Text style={globalStyles.label}>{label}</Text>
      <Pressable
        style={[globalStyles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
        onPress={() => setOpen(o => !o)}
      >
        <Text style={{ color: Colors.dark }}>{value}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.gray} />
      </Pressable>
      {open && (
        <View style={{ borderWidth: 1, borderColor: Colors.border, borderRadius: 8, marginTop: 4, backgroundColor: Colors.white, overflow: 'hidden' }}>
          {options.map(opt => (
            <Pressable
              key={opt}
              style={{ paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.bg }}
              onPress={() => { onSelect(opt); setOpen(false); }}
            >
              <Text style={[{ fontSize: 14, color: Colors.dark }, value === opt && { color: Colors.orange, fontWeight: '700' }]}>{opt}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
};

// ── HELPER COMPONENTS (unchanged design) ────────────────────
const FilterChip = ({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) => (
  <Pressable style={[styles.filterChip, active && styles.filterChipActive]} onPress={onPress}>
    <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
    <Ionicons name="chevron-down" size={12} color={active ? Colors.white : Colors.gray} />
  </Pressable>
);

const TableRow = ({ title, assessor, location, evidence, proof, aiPath, aiStatus, onReview, onManualReview, onUpdateStatus, isLast }: any) => {
  let aiColor = Colors.green;
  if (aiStatus === 'warning') aiColor = Colors.orange;
  if (aiStatus === 'danger') aiColor = Colors.red;
  if (aiStatus === 'none') aiColor = Colors.gray;

  return (
    <View style={[styles.tableRow, isLast && { borderBottomWidth: 0 }]}>
      <View style={[styles.tableCell, { width: 220 }]}>
        <Text style={styles.cellTitle}>{title}</Text>
        <Text style={styles.cellSub}>{assessor}</Text>
      </View>
      <View style={[styles.tableCell, { width: 180 }]}><Text style={styles.cellText}>{location}</Text></View>
      <View style={[styles.tableCell, { width: 100 }]}><Text style={styles.cellText}>{evidence}</Text></View>
      <View style={[styles.tableCell, { width: 180 }]}><Text style={styles.cellText}>{proof}</Text></View>
      <View style={[styles.tableCell, { width: 180 }]}>
        <View style={[styles.aiBadge, { borderColor: aiColor }]}>
          <Text style={[styles.aiBadgeText, { color: aiColor }]}>{aiPath}</Text>
        </View>
      </View>
      <View style={[styles.tableCell, { width: 260, flexDirection: 'row', gap: 6 }]}>
        <Pressable style={styles.smOutlineBtn} onPress={onReview}>
          <Text style={styles.smOutlineBtnText}>Review</Text>
        </Pressable>
        <Pressable style={styles.smOutlineBtn} onPress={onManualReview}>
          <Text style={styles.smOutlineBtnText}>Manual Review</Text>
        </Pressable>
        <Pressable style={[styles.smOutlineBtn, { backgroundColor: Colors.dark, borderColor: Colors.dark }]} onPress={onUpdateStatus}>
          <Text style={[styles.smOutlineBtnText, { color: Colors.white }]}>Update Status</Text>
        </Pressable>
      </View>
    </View>
  );
};

const Badge = ({ label, type }: { label: string; type: string }) => {
  let bg = Colors.grayLight; let color = Colors.gray;
  if (type === 'primary') { bg = Colors.blueLight; color = Colors.blue; }
  if (type === 'operational') { bg = Colors.greenLight; color = Colors.green; }
  if (type === 'inprogress') { bg = Colors.orangeLight; color = Colors.orange; }
  if (type === 'pending') { bg = Colors.yellowLight; color = Colors.yellowDark; }
  if (type === 'danger') { bg = Colors.redLight; color = Colors.red; }
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}>
      <Text style={{ fontSize: 10, fontWeight: '700', color }}>{label}</Text>
    </View>
  );
};

// ── STYLES (unchanged from original) ────────────────────────
const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', gap: 10, marginBottom: 16 },

  filterStrip: { borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 12, backgroundColor: Colors.white },
  filterChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  filterChipActive: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  filterChipText: { fontSize: 12, fontWeight: '600', color: Colors.dark },
  filterChipTextActive: { color: Colors.white },

  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: Colors.bg },
  tableHeaderCell: { fontSize: 12, fontWeight: '700', color: Colors.gray, paddingRight: 10 },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 16, paddingHorizontal: 16, alignItems: 'center' },
  tableCell: { paddingRight: 10, justifyContent: 'center' },

  cellTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  cellText: { fontSize: 13, fontWeight: '500', color: Colors.dark },
  cellSub: { fontSize: 11, color: Colors.gray, marginTop: 4 },

  aiBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, backgroundColor: Colors.white },
  aiBadgeText: { fontSize: 10, fontWeight: '700' },

  smOutlineBtn: { paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: Colors.border, borderRadius: 6, backgroundColor: Colors.white, justifyContent: 'center', alignItems: 'center' },
  smOutlineBtnText: { fontSize: 11, fontWeight: '700', color: Colors.dark },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 600, maxHeight: 680, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle: { fontSize: 16, fontWeight: '700', color: Colors.dark, flex: 1 },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 20, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },

  modalContextBanner: { backgroundColor: Colors.bg, borderRadius: 10, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: Colors.border },
  modalContextTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  modalContextSub: { fontSize: 12, color: Colors.gray, marginTop: 2 },

  filterPickerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  filterPickerText: { fontSize: 15, color: Colors.dark, fontWeight: '500' },

  // Evidence review specific (unchanged)
  evidenceCard: { flexDirection: 'row', backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, padding: 12, marginBottom: 12, alignItems: 'center' },
  evidenceImg: { width: 80, height: 80, borderRadius: 8, backgroundColor: Colors.bg, marginRight: 16 },
  evidenceDetails: { flex: 1, justifyContent: 'center' },
  evidenceLabel: { fontSize: 14, fontWeight: '700', color: Colors.dark, marginBottom: 8 },
  aiResultBox: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 6, alignSelf: 'flex-start' },
  aiResultText: { fontSize: 12, fontWeight: '700' },
});