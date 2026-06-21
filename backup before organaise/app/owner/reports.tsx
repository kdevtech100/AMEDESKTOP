import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchOwnerReports } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getOwnerCache, saveOwnerCache } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

const scoreColor = (s: number) => s >= 70 ? Colors.green : s >= 50 ? Colors.orange : Colors.red;
const fmtDate = (d?: string) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export default function OwnerAssessments() {
  const router = useRouter();
  const { isOnline } = useNetwork();
  const [data,       setData]       = useState<any>(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache,  setFromCache]  = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      if (isOnline !== false) {
        const res = await fetchOwnerReports();
        setData(res.data);
        const db = await getDB();
        await saveOwnerCache(db, 'owner_reports', res.data);
        setFromCache(false);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB();
      const cached = await getOwnerCache(db, 'owner_reports');
      if (cached) { setData(cached); setFromCache(true); }
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOnline]);

  useEffect(() => { load(); }, [load]);

  const latest     = data?.assessments?.[0];
  const HISTORY_CARDS = (data?.assessments ?? []).map((a: any) => ({
    type: a.assessment_type, date: fmtDate(a.submitted_at),
    assessor: a.assessor_name ?? '—', score: `${a.overall_score}%`,
    color: scoreColor(a.overall_score), desc: a.score_band ?? '—',
  }));
  const SCORECARD = (data?.scorecard ?? []).map((s: any) => ({
    label: s.section_title, score: `${Math.round(s.avg_score ?? 0)}%`,
    color: scoreColor(Math.round(s.avg_score ?? 0)),
  }));
  const TAGS = latest?.score_band ? [latest.score_band] : [];
  const SUMMARY_LIST_1 = [
    { label: 'Overall score',     value: latest ? `${latest.overall_score}%` : '—' },
    { label: 'Score band',        value: latest?.score_band ?? '—' },
    { label: 'Assessment type',   value: latest?.assessment_type ?? '—' },
    { label: 'Assessor',          value: latest?.assessor_name ?? '—' },
  ];
  const SUMMARY_LIST_2 = [
    { label: 'Total assessments', value: String(data?.assessments?.length ?? 0) },
    { label: 'Latest date',       value: latest ? fmtDate(latest.submitted_at) : '—' },
    { label: 'Status',            value: latest?.status ?? '—' },
    { label: 'Sections scored',   value: String(data?.scorecard?.length ?? 0) },
  ];

  if (loading) return (
    <AppShell currentRole="owner">
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={Colors.orange} /></View>
    </AppShell>
  );

  return (
    <AppShell currentRole="owner">

      {fromCache && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orange, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 }}>Offline — showing cached reports.</Text>
        </View>
      )}
      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.orange} />}>
        
        {/* ── HISTORY CARDS (Horizontal Scroll) ── */}
        <View style={{ marginBottom: 20 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
            {HISTORY_CARDS.map((card: any, idx: any) => (
              <View key={idx} style={[styles.historyCard, { borderLeftColor: card.color }]}>
                <View style={styles.historyCardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.historyCardTitle}>{card.type}</Text>
                    <Text style={styles.historyCardMeta}>{card.date} · {card.assessor}</Text>
                  </View>
                  <Text style={[styles.historyCardScore, { color: card.color }]}>{card.score}</Text>
                </View>
                <View style={styles.historyCardDescBox}>
                  <Text style={styles.historyCardDescText}>{card.desc}</Text>
                </View>
                
              </View>
            ))}
          </ScrollView>
        </View>

        {/* ── DETAILED REPORT CONTAINER ── */}
        <View style={styles.reportContainer}>
          
          {/* Report Header */}
          <View style={styles.reportHeader}>
            <Text style={styles.reportLogo}>Firgun</Text>
            <Text style={styles.reportTitle}>Baseline & Business-Readiness Report — Likir Willow Homestay</Text>
            <Text style={styles.reportMeta}>Re-assessment · 28 March 2026 · Assessor: Priya Sharma · LHSF-26-001</Text>
          </View>

          {/* Report Body */}
          <View style={styles.reportBody}>
            
            {/* Top Grid: Scorecard vs Overview */}
            <View style={styles.grid2}>
              
              {/* Left: Scorecard */}
              <View style={{ flex: 1, minWidth: '45%' }}>
                <Text style={styles.sectionHeading}>Section-wise Scorecard</Text>
                {SCORECARD.map((item: any, idx: any) => (
                  <View key={idx} style={styles.scoreRow}>
                    <Text style={styles.scoreRowLabel}>{item.label}</Text>
                    <Text style={[styles.scoreRowVal, { color: item.color }]}>{item.score}</Text>
                  </View>
                ))}
              </View>

              {/* Right: Overview & Tags */}
              <View style={{ flex: 1, minWidth: '45%', alignItems: 'center', paddingTop: 10 }}>
                {/* Visual Ring */}
                <View style={styles.scoreRingWrap}>
                  <View style={styles.scoreRing}>
                    <Text style={styles.scoreRingText}>72%</Text>
                  </View>
                  <Text style={styles.overallScoreLabel}>Overall Score</Text>
                  <Text style={styles.overallScoreDelta}>↑ 34 pts from baseline</Text>
                </View>

                {/* Status Badge */}
                <View style={styles.statusBox}>
                  <Text style={styles.statusBoxTitle}>✅ Near Market-Ready</Text>
                  <Text style={styles.statusBoxSub}>Training first, then reassessment and HHFS review</Text>
                </View>

                {/* Tag Cloud */}
                <View style={styles.tagCloud}>
                  {TAGS.map((tag, idx) => (
                    <View key={idx} style={styles.tagChip}><Text style={styles.tagChipText}>{tag}</Text></View>
                  ))}
                </View>
              </View>
            </View>

            {/* Middle Grid: Pros & Cons */}
            <View style={[styles.grid2, { marginTop: 16 }]}>
              <View style={styles.infoBox}>
                <Text style={styles.infoBoxLabel}>What is working well</Text>
                <Text style={styles.infoBoxText}>Warm host family, authentic local food, usable guest rooms, strong village location value, and good potential for village-walk and farm-based experiences.</Text>
              </View>
              <View style={styles.infoBox}>
                <Text style={styles.infoBoxLabel}>Main gaps identified</Text>
                <Text style={styles.infoBoxText}>Washroom ventilation, final written rate chart, better listing photos, signboard installation, and clearer packaging/pricing of experiences.</Text>
              </View>
            </View>

            {/* Narrative Section */}
            <View style={[styles.infoBox, { marginTop: 16, width: '100%' }]}>
              <Text style={styles.infoBoxLabel}>Assessor Narrative</Text>
              <Text style={styles.infoBoxText}>The homestay is real, active and verifiable on ground. It has operational proof, visible family participation, and strong hospitality intent. It is not yet fully market-ready because pricing clarity, listing materials and one key washroom issue remain unresolved. The property should move through training and minor corrections first, followed by reassessment and then HHFS review.</Text>
            </View>

            {/* Bottom Grid: Summaries */}
            <View style={[styles.grid2, { marginTop: 16 }]}>
              <View style={[styles.card, { flex: 1, minWidth: '45%' }]}>
                {SUMMARY_LIST_1.map((item, idx) => (
                  <View key={idx} style={[styles.summaryRow, idx === SUMMARY_LIST_1.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={styles.summaryLabel}>{item.label}</Text>
                    <Text style={styles.summaryValue}>{item.value}</Text>
                  </View>
                ))}
              </View>
              <View style={[styles.card, { flex: 1, minWidth: '45%' }]}>
                {SUMMARY_LIST_2.map((item, idx) => (
                  <View key={idx} style={[styles.summaryRow, idx === SUMMARY_LIST_2.length - 1 && { borderBottomWidth: 0 }]}>
                    <Text style={styles.summaryLabel}>{item.label}</Text>
                    <Text style={styles.summaryValue}>{item.value}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Footer Actions */}
            <View style={styles.reportFooterActions}>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.white }}>📥 Download PDF</Text>
              </Pressable>
              <Pressable style={[styles.btnOutlineSm, { flex: 1, paddingVertical: 12 }]}>
                <Text style={styles.btnOutlineSmText}>Share Report</Text>
              </Pressable>
            </View>

          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </AppShell>
  );
}

// ── STYLES ──

const styles = StyleSheet.create({
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },

  // HISTORY CARDS
  historyCard: { width: 280, backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, borderLeftWidth: 4, padding: 16 },
  historyCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  historyCardTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  historyCardMeta: { fontSize: 11, color: Colors.gray, marginTop: 2 },
  historyCardScore: { fontSize: 24, fontWeight: '800' },
  historyCardDescBox: { backgroundColor: Colors.bg, padding: 10, borderRadius: 8, marginBottom: 14 },
  historyCardDescText: { fontSize: 11, color: Colors.dark2, lineHeight: 16 },
  btnOutlineSm: { width: '100%', paddingVertical: 8, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, alignItems: 'center' },
  btnOutlineSmText: { fontSize: 12, fontWeight: '600', color: Colors.dark },

  // DETAILED REPORT
  reportContainer: { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  reportHeader: { padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  reportLogo: { fontSize: 20, fontWeight: '700', fontStyle: 'italic', color: Colors.orange, marginBottom: 8 },
  reportTitle: { fontSize: 16, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  reportMeta: { fontSize: 12, color: Colors.gray },
  reportBody: { padding: 20 },

  // SCORECARD
  sectionHeading: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 10 },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  scoreRowLabel: { fontSize: 12, color: Colors.dark2 },
  scoreRowVal: { fontSize: 12, fontWeight: '700' },

  // SCORE RING & OVERVIEW
  scoreRingWrap: { alignItems: 'center', marginBottom: 16 },
  scoreRing: { width: 90, height: 90, borderRadius: 45, borderWidth: 8, borderColor: Colors.green, justifyContent: 'center', alignItems: 'center' },
  scoreRingText: { fontSize: 22, fontWeight: '800', color: Colors.dark },
  overallScoreLabel: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginTop: 8 },
  overallScoreDelta: { fontSize: 12, color: Colors.green, fontWeight: '600' },

  statusBox: { backgroundColor: Colors.greenLight, borderRadius: 10, padding: 12, alignItems: 'center', marginBottom: 16, width: '100%' },
  statusBoxTitle: { fontSize: 13, fontWeight: '800', color: Colors.green },
  statusBoxSub: { fontSize: 11, color: Colors.green, marginTop: 4, textAlign: 'center' },

  tagCloud: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  tagChip: { backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  tagChipText: { fontSize: 10, color: Colors.dark2, fontWeight: '600' },

  // INFO BOXES (Pros, Cons, Narrative)
  infoBox: { flex: 1, minWidth: '45%', backgroundColor: Colors.bg, borderRadius: 10, padding: 16 },
  infoBoxLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', color: Colors.gray, marginBottom: 8, letterSpacing: 0.5 },
  infoBoxText: { fontSize: 13, color: Colors.dark2, lineHeight: 20 },

  // SUMMARY CARDS
  card: { backgroundColor: Colors.white, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, padding: 16 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  summaryLabel: { fontSize: 12, color: Colors.gray, flex: 1, paddingRight: 10 },
  summaryValue: { fontSize: 12, fontWeight: '700', color: Colors.dark, flex: 1.5, textAlign: 'right' },

  // ACTIONS
  reportFooterActions: { flexDirection: 'row', gap: 12, marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: Colors.border },
});