import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator, Image, Linking, Pressable,
    RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchAssessmentView } from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

// ── Types ─────────────────────────────────────────────────────
interface Field {
  field_id: number;
  label: string;
  type: string;
  value: string;
  score?: number;
  order: number;
}
interface Block   { id: number; title: string; order: number; fields: Field[]; }
interface Section { id: number; title: string; order: number; blocks: Block[]; }
interface MediaItem {
  id: number; url: string; field_label: string; media_type: string;
  gps_lat?: string; gps_lng?: string; created_at: string; file_path: string;
}
interface Assessment {
  id: number; assessment_number: string; assessment_type: string;
  visit_mode: string; status: string; overall_score: number; score_band: string;
  assessor_notes: string; recommendation: string; admin_review_note: string;
  homestay_name: string; cluster_name: string; form_title: string;
  submitted_at: string; created_at: string;
  reassessment_flag: number; reassessment_reason: string;
  sections: Section[]; media: MediaItem[];
}

// ── Helpers ───────────────────────────────────────────────────
const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  Draft:          { bg: Colors.tealLight,   fg: Colors.teal   },
  Submitted:      { bg: Colors.blueLight,   fg: Colors.blue   },
  'Under Review': { bg: Colors.yellowLight, fg: Colors.orange },
  Approved:       { bg: Colors.greenLight,  fg: Colors.green  },
  Rejected:       { bg: Colors.redLight,    fg: Colors.red    },
};
const SCORE_COLOR = (s: number) =>
  s >= 75 ? Colors.green : s >= 50 ? Colors.orange : s > 0 ? Colors.red : Colors.gray;

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const isImage = (url: string) => /\.(jpg|jpeg|png|gif|webp)$/i.test(url);

const renderValue = (f: Field): string => {
  const v = f.value ?? '';
  if (!v || v === 'null') return '—';
  try {
    const p = JSON.parse(v);
    if (Array.isArray(p)) return p.join(', ');
    if (typeof p === 'object') return Object.entries(p).map(([k, val]) => `${k}: ${val}`).join(' · ');
  } catch {}
  return v;
};

// ── Component ─────────────────────────────────────────────────
export default function ViewAssessment() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    assessmentId: string;
    assessmentNumber?: string;
    homestayName?: string;
  }>();

  const assessmentId = Number(params.assessmentId);
  const [data,        setData]        = useState<Assessment | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [error,       setError]       = useState('');
  const [activeTab,    setActiveTab]   = useState<'answers' | 'media' | 'summary'>('answers');
  const [activeSection, setActiveSection] = useState<number>(0);
  const [expandedImg,  setExpandedImg]  = useState<string | null>(null);

  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetchAssessmentView(assessmentId);
      setData(res.data);
    } catch (e: any) {
      setError(e.message || 'Failed to load assessment.');
    } finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { load(); }, [assessmentId]);

  if (loading) return (
    <AppShell currentRole="assessor">
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
        <ActivityIndicator color={Colors.teal} size="large" />
        <Text style={{ color: Colors.gray, fontSize: 13 }}>Loading assessment…</Text>
      </View>
    </AppShell>
  );

  if (error || !data) return (
    <AppShell currentRole="assessor">
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 12 }}>
        <Ionicons name="alert-circle-outline" size={48} color={Colors.red} />
        <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.dark }}>Could not load assessment</Text>
        <Text style={{ fontSize: 13, color: Colors.gray, textAlign: 'center' }}>{error}</Text>
        <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => router.back()}>
          <Text style={globalStyles.btnOutlineText}>Go Back</Text>
        </Pressable>
      </View>
    </AppShell>
  );

  const statusMeta  = STATUS_COLORS[data.status] ?? { bg: Colors.bg, fg: Colors.gray };
  const scoreColor  = SCORE_COLOR(data.overall_score);
  const sections    = data.sections ?? [];
  const media       = data.media    ?? [];
  const totalFields = sections.reduce((acc, s) => acc + s.blocks.reduce((a, b) => a + b.fields.length, 0), 0);
  const images      = media.filter(m => isImage(m.url));
  const files       = media.filter(m => !isImage(m.url));

  return (
    <AppShell currentRole="assessor">
      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.teal} />}
      >

        {/* ── HEADER ── */}
        <View style={S.pageHeader}>
          <Pressable style={S.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={16} color={Colors.dark} />
            <Text style={S.backBtnText}>Back</Text>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={S.pageTitle}>{data.homestay_name}</Text>
            <Text style={S.pageSub}>{data.assessment_number} · {data.form_title} · {data.cluster_name}</Text>
          </View>
          <View style={[S.statusBadge, { backgroundColor: statusMeta.bg }]}>
            <Text style={[S.statusBadgeText, { color: statusMeta.fg }]}>{data.status}</Text>
          </View>
        </View>

        {/* ── REASSESSMENT BANNER ── */}
        {!!data.reassessment_flag && (
          <View style={S.reassessBanner}>
            <Ionicons name="refresh-circle" size={18} color={Colors.orange} />
            <View style={{ flex: 1 }}>
              <Text style={S.reassessBannerTitle}>Flagged for Reassessment</Text>
              {!!data.reassessment_reason && <Text style={S.reassessBannerText}>{data.reassessment_reason}</Text>}
            </View>
          </View>
        )}

        {/* ── SCORE STRIP ── */}
        <View style={S.scoreStrip}>
          {[
            { val: data.overall_score > 0 ? `${data.overall_score}%` : '—', sub: data.score_band || '', label: 'Score', color: data.overall_score > 0 ? scoreColor : Colors.gray },
            { val: String(totalFields), sub: `${sections.length} sections`, label: 'Answers', color: Colors.dark },
            { val: String(media.length), sub: `${images.length} imgs · ${files.length} files`, label: 'Media', color: Colors.dark },
            { val: data.visit_mode?.split(' ').slice(-1)[0] ?? '—', sub: data.assessment_type, label: 'Visit', color: Colors.dark },
            { val: fmtDate(data.submitted_at), sub: 'Submitted', label: 'Date', color: Colors.dark },
          ].map((item, i, arr) => (
            <React.Fragment key={item.label}>
              <View style={S.scoreBlock}>
                <Text style={[S.scoreVal, { color: item.color }]} numberOfLines={1}>{item.val}</Text>
                {!!item.sub && <Text style={[S.scoreSub, { color: item.color === Colors.dark ? Colors.gray : item.color }]} numberOfLines={1}>{item.sub}</Text>}
                <Text style={S.scoreLabel}>{item.label}</Text>
              </View>
              {i < arr.length - 1 && <View style={S.scoreDivider} />}
            </React.Fragment>
          ))}
        </View>

        {/* ── TABS ── */}
        <View style={S.tabRow}>
          {([
            { id: 'answers', label: `Answers`,          icon: 'document-text-outline'      },
            { id: 'media',   label: `Media (${media.length})`, icon: 'images-outline'      },
            { id: 'summary', label: 'Summary',          icon: 'information-circle-outline' },
          ] as { id: typeof activeTab; label: string; icon: string }[]).map(t => (
            <Pressable key={t.id}
              style={[S.tab, activeTab === t.id && S.tabActive]}
              onPress={() => setActiveTab(t.id)}
            >
              <Ionicons name={t.icon as any} size={13} color={activeTab === t.id ? Colors.white : Colors.gray} />
              <Text style={[S.tabText, activeTab === t.id && S.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* ══ TAB: ANSWERS ══ */}
        {activeTab === 'answers' && (
          sections.length === 0 ? (
            <View style={globalStyles.emptyState}>
              <Ionicons name="document-outline" size={40} color={Colors.grayLight} />
              <Text style={globalStyles.emptyTitle}>No answers recorded</Text>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {/* ── SECTION TABS ── */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}
                contentContainerStyle={{ paddingBottom: 4, gap: 8, flexDirection: 'row' }}>
                {sections.map((sec, si) => {
                  const isActive = activeSection === si;
                  const fieldCount = sec.blocks.reduce((a, b) => a + b.fields.length, 0);
                  return (
                    <Pressable
                      key={sec.id}
                      style={[S.sectionTab, isActive && S.sectionTabActive]}
                      onPress={() => setActiveSection(si)}
                    >
                      <View style={[S.sectionTabNum, isActive && S.sectionTabNumActive]}>
                        <Text style={[S.sectionTabNumText, isActive && { color: Colors.white }]}>{si + 1}</Text>
                      </View>
                      <View>
                        <Text style={[S.sectionTabLabel, isActive && S.sectionTabLabelActive]} numberOfLines={1}>
                          {sec.title}
                        </Text>
                        <Text style={S.sectionTabMeta}>{fieldCount} fields</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* ── ACTIVE SECTION BLOCKS ── */}
              {sections[activeSection] && (
                <View style={S.sectionCard}>
                  {/* Section heading */}
                  <View style={S.sectionCardHeader}>
                    <View style={S.sectionNumber}>
                      <Text style={S.sectionNumberText}>{activeSection + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={S.sectionTitle}>{sections[activeSection].title}</Text>
                      <Text style={S.sectionMeta}>
                        {sections[activeSection].blocks.length} blocks · {sections[activeSection].blocks.reduce((a, b) => a + b.fields.length, 0)} fields
                      </Text>
                    </View>
                  </View>

                  {/* Blocks */}
                  {sections[activeSection].blocks.map(block => (
                    <View key={block.id} style={S.blockWrapper}>
                      <View style={S.blockHeader}>
                        <Ionicons name="layers-outline" size={11} color={Colors.primary ?? Colors.teal} />
                        <Text style={S.blockTitle}>{block.title}</Text>
                      </View>
                      {block.fields.map((f, fi) => {
                        const val      = renderValue(f);
                        const hasScore = f.score != null;
                        const scoreC   = hasScore ? SCORE_COLOR(Number(f.score) * 10) : Colors.gray;
                        const isEmpty  = val === '—';
                        return (
                          <View key={f.field_id} style={[S.fieldRow, fi === block.fields.length - 1 && { borderBottomWidth: 0 }]}>
                            <View style={S.fieldLeft}>
                              <Text style={S.fieldNum}>{fi + 1}</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={S.fieldLabel}>{f.label}</Text>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                                <Text style={[
                                  S.fieldValue,
                                  isEmpty && S.fieldValueEmpty,
                                  f.type === 'Yes/No' && val === 'Yes' && S.fieldValueYes,
                                  f.type === 'Yes/No' && val === 'No'  && S.fieldValueNo,
                                ]}>{val}</Text>
                                {hasScore && (
                                  <View style={[S.scoreChip, { backgroundColor: scoreC + '20', borderColor: scoreC + '50' }]}>
                                    <Text style={[S.scoreChipText, { color: scoreC }]}>{f.score}/10</Text>
                                  </View>
                                )}
                              </View>
                              <Text style={S.fieldType}>{f.type}</Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              )}

              {/* Section navigation */}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <Pressable
                  style={[S.navBtn, activeSection === 0 && { opacity: 0.35 }]}
                  onPress={() => setActiveSection(s => Math.max(0, s - 1))}
                  disabled={activeSection === 0}
                >
                  <Ionicons name="chevron-back" size={14} color={Colors.dark} />
                  <Text style={S.navBtnText}>Previous</Text>
                </Pressable>
                <Text style={{ fontSize: 12, color: Colors.gray, alignSelf: 'center' }}>
                  {activeSection + 1} / {sections.length}
                </Text>
                <Pressable
                  style={[S.navBtn, activeSection === sections.length - 1 && { opacity: 0.35 }]}
                  onPress={() => setActiveSection(s => Math.min(sections.length - 1, s + 1))}
                  disabled={activeSection === sections.length - 1}
                >
                  <Text style={S.navBtnText}>Next</Text>
                  <Ionicons name="chevron-forward" size={14} color={Colors.dark} />
                </Pressable>
              </View>
            </View>
          )
        )}

        {/* ══ TAB: MEDIA ══ */}
        {activeTab === 'media' && (
          media.length === 0 ? (
            <View style={globalStyles.emptyState}>
              <Ionicons name="images-outline" size={40} color={Colors.grayLight} />
              <Text style={globalStyles.emptyTitle}>No media uploaded</Text>
            </View>
          ) : (
            <View style={{ gap: 16 }}>

              {/* ── IMAGE GALLERY GRID ── */}
              {images.length > 0 && (
                <View style={S.galleryCard}>
                  <View style={S.galleryHeader}>
                    <Ionicons name="images-outline" size={14} color={Colors.teal} />
                    <Text style={S.galleryHeaderText}>Photos ({images.length})</Text>
                  </View>
                  <View style={S.galleryGrid}>
                    {images.map(m => {
                      const isExpanded = expandedImg === m.url;
                      return (
                        <View key={m.id} style={isExpanded ? S.galleryItemExpanded : S.galleryItem}>
                          <Pressable onPress={() => setExpandedImg(isExpanded ? null : m.url)}>
                            <Image
                              source={{ uri: m.url }}
                              style={isExpanded ? S.galleryImgExpanded : S.galleryImg}
                              resizeMode={isExpanded ? 'contain' : 'cover'}
                            />
                            {/* Expand/collapse hint */}
                            <View style={S.galleryImgOverlay}>
                              <Ionicons
                                name={isExpanded ? 'contract-outline' : 'expand-outline'}
                                size={12} color={Colors.white}
                              />
                            </View>
                          </Pressable>
                          {/* Caption */}
                          <View style={S.galleryCaption}>
                            <Text style={S.galleryCaptionText} numberOfLines={isExpanded ? 3 : 1}>
                              {m.field_label || 'Photo'}
                            </Text>
                            {/* GPS */}
                            {m.gps_lat && m.gps_lng ? (
                              <Pressable
                                style={S.gpsRow}
                                onPress={() => Linking.openURL(`https://maps.google.com/?q=${m.gps_lat},${m.gps_lng}`)}
                              >
                                <Ionicons name="location-outline" size={10} color={Colors.green} />
                                <Text style={S.gpsText}>
                                  {parseFloat(m.gps_lat).toFixed(4)}, {parseFloat(m.gps_lng).toFixed(4)}
                                </Text>
                                <Text style={S.gpsLink}>Map →</Text>
                              </Pressable>
                            ) : (
                              <View style={S.gpsRow}>
                                <Ionicons name="location-outline" size={10} color={Colors.grayLight} />
                                <Text style={[S.gpsText, { color: Colors.grayLight }]}>No GPS</Text>
                              </View>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* ── FILE LIST ── */}
              {files.length > 0 && (
                <View style={S.fileCard}>
                  <View style={S.galleryHeader}>
                    <Ionicons name="document-attach-outline" size={14} color={Colors.blue} />
                    <Text style={[S.galleryHeaderText, { color: Colors.blue }]}>Files ({files.length})</Text>
                  </View>
                  {files.map((m, i) => (
                    <Pressable
                      key={m.id}
                      style={[S.fileRow, i === files.length - 1 && { borderBottomWidth: 0 }]}
                      onPress={() => Linking.openURL(m.url)}
                    >
                      <Ionicons name="document-outline" size={20} color={Colors.blue} />
                      <View style={{ flex: 1 }}>
                        <Text style={S.fileName} numberOfLines={1}>
                          {m.file_path?.split('/').pop() ?? 'File'}
                        </Text>
                        <Text style={S.fileField} numberOfLines={1}>{m.field_label}</Text>
                      </View>
                      <Ionicons name="open-outline" size={14} color={Colors.blue} />
                    </Pressable>
                  ))}
                </View>
              )}

            </View>
          )
        )}

        {/* ══ TAB: SUMMARY ══ */}
        {activeTab === 'summary' && (
          <View style={{ gap: 12 }}>
            <View style={S.card}>
              <Text style={S.cardTitle}>Assessment Details</Text>
              {[
                { label: 'Assessment No.',  val: data.assessment_number },
                { label: 'Form',            val: data.form_title },
                { label: 'Type',            val: data.assessment_type },
                { label: 'Visit Mode',      val: data.visit_mode },
                { label: 'Status',          val: data.status },
                { label: 'Submitted',       val: fmtDate(data.submitted_at) },
                { label: 'Created',         val: fmtDate(data.created_at) },
              ].map((r, i, arr) => (
                <View key={r.label} style={[S.summaryRow, i === arr.length - 1 && { borderBottomWidth: 0 }]}>
                  <Text style={S.summaryLabel}>{r.label}</Text>
                  <Text style={S.summaryVal}>{r.val || '—'}</Text>
                </View>
              ))}
            </View>

            {data.overall_score > 0 && (
              <View style={S.card}>
                <Text style={S.cardTitle}>Score</Text>
                <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                  <Text style={[S.bigScore, { color: scoreColor }]}>{data.overall_score}%</Text>
                  <Text style={[S.bigBand, { color: scoreColor }]}>{data.score_band}</Text>
                </View>
                <View style={S.scoreBarBg}>
                  <View style={[S.scoreBarFill, { width: `${data.overall_score}%` as any, backgroundColor: scoreColor }]} />
                </View>
                <View style={{ height: 12 }} />
              </View>
            )}

            {!!data.assessor_notes && (
              <View style={S.card}>
                <Text style={S.cardTitle}>Assessor Notes</Text>
                <Text style={S.noteText}>{data.assessor_notes}</Text>
              </View>
            )}

            {!!data.recommendation && (
              <View style={S.card}>
                <Text style={S.cardTitle}>Recommendation</Text>
                <View style={S.recChip}>
                  <Ionicons name="checkmark-circle-outline" size={15} color={Colors.teal} />
                  <Text style={S.recText}>{data.recommendation}</Text>
                </View>
              </View>
            )}

            {!!data.admin_review_note && (
              <View style={[S.card, { borderLeftWidth: 3, borderLeftColor: Colors.orange }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <Ionicons name="shield-checkmark-outline" size={14} color={Colors.orange} />
                  <Text style={[S.cardTitle, { color: Colors.orange, borderBottomWidth: 0, paddingBottom: 0 }]}>Admin Review</Text>
                </View>
                <Text style={S.noteText}>{data.admin_review_note}</Text>
              </View>
            )}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </AppShell>
  );
}

// ── Styles ────────────────────────────────────────────────────
const S = StyleSheet.create({
  pageHeader:    { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 16, flexWrap: 'wrap' },
  backBtn:       { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  backBtnText:   { fontSize: 12, fontWeight: '600', color: Colors.dark },
  pageTitle:     { fontSize: 20, fontWeight: '800', color: Colors.dark },
  pageSub:       { fontSize: 12, color: Colors.gray, marginTop: 3 },
  statusBadge:   { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  statusBadgeText: { fontSize: 12, fontWeight: '700' },

  reassessBanner:      { flexDirection: 'row', gap: 10, backgroundColor: Colors.orangeLight, borderWidth: 1, borderColor: Colors.orange, borderRadius: 10, padding: 14, marginBottom: 16 },
  reassessBannerTitle: { fontSize: 13, fontWeight: '800', color: Colors.orange, marginBottom: 3 },
  reassessBannerText:  { fontSize: 12, color: Colors.dark, lineHeight: 17 },

  scoreStrip:  { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 16, overflow: 'hidden' },
  scoreBlock:  { flex: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4 },
  scoreDivider:{ width: 1, backgroundColor: Colors.border, marginVertical: 8 },
  scoreVal:    { fontSize: 13, fontWeight: '800', color: Colors.dark, marginBottom: 1, textAlign: 'center' },
  scoreSub:    { fontSize: 9, fontWeight: '600', textAlign: 'center', marginBottom: 2 },
  scoreLabel:  { fontSize: 8, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.3 },

  tabRow:      { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tab:         { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  tabActive:   { backgroundColor: Colors.dark, borderColor: Colors.dark },
  tabText:     { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabTextActive:{ color: Colors.white },

  // Section tabs
  sectionTab:         { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, maxWidth: 200 },
  sectionTabActive:   { backgroundColor: Colors.dark, borderColor: Colors.dark },
  sectionTabNum:      { width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  sectionTabNumActive:{ backgroundColor: Colors.teal, borderColor: Colors.teal },
  sectionTabNumText:  { fontSize: 10, fontWeight: '800', color: Colors.gray },
  sectionTabLabel:    { fontSize: 12, fontWeight: '700', color: Colors.gray, maxWidth: 140 },
  sectionTabLabelActive:{ color: Colors.white },
  sectionTabMeta:     { fontSize: 10, color: Colors.grayLight, marginTop: 1 },

  sectionCard:        { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  sectionCardHeader:  { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sectionNumber:      { width: 28, height: 28, borderRadius: 14, backgroundColor: Colors.dark, alignItems: 'center', justifyContent: 'center' },
  sectionNumberText:  { fontSize: 11, fontWeight: '800', color: Colors.white },
  sectionTitle:       { fontSize: 14, fontWeight: '800', color: Colors.dark },
  sectionMeta:        { fontSize: 11, color: Colors.gray, marginTop: 2 },

  navBtn:     { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  navBtnText: { fontSize: 12, fontWeight: '600', color: Colors.dark },

  blockWrapper:  { borderTopWidth: 1, borderTopColor: Colors.border },
  blockHeader:   { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  blockTitle:    { fontSize: 11, fontWeight: '800', color: Colors.primary ?? Colors.teal, textTransform: 'uppercase', letterSpacing: 0.5 },

  fieldRow:      { flexDirection: 'row', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  fieldLeft:     { width: 24, alignItems: 'center', paddingTop: 2 },
  fieldNum:      { fontSize: 10, fontWeight: '800', color: Colors.grayLight },
  fieldLabel:    { fontSize: 13, fontWeight: '600', color: Colors.dark, lineHeight: 18 },
  fieldValue:    { fontSize: 13, color: Colors.dark, lineHeight: 18, flex: 1 },
  fieldValueEmpty:{ color: Colors.grayLight, fontStyle: 'italic' },
  fieldValueYes: { color: Colors.green, fontWeight: '700' },
  fieldValueNo:  { color: Colors.red,   fontWeight: '700' },
  fieldType:     { fontSize: 10, color: Colors.grayLight, marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.3 },
  scoreChip:     { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  scoreChipText: { fontSize: 10, fontWeight: '800' },

  // Gallery
  galleryCard:       { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  galleryHeader:     { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  galleryHeaderText: { fontSize: 13, fontWeight: '700', color: Colors.teal },
  galleryGrid:       { flexDirection: 'row', flexWrap: 'wrap', padding: 8, gap: 8 },
  galleryItem:       { width: '31%', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  galleryItemExpanded:{ width: '100%', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: Colors.teal, backgroundColor: Colors.bg },
  galleryImg:        { width: '100%', height: 100 },
  galleryImgExpanded:{ width: '100%', height: 320 },
  galleryImgOverlay: { position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 5, padding: 4 },
  galleryCaption:    { padding: 7 },
  galleryCaptionText:{ fontSize: 10, fontWeight: '600', color: Colors.dark, marginBottom: 4 },
  gpsRow:       { flexDirection: 'row', alignItems: 'center', gap: 3 },
  gpsText:      { fontSize: 9, color: Colors.green, flex: 1 },
  gpsLink:      { fontSize: 9, color: Colors.blue, fontWeight: '700' },

  fileCard:   { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  fileRow:    { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  fileName:   { fontSize: 13, fontWeight: '600', color: Colors.blue },
  fileField:  { fontSize: 11, color: Colors.gray, marginTop: 2 },

  // Summary
  card:         { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  cardTitle:    { fontSize: 13, fontWeight: '800', color: Colors.dark, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  summaryRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 10, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  summaryLabel: { fontSize: 12, color: Colors.gray, width: 130 },
  summaryVal:   { fontSize: 12, fontWeight: '600', color: Colors.dark, flex: 1, textAlign: 'right' },
  bigScore:     { fontSize: 48, fontWeight: '900', lineHeight: 56 },
  bigBand:      { fontSize: 13, fontWeight: '700', marginTop: 4 },
  scoreBarBg:   { height: 8, backgroundColor: Colors.border, borderRadius: 4, marginHorizontal: 16, overflow: 'hidden' },
  scoreBarFill: { height: 8, borderRadius: 4 },
  noteText:     { fontSize: 13, color: Colors.dark, lineHeight: 20, padding: 16 },
  recChip:      { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.tealLight, borderRadius: 8, padding: 12, margin: 16 },
  recText:      { fontSize: 13, fontWeight: '700', color: Colors.teal, flex: 1 },
});