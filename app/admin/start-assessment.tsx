import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import TopNav from '../../components/TopNav';
import { Colors } from '../../constants/Theme';
import {
  createAssessment,
  fetchAssessorClusters,
  fetchAssessorForms,
  fetchAssessorHomestays,
} from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

// ── TYPES ──
interface Cluster  { id: number; name: string; region?: string; homestay_count: number; }
interface Homestay { id: number; name: string; owner_name: string; cluster_name?: string; cluster_id?: number; village_name?: string; registration_number?: string; status: string; latest_score: number; }
interface Form     { id: number; title: string; target?: string; version: string; }

const ASSESSMENT_TYPES = [
  'Baseline Assessment',
  'Reassessment',
  'Follow-up Visit',
  'Operational Verification',
  'Mentor Support Visit',
  'Programme Exit Review',
];

const VISIT_MODES = [
  'In-Person Field Visit',
  'Video Call Review',
  'Phone Follow-up',
  'Group Assessment',
];

export default function NewAssessmentGateway() {
  const router = useRouter();
  const params = useLocalSearchParams<{ clusterId?: string }>();

  // ── Selection State ──
  const [selectedCluster,        setSelectedCluster]        = useState<Cluster | null>(null);
  const [selectedHomestay,       setSelectedHomestay]       = useState<Homestay | null>(null);
  const [selectedForm,           setSelectedForm]           = useState<Form | null>(null);
  const [selectedAssessmentType, setSelectedAssessmentType] = useState(ASSESSMENT_TYPES[0]);
  const [selectedVisitMode,      setSelectedVisitMode]      = useState(VISIT_MODES[0]);

  // ── Data State ──
  const [clusters,  setClusters]  = useState<Cluster[]>([]);
  const [homestays, setHomestays] = useState<Homestay[]>([]);
  const [forms,     setForms]     = useState<Form[]>([]);

  // ── Loading State ──
  const [loadingClusters,  setLoadingClusters]  = useState(true);
  const [loadingHomestays, setLoadingHomestays] = useState(false);
  const [loadingForms,     setLoadingForms]     = useState(true);
  const [submitting,       setSubmitting]        = useState(false);

  // ── Modal State ──
  const [activeModal, setActiveModal] = useState<'none' | 'cluster' | 'homestay' | 'form' | 'type' | 'mode'>('none');

  // ── Load clusters and forms on mount ──
  useEffect(() => {
    loadClusters();
    loadForms();
  }, []);

  // ── Pre-select cluster if passed via params ──
  useEffect(() => {
    if (params.clusterId && clusters.length > 0) {
      const found = clusters.find(c => String(c.id) === params.clusterId);
      if (found) handleClusterSelect(found);
    }
  }, [params.clusterId, clusters]);

  const loadClusters = async () => {
    setLoadingClusters(true);
    try {
      const res = await fetchAssessorClusters();
      setClusters(res.data);
    } catch {
      Alert.alert('Error', 'Failed to load clusters.');
    } finally {
      setLoadingClusters(false);
    }
  };

  const loadForms = async () => {
    setLoadingForms(true);
    try {
      const res = await fetchAssessorForms();
      setForms(res.data);
      // Auto-select first form
      if (res.data.length > 0) setSelectedForm(res.data[0]);
    } catch {
      Alert.alert('Error', 'Failed to load assessment forms.');
    } finally {
      setLoadingForms(false);
    }
  };

  const loadHomestays = async (clusterId?: number) => {
    setLoadingHomestays(true);
    setSelectedHomestay(null);
    try {
      const res = await fetchAssessorHomestays(clusterId);
      setHomestays(res.data);
    } catch {
      Alert.alert('Error', 'Failed to load homestays.');
    } finally {
      setLoadingHomestays(false);
    }
  };

  const handleClusterSelect = (cluster: Cluster | null) => {
    setSelectedCluster(cluster);
    setSelectedHomestay(null);
    setActiveModal('none');
    loadHomestays(cluster?.id);
  };

  const handleHomestaySelect = (homestay: Homestay) => {
    setSelectedHomestay(homestay);
    setActiveModal('none');
  };

  const handleContinue = async () => {
    if (!selectedHomestay) {
      Alert.alert('Required', 'Please select a homestay.');
      return;
    }
    if (!selectedForm) {
      Alert.alert('Required', 'Please select an assessment form.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createAssessment({
        form_id:         selectedForm.id,
        homestay_id:     selectedHomestay.id,
        assessment_type: selectedAssessmentType,
        visit_mode:      selectedVisitMode,
      });

      // Navigate to the actual assessment form
      router.push({
        pathname: '/assessor/start-assessment' as any,
        params: {
          assessmentId: String(res.data.id),
          assessmentNumber: res.data.assessment_number,
          formId:       String(res.data.form_id),
          homestayId:   String(res.data.homestay_id),
          clusterId:    String(res.data.cluster_id ?? ''),
          homestayName: selectedHomestay.name,
          clusterName:  selectedCluster?.name ?? '',
        },
      });
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to start assessment.');
    } finally {
      setSubmitting(false);
    }
  };

  // Derived
  const isReady = !!selectedHomestay && !!selectedForm;

  return (
    <SafeAreaView style={globalStyles.container} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <TopNav
        title="Start Assessment"
        subtitle="Select the target property for this assessment."
        currentRole="assessor"
      />

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}>

        {/* ── GATEWAY CARD ── */}
        <View style={styles.gatewayCard}>
          <View style={styles.iconWrapper}>
            <Ionicons name="home-outline" size={32} color={Colors.orange} />
          </View>
          <Text style={styles.cardTitle}>Target Identification</Text>
          <Text style={styles.cardDesc}>
            Select the cluster, homestay, and assessment form. All your assigned properties are listed below.
          </Text>

          {/* STEP 1 — CLUSTER */}
          <View style={styles.stepGroup}>
            <Text style={styles.stepLabel}>
              <Text style={styles.stepNum}>1</Text>  Select Cluster
              <Text style={{ color: Colors.gray }}> (Optional)</Text>
            </Text>
            <Pressable
              style={styles.selectBox}
              onPress={() => setActiveModal('cluster')}
              disabled={loadingClusters}
            >
              {loadingClusters ? (
                <ActivityIndicator size="small" color={Colors.gray} />
              ) : (
                <>
                  <Text style={[styles.selectText, !selectedCluster && { color: Colors.gray }]}>
                    {selectedCluster ? `${selectedCluster.name} · ${selectedCluster.homestay_count} homes` : 'All Clusters / Unassigned'}
                  </Text>
                  {selectedCluster ? (
                    <Pressable onPress={() => handleClusterSelect(null)} hitSlop={10}>
                      <Ionicons name="close-circle" size={20} color={Colors.gray} />
                    </Pressable>
                  ) : (
                    <Ionicons name="chevron-down" size={18} color={Colors.gray} />
                  )}
                </>
              )}
            </Pressable>
          </View>

          {/* STEP 2 — HOMESTAY */}
          <View style={styles.stepGroup}>
            <Text style={styles.stepLabel}>
              <Text style={styles.stepNum}>2</Text>  Select Homestay
              <Text style={{ color: Colors.red }}> *</Text>
            </Text>
            <Pressable
              style={[styles.selectBox, !selectedHomestay && { borderColor: Colors.orange }]}
              onPress={() => setActiveModal('homestay')}
              disabled={loadingHomestays}
            >
              {loadingHomestays ? (
                <ActivityIndicator size="small" color={Colors.gray} />
              ) : (
                <>
                  <View style={{ flex: 1 }}>
                    {selectedHomestay ? (
                      <>
                        <Text style={styles.selectText}>{selectedHomestay.name}</Text>
                        <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>
                          {selectedHomestay.owner_name}
                          {selectedHomestay.village_name ? ` · ${selectedHomestay.village_name}` : ''}
                        </Text>
                      </>
                    ) : (
                      <Text style={[styles.selectText, { color: Colors.gray }]}>
                        Tap to select a homestay...
                      </Text>
                    )}
                  </View>
                  {selectedHomestay ? (
                    <Pressable onPress={() => setSelectedHomestay(null)} hitSlop={10}>
                      <Ionicons name="close-circle" size={20} color={Colors.gray} />
                    </Pressable>
                  ) : (
                    <Ionicons name="chevron-down" size={18} color={Colors.gray} />
                  )}
                </>
              )}
            </Pressable>
            {selectedCluster && !loadingHomestays && homestays.length === 0 && (
              <Text style={styles.warningText}>⚠️ No homestays assigned in this cluster.</Text>
            )}
          </View>

          {/* STEP 3 — FORM */}
          <View style={styles.stepGroup}>
            <Text style={styles.stepLabel}>
              <Text style={styles.stepNum}>3</Text>  Assessment Form
              <Text style={{ color: Colors.red }}> *</Text>
            </Text>
            <Pressable
              style={[styles.selectBox, !selectedForm && { borderColor: Colors.orange }]}
              onPress={() => setActiveModal('form')}
              disabled={loadingForms}
            >
              {loadingForms ? (
                <ActivityIndicator size="small" color={Colors.gray} />
              ) : (
                <>
                  <View style={{ flex: 1 }}>
                    {selectedForm ? (
                      <>
                        <Text style={styles.selectText}>{selectedForm.title}</Text>
                        <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>
                          {selectedForm.version}{selectedForm.target ? ` · ${selectedForm.target}` : ''}
                        </Text>
                      </>
                    ) : (
                      <Text style={[styles.selectText, { color: Colors.gray }]}>
                        No published forms available
                      </Text>
                    )}
                  </View>
                  <Ionicons name="chevron-down" size={18} color={Colors.gray} />
                </>
              )}
            </Pressable>
          </View>
        </View>

        {/* ── ASSESSMENT CONTEXT CARD ── */}
        <View style={styles.contextCard}>
          <Text style={styles.contextTitle}>Assessment Context</Text>

          {/* Assessment Type */}
          <View style={styles.stepGroup}>
            <Text style={styles.contextLabel}>Assessment Type</Text>
            <Pressable style={styles.selectBox} onPress={() => setActiveModal('type')}>
              <Text style={styles.selectText}>{selectedAssessmentType}</Text>
              <Ionicons name="chevron-down" size={18} color={Colors.gray} />
            </Pressable>
          </View>

          {/* Visit Mode */}
          <View style={[styles.stepGroup, { marginBottom: 0 }]}>
            <Text style={styles.contextLabel}>Visit Mode</Text>
            <Pressable style={styles.selectBox} onPress={() => setActiveModal('mode')}>
              <Text style={styles.selectText}>{selectedVisitMode}</Text>
              <Ionicons name="chevron-down" size={18} color={Colors.gray} />
            </Pressable>
          </View>
        </View>

        {/* ── SELECTED HOMESTAY PREVIEW ── */}
        {selectedHomestay && (
          <View style={styles.previewCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.previewTitle}>{selectedHomestay.name}</Text>
                <Text style={styles.previewSub}>Owner: {selectedHomestay.owner_name}</Text>
                {selectedHomestay.registration_number && (
                  <Text style={styles.previewSub}>Reg: {selectedHomestay.registration_number}</Text>
                )}
              </View>
              <View style={[styles.scoreBadge, { backgroundColor: selectedHomestay.latest_score > 70 ? Colors.greenLight : Colors.orangeLight }]}>
                <Text style={[styles.scoreBadgeText, { color: selectedHomestay.latest_score > 70 ? Colors.green : Colors.orange }]}>
                  {selectedHomestay.latest_score > 0 ? `${selectedHomestay.latest_score}%` : 'No Score'}
                </Text>
                <Text style={{ fontSize: 9, color: Colors.gray, marginTop: 2 }}>Last Score</Text>
              </View>
            </View>

            <View style={styles.previewMeta}>
              <MetaChip icon="business-outline" label={selectedCluster?.name ?? 'Unassigned'} />
              {selectedHomestay.village_name && (
                <MetaChip icon="location-outline" label={selectedHomestay.village_name} />
              )}
              <MetaChip
                icon="ellipse"
                label={selectedHomestay.status}
                color={selectedHomestay.status === 'Market Ready' ? Colors.green : Colors.orange}
              />
            </View>
          </View>
        )}

        {/* ── START BUTTON ── */}
        <Pressable
          style={[
            globalStyles.btn,
            globalStyles.btnPrimary,
            { marginTop: 20, paddingVertical: 16 },
            (!isReady || submitting) && { opacity: 0.5 },
          ]}
          onPress={handleContinue}
          disabled={!isReady || submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={[globalStyles.btnPrimaryText, { fontSize: 16 }]}>
                {isReady ? 'Start Assessment Form' : 'Select Homestay & Form to Continue'}
              </Text>
              {isReady && <Ionicons name="arrow-forward" size={18} color={Colors.white} style={{ marginLeft: 8 }} />}
            </>
          )}
        </Pressable>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ════════════════════════════════════
          MODALS
      ════════════════════════════════════ */}

      {/* CLUSTER MODAL */}
      <Modal visible={activeModal === 'cluster'} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Select Cluster" onClose={() => setActiveModal('none')} />
            <ScrollView style={styles.modalList}>
              {/* All option */}
              <Pressable
                style={styles.listItem}
                onPress={() => handleClusterSelect(null)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.listText, !selectedCluster && { color: Colors.orange }]}>
                    All Clusters / Unassigned
                  </Text>
                  <Text style={styles.listSub}>Show all assigned homestays</Text>
                </View>
                {!selectedCluster && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
              </Pressable>

              {clusters.map(cluster => (
                <Pressable
                  key={cluster.id}
                  style={styles.listItem}
                  onPress={() => handleClusterSelect(cluster)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listText, selectedCluster?.id === cluster.id && { color: Colors.orange }]}>
                      {cluster.name}
                    </Text>
                    <Text style={styles.listSub}>
                      {cluster.region ?? ''} · {cluster.homestay_count} homestays
                    </Text>
                  </View>
                  {selectedCluster?.id === cluster.id && (
                    <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />
                  )}
                </Pressable>
              ))}

              {clusters.length === 0 && (
                <View style={globalStyles.emptyState}>
                  <Text style={globalStyles.emptyDesc}>No clusters assigned to you yet.</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* HOMESTAY MODAL */}
      <Modal visible={activeModal === 'homestay'} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Select Homestay" onClose={() => setActiveModal('none')} />
            <ScrollView style={styles.modalList}>
              {homestays.map(home => (
                <Pressable
                  key={home.id}
                  style={styles.listItem}
                  onPress={() => handleHomestaySelect(home)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listText, selectedHomestay?.id === home.id && { color: Colors.orange }]}>
                      {home.name}
                    </Text>
                    <Text style={styles.listSub}>
                      {home.owner_name}
                      {home.village_name ? ` · ${home.village_name}` : ''}
                      {home.cluster_name ? ` · ${home.cluster_name}` : ' · Unassigned'}
                    </Text>
                    {home.latest_score > 0 && (
                      <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>
                        Last score: {home.latest_score}% · {home.status}
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    {selectedHomestay?.id === home.id && (
                      <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />
                    )}
                    {home.latest_score > 0 && (
                      <View style={[
                        styles.miniScore,
                        { backgroundColor: home.latest_score > 70 ? Colors.greenLight : Colors.orangeLight }
                      ]}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: home.latest_score > 70 ? Colors.green : Colors.orange }}>
                          {home.latest_score}%
                        </Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              ))}

              {homestays.length === 0 && !loadingHomestays && (
                <View style={globalStyles.emptyState}>
                  <Ionicons name="home-outline" size={40} color={Colors.grayLight} />
                  <Text style={globalStyles.emptyTitle}>No homestays found</Text>
                  <Text style={globalStyles.emptyDesc}>
                    {selectedCluster
                      ? 'No homestays assigned to you in this cluster.'
                      : 'No homestays have been assigned to you yet.'}
                  </Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* FORM MODAL */}
      <Modal visible={activeModal === 'form'} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Select Assessment Form" onClose={() => setActiveModal('none')} />
            <ScrollView style={styles.modalList}>
              {forms.map(f => (
                <Pressable
                  key={f.id}
                  style={styles.listItem}
                  onPress={() => { setSelectedForm(f); setActiveModal('none'); }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listText, selectedForm?.id === f.id && { color: Colors.orange }]}>
                      {f.title}
                    </Text>
                    <Text style={styles.listSub}>
                      {f.version}{f.target ? ` · ${f.target}` : ''}
                    </Text>
                  </View>
                  {selectedForm?.id === f.id && (
                    <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />
                  )}
                </Pressable>
              ))}

              {forms.length === 0 && (
                <View style={globalStyles.emptyState}>
                  <Text style={globalStyles.emptyTitle}>No published forms</Text>
                  <Text style={globalStyles.emptyDesc}>Ask your admin to publish an assessment form first.</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ASSESSMENT TYPE MODAL */}
      <Modal visible={activeModal === 'type'} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Assessment Type" onClose={() => setActiveModal('none')} />
            <ScrollView style={styles.modalList}>
              {ASSESSMENT_TYPES.map(type => (
                <Pressable
                  key={type}
                  style={styles.listItem}
                  onPress={() => { setSelectedAssessmentType(type); setActiveModal('none'); }}
                >
                  <Text style={[styles.listText, selectedAssessmentType === type && { color: Colors.orange }]}>
                    {type}
                  </Text>
                  {selectedAssessmentType === type && (
                    <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* VISIT MODE MODAL */}
      <Modal visible={activeModal === 'mode'} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Visit Mode" onClose={() => setActiveModal('none')} />
            <ScrollView style={styles.modalList}>
              {VISIT_MODES.map(mode => (
                <Pressable
                  key={mode}
                  style={styles.listItem}
                  onPress={() => { setSelectedVisitMode(mode); setActiveModal('none'); }}
                >
                  <Text style={[styles.listText, selectedVisitMode === mode && { color: Colors.orange }]}>
                    {mode}
                  </Text>
                  {selectedVisitMode === mode && (
                    <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />
                  )}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

// ── HELPER COMPONENTS ──

const ModalHeader = ({ title, onClose }: { title: string; onClose: () => void }) => (
  <View style={styles.modalHeader}>
    <Text style={styles.modalTitle}>{title}</Text>
    <Pressable onPress={onClose} hitSlop={10}>
      <Ionicons name="close" size={24} color={Colors.dark} />
    </Pressable>
  </View>
);

const MetaChip = ({ icon, label, color = Colors.gray }: any) => (
  <View style={styles.metaChip}>
    <Ionicons name={icon} size={12} color={color} />
    <Text style={[styles.metaChipText, { color }]}>{label}</Text>
  </View>
);

// ── STYLES ──
const styles = StyleSheet.create({
  gatewayCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 10,
    marginBottom: 16,
  },
  iconWrapper: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: Colors.orangeLight,
    justifyContent: 'center', alignItems: 'center',
    marginBottom: 16, borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.2)',
  },
  cardTitle: { fontSize: 20, fontWeight: '800', color: Colors.dark, marginBottom: 8 },
  cardDesc:  { fontSize: 13, color: Colors.gray, lineHeight: 20, marginBottom: 24 },

  contextCard: {
    backgroundColor: Colors.white,
    borderRadius: 16, padding: 20,
    borderWidth: 1, borderColor: Colors.border,
    marginBottom: 16,
  },
  contextTitle: {
    fontSize: 13, fontWeight: '800', color: Colors.gray,
    textTransform: 'uppercase', letterSpacing: 0.8,
    marginBottom: 16,
  },
  contextLabel: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 8 },

  previewCard: {
    backgroundColor: Colors.white,
    borderRadius: 16, padding: 20,
    borderWidth: 1.5, borderColor: Colors.orange,
    marginBottom: 4,
  },
  previewTitle: { fontSize: 16, fontWeight: '800', color: Colors.dark, marginBottom: 4 },
  previewSub:   { fontSize: 12, color: Colors.gray, marginBottom: 2 },
  previewMeta:  { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  metaChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: Colors.bg, paddingHorizontal: 10,
    paddingVertical: 5, borderRadius: 20,
    borderWidth: 1, borderColor: Colors.border,
  },
  metaChipText:  { fontSize: 11, fontWeight: '600', color: Colors.gray },
  scoreBadge:    { alignItems: 'center', padding: 10, borderRadius: 12, minWidth: 60 },
  scoreBadgeText:{ fontSize: 18, fontWeight: '800' },
  miniScore:     { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },

  stepGroup:  { marginBottom: 20 },
  stepLabel:  { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 8 },
  stepNum:    { fontSize: 14, fontWeight: '800', color: Colors.orange },
  selectBox: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', backgroundColor: Colors.bg,
    borderWidth: 1, borderColor: Colors.border,
    borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14,
    minHeight: 52,
  },
  selectText:   { fontSize: 15, color: Colors.dark, fontWeight: '500', flex: 1 },
  warningText:  { fontSize: 12, color: Colors.red, marginTop: 8, fontWeight: '500' },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', padding: 20,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Colors.dark },
  modalList:  { padding: 20 },
  listItem: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: Colors.bg,
  },
  listText: { fontSize: 15, color: Colors.dark, fontWeight: '600' },
  listSub:  { fontSize: 12, color: Colors.gray, marginTop: 3 },
});