/**
 * app/admin/assessment-verdict.tsx
 * Final Verdict — shown after admin has scored all sections.
 * Shows: live weighted score, section score table, combined narrative,
 * verdict selection, support category, admin feedback, and submit.
 */

import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { apiRequest } from '../../src/api/client';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
interface SectionScore {
  section_title: string;
  weight: number;
  assessor_score: number | null;
  ai_score: number | null;
  admin_score: number | null;
  temp_score: number;
  final_score: number;
}

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
const bandColor = (score: number) => {
  if (score >= 85) return Colors.green;
  if (score >= 70) return Colors.blue;
  if (score >= 55) return Colors.yellow;
  if (score >= 40) return Colors.orange;
  return Colors.red;
};

const bandLabel = (score: number) => {
  if (score >= 85) return 'Excellent / Market Ready';
  if (score >= 70) return 'Good / Ready with Minor Improvements';
  if (score >= 55) return 'Moderate / Needs Support Before Promotion';
  if (score >= 40) return 'Weak / Major Improvement Required';
  return 'Not Ready / Intensive Support Required';
};

const bandIcon = (score: number) => {
  if (score >= 85) return 'ribbon-outline';
  if (score >= 70) return 'checkmark-circle-outline';
  if (score >= 55) return 'construct-outline';
  if (score >= 40) return 'alert-circle-outline';
  return 'close-circle-outline';
};

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

// ─────────────────────────────────────────────
// VERDICT OPTIONS
// ─────────────────────────────────────────────
const VERDICT_OPTIONS = [
  {
    value: 'Approved',
    label: 'Approved',
    desc: 'Homestay meets programme standards and is ready.',
    icon: 'checkmark-circle',
    color: Colors.green,
  },
  {
    value: 'Approved with Conditions',
    label: 'Approved with Conditions',
    desc: 'Approved, but specific improvements required within a set period.',
    icon: 'checkmark-circle-outline',
    color: Colors.blue,
  },
  {
    value: 'Mentor Follow-up Required',
    label: 'Mentor Follow-up Required',
    desc: 'Needs mentor visit and support before finalising.',
    icon: 'people-outline',
    color: Colors.orange,
  },
  {
    value: 'Returned to Assessor',
    label: 'Returned to Assessor',
    desc: 'Evidence or data needs correction. Returned for re-submission.',
    icon: 'refresh-circle-outline',
    color: Colors.yellow,
  },
  {
    value: 'Rejected',
    label: 'Rejected',
    desc: 'Does not meet minimum criteria. Cannot be listed at this time.',
    icon: 'close-circle',
    color: Colors.red,
  },
];

const SUPPORT_CATEGORIES = [
  'Minor improvement and market linkage support',
  'Major infrastructure improvement',
  'Training support only',
  'Mentoring and handholding',
  'Digital visibility and OTA listing',
  'Not ready for support at this time',
];

// ─────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────
export default function AdminAssessmentVerdict() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const assessmentId = Number(id);

  const [data,       setData]       = useState<any>(null);
  const [aiReview,   setAiReview]   = useState<any>(null);
  // Admin scores entered on the review screen — passed via route params as JSON string
  const [adminSectionScores, setAdminSectionScores] = useState<Record<number, string>>({});
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted,  setSubmitted]  = useState(false);

  // Verdict form
  const [verdict,         setVerdict]         = useState('Approved');
  const [supportCategory, setSupportCategory] = useState('');
  const [assessorFeedback,setAssessorFeedback]= useState('');
  const [adminFeedback,   setAdminFeedback]   = useState('');
  const [aiNarrative,     setAiNarrative]     = useState('');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // ── Load ──────────────────────────────────
  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const [asmRes, aiRes] = await Promise.all([
        apiRequest(`/api/admin/assessments/${assessmentId}`),
        apiRequest(`/api/admin/ai-review/${assessmentId}`).catch(() => ({ data: null })),
      ]);
      setData(asmRes.data);
      setAiReview(aiRes.data);

      // Pre-fill feedback fields
      if (asmRes.data?.assessor_notes)    setAssessorFeedback(asmRes.data.assessor_notes);
      if (aiRes.data?.summary)            setAiNarrative(aiRes.data.summary);
      if (asmRes.data?.admin_review_note) setAdminFeedback(asmRes.data.admin_review_note);
      if (asmRes.data?.status && VERDICT_OPTIONS.find(v => v.value === asmRes.data.status)) {
        setVerdict(asmRes.data.status);
      }

      // Pull admin scores already saved to section_scores JSON
      if (aiRes.data?.section_scores) {
        const saved: Record<number, string> = {};
        (asmRes.data?.sections ?? []).forEach((sec: any) => {
          const ss = aiRes.data.section_scores?.[sec.section_key];
          if (ss?.admin_score != null) saved[sec.id] = String(ss.admin_score);
        });
        setAdminSectionScores(saved);
      }
    } catch {
      setFeedback({ type: 'error', msg: 'Failed to load assessment.' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [assessmentId]);

  useEffect(() => { load(); }, [load]);

  // ── Compute final score ──────────────────
  // Primary source: ai_assessment_reviews.section_scores (populated by saveSectionScore)
  // Fallback: build from assessment sections + adminSectionScores state
  const sectionScores: Record<string, SectionScore> = aiReview?.section_scores ?? {};

  const { finalScore, finalSections } = useMemo(() => {
    let weightedTotal = 0;
    let weightSum     = 0;
    const finalSections: Array<SectionScore & { key: string }> = [];

    // If AI review has section_scores, use them (includes assessor + AI + admin layers)
    if (Object.keys(sectionScores).length > 0) {
      Object.entries(sectionScores).forEach(([key, ss]) => {
        if (!ss.weight || ss.weight <= 0) return;
        let finalSec: number;
        if (ss.admin_score != null) {
          finalSec = (ss.assessor_score ?? 0) * 0.30 + (ss.ai_score ?? 0) * 0.20 + ss.admin_score * 0.50;
        } else {
          finalSec = ss.temp_score ?? 0;
        }
        finalSections.push({ ...ss, key, final_score: Math.round(finalSec * 10) / 10 });
        weightedTotal += finalSec * ss.weight;
        weightSum     += ss.weight;
      });
    } else {
      // Fallback: build from assessment sections + adminSectionScores state
      (data?.sections ?? []).forEach((sec: any) => {
        if (!sec.scoring_enabled || !sec.weight || sec.weight <= 0) return;
        const key        = sec.section_key ?? `section_${sec.id}`;
        const adminScore = adminSectionScores[sec.id] != null ? parseFloat(adminSectionScores[sec.id]) : null;
        const assessorScore = sec.avg_score ?? null;
        const tempScore  = assessorScore ?? 0;
        const finalSec   = adminScore != null
          ? (assessorScore ?? 0) * 0.30 + 0 * 0.20 + adminScore * 0.50
          : tempScore;
        finalSections.push({
          section_title: sec.title,
          weight:        sec.weight,
          assessor_score: assessorScore,
          ai_score:       null,
          admin_score:    adminScore,
          temp_score:     tempScore,
          final_score:    Math.round(finalSec * 10) / 10,
          key,
        });
        weightedTotal += finalSec * sec.weight;
        weightSum     += sec.weight;
      });
    }

    const raw = weightSum > 0 ? weightedTotal / weightSum : 0;
    return { finalScore: Math.round(raw * 10) / 10, finalSections };
  }, [sectionScores, data, adminSectionScores]);

  const verdictColor = bandColor(finalScore);
  const verdictLabel = bandLabel(finalScore);

  // ── Build combined narrative ──────────────
  const combinedNarrative = useMemo(() => {
    // If combined_narrative already exists from API (after submission), use it
    if (data?.combined_narrative) {
      return data.combined_narrative;
    }

    // Otherwise, generate a holistic narrative for preview/submission
    if (!data) return '';

    // Build a comprehensive narrative similar to the example provided
    let narrative = `Based on the assessor's field visit, AI review of uploaded photographs/evidence, and final admin moderation, the homestay is assessed as **${verdictLabel}** with an overall score of **${finalScore}/100**.\n\n`;

    // Add assessor observations
    if (assessorFeedback && assessorFeedback.trim()) {
      narrative += `**ASSESSOR FIELD FEEDBACK:**\n${assessorFeedback.trim()}\n\n`;
    }

    // Add AI analysis if available - this is the AI's own review from the backend
    if (aiNarrative && aiNarrative.trim()) {
      narrative += `**AI IMAGE-BASED REASONING:**\n${aiNarrative.trim()}\n\n`;
    }

    // Admin contextual review
    if (adminFeedback && adminFeedback.trim()) {
      narrative += `**ADMIN FINAL REVIEW:**\n${adminFeedback.trim()}\n\n`;
    }

    // Section-by-section analysis with detailed context
    const sortedSections = [...finalSections].sort((a, b) => b.final_score - a.final_score);
    
    narrative += `**SECTION-BY-SECTION ANALYSIS:**\n\n`;
    sortedSections.forEach(section => {
      const score = section.final_score;
      const title = section.section_title;
      
      if (score >= 75) {
        narrative += `The **${title}** section scores well (${score}/100). `;
      } else if (score >= 50) {
        narrative += `The **${title}** section shows moderate performance (${score}/100). `;
      } else {
        narrative += `The **${title}** section requires significant improvement (${score}/100). `;
      }
    });
    narrative += '\n\n';

    // Overall assessment context
    narrative += `**OVERALL ASSESSMENT:**\n\n`;
    narrative += `The homestay is not being judged against a hotel standard. It is being assessed as a community homestay where local authenticity, cleanliness, safety, hygiene, consistency, and guest readiness are the main criteria. `;
    narrative += `Based on the combined assessor score, AI evidence review, and admin final scoring, the homestay is ${finalScore >= 70 ? 'suitable for onboarding with improvement support' : finalScore >= 40 ? 'suitable for programme-level support with focused improvements' : 'not ready for immediate promotion and requires intensive support'}.\n\n`;
    
    narrative += `This assessment was scored using: Assessor 30% + AI 20% + Admin 50% per section, weighted by section importance.`;

    return narrative;
  }, [data, finalScore, verdictLabel, finalSections, assessorFeedback, aiNarrative, adminFeedback]);

  // ── Submit final verdict ──────────────────
  const handleSubmitVerdict = async () => {
    if (!verdict) { setFeedback({ type: 'error', msg: 'Please select a verdict.' }); return; }
    setSubmitting(true);
    try {
      await apiRequest(`/api/admin/assessments/${assessmentId}/final-verdict`, {
        method: 'PUT',
        body: JSON.stringify({
          status:             verdict,
          final_score:        finalScore,
          score_band:         verdictLabel,
          support_category:   supportCategory,
          assessor_feedback:  assessorFeedback,
          ai_narrative:       aiNarrative,
          admin_feedback:     adminFeedback,
          combined_narrative: combinedNarrative,
          section_scores:     sectionScores,
        }),
      });
      setSubmitted(true);
      setFeedback({ type: 'success', msg: 'Final verdict submitted successfully.' });
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Failed to submit verdict.' });
    } finally {
      setSubmitting(false);
    }
  };

  // ─────────────────────────────────────────
  // LOADING
  // ─────────────────────────────────────────
  if (loading) {
    return (
      <AppShell currentRole="admin">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={Colors.orange} size="large" />
        </View>
      </AppShell>
    );
  }

  return (
    <AppShell currentRole="admin">
      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      >

        {/* ── HEADER ── */}
        <View style={S.topRow}>
          <Pressable style={S.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={15} color={Colors.dark} />
            <Text style={S.backBtnTxt}>Review</Text>
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={S.pageTitle}>Final Verdict</Text>
            <Text style={S.pageSub}>{data?.homestay_name} · {data?.assessment_number}</Text>
          </View>
        </View>

        {/* ── FEEDBACK BANNER ── */}
        {feedback && (
          <View style={[S.feedbackBanner, {
            backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight,
            borderColor: feedback.type === 'success' ? Colors.green + '40' : Colors.red + '40',
          }]}>
            <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={16}
              color={feedback.type === 'success' ? Colors.green : Colors.red} />
            <Text style={[S.feedbackTxt, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>
              {feedback.msg}
            </Text>
            <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
              <Ionicons name="close" size={14} color={feedback.type === 'success' ? Colors.green : Colors.red} />
            </Pressable>
          </View>
        )}

        {/* ── SUBMITTED SUCCESS STATE ── */}
        {submitted && (
          <View style={S.successCard}>
            <Ionicons name="checkmark-done-circle" size={52} color={Colors.green} />
            <Text style={S.successTitle}>Verdict Submitted</Text>
            <Text style={S.successDesc}>
              {data?.homestay_name} has been rated {verdictLabel} ({finalScore}/100).
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline]}
                onPress={() => router.push('/admin/assessment-queue' as any)}>
                <Text style={globalStyles.btnOutlineText}>Back to Queue</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]}
                onPress={() => router.push({ pathname: '/admin/profile' as any, params: { id: String(data.homestay_id) } })}>
                <Text style={globalStyles.btnPrimaryText}>View Homestay Profile</Text>
              </Pressable>
            </View>
          </View>
        )}

        {!submitted && (
          <>
            {/* ── LIVE SCORE CARD ── */}
            <View style={S.scoreCard}>
              <View style={{ alignItems: 'center', marginBottom: 16 }}>
                <View style={[S.scoreRing, { borderColor: verdictColor }]}>
                  <Text style={[S.scoreRingVal, { color: verdictColor }]}>{finalScore}</Text>
                  <Text style={[S.scoreRingLabel, { color: verdictColor }]}>/100</Text>
                </View>
                <View style={[S.verdictBadge, { backgroundColor: verdictColor + '20', borderColor: verdictColor }]}>
                  <Ionicons name={bandIcon(finalScore) as any} size={13} color={verdictColor} />
                  <Text style={[S.verdictBadgeTxt, { color: verdictColor }]}>{verdictLabel}</Text>
                </View>
              </View>

              {/* Layer weights note */}
              <View style={S.weightNote}>
                <Text style={S.weightNoteTxt}>
                  Final score = Assessor 30% + AI 20% + Admin 50% per section · weighted by section %
                </Text>
              </View>

              {/* Live score summary */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 12 }}>
                <ScoreSummaryBlock
                  label="AI Score"
                  value={(() => {
                    if (!aiReview?.section_scores) return aiReview?.overall_score != null ? `${aiReview.overall_score}` : '—';
                    let wTotal = 0, wSum = 0;
                    Object.values(aiReview.section_scores as Record<string, any>).forEach((ss: any) => {
                      if (ss.ai_score != null && ss.weight > 0) { wTotal += ss.ai_score * ss.weight; wSum += ss.weight; }
                    });
                    return wSum > 0 ? `${Math.round(wTotal / wSum * 10) / 10}` : '—';
                  })()}
                  color={Colors.purple ?? '#7C3AED'}
                />
                <ScoreSummaryBlock
                  label="Assessor Score"
                  value={(() => {
                    if (!aiReview?.section_scores) return '—';
                    let wTotal = 0, wSum = 0;
                    Object.values(aiReview.section_scores as Record<string, any>).forEach((ss: any) => {
                      if (ss.assessor_score != null && ss.weight > 0) { wTotal += ss.assessor_score * ss.weight; wSum += ss.weight; }
                    });
                    return wSum > 0 ? `${Math.round(wTotal / wSum * 10) / 10}` : '—';
                  })()}
                  color={Colors.teal}
                />
                <ScoreSummaryBlock
                  label="Admin Final"
                  value={`${finalScore}`}
                  color={verdictColor}
                />
              </View>
            </View>

            {/* ── SECTION SCORE TABLE ── */}
            <View style={[globalStyles.card, { padding: 0 }]}>
              <View style={S.tableSectionHeader}>
                <Text style={S.tableSectionTitle}>Section Scores</Text>
                <Text style={{ fontSize: 11, color: Colors.gray }}>AS = Assessor · AI = AI · AD = Admin · Final = Weighted</Text>
              </View>

              {finalSections.length === 0 ? (
                <View style={{ padding: 20, alignItems: 'center', gap: 8 }}>
                  <Ionicons name="alert-circle-outline" size={32} color={Colors.orange} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>No section scores yet</Text>
                  <Text style={{ fontSize: 12, color: Colors.gray, textAlign: 'center' }}>
                    Go back to the Review screen and save an Admin Score for each section first.
                  </Text>
                  <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { marginTop: 8 }]} onPress={() => router.back()}>
                    <Ionicons name="arrow-back" size={14} color={Colors.dark} />
                    <Text style={globalStyles.btnOutlineText}>Back to Review</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  {finalSections.some(ss => ss.admin_score == null) && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, backgroundColor: Colors.yellowLight, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
                      <Ionicons name="warning-outline" size={14} color={Colors.yellowDark} />
                      <Text style={{ fontSize: 12, color: Colors.yellowDark, fontWeight: '600' }}>
                        Some sections have no admin score yet — final score uses temp (Assessor + AI) for those sections.
                      </Text>
                    </View>
                  )}
                  <View style={S.tblHead}>
                    <Text style={[S.th, { flex: 3 }]}>Section</Text>
                    <Text style={[S.th, { width: 40, textAlign: 'center' }]}>W%</Text>
                    <Text style={[S.th, { width: 50, textAlign: 'center' }]}>AS</Text>
                    <Text style={[S.th, { width: 50, textAlign: 'center' }]}>AI</Text>
                    <Text style={[S.th, { width: 50, textAlign: 'center' }]}>AD</Text>
                    <Text style={[S.th, { width: 60, textAlign: 'center' }]}>Final</Text>
                  </View>
                  {finalSections.map((ss, i) => {
                    const fc = bandColor(ss.final_score);
                    return (
                      <View key={ss.key} style={[S.tblRow, i === finalSections.length - 1 && { borderBottomWidth: 0 }]}>
                        <Text style={[S.td, { flex: 3 }]} numberOfLines={2}>{ss.section_title}</Text>
                        <Text style={[S.tdVal, { width: 40, color: Colors.gray }]}>{ss.weight}%</Text>
                        <Text style={[S.tdVal, { width: 50, color: Colors.teal }]}>
                          {ss.assessor_score != null ? Math.round(ss.assessor_score) : '—'}
                        </Text>
                        <Text style={[S.tdVal, { width: 50, color: Colors.purple ?? '#7C3AED' }]}>
                          {ss.ai_score != null ? Math.round(ss.ai_score) : '—'}
                        </Text>
                        <Text style={[S.tdVal, { width: 50, color: ss.admin_score != null ? Colors.orange : Colors.grayLight }]}>
                          {ss.admin_score != null ? Math.round(ss.admin_score) : '—'}
                        </Text>
                        <Text style={[S.tdVal, { width: 60, color: fc, fontWeight: '800' }]}>
                          {ss.final_score}
                        </Text>
                      </View>
                    );
                  })}
                </>
              )}
            </View>

            {/* ── COMBINED NARRATIVE ── */}
            <View style={[globalStyles.card, { padding: 16 }]}>
              <Text style={S.cardTitle}>Combined Final Narrative</Text>
              <Text style={S.cardDesc}>
                Auto-generated from assessor feedback, AI analysis, and admin scores.
                Edit any section below before submitting.
              </Text>

              <View style={S.narrativeBlock}>
                <Text style={S.narrativeLabel}>Assessor Field Feedback</Text>
                <TextInput
                  style={[S.narrativeInput, { height: 80 }]}
                  multiline
                  value={assessorFeedback}
                  onChangeText={setAssessorFeedback}
                  placeholder="Assessor observations from field visit…"
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              <View style={S.narrativeBlock}>
                <Text style={S.narrativeLabel}>AI Image-Based Reasoning</Text>
                <TextInput
                  style={[S.narrativeInput, { height: 100 }]}
                  multiline
                  value={aiNarrative}
                  onChangeText={setAiNarrative}
                  placeholder="AI observations from section evidence review…"
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              <View style={S.narrativeBlock}>
                <Text style={S.narrativeLabel}>Admin Final Review</Text>
                <TextInput
                  style={[S.narrativeInput, { height: 80 }]}
                  multiline
                  value={adminFeedback}
                  onChangeText={setAdminFeedback}
                  placeholder="Admin contextual judgement and approval conditions…"
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              {/* Preview of combined narrative */}
              <View style={S.narrativePreview}>
                <Text style={S.narrativePreviewLabel}>Combined Narrative Preview</Text>
                <Text style={S.narrativePreviewTxt}>{combinedNarrative}</Text>
              </View>
            </View>

            {/* ── VERDICT SELECTION ── */}
            <View style={[globalStyles.card, { padding: 16 }]}>
              <Text style={S.cardTitle}>Final Verdict</Text>
              <View style={{ gap: 8, marginTop: 8 }}>
                {VERDICT_OPTIONS.map(opt => (
                  <Pressable
                    key={opt.value}
                    style={[S.verdictOption, verdict === opt.value && { borderColor: opt.color, backgroundColor: opt.color + '10' }]}
                    onPress={() => setVerdict(opt.value)}
                  >
                    <View style={[S.verdictRadio, verdict === opt.value && { borderColor: opt.color }]}>
                      {verdict === opt.value && <View style={[S.verdictRadioDot, { backgroundColor: opt.color }]} />}
                    </View>
                    <Ionicons name={opt.icon as any} size={18} color={verdict === opt.value ? opt.color : Colors.grayLight} />
                    <View style={{ flex: 1 }}>
                      <Text style={[S.verdictOptionTitle, verdict === opt.value && { color: opt.color }]}>
                        {opt.label}
                      </Text>
                      <Text style={S.verdictOptionDesc}>{opt.desc}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* ── SUPPORT CATEGORY ── */}
            <View style={[globalStyles.card, { padding: 16 }]}>
              <Text style={S.cardTitle}>Support Category</Text>
              <View style={{ gap: 6, marginTop: 8 }}>
                {SUPPORT_CATEGORIES.map(cat => (
                  <Pressable
                    key={cat}
                    style={[S.supportOption, supportCategory === cat && S.supportOptionActive]}
                    onPress={() => setSupportCategory(supportCategory === cat ? '' : cat)}
                  >
                    <View style={[S.supportRadio, supportCategory === cat && S.supportRadioActive]}>
                      {supportCategory === cat && <View style={S.supportRadioDot} />}
                    </View>
                    <Text style={[S.supportOptionTxt, supportCategory === cat && { color: Colors.orange, fontWeight: '700' }]}>
                      {cat}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* ── SUBMIT ── */}
            <View style={S.submitCard}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.dark }}>
                  Submit Final Verdict
                </Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>
                  Score: {finalScore}/100 · {verdictLabel}
                </Text>
              </View>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { paddingHorizontal: 24 }, submitting && { opacity: 0.6 }]}
                onPress={handleSubmitVerdict}
                disabled={submitting}
              >
                {submitting
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <><Ionicons name="send-outline" size={15} color={Colors.white} />
                     <Text style={globalStyles.btnPrimaryText}>Submit Verdict</Text></>
                }
              </Pressable>
            </View>
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </AppShell>
  );
}

// ─────────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────────
const ScoreSummaryBlock = ({ label, value, color }: { label: string; value: string; color: string }) => (
  <View style={{ alignItems: 'center' }}>
    <Text style={{ fontSize: 22, fontWeight: '800', color }}>{value}</Text>
    <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '600', marginTop: 2 }}>{label}</Text>
  </View>
);

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const S = StyleSheet.create({
  topRow:             { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  backBtn:            { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, backgroundColor: Colors.white },
  backBtnTxt:         { fontSize: 13, fontWeight: '600', color: Colors.dark },
  pageTitle:          { fontSize: 20, fontWeight: '800', color: Colors.dark },
  pageSub:            { fontSize: 12, color: Colors.gray, marginTop: 2 },
  feedbackBanner:     { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 14 },
  feedbackTxt:        { flex: 1, fontSize: 13, fontWeight: '500' },
  successCard:        { alignItems: 'center', padding: 40, backgroundColor: Colors.white, borderRadius: 16, borderWidth: 1, borderColor: Colors.greenLight },
  successTitle:       { fontSize: 22, fontWeight: '800', color: Colors.dark, marginTop: 16 },
  successDesc:        { fontSize: 14, color: Colors.gray, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  scoreCard:          { backgroundColor: Colors.white, borderRadius: 16, borderWidth: 1, borderColor: Colors.border, padding: 20, marginBottom: 16 },
  scoreRing:          { width: 120, height: 120, borderRadius: 60, borderWidth: 6, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  scoreRingVal:       { fontSize: 36, fontWeight: '800' },
  scoreRingLabel:     { fontSize: 13, fontWeight: '600', marginTop: -4 },
  verdictBadge:       { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, borderWidth: 1.5 },
  verdictBadgeTxt:    { fontSize: 13, fontWeight: '700' },
  weightNote:         { backgroundColor: Colors.bg, borderRadius: 8, padding: 10, borderWidth: 1, borderColor: Colors.border },
  weightNoteTxt:      { fontSize: 11, color: Colors.gray, textAlign: 'center' },
  tableSectionHeader: { padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  tableSectionTitle:  { fontSize: 14, fontWeight: '800', color: Colors.dark, marginBottom: 4 },
  tblHead:            { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:                 { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4 },
  tblRow:             { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td:                 { fontSize: 13, color: Colors.dark, paddingRight: 6 },
  tdVal:              { fontSize: 13, textAlign: 'center', fontWeight: '600' },
  cardTitle:          { fontSize: 15, fontWeight: '800', color: Colors.dark, marginBottom: 4 },
  cardDesc:           { fontSize: 12, color: Colors.gray, marginBottom: 12, lineHeight: 17 },
  narrativeBlock:     { marginBottom: 14 },
  narrativeLabel:     { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  narrativeInput:     { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, fontSize: 13, color: Colors.dark, backgroundColor: Colors.bg, textAlignVertical: 'top', lineHeight: 19 },
  narrativePreview:   { backgroundColor: '#F0FDF4', borderRadius: 10, padding: 14, borderWidth: 1, borderColor: Colors.green + '40', marginTop: 8 },
  narrativePreviewLabel: { fontSize: 10, fontWeight: '800', color: Colors.green, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  narrativePreviewTxt:   { fontSize: 12, color: Colors.dark, lineHeight: 19 },
  verdictOption:      { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  verdictOptionTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  verdictOptionDesc:  { fontSize: 11, color: Colors.gray, marginTop: 2 },
  verdictRadio:       { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  verdictRadioDot:    { width: 10, height: 10, borderRadius: 5 },
  supportOption:      { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  supportOptionActive:{ borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  supportOptionTxt:   { fontSize: 13, color: Colors.dark },
  supportRadio:       { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  supportRadioActive: { borderColor: Colors.orange },
  supportRadioDot:    { width: 9, height: 9, borderRadius: 4.5, backgroundColor: Colors.orange },
  submitCard:         { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
});