import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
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
import { BASE_URL, apiRequest } from '../../src/api/client';
import {
  fetchAssessmentById,
  reviewAssessment,
} from '../../src/api/service';
import { getToken } from '../../src/storage/secureStore';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────
type ModalType = 'none' | 'review' | 'flag_reassessment';

const REVIEW_STATUSES = ['Approved', 'Rejected', 'Under Review'] as const;

const REASSESSMENT_REASONS = [
  'Critical gaps identified — major corrections needed before approval',
  'GPS coordinates missing or inaccurate',
  'Evidence photos insufficient or unclear',
  'Score inconsistent with field observations',
  'Owner-reported data conflicts with assessment findings',
  'Assessment scope incomplete — sections missing',
  'Follow-up required after corrective action period',
  'Custom reason',
];

const scoreBandColor = (band: string) => {
  if (band === 'Market Ready')       return Colors.green;
  if (band === 'Minor Fix')          return Colors.blue;
  if (band === 'Moderate Support')   return Colors.yellow;
  if (band === 'Major Intervention') return Colors.orange;
  if (band === 'Not Ready')          return Colors.red;
  return Colors.gray;
};

const fieldTypeIsMedia = (type: string) =>
  ['Live Photo', 'GPS + Photo', 'Photo', 'Video', 'File Upload'].includes(type);

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const fmtDateShort = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

// ─────────────────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────────────────
export default function AdminAssessmentDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const assessmentId = Number(id);

  const [data,        setData]        = useState<any>(null);
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [confirmUnflag, setConfirmUnflag] = useState(false);
  const [activeTab,   setActiveTab]   = useState('overview');
  const [activeModal, setActiveModal] = useState<ModalType>('none');
  const [expandedSections, setExpandedSections] = useState<Record<number, boolean>>({});

  // Review form
  const [reviewStatus, setReviewStatus] = useState<typeof REVIEW_STATUSES[number]>('Approved');
  const [reviewNote,   setReviewNote]   = useState('');
  const [recommendation, setRecommendation] = useState('');

  // Reassessment flag form
  const [selectedReason, setSelectedReason] = useState('');
  const [customReason,   setCustomReason]   = useState('');

  // ─────────────────────────────────────────
  // LOAD
  // ─────────────────────────────────────────
  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const res = await fetchAssessmentById(assessmentId);
      setData(res.data);
      // Pre-expand first section
      if (res.data?.sections?.length > 0) {
        setExpandedSections({ [res.data.sections[0].id]: true });
      }
    } catch {
      setFeedback({ type: 'error', msg: 'Failed to load assessment.' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [assessmentId]);

  useEffect(() => { load(); }, [load]);

  // ─────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────
  const handleReview = async () => {
    setSaving(true);
    try {
      await reviewAssessment(assessmentId, reviewStatus, recommendation);
      setActiveModal('none');
      await load();
      setFeedback({ type: 'success', msg: `Assessment marked as ${reviewStatus}.` });
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Review failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      const token = await getToken();
      if (!token) {
        setFeedback({ type: 'error', msg: 'Not authenticated. Please log in again.' });
        return;
      }
      const url = `${BASE_URL}/api/admin/assessments/${assessmentId}/pdf?token=${encodeURIComponent(token)}`;
      await Linking.openURL(url);
    } catch {
      setFeedback({ type: 'error', msg: 'Could not open PDF.' });
    }
  };

  const handleFlagReassessment = async () => {
    const reason = selectedReason === 'Custom reason' ? customReason.trim() : selectedReason;
    if (!reason) {
      setFeedback({ type: 'error', msg: 'Please select or enter a reason for reassessment.' });
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/admin/assessments/${assessmentId}/flag-reassessment`, {
        method: 'POST',
        body:   JSON.stringify({ reason }),
      });
      setActiveModal('none');
      setSelectedReason('');
      setCustomReason('');
      await load();
      setFeedback({ type: 'success', msg: 'Flagged for reassessment. The assessor will see this on their page.' });
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Failed to flag reassessment.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUnflag = () => setConfirmUnflag(true);

  const doUnflag = async () => {
    setConfirmUnflag(false);
    setSaving(true);
    try {
      await apiRequest(`/api/admin/assessments/${assessmentId}/unflag-reassessment`, { method: 'POST' });
      await load();
      setFeedback({ type: 'success', msg: 'Reassessment flag removed.' });
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Failed to remove flag.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleSection = (sectionId: number) => {
    setExpandedSections(prev => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const expandAll = () => {
    if (!data?.sections) return;
    const all: Record<number, boolean> = {};
    data.sections.forEach((s: any) => { all[s.id] = true; });
    setExpandedSections(all);
  };

  const collapseAll = () => setExpandedSections({});

  // ─────────────────────────────────────────
  // LOADING / ERROR
  // ─────────────────────────────────────────
  if (loading) {
    return (
      <AppShell currentRole="admin">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={Colors.orange} size="large" />
          <Text style={[globalStyles.textLight, { marginTop: 10 }]}>Loading assessment…</Text>
        </View>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell currentRole="admin">
        <View style={globalStyles.emptyState}>
          <Ionicons name="warning-outline" size={48} color={Colors.red} />
          <Text style={globalStyles.emptyTitle}>Assessment not found</Text>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: Colors.orange, fontWeight: '700', marginTop: 12 }}>← Go Back</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const sections  = data.sections  ?? [];
  const scorecard = data.scorecard ?? [];
  const media     = data.media     ?? [];
  const isFlagged = Number(data.reassessment_flag) === 1;

  const TABS = [
    { id: 'overview',  label: 'Overview' },
    { id: 'answers',   label: `Answers (${sections.length})` },
    { id: 'scorecard', label: 'Scorecard' },
    { id: 'media',     label: `Evidence (${media.length})` },
  ];

  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      >
        {/* ── BACK ── */}
        <Pressable style={S.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={15} color={Colors.dark} />
          <Text style={S.backBtnText}>Back</Text>
        </Pressable>

        {/* ── FEEDBACK BANNER ── */}
        {feedback && (
          <View style={[S.feedbackBanner, { backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight, borderColor: feedback.type === 'success' ? Colors.green + '40' : Colors.red + '40' }]}>
            <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={16} color={feedback.type === 'success' ? Colors.green : Colors.red} />
            <Text style={[S.feedbackTxt, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>{feedback.msg}</Text>
            <Pressable onPress={() => setFeedback(null)} hitSlop={8}><Ionicons name="close" size={14} color={feedback.type === 'success' ? Colors.green : Colors.red} /></Pressable>
          </View>
        )}

        {/* ── REASSESSMENT FLAG BANNER ── */}
        {isFlagged && (
          <View style={S.flagBanner}>
            <Ionicons name="refresh-circle" size={20} color={Colors.white} />
            <View style={{ flex: 1 }}>
              <Text style={S.flagBannerTitle}>Flagged for Reassessment</Text>
              <Text style={S.flagBannerReason}>{data.reassessment_reason}</Text>
              {data.flagged_by_name && (
                <Text style={S.flagBannerMeta}>
                  By {data.flagged_by_name} · {fmtDateShort(data.reassessment_flagged_at)}
                </Text>
              )}
            </View>
            <Pressable style={S.unflagBtn} onPress={handleUnflag} disabled={saving}>
              <Text style={S.unflagBtnText}>Remove Flag</Text>
            </Pressable>
          </View>
        )}

        {/* ── HERO CARD ── */}
        <View style={[globalStyles.card, { padding: 20, marginBottom: 16 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <Text style={S.heroNumber}>{data.assessment_number}</Text>
              <Text style={S.heroHomestay}>{data.homestay_name}</Text>
              <Text style={S.heroMeta}>{data.owner_name} · {data.cluster_name}</Text>
            </View>
            {data.overall_score > 0 && (
              <View style={[S.scoreRing, { borderColor: scoreBandColor(data.score_band ?? '') }]}>
                <Text style={[S.scoreRingVal, { color: scoreBandColor(data.score_band ?? '') }]}>
                  {data.overall_score}%
                </Text>
              </View>
            )}
          </View>

          {/* Status row */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            <StatusBadge status={data.status} />
            {data.score_band && (
              <View style={[S.bandPill, { backgroundColor: scoreBandColor(data.score_band) + '20', borderColor: scoreBandColor(data.score_band) }]}>
                <Text style={[S.bandPillText, { color: scoreBandColor(data.score_band) }]}>{data.score_band}</Text>
              </View>
            )}
            {isFlagged && (
              <View style={[S.bandPill, { backgroundColor: Colors.orangeLight, borderColor: Colors.orange }]}>
                <Ionicons name="refresh-circle-outline" size={10} color={Colors.orange} />
                <Text style={[S.bandPillText, { color: Colors.orange }]}>Reassessment Due</Text>
              </View>
            )}
          </View>

          {/* Meta grid */}
          <View style={S.metaGrid}>
            <MetaCell label="Type"      value={data.assessment_type} />
            <MetaCell label="Mode"      value={data.visit_mode} />
            <MetaCell label="Assessor"  value={data.assessor_name} />
            <MetaCell label="Form"      value={data.form_title} />
            <MetaCell label="Submitted" value={fmtDateShort(data.submitted_at)} />
            <MetaCell label="GPS"       value={data.gps_lat ? `${Number(data.gps_lat).toFixed(4)}, ${Number(data.gps_lng).toFixed(4)}` : 'Not captured'} />
          </View>

          {/* Admin actions */}
          <View style={S.actionRow}>
            <Pressable
              style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
              onPress={() => {
                setActiveModal('review');
                setReviewNote('');
                setReviewStatus((data.status as any) ?? 'Approved');
                setRecommendation(data.recommendation ?? '');
              }}
            >
              <Ionicons name="checkmark-circle-outline" size={15} color={Colors.dark} />
              <Text style={globalStyles.btnOutlineText}>Review</Text>
            </Pressable>

            {isFlagged ? (
              <Pressable
                style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.orangeLight, borderWidth: 1, borderColor: Colors.orange }]}
                onPress={handleUnflag}
                disabled={saving}
              >
                <Ionicons name="close-circle-outline" size={15} color={Colors.orange} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.orange }}>Remove Flag</Text>
              </Pressable>
            ) : (
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]}
                onPress={() => { setActiveModal('flag_reassessment'); setSelectedReason(''); setCustomReason(''); }}
              >
                <Ionicons name="refresh-circle-outline" size={15} color={Colors.white} />
                <Text style={globalStyles.btnPrimaryText}>Flag Reassessment</Text>
              </Pressable>
            )}

            <Pressable
              style={[globalStyles.btn, { backgroundColor: Colors.blueLight, borderWidth: 1, borderColor: Colors.blue + '50', paddingHorizontal: 12 }]}
              onPress={handleDownloadPdf}
            >
              <Ionicons name="download-outline" size={15} color={Colors.blue} />
              <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.blue }}>PDF</Text>
            </Pressable>
          </View>

          {/* View homestay profile link */}
          <Pressable
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border }}
            onPress={() => router.push({ pathname: '/admin/profile' as any, params: { id: String(data.homestay_id) } })}
          >
            <Ionicons name="home-outline" size={14} color={Colors.orange} />
            <Text style={{ fontSize: 12, color: Colors.orange, fontWeight: '700' }}>View Homestay Profile →</Text>
          </Pressable>
        </View>

        {/* ── ASSESSOR NOTES / RECOMMENDATION ── */}
        {(data.assessor_notes || data.recommendation) && (
          <View style={[globalStyles.card, { padding: 16, marginBottom: 16 }]}>
            {data.recommendation && (
              <View style={{ marginBottom: data.assessor_notes ? 12 : 0 }}>
                <Text style={S.noteLabel}>RECOMMENDATION</Text>
                <Text style={S.noteText}>{data.recommendation}</Text>
              </View>
            )}
            {data.assessor_notes && (
              <View>
                <Text style={S.noteLabel}>ASSESSOR NOTES</Text>
                <Text style={S.noteText}>{data.assessor_notes}</Text>
              </View>
            )}
          </View>
        )}

        {/* ── ADMIN REVIEW NOTE ── */}
        {data.admin_review_note && (
          <View style={[globalStyles.card, { padding: 16, borderLeftWidth: 3, borderLeftColor: Colors.blue, marginBottom: 16 }]}>
            <Text style={S.noteLabel}>ADMIN REVIEW NOTE</Text>
            <Text style={S.noteText}>{data.admin_review_note}</Text>
          </View>
        )}

        {/* ── TABS ── */}
        <View style={{ marginBottom: 16 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {TABS.map(tab => (
              <Pressable
                key={tab.id}
                style={[S.tabBtn, activeTab === tab.id && S.tabBtnActive]}
                onPress={() => setActiveTab(tab.id)}
              >
                <Text style={[S.tabBtnText, activeTab === tab.id && S.tabBtnTextActive]}>{tab.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* ══════════════ TAB: OVERVIEW ══════════════ */}
        {activeTab === 'overview' && (
          <View style={{ gap: 12 }}>
            <View style={[globalStyles.card, { padding: 16 }]}>
              <Text style={S.cardTitle}>Assessment Details</Text>
              <InfoRow label="Assessment Number" value={data.assessment_number} />
              <InfoRow label="Form"              value={`${data.form_title} v${data.form_version}`} />
              <InfoRow label="Type"              value={data.assessment_type} />
              <InfoRow label="Visit Mode"        value={data.visit_mode} />
              <InfoRow label="Owner Present"     value={data.owner_present ?? '—'} />
              <InfoRow label="Status"            value={data.status} />
              <InfoRow label="Overall Score"     value={data.overall_score > 0 ? `${data.overall_score}%` : 'N/A'} />
              <InfoRow label="Score Band"        value={data.score_band ?? '—'} />
              <InfoRow label="Created"           value={fmtDate(data.created_at)} />
              <InfoRow label="Submitted"         value={fmtDate(data.submitted_at)} last />
            </View>

            <View style={[globalStyles.card, { padding: 16 }]}>
              <Text style={S.cardTitle}>GPS Capture</Text>
              <InfoRow label="Latitude"   value={data.gps_lat ? `${data.gps_lat}` : 'Not captured'} />
              <InfoRow label="Longitude"  value={data.gps_lng ? `${data.gps_lng}` : 'Not captured'} />
              <InfoRow label="Captured At" value={fmtDate(data.gps_captured_at)} last />
            </View>

            <View style={[globalStyles.card, { padding: 16 }]}>
              <Text style={S.cardTitle}>Assessor & Field Info</Text>
              <InfoRow label="Assessor"       value={data.assessor_name} />
              <InfoRow label="Assessor Email" value={data.assessor_email ?? '—'} />
              <InfoRow label="Assessor Phone" value={data.assessor_phone ?? '—'} last />
            </View>
          </View>
        )}

        {/* ══════════════ TAB: ANSWERS ══════════════ */}
        {activeTab === 'answers' && (
          <View>
            {/* Expand/collapse controls */}
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12, alignItems: 'center' }}>
              <Pressable style={S.ctrlBtn} onPress={expandAll}>
                <Text style={S.ctrlBtnText}>Expand All</Text>
              </Pressable>
              <Pressable style={S.ctrlBtn} onPress={collapseAll}>
                <Text style={S.ctrlBtnText}>Collapse All</Text>
              </Pressable>
            </View>

            {sections.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="document-outline" size={40} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>No answers recorded</Text>
              </View>
            ) : sections.map((section: any) => {
              const isExpanded = !!expandedSections[section.id];
              const hasScore   = section.avg_score !== null;
              const scoreColor = hasScore
                ? (section.avg_score >= 70 ? Colors.green : section.avg_score >= 50 ? Colors.orange : Colors.red)
                : Colors.gray;

              return (
                <View key={section.id} style={[globalStyles.card, { padding: 0, marginBottom: 12 }]}>
                  {/* Section header — tap to expand */}
                  <Pressable
                    style={[S.sectionHeader, isExpanded && S.sectionHeaderExpanded]}
                    onPress={() => toggleSection(section.id)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={S.sectionTitle}>{section.title}</Text>
                      <Text style={S.sectionMeta}>
                        {section.blocks.reduce((n: number, b: any) => n + b.fields.length, 0)} fields
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      {hasScore && (
                        <View style={[S.sectionScore, { borderColor: scoreColor }]}>
                          <Text style={[S.sectionScoreVal, { color: scoreColor }]}>{section.avg_score}%</Text>
                        </View>
                      )}
                      <Ionicons
                        name={isExpanded ? 'chevron-up' : 'chevron-down'}
                        size={18} color={Colors.gray}
                      />
                    </View>
                  </Pressable>

                  {/* Section body */}
                  {isExpanded && (
                    <View>
                      {section.blocks.map((block: any, bi: number) => (
                        <View key={block.id} style={[S.blockWrapper, bi > 0 && { borderTopWidth: 1, borderTopColor: Colors.bg }]}>
                          {block.title && (
                            <Text style={S.blockTitle}>{block.title}</Text>
                          )}
                          {block.fields.map((field: any, fi: number) => {
                            const isMedia = fieldTypeIsMedia(field.type);
                            const isEmpty = !field.value && field.score === null;
                            const isLast  = fi === block.fields.length - 1;

                            return (
                              <View key={field.id} style={[S.fieldRow, !isLast && S.fieldBorder]}>
                                <View style={{ flex: 1, marginRight: 8 }}>
                                  <Text style={S.fieldLabel}>{field.label}</Text>
                                  <Text style={S.fieldType}>{field.type}</Text>
                                </View>
                                <View style={{ alignItems: 'flex-end', maxWidth: '55%' }}>
                                  {isEmpty ? (
                                    <Text style={S.fieldEmpty}>—</Text>
                                  ) : isMedia ? (
                                    <View style={[S.mediaChip, { backgroundColor: Colors.tealLight }]}>
                                      <Ionicons name="image-outline" size={12} color={Colors.teal} />
                                      <Text style={[S.mediaChipText, { color: Colors.teal }]}>Captured</Text>
                                    </View>
                                  ) : field.type === 'Range Slider' || field.type === 'Rating' ? (
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                      {field.value !== null && field.value !== undefined && field.value !== '' && (
                                        <Text style={S.fieldValue} numberOfLines={2}>{field.value}</Text>
                                      )}
                                      {field.score !== null && (
                                        <View style={[S.scorePill, {
                                          backgroundColor: field.score >= 70 ? Colors.greenLight
                                            : field.score >= 50 ? Colors.yellowLight
                                            : Colors.redLight
                                        }]}>
                                          <Text style={[S.scorePillText, {
                                            color: field.score >= 70 ? Colors.green
                                              : field.score >= 50 ? Colors.yellowDark
                                              : Colors.red
                                          }]}>{field.score}%</Text>
                                        </View>
                                      )}
                                    </View>
                                  ) : (
                                    <Text style={S.fieldValue} numberOfLines={3}>{field.value}</Text>
                                  )}
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* ══════════════ TAB: SCORECARD ══════════════ */}
        {activeTab === 'scorecard' && (
          <View>
            {/* Overall score ring */}
            {data.overall_score > 0 && (
              <View style={[globalStyles.card, { padding: 20, alignItems: 'center', marginBottom: 16 }]}>
                <View style={[S.bigRing, { borderColor: scoreBandColor(data.score_band ?? '') }]}>
                  <Text style={[S.bigRingVal, { color: scoreBandColor(data.score_band ?? '') }]}>
                    {data.overall_score}%
                  </Text>
                </View>
                <Text style={{ fontSize: 16, fontWeight: '800', color: Colors.dark, marginTop: 12 }}>Overall Score</Text>
                {data.score_band && (
                  <Text style={{ fontSize: 13, color: scoreBandColor(data.score_band), fontWeight: '600', marginTop: 4 }}>
                    {data.score_band}
                  </Text>
                )}
              </View>
            )}

            {/* Section scorecard */}
            {scorecard.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Text style={globalStyles.emptyTitle}>No section scores available</Text>
                <Text style={globalStyles.emptyDesc}>Scores are calculated from Range Slider fields.</Text>
              </View>
            ) : (
              <View style={[globalStyles.card, { padding: 0 }]}>
                <View style={[S.tblHeader]}>
                  <Text style={[S.th, { flex: 1 }]}>Section</Text>
                  <Text style={[S.th, { width: 80, textAlign: 'right' }]}>Score</Text>
                </View>
                {scorecard.map((s: any, i: number) => {
                  const sc    = s.avg_score !== null ? Math.round(s.avg_score) : null;
                  const color = sc === null ? Colors.gray
                    : sc >= 70 ? Colors.green
                    : sc >= 50 ? Colors.orange
                    : Colors.red;
                  const barW  = sc !== null ? `${sc}%` : '0%';

                  return (
                    <View key={i} style={[S.scorecardRow, i === scorecard.length - 1 && { borderBottomWidth: 0 }]}>
                      <View style={{ flex: 1, marginRight: 12 }}>
                        <Text style={S.scorecardLabel}>{s.section_title}</Text>
                        <View style={S.progressBg}>
                          <View style={[S.progressFill, { width: barW as any, backgroundColor: color }]} />
                        </View>
                      </View>
                      <Text style={[S.scorecardVal, { color }]}>
                        {sc !== null ? `${sc}%` : '—'}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* ══════════════ TAB: EVIDENCE ══════════════ */}
        {activeTab === 'media' && (
          <View>
            {media.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="images-outline" size={44} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>No evidence uploaded</Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {media.map((m: any) => (
                  <View key={m.id} style={S.mediaCard}>
                    {m.url
                      ? <Image source={{ uri: m.url }} style={S.mediaImg} resizeMode="cover" />
                      : <View style={[S.mediaImg, { backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' }]}>
                          <Ionicons name="document-outline" size={28} color={Colors.grayLight} />
                        </View>
                    }
                    <View style={{ padding: 8 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.dark }} numberOfLines={1}>
                        {m.field_label ?? m.media_type ?? 'Photo'}
                      </Text>
                      {m.gps_lat && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 }}>
                          <Ionicons name="location-outline" size={10} color={Colors.teal} />
                          <Text style={{ fontSize: 9, color: Colors.teal, fontWeight: '600' }}>GPS</Text>
                        </View>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ══════════════════════════════════════════
          MODAL: REVIEW
      ══════════════════════════════════════════ */}
      <Modal
        visible={activeModal === 'review'}
        transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated
        onRequestClose={() => setActiveModal('none')}
      >
        <Pressable style={S.modalBackdrop} onPress={() => setActiveModal('none')} />
        <View style={S.modalWrapper} pointerEvents="box-none">
          <View style={S.modalSheet}>
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>Review Assessment</Text>
              <Pressable onPress={() => setActiveModal('none')} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              <Text style={S.formLabel}>Set Status</Text>
              <View style={{ gap: 8, marginBottom: 20 }}>
                {REVIEW_STATUSES.map(s => (
                  <Pressable
                    key={s}
                    style={[S.optionRow, reviewStatus === s && S.optionRowActive]}
                    onPress={() => setReviewStatus(s)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[S.optionTitle, reviewStatus === s && { color: Colors.orange }]}>{s}</Text>
                      <Text style={S.optionSub}>
                        {s === 'Approved'     ? 'Assessment meets programme standards' :
                         s === 'Rejected'     ? 'Assessment does not meet minimum criteria' :
                                               'Requires further review before decision'}
                      </Text>
                    </View>
                    {reviewStatus === s && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                  </Pressable>
                ))}
              </View>

              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Admin Review Note (Optional)</Text>
                <TextInput
                  style={[globalStyles.input, { height: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                  multiline
                  value={reviewNote}
                  onChangeText={setReviewNote}
                  placeholder="Add context for this decision…"
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              {/* ── RECOMMENDATION SECTION ── */}
              <Text style={[S.formLabel, { marginTop: 16 }]}>Recommendation</Text>
              <View style={{ gap: 8 }}>
                {[
                  'Recommend for Training',
                  'Recommend for Handholding',
                  'Recommend Under HHSF',
                  'Mark Non Operational',
                  'Mark Badly Managed',
                  'Needs Improvement',
                ].map(rec => (
                  <Pressable 
                    key={rec}
                    style={[S.optionRow, recommendation === rec && S.optionRowActive]}
                    onPress={() => setRecommendation(rec === recommendation ? '' : rec)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[S.optionTitle, recommendation === rec && { color: Colors.orange }]}>{rec}</Text>
                    </View>
                    {recommendation === rec && (
                      <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />
                    )}
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            <View style={S.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setActiveModal('none')} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.6 }]}
                onPress={handleReview}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={globalStyles.btnPrimaryText}>Save Review</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════
          MODAL: FLAG FOR REASSESSMENT
      ══════════════════════════════════════════ */}
      <Modal
        visible={activeModal === 'flag_reassessment'}
        transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated
        onRequestClose={() => setActiveModal('none')}
      >
        <Pressable style={S.modalBackdrop} onPress={() => setActiveModal('none')} />
        <View style={S.modalWrapper} pointerEvents="box-none">
          <View style={S.modalSheet}>
            <View style={S.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={S.modalTitle}>Flag for Reassessment</Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>{data.homestay_name}</Text>
              </View>
              <Pressable onPress={() => setActiveModal('none')} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">

              {/* Info box */}
              <View style={S.infoBox}>
                <Ionicons name="information-circle-outline" size={16} color={Colors.blue} />
                <Text style={[globalStyles.textLight, { flex: 1 }]}>
                  The assessor will see this flag and your reason on their Drafts &amp; Reassessments page. They can then start a new reassessment for this homestay with full context.
                </Text>
              </View>

              {/* Previous score context */}
              {data.overall_score > 0 && (
                <View style={[S.infoBox, { borderColor: scoreBandColor(data.score_band ?? ''), borderWidth: 1, backgroundColor: scoreBandColor(data.score_band ?? '') + '10' }]}>
                  <Text style={{ fontSize: 22, fontWeight: '900', color: scoreBandColor(data.score_band ?? '') }}>{data.overall_score}%</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>{data.score_band}</Text>
                    <Text style={{ fontSize: 11, color: Colors.gray }}>Current score · {data.assessment_type}</Text>
                  </View>
                </View>
              )}

              <Text style={[S.formLabel, { marginTop: 4 }]}>Select Reason *</Text>
              <View style={{ gap: 8, marginBottom: 16 }}>
                {REASSESSMENT_REASONS.map(reason => (
                  <Pressable
                    key={reason}
                    style={[S.optionRow, selectedReason === reason && S.optionRowActive]}
                    onPress={() => setSelectedReason(reason)}
                  >
                    <Text style={[S.optionTitle, { flex: 1 }, selectedReason === reason && { color: Colors.orange }]}>
                      {reason}
                    </Text>
                    {selectedReason === reason && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                  </Pressable>
                ))}
              </View>

              {selectedReason === 'Custom reason' && (
                <View style={globalStyles.formGroup}>
                  <Text style={globalStyles.label}>Custom Reason *</Text>
                  <TextInput
                    style={[globalStyles.input, { height: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                    multiline
                    value={customReason}
                    onChangeText={setCustomReason}
                    placeholder="Describe why reassessment is needed…"
                    placeholderTextColor={Colors.grayLight}
                    autoFocus
                  />
                </View>
              )}
            </ScrollView>

            <View style={S.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setActiveModal('none')} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 2 }, (saving || !selectedReason) && { opacity: 0.6 }]}
                onPress={handleFlagReassessment}
                disabled={saving || !selectedReason}
              >
                {saving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <>
                      <Ionicons name="refresh-circle-outline" size={15} color={Colors.white} />
                      <Text style={[globalStyles.btnPrimaryText, { marginLeft: 6 }]}>Flag for Reassessment</Text>
                    </>
                }
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── CONFIRM UNFLAG MODAL ── */}
      <Modal visible={confirmUnflag} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.modalBackdrop} onPress={() => setConfirmUnflag(false)} />
        <View style={S.modalWrapper} pointerEvents="box-none">
          <View style={[S.modalSheet, { maxWidth: 400 }]}>
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>Remove Reassessment Flag?</Text>
              <Pressable onPress={() => setConfirmUnflag(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ padding: 20 }}>
              <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 20 }}>
                This will remove the reassessment flag from this assessment. The assessor will no longer see it flagged on their page.
              </Text>
            </View>
            <View style={S.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setConfirmUnflag(false)}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.red }]} onPress={doUnflag}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.white }}>Remove Flag</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────
// SMALL COMPONENTS
// ─────────────────────────────────────────────
const MetaCell = ({ label, value }: { label: string; value: string }) => (
  <View style={{ width: '48%', marginBottom: 12 }}>
    <Text style={{ fontSize: 10, color: Colors.gray, fontWeight: '600', marginBottom: 2, textTransform: 'uppercase' }}>{label}</Text>
    <Text style={{ fontSize: 13, color: Colors.dark, fontWeight: '700' }}>{value}</Text>
  </View>
);

const InfoRow = ({ label, value, last }: { label: string; value: string; last?: boolean }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: Colors.bg }}>
    <Text style={{ fontSize: 12, color: Colors.gray, flex: 1 }}>{label}</Text>
    <Text style={{ fontSize: 12, color: Colors.dark, fontWeight: '700', flex: 1.5, textAlign: 'right' }}>{value}</Text>
  </View>
);

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { bg: string; text: string }> = {
    Draft:          { bg: Colors.tealLight,   text: Colors.teal },
    Submitted:      { bg: Colors.blueLight,   text: Colors.blue },
    'Under Review': { bg: Colors.yellowLight, text: Colors.yellowDark },
    Approved:       { bg: Colors.greenLight,  text: Colors.green },
    Rejected:       { bg: Colors.redLight,    text: Colors.red },
  };
  const c = map[status] ?? { bg: Colors.bg, text: Colors.gray };
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: c.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: c.text }}>{status}</Text>
    </View>
  );
};

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const S = StyleSheet.create({
  backBtn:     { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, alignSelf: 'flex-start', marginBottom: 16 },
  backBtnText: { fontSize: 12, fontWeight: '600', color: Colors.dark },

  flagBanner:       { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: Colors.orange, borderRadius: 12, padding: 14, marginBottom: 16 },
  flagBannerTitle:  { fontSize: 13, fontWeight: '800', color: Colors.white, marginBottom: 3 },
  flagBannerReason: { fontSize: 12, color: Colors.white, lineHeight: 18, opacity: 0.9 },
  flagBannerMeta:   { fontSize: 10, color: Colors.white, opacity: 0.7, marginTop: 4 },
  unflagBtn:        { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  unflagBtnText:    { fontSize: 11, fontWeight: '700', color: Colors.white },

  heroNumber:   { fontSize: 14, fontWeight: '800', color: Colors.gray, marginBottom: 4 },
  heroHomestay: { fontSize: 18, fontWeight: '900', color: Colors.dark, marginBottom: 4 },
  heroMeta:     { fontSize: 12, color: Colors.gray },

  scoreRing:    { width: 70, height: 70, borderRadius: 35, borderWidth: 5, alignItems: 'center', justifyContent: 'center' },
  scoreRingVal: { fontSize: 16, fontWeight: '900' },

  bandPill:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1 },
  bandPillText: { fontSize: 11, fontWeight: '700' },

  metaGrid:  { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, marginBottom: 8 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: Colors.border },

  noteLabel: { fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  noteText:  { fontSize: 13, color: Colors.dark, lineHeight: 20 },

  tabBtn:           { paddingVertical: 8, paddingHorizontal: 14, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 99 },
  tabBtnActive:     { backgroundColor: Colors.dark, borderColor: Colors.dark },
  tabBtnText:       { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabBtnTextActive: { color: Colors.white },

  cardTitle: { fontSize: 14, fontWeight: '800', color: Colors.dark, marginBottom: 12 },

  ctrlBtn:     { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  ctrlBtnText: { fontSize: 12, fontWeight: '600', color: Colors.dark },

  sectionHeader:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: Colors.bg },
  sectionHeaderExpanded: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sectionTitle:          { fontSize: 14, fontWeight: '800', color: Colors.dark },
  sectionMeta:           { fontSize: 11, color: Colors.gray, marginTop: 2 },
  sectionScore:          { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 2 },
  sectionScoreVal:       { fontSize: 12, fontWeight: '800' },

  blockWrapper: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  blockTitle:   { fontSize: 12, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 4 },

  fieldRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 10 },
  fieldBorder: { borderBottomWidth: 1, borderBottomColor: Colors.bg },
  fieldLabel:  { fontSize: 13, color: Colors.dark, fontWeight: '600', flex: 1, flexWrap: 'wrap' },
  fieldType:   { fontSize: 10, color: Colors.grayLight, marginTop: 2 },
  fieldValue:  { fontSize: 13, color: Colors.dark, textAlign: 'right' },
  fieldEmpty:  { fontSize: 13, color: Colors.grayLight },

  mediaChip:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  mediaChipText: { fontSize: 11, fontWeight: '700' },
  scorePill:     { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  scorePillText: { fontSize: 12, fontWeight: '800' },

  tblHeader: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  th:        { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4 },

  scorecardRow:  { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  scorecardLabel:{ fontSize: 13, fontWeight: '600', color: Colors.dark, marginBottom: 6 },
  scorecardVal:  { fontSize: 16, fontWeight: '900', minWidth: 48, textAlign: 'right' },
  progressBg:    { height: 6, backgroundColor: Colors.bg, borderRadius: 3, overflow: 'hidden' },
  progressFill:  { height: '100%', borderRadius: 3 },

  bigRing:    { width: 110, height: 110, borderRadius: 55, borderWidth: 8, alignItems: 'center', justifyContent: 'center' },
  bigRingVal: { fontSize: 28, fontWeight: '900' },

  mediaCard: { width: 140, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, overflow: 'hidden' },
  mediaImg:  { width: '100%', height: 100 },

  // Modal pattern (no keyboard jump)
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  modalWrapper: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet:    { backgroundColor: Colors.white, width: '100%', maxWidth: 600, borderRadius: 16, overflow: 'hidden', maxHeight: '90%'},
  modalHandle:   { width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.border, alignSelf: 'center', marginTop: 10, marginBottom: 4 },
  modalHeader:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle:    { fontSize: 15, fontWeight: '700', color: Colors.dark, flex: 1, marginRight: 8 },
  modalFooter:   { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderTopColor: Colors.border },

  formLabel:       { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  optionRow:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: Colors.bg, borderRadius: 8 },
  optionRowActive: { backgroundColor: Colors.orangeLight, borderBottomColor: 'transparent', marginBottom: 2 },
  optionTitle:     { fontSize: 14, fontWeight: '600', color: Colors.dark },
  optionSub:       { fontSize: 11, color: Colors.gray, marginTop: 2 },
  infoBox:         { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: Colors.bg, borderRadius: 8, padding: 12, marginBottom: 16 },
  feedbackBanner:  { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 12, marginBottom: 14, borderWidth: 1 },
  feedbackTxt:     { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },
});