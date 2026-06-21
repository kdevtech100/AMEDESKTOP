import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { createOwnerRequest, fetchOwnerDashboard } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getOwnerCache, saveOwnerCache } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

const CACHE_KEY = 'owner_dashboard';

// Icon map for stat keys
const STAT_META: Record<string, { icon: string; color: string; bg: string }> = {
  score:     { icon: '📋', color: Colors.orange, bg: Colors.orangeLight },
  training:  { icon: '🎓', color: Colors.teal,   bg: Colors.tealLight },
  knowledge: { icon: '🧠', color: Colors.green,  bg: Colors.greenLight },
  actions:   { icon: '🤝', color: Colors.blue,   bg: Colors.blueLight },
};


export default function OwnerDashboard() {
  const router = useRouter();
  const { isOnline } = useNetwork();
  const [planVisitModalVisible, setPlanVisitModalVisible] = useState(false);
  const [visitForm,   setVisitForm]   = useState({ purpose: '', date: '', mode: 'Field Visit' });
  const [visitSaving, setVisitSaving] = useState(false);

  const handleScheduleVisit = async () => {
    if (!visitForm.purpose.trim() || !visitForm.date.trim()) {
      Alert.alert('Required', 'Please enter a purpose and date.');
      return;
    }
    setVisitSaving(true);
    try {
      // Creates as a support request so mentor sees it
      await createOwnerRequest({
        subject:     `[${visitForm.mode}] ${visitForm.purpose}`,
        description: `Requested date: ${visitForm.date}`,
        category:    'General',
        priority:    'normal',
      });
      setPlanVisitModalVisible(false);
      setVisitForm({ purpose: '', date: '', mode: 'Field Visit' });
      Alert.alert('✓ Scheduled', 'Your mentor visit request has been submitted.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to schedule.');
    } finally { setVisitSaving(false); }
  };
  const [data,       setData]       = useState<any>(null);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache,  setFromCache]  = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      if (isOnline !== false) {
        const res = await fetchOwnerDashboard();
        setData(res.data);
        const db = await getDB();
        await saveOwnerCache(db, CACHE_KEY, res.data);
        setFromCache(false);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB();
      const cached = await getOwnerCache(db, CACHE_KEY);
      if (cached) { setData(cached); setFromCache(true); }
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOnline]);

  useEffect(() => { load(); }, [load]);

  // Map API stats to display format
  const STATS = (data?.stats ?? []).map((s: any) => ({
    ...s,
    icon:  STAT_META[s.key]?.icon  ?? '📊',
    color: STAT_META[s.key]?.color ?? Colors.gray,
    bg:    STAT_META[s.key]?.bg    ?? Colors.bg,
  }));
  const TIMELINE     = (data?.timeline     ?? []).map((t: any) => ({ title: t.action, desc: t.description, isActive: true }));
  const TRAININGS    = (data?.trainings    ?? []).map((t: any) => ({ name: t.batch_title ?? t.training_batch, start: t.start_date ?? '—', mode: t.mode ?? '—', status: t.status ?? '—', statusColor: Colors.green, assigner: 'Admin' }));
  const KNOWLEDGEBASE = (data?.knowledge  ?? []).map((k: any) => ({ type: k.type, title: k.title, desc: k.audience }));
  const INTERACTIONS  = (data?.interactions ?? []).map((i: any) => ({ type: i.action_type, date: i.due_date ?? '—', desc: i.action_point, badge: i.status }));

  if (loading) {
    return (
      <AppShell currentRole="owner">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={Colors.orange} />
        </View>
      </AppShell>
    );
  }
  return (
    <AppShell currentRole="owner">

      {fromCache && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orange, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 }}>Offline — showing cached data.</Text>
        </View>
      )}

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.orange} />}
      >
        
        {/* ── HEADER ACTIONS ── */}
        <View style={styles.headerActionRow}>
          <Pressable style={styles.btnOutline} onPress={() => setPlanVisitModalVisible(true)}>
            <Text style={styles.btnOutlineText}>Plan Visit / Call</Text>
          </Pressable>
          
          {/* UPDATED: Navigates to /owner/requests */}
          <Pressable 
            style={[globalStyles.btn, globalStyles.btnPrimary]} 
            onPress={() => router.push('/owner/request' as any)}
          >
            <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.white }}>Request Support</Text>
          </Pressable>
        </View>

        {/* ── STATS GRID ── */}
        <View style={styles.statsGrid}>
          {STATS.map((stat: any, idx: number) => (
            <View key={idx} style={[styles.statCard, { borderTopColor: stat.color }]}>
              <View style={styles.statIconWrap}>
                <View style={[styles.statIconBox, { backgroundColor: stat.bg }]}><Text style={{ fontSize: 16 }}>{stat.icon}</Text></View>
                <Text style={[styles.statValue, { color: stat.color }]}>{stat.value}</Text>
              </View>
              <Text style={styles.statLabel}>{stat.label}</Text>
              <Text style={styles.statDesc}>{stat.desc}</Text>
            </View>
          ))}
        </View>

        {/* ── PROGRESS TRACKER ── */}
        <View style={styles.card}>
          <View style={styles.cardHeader}><Text style={styles.cardTitle}>Progress tracker</Text></View>
          <View style={styles.cardBody}>
            {TIMELINE.map((item: any, idx: number) => {
              const isLast = idx === TIMELINE.length - 1;
              return (
                <View key={idx} style={styles.timelineRow}>
                  <View style={styles.timelineVisual}>
                    <View style={[styles.timelineDot, item.isActive ? { backgroundColor: Colors.orange, borderColor: Colors.orangeLight } : { backgroundColor: Colors.grayLight }]} />
                    {!isLast && <View style={[styles.timelineLine, item.isActive ? { backgroundColor: Colors.orange } : { backgroundColor: Colors.border }]} />}
                  </View>
                  <View style={styles.timelineContent}>
                    <Text style={styles.timelineTitle}>{item.title}</Text>
                    <Text style={styles.timelineDesc}>{item.desc}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* ── ASSIGNED TRAININGS ── */}
        <View style={styles.card}>
          <View style={styles.cardHeader}><Text style={styles.cardTitle}>Assigned trainings</Text></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ minWidth: 600 }}>
              <View style={styles.tableHeader}>
                <Text style={[styles.th, { flex: 2.5 }]}>Training</Text>
                <Text style={[styles.th, { flex: 1.5 }]}>Start</Text>
                <Text style={[styles.th, { flex: 1 }]}>Mode</Text>
                <Text style={[styles.th, { flex: 1 }]}>Status</Text>
                <Text style={[styles.th, { flex: 1 }]}>Assigned By</Text>
              </View>
              {TRAININGS.map((tr: any, idx: number) => (
                <View key={idx} style={styles.tableRow}>
                  <Text style={[styles.td, styles.tdBold, { flex: 2.5 }]}>{tr.name}</Text>
                  <Text style={[styles.td, { flex: 1.5, color: Colors.gray }]}>{tr.start}</Text>
                  <View style={{ flex: 1, alignItems: 'flex-start' }}><View style={[styles.badge, { backgroundColor: Colors.orangeLight }]}><Text style={[styles.badgeText, { color: Colors.orangeDark }]}>{tr.mode}</Text></View></View>
                  <View style={{ flex: 1, alignItems: 'flex-start' }}><View style={[styles.badge, { backgroundColor: tr.statusColor === Colors.green ? Colors.greenLight : Colors.orangeLight }]}><Text style={[styles.badgeText, { color: tr.statusColor }]}>{tr.status}</Text></View></View>
                  <Text style={[styles.td, { flex: 1, color: Colors.gray }]}>{tr.assigner}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>

        {/* ── KNOWLEDGEBASE ── */}
        <View style={styles.card}>
          <View style={[styles.cardHeader, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
            <Text style={styles.cardTitle}>Knowledgebase</Text>
            <Pressable style={styles.btnOutlineSm}><Text style={styles.btnOutlineSmText}>Open full section</Text></Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12 }}>
            {KNOWLEDGEBASE.map((kb: any, idx: number) => (
              <View key={idx} style={styles.kbCard}>
                <Text style={styles.kbType}>{kb.type}</Text>
                <Text style={styles.kbTitle}>{kb.title}</Text>
                <Text style={styles.kbDesc} numberOfLines={2}>{kb.desc}</Text>
                <Pressable style={styles.btnPrimarySm}><Text style={styles.btnPrimarySmText}>Open</Text></Pressable>
              </View>
            ))}
          </ScrollView>
        </View>

        {/* ── UPCOMING MENTOR INTERACTIONS ── */}
        <View style={styles.card}>
          <View style={styles.cardHeader}><Text style={styles.cardTitle}>Upcoming mentor interactions</Text></View>
          <View style={styles.cardBody}>
            {INTERACTIONS.map((interaction: any, idx: number) => (
              <View key={idx} style={styles.interactionItem}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={styles.interactionType}>{interaction.type}</Text>
                  <Text style={styles.interactionDate}>{interaction.date}</Text>
                  <Text style={styles.interactionDesc}>{interaction.desc}</Text>
                </View>
                <View style={[styles.badge, { backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, alignSelf: 'flex-start' }]}>
                  <Text style={[styles.badgeText, { color: Colors.gray }]}>{interaction.badge}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ════════════════════════════════════════════════════════════
          MODAL: PLAN MENTOR VISIT / CALL
      ════════════════════════════════════════════════════════════ */}
      <CustomModal visible={planVisitModalVisible} onClose={() => setPlanVisitModalVisible(false)} title="Plan Mentor Visit / Call">
        
        {/* Row 1 */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <View style={{ flex: 1, minWidth: '45%' }}>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Mode</Text>
              <Pressable style={styles.mockSelect} onPress={() => setVisitForm(f => ({ ...f, mode: f.mode === 'Field Visit' ? 'Phone Call' : f.mode === 'Phone Call' ? 'Video Call' : 'Field Visit' }))}>
                <Text style={{ fontSize: 13, color: Colors.dark }}>{visitForm.mode}</Text>
                <Ionicons name="chevron-down" size={16} color={Colors.gray} />
              </Pressable>
            </View>
          </View>
          <View style={{ flex: 1, minWidth: '45%' }}>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Date & Time</Text>
              <TextInput style={styles.textInput} value={visitForm.date} onChangeText={v => setVisitForm(f => ({ ...f, date: v }))} placeholder="YYYY-MM-DD HH:MM" placeholderTextColor={Colors.grayLight} />
            </View>
          </View>
        </View>

        {/* Text Area */}
        <View style={styles.formField}>
          <Text style={styles.formLabel}>Visit Objective</Text>
          <TextInput style={styles.textArea} multiline value={visitForm.purpose} onChangeText={v => setVisitForm(f => ({ ...f, purpose: v }))} placeholder="What should the mentor verify during this visit?" placeholderTextColor={Colors.grayLight} />
        </View>

        {/* Metric Info Boxes */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          <View style={styles.infoBox}>
            <Text style={styles.infoBoxTitle}>Proof logic</Text>
            <Text style={styles.infoBoxDesc}>Geo-tagged image must be captured inside app before visit can be marked complete.</Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.infoBoxTitle}>Visit closure</Text>
            <Text style={styles.infoBoxDesc}>Outcome summary, next steps and owner acknowledgement become mandatory.</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Pressable style={[globalStyles.btn, { borderWidth: 1, borderColor: Colors.border, flex: 1 }]} onPress={() => setPlanVisitModalVisible(false)}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>Cancel</Text>
          </Pressable>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, visitSaving && { opacity: 0.6 }]} onPress={handleScheduleVisit} disabled={visitSaving}>
            {visitSaving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.white }}>Schedule Visit</Text>}
          </Pressable>
        </View>
      </CustomModal>

    </AppShell>
  );
}

// ── MODAL HELPER COMPONENTS ──

const CustomModal = ({ visible, onClose, title, children }: any) => (
  <Modal visible={visible} transparent animationType="fade">
    <View style={styles.modalOverlay}>
      <View style={styles.modalCard}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{title}</Text>
          <Pressable onPress={onClose} style={{ padding: 4 }}><Ionicons name="close" size={24} color={Colors.gray} /></Pressable>
        </View>
        <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      </View>
        </View>
  </Modal>
);

const ModalFooter = ({ onCancel, primaryText }: any) => (
  <View style={styles.modalFooter}>
    <Pressable style={[globalStyles.btn, { borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, flex: 1 }]} onPress={onCancel}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.dark }}>Cancel</Text>
    </Pressable>
    <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]} onPress={onCancel}>
      <Text style={{ fontSize: 13, color: Colors.white, fontWeight: '700' }}>{primaryText}</Text>
    </Pressable>
  </View>
);

// ── STYLES ──

const styles = StyleSheet.create({
  headerActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  btnOutline: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, justifyContent: 'center' },
  btnOutlineText: { fontSize: 13, fontWeight: '600', color: Colors.dark },

  // STATS GRID
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  statCard: { flex: 1, minWidth: '45%', backgroundColor: Colors.white, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, borderTopWidth: 4 },
  statIconWrap: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  statIconBox: { width: 32, height: 32, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { fontSize: 12, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  statDesc: { fontSize: 11, color: Colors.gray, lineHeight: 16 },

  // CARDS
  card: { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 16 },
  cardHeader: { padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  cardTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark },
  cardBody: { padding: 16 },

  // TIMELINE
  timelineRow: { flexDirection: 'row', marginBottom: 4 },
  timelineVisual: { width: 30, alignItems: 'center' },
  timelineDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, zIndex: 2, marginTop: 4 },
  timelineLine: { width: 2, flex: 1, minHeight: 24, marginVertical: 4 },
  timelineContent: { flex: 1, paddingBottom: 20, paddingLeft: 6 },
  timelineTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  timelineDesc: { fontSize: 12, color: Colors.gray, lineHeight: 18 },

  // TABLE
  tableHeader: { flexDirection: 'row', backgroundColor: Colors.bg, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th: { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
  tableRow: { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  td: { fontSize: 12, color: Colors.dark },
  tdBold: { fontWeight: '600' },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },

  // KNOWLEDGEBASE
  btnOutlineSm: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: Colors.border },
  btnOutlineSmText: { fontSize: 11, fontWeight: '600', color: Colors.dark },
  kbCard: { width: 220, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 16 },
  kbType: { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 6 },
  kbTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark, marginBottom: 6, lineHeight: 20 },
  kbDesc: { fontSize: 12, color: Colors.gray, marginBottom: 12, minHeight: 34 },
  btnPrimarySm: { backgroundColor: Colors.orange, paddingVertical: 8, borderRadius: 6, alignItems: 'center' },
  btnPrimarySmText: { color: Colors.white, fontSize: 12, fontWeight: '700' },

  // INTERACTIONS
  interactionItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  interactionType: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  interactionDate: { fontSize: 11, color: Colors.gray, marginBottom: 6 },
  interactionDesc: { fontSize: 12, color: Colors.dark2 },

  // MODAL STYLES
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { backgroundColor: Colors.white, width: '100%', maxWidth: 500, borderRadius: 16, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 16, fontWeight: '700', color: Colors.dark },
  modalBody: { padding: 16 },
  modalFooter: { flexDirection: 'row', gap: 10, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: Colors.border },
  
  formField: { marginBottom: 14 },
  formLabel: { fontSize: 11, fontWeight: '700', color: Colors.gray, marginBottom: 4 },
  textInput: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 10, fontSize: 13, color: Colors.dark, backgroundColor: Colors.white },
  textArea: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 10, fontSize: 13, color: Colors.dark, backgroundColor: Colors.white, minHeight: 80, textAlignVertical: 'top' },
  mockSelect: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 10, backgroundColor: Colors.white, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  infoBox: { flex: 1, minWidth: '45%', backgroundColor: Colors.bg, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  infoBoxTitle: { fontSize: 11, fontWeight: '700', color: Colors.dark, textTransform: 'uppercase', marginBottom: 4 },
  infoBoxDesc: { fontSize: 11, color: Colors.gray, lineHeight: 16 },
});