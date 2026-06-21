import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import 'react-native-get-random-values';
import { v4 as uuid } from 'uuid';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  createAssessment,
  fetchAssessorClusters,
  fetchAssessorForms,
  fetchAssessorHomestayById,
  fetchAssessorHomestays,
} from '../../src/api/service';
import { getDB } from '../../src/db';
import { getClusters, getForms, getHomestays } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { getUser } from '../../src/storage/secureStore';
import { globalStyles } from '../../styles/globalStyles';

// ── TYPES ───────────────────────────────────────────────────────
interface Cluster  { id: number; name: string; region?: string; homestay_count: number; }
interface Homestay {
  id: number; name: string; owner_name: string; contact?: string;
  cluster_name?: string; cluster_id?: number;
  village_name?: string; district?: string; cluster_region?: string;
  registration_number?: string; status: string; latest_score: number;
  gps_lat?: string; gps_lng?: string;
  road_access_type?: string; altitude?: string;
  sarpanch_name?: string; coordinator_name?: string;
}
interface Form     { id: number; title: string; target?: string; version: string; }

const ASSESSMENT_TYPES = [
  'Baseline Assessment', 'Reassessment', 'Follow-up Visit',
  'Operational Verification', 'Mentor Support Visit', 'Programme Exit Review',
];

const VISIT_MODES = [
  'In-Person Field Visit', 'Video Call Review', 'Phone Follow-up', 'Group Assessment',
];

const RELATIONS = ['Spouse', 'Son / Daughter', 'Sibling', 'Employee / Caretaker', 'Other'];

// ── COMPONENT ───────────────────────────────────────────────────
export default function NewAssessmentGateway() {
  const router  = useRouter();
  const params  = useLocalSearchParams<{ clusterId?: string; homestayId?: string }>();
  const { isOnline } = useNetwork();

  // ── Selection ──
  const [selectedCluster,        setSelectedCluster]        = useState<Cluster | null>(null);
  const [selectedHomestay,       setSelectedHomestay]       = useState<Homestay | null>(null);
  const [selectedForm,           setSelectedForm]           = useState<Form | null>(null);
  const [selectedAssessmentType, setSelectedAssessmentType] = useState(ASSESSMENT_TYPES[0]);
  const [selectedVisitMode,      setSelectedVisitMode]      = useState(VISIT_MODES[0]);

  // ── Owner present ──
  const [ownerPresent,           setOwnerPresent]           = useState<'yes' | 'no' | null>(null);
  const [repName,                setRepName]                = useState('');
  const [repPhone,               setRepPhone]               = useState('');
  const [repRelation,            setRepRelation]            = useState('');

  // ── Data ──
  const [clusters,  setClusters]  = useState<Cluster[]>([]);
  const [homestays, setHomestays] = useState<Homestay[]>([]);
  const [forms,     setForms]     = useState<Form[]>([]);

  // ── Loading ──
  const [loadingClusters,  setLoadingClusters]  = useState(true);
  const [loadingHomestays, setLoadingHomestays] = useState(false);
  const [loadingForms,     setLoadingForms]     = useState(true);
  const [loadingHomestay,  setLoadingHomestay]  = useState(false);
  const [submitting,       setSubmitting]        = useState(false);

  // ── Modal ──
  const [activeModal, setActiveModal] = useState<'none' | 'cluster' | 'homestay' | 'form' | 'type' | 'mode' | 'relation'>('none');
  const [homestaySearch, setHomestaySearch] = useState('');

  const preSelectDone = useRef(false);

  // ── Init: load clusters, forms, then handle pre-selection ──
  useEffect(() => {
    Promise.all([loadClusters(), loadForms()]);
  }, []);

  // Once clusters load, update selectedCluster with the real homestay_count
  useEffect(() => {
    if (!selectedCluster || clusters.length === 0) return;
    const real = clusters.find(c => c.id === selectedCluster.id);
    if (real && real.homestay_count !== selectedCluster.homestay_count) {
      setSelectedCluster(real);
    }
  }, [clusters]);

  // Pre-select homestay from params (coming from Assess button)
  useEffect(() => {
    if (preSelectDone.current) return;
    const hid = params.homestayId ? Number(params.homestayId) : null;
    const cid = params.clusterId  ? Number(params.clusterId)  : null;

    if (hid && isOnline !== false) {
      preSelectDone.current = true;
      preSelectHomestay(hid, cid);
    } else if (cid && clusters.length > 0 && !preSelectDone.current) {
      preSelectDone.current = true;
      const found = clusters.find(c => c.id === cid);
      if (found) handleClusterSelect(found);
    }
  }, [params.homestayId, params.clusterId, clusters, isOnline]);

  const preSelectHomestay = async (hid: number, cid?: number | null) => {
    setLoadingHomestay(true);
    try {
      const res = await fetchAssessorHomestayById(hid);
      const hs  = res.data?.homestay;
      if (hs) {
        const mapped: Homestay = {
          id: hs.id, name: hs.name, owner_name: hs.owner_name,
          contact: hs.contact, village_name: hs.village_name,
          district: hs.district, cluster_region: hs.cluster_region,
          cluster_id: hs.cluster_id, cluster_name: hs.cluster_name,
          registration_number: hs.registration_number,
          status: hs.status ?? hs.operational_stage ?? '',
          latest_score: hs.latest_score ?? 0,
          gps_lat: hs.gps_lat, gps_lng: hs.gps_lng,
          altitude: hs.altitude,
          sarpanch_name: hs.sarpanch_name, coordinator_name: hs.coordinator_name,
        };
        setSelectedHomestay(mapped);
        // Also load homestays list so the modal is populated
        loadHomestays(hs.cluster_id ?? cid ?? undefined);
        // Pre-select cluster
        if (hs.cluster_id) {
          // Look up real homestay_count from clusters list (may be empty if still loading)
        setClusters(prev => {
          const real = prev.find(c => c.id === hs.cluster_id);
          setSelectedCluster({
            id: hs.cluster_id,
            name: hs.cluster_name ?? '',
            region: hs.cluster_region,
            homestay_count: real?.homestay_count ?? hs.cluster_homestay_count ?? 1,
          });
          return prev; // don't mutate clusters
        });
        }
      }
    } catch { /* fallback to manual selection */ }
    finally { setLoadingHomestay(false); }
  };

  const loadClusters = async () => {
    setLoadingClusters(true);
    try {
      if (isOnline !== false) {
        const res = await fetchAssessorClusters();
        setClusters(res.data ?? []);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB()
      setClusters(await getClusters(db));
    } finally { setLoadingClusters(false); }
  };

  const loadForms = async () => {
    setLoadingForms(true);
    try {
      if (isOnline !== false) {
        const res = await fetchAssessorForms();
        setForms(res.data ?? []);
        if (res.data?.length > 0) setSelectedForm(res.data[0]);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB()
      const cached = await getForms(db);
      setForms(cached);
      if (cached.length > 0) setSelectedForm(cached[0]);
    } finally { setLoadingForms(false); }
  };

  const loadHomestays = async (clusterId?: number) => {
    setLoadingHomestays(true);
    if (!params.homestayId) setSelectedHomestay(null);
    try {
      if (isOnline !== false) {
        const res = await fetchAssessorHomestays(clusterId ? { cluster_id: clusterId } : undefined);
        setHomestays(res.data ?? []);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB()
      setHomestays(await getHomestays(db, clusterId));
    } finally { setLoadingHomestays(false); }
  };

  const handleClusterSelect = (cluster: Cluster | null) => {
    setSelectedCluster(cluster);
    if (!params.homestayId) setSelectedHomestay(null);
    setActiveModal('none');
    loadHomestays(cluster?.id);
  };

  const handleHomestaySelect = (homestay: Homestay) => {
    setSelectedHomestay(homestay);
    if (!selectedCluster && homestay.cluster_id) {
      setSelectedCluster(prev => {
        // Reuse existing cluster if it matches, to preserve real homestay_count
        if (prev && prev.id === homestay.cluster_id) return prev;
        // Look up from clusters list for the real count
        return null; // will be set by clusters lookup below
      });
      setClusters(prev => {
        const real = prev.find(c => c.id === homestay.cluster_id);
        if (real) setSelectedCluster(real);
        else setSelectedCluster({ id: homestay.cluster_id!, name: homestay.cluster_name ?? '', region: homestay.cluster_region, homestay_count: 1 });
        return prev;
      });
    }
    setActiveModal('none');
    setHomestaySearch('');
    setOwnerPresent(null);
    setRepName(''); setRepPhone(''); setRepRelation('');
  };

  const handleContinue = async () => {
    if (!selectedHomestay) { Alert.alert('Required', 'Please select a homestay.'); return; }
    if (!selectedForm)     { Alert.alert('Required', 'Please select an assessment form.'); return; }

    setSubmitting(true);
    try {
      if (isOnline !== false) {
        const res = await createAssessment({
          form_id: selectedForm.id, homestay_id: selectedHomestay.id,
          assessment_type: selectedAssessmentType, visit_mode: selectedVisitMode,
        });
        router.push({
          pathname: '/assessor/start-assessment' as any,
          params: {
            assessmentId: String(res.data.id), assessmentNumber: res.data.assessment_number,
            formId: String(res.data.form_id), homestayId: String(res.data.homestay_id),
            clusterId: String(res.data.cluster_id ?? ''),
            homestayName: selectedHomestay.name, clusterName: selectedCluster?.name ?? '',
            ownerPresent: ownerPresent ?? 'yes',
            representativeName: ownerPresent === 'no' ? repName : '',
            representativePhone: ownerPresent === 'no' ? repPhone : '',
            representativeRelation: ownerPresent === 'no' ? repRelation : '',
            isOffline: '0',
          },
        });
      } else {
        const user    = await getUser();
        const localId = uuid();
        const db      = await getDB();
        await db.runAsync(
          `INSERT INTO offline_assessments
           (local_id, server_id, assessor_id, homestay_id, form_id,
            assessment_type, visit_mode, status, created_at, synced)
           VALUES (?, NULL, ?, ?, ?, ?, ?, 'Draft', ?, 0)`,
          [localId, user?.id ?? 0, selectedHomestay.id, selectedForm.id,
           selectedAssessmentType, selectedVisitMode, new Date().toISOString()],
        );
        router.push({
          pathname: '/assessor/start-assessment' as any,
          params: {
            assessmentId: localId,
            assessmentNumber: `OFFLINE-${localId.slice(0,8).toUpperCase()}`,
            formId: String(selectedForm.id), homestayId: String(selectedHomestay.id),
            clusterId: String(selectedCluster?.id ?? ''),
            homestayName: selectedHomestay.name, clusterName: selectedCluster?.name ?? '',
            ownerPresent: ownerPresent ?? 'yes',
            representativeName: ownerPresent === 'no' ? repName : '',
            representativePhone: ownerPresent === 'no' ? repPhone : '',
            representativeRelation: ownerPresent === 'no' ? repRelation : '',
            isOffline: '1',
          },
        });
      }
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to start assessment.');
    } finally { setSubmitting(false); }
  };

  const isReady = !!selectedHomestay && !!selectedForm;
  const filteredHomestays = homestaySearch.trim()
    ? homestays.filter(h =>
        h.name.toLowerCase().includes(homestaySearch.toLowerCase()) ||
        (h.owner_name ?? '').toLowerCase().includes(homestaySearch.toLowerCase()) ||
        (h.registration_number ?? '').toLowerCase().includes(homestaySearch.toLowerCase())
      )
    : homestays;

  // ── RENDER ──────────────────────────────────────────────────
  return (
    <AppShell currentRole="assessor">
      {isOnline === false && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orange, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 }}>
            Offline mode — using cached data. Assessment will sync when back online.
          </Text>
        </View>
      )}

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}>

        {/* Back + Title */}
        <View style={S.topBar}>
          <Pressable style={S.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={15} color={Colors.dark} />
            <Text style={S.backBtnText}>Back</Text>
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={S.pageTitle}>New Assessment</Text>
            <Text style={S.pageSub}>Select form, homestay, and confirm context</Text>
          </View>
        </View>

        {loadingHomestay && (
          <View style={[S.card, { flexDirection: 'row', gap: 12, alignItems: 'center' }]}>
            <ActivityIndicator color={Colors.teal} size="small" />
            <Text style={{ fontSize: 13, color: Colors.gray }}>Loading homestay details…</Text>
          </View>
        )}

        {/* ──────────────────────────────────────────────
            STEP 1 — SELECT ASSESSMENT FORM
        ────────────────────────────────────────────── */}
        <StepCard num="1" title="Assessment Form" required>
          <Pressable style={[S.selectBox, !selectedForm && { borderColor: Colors.orange }]}
            onPress={() => setActiveModal('form')} disabled={loadingForms}>
            {loadingForms ? <ActivityIndicator size="small" color={Colors.gray} /> : (
              <>
                <View style={{ flex: 1 }}>
                  {selectedForm ? (
                    <>
                      <Text style={S.selectText}>{selectedForm.title}</Text>
                      <Text style={S.selectSub}>{selectedForm.version}{selectedForm.target ? ` · ${selectedForm.target}` : ''}</Text>
                    </>
                  ) : (
                    <Text style={[S.selectText, { color: Colors.gray }]}>Select form to use…</Text>
                  )}
                </View>
                <Ionicons name="chevron-down" size={18} color={Colors.gray} />
              </>
            )}
          </Pressable>
        </StepCard>

        {/* ──────────────────────────────────────────────
            STEP 2 — SELECT CLUSTER (optional)
        ────────────────────────────────────────────── */}
        <StepCard num="2" title="Cluster" hint="(Optional — narrows homestay list)">
          <Pressable style={S.selectBox} onPress={() => setActiveModal('cluster')} disabled={loadingClusters}>
            {loadingClusters ? <ActivityIndicator size="small" color={Colors.gray} /> : (
              <>
                <Text style={[S.selectText, !selectedCluster && { color: Colors.gray }]}>
                  {selectedCluster ? `${selectedCluster.name}${selectedCluster.region ? ` · ${selectedCluster.region}` : ''} · ${selectedCluster.homestay_count} homes` : 'All Clusters / Unassigned'}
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
        </StepCard>

        {/* ──────────────────────────────────────────────
            STEP 3 — SELECT HOMESTAY
        ────────────────────────────────────────────── */}
        <StepCard num="3" title="Homestay" required>
          <Pressable style={[S.selectBox, !selectedHomestay && { borderColor: Colors.orange }]}
            onPress={() => setActiveModal('homestay')} disabled={loadingHomestays}>
            {loadingHomestays ? <ActivityIndicator size="small" color={Colors.gray} /> : (
              <>
                <View style={{ flex: 1 }}>
                  {selectedHomestay ? (
                    <>
                      <Text style={S.selectText}>{selectedHomestay.name}</Text>
                      <Text style={S.selectSub}>
                        {selectedHomestay.owner_name}
                        {selectedHomestay.village_name ? ` · ${selectedHomestay.village_name}` : ''}
                        {selectedHomestay.registration_number ? ` · ${selectedHomestay.registration_number}` : ''}
                      </Text>
                    </>
                  ) : (
                    <Text style={[S.selectText, { color: Colors.gray }]}>
                      Tap to select a homestay…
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
            <Text style={S.warningText}>⚠️ No homestays assigned to you in this cluster.</Text>
          )}
        </StepCard>

        {/* ──────────────────────────────────────────────
            AUTO-POPULATED DETAILS (shown once homestay selected)
        ────────────────────────────────────────────── */}
        {selectedHomestay && (
          <>
            {/* Owner Profile & Contact */}
            <View style={S.infoCard}>
              <View style={S.infoCardHeader}>
                <Ionicons name="person-circle-outline" size={16} color={Colors.teal} />
                <Text style={S.infoCardTitle}>Owner Profile & Contact</Text>
                <View style={S.autoTag}><Text style={S.autoTagText}>AUTO-FILLED</Text></View>
              </View>
              <InfoPair label="Owner Name"      value={selectedHomestay.owner_name ?? '—'} />
              <InfoPair label="Mobile"          value={selectedHomestay.contact    ?? '—'} />
              <InfoPair label="Registration"    value={selectedHomestay.registration_number ?? '—'} />
              <InfoPair label="Current Status"  value={selectedHomestay.status     ?? '—'} />
              {selectedHomestay.latest_score > 0 && (
                <InfoPair label="Last Score" value={`${selectedHomestay.latest_score}%`} />
              )}
            </View>

            {/* Location & Access */}
            <View style={S.infoCard}>
              <View style={S.infoCardHeader}>
                <Ionicons name="location-outline" size={16} color={Colors.teal} />
                <Text style={S.infoCardTitle}>Location & Access</Text>
                <View style={S.autoTag}><Text style={S.autoTagText}>AUTO-FILLED</Text></View>
              </View>
              <InfoPair label="Village"        value={selectedHomestay.village_name    ?? '—'} />
              <InfoPair label="Cluster"        value={selectedHomestay.cluster_name    ?? selectedCluster?.name ?? '—'} />
              <InfoPair label="District"       value={selectedHomestay.district        ?? selectedCluster?.region ?? '—'} />
              {selectedHomestay.altitude         && <InfoPair label="Altitude"    value={selectedHomestay.altitude} />}
              {(selectedHomestay.gps_lat && selectedHomestay.gps_lng) && (
                <InfoPair label="GPS" value={`${selectedHomestay.gps_lat}, ${selectedHomestay.gps_lng}`} />
              )}
              {selectedHomestay.sarpanch_name    && <InfoPair label="Nambardar"   value={selectedHomestay.sarpanch_name} />}
              {selectedHomestay.coordinator_name && <InfoPair label="Village VRP" value={selectedHomestay.coordinator_name} />}
            </View>

            {/* Assessment & Visit Context */}
            <View style={S.card}>
              <Text style={S.cardSectionTitle}>Assessment & Visit Context</Text>

              {/* Assessment Type */}
              <View style={S.fieldGroup}>
                <Text style={S.fieldLabel}>Assessment Type</Text>
                <Pressable style={S.selectBox} onPress={() => setActiveModal('type')}>
                  <Text style={S.selectText}>{selectedAssessmentType}</Text>
                  <Ionicons name="chevron-down" size={18} color={Colors.gray} />
                </Pressable>
              </View>

              {/* Visit Mode */}
              <View style={S.fieldGroup}>
                <Text style={S.fieldLabel}>Visit Mode</Text>
                <Pressable style={S.selectBox} onPress={() => setActiveModal('mode')}>
                  <Text style={S.selectText}>{selectedVisitMode}</Text>
                  <Ionicons name="chevron-down" size={18} color={Colors.gray} />
                </Pressable>
              </View>

              {/* Owner Present */}
              <View style={S.fieldGroup}>
                <Text style={S.fieldLabel}>Is Owner Present?</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {(['yes', 'no'] as const).map(v => (
                    <Pressable key={v}
                      style={[S.yesNoBtn, ownerPresent === v && (v === 'yes' ? S.yesNoBtnYes : S.yesNoBtnNo)]}
                      onPress={() => { setOwnerPresent(v); if (v === 'yes') { setRepName(''); setRepPhone(''); setRepRelation(''); } }}>
                      <Ionicons
                        name={ownerPresent === v ? (v === 'yes' ? 'checkmark-circle' : 'close-circle') : 'ellipse-outline'}
                        size={16}
                        color={ownerPresent === v ? (v === 'yes' ? Colors.green : Colors.red) : Colors.gray}
                      />
                      <Text style={[S.yesNoBtnText, ownerPresent === v && { color: v === 'yes' ? Colors.green : Colors.red, fontWeight: '800' }]}>
                        {v === 'yes' ? 'Yes — Present' : 'No — Not Present'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* Representative (shown only if owner is absent) */}
              {ownerPresent === 'no' && (
                <View style={[S.repBox]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                    <Ionicons name="person-add-outline" size={14} color={Colors.orange} />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.orange }}>Representative Details</Text>
                  </View>
                  <TextFieldRow label="Representative Name *" value={repName} onChange={setRepName} placeholder="Full name of representative" />
                  <TextFieldRow label="Mobile Number *"        value={repPhone} onChange={setRepPhone} placeholder="+91 XXXXX XXXXX" keyboard="phone-pad" />
                  <View style={S.fieldGroup}>
                    <Text style={S.fieldLabel}>Relation to Owner</Text>
                    <Pressable style={S.selectBox} onPress={() => setActiveModal('relation')}>
                      <Text style={[S.selectText, !repRelation && { color: Colors.gray }]}>
                        {repRelation || 'Select relation…'}
                      </Text>
                      <Ionicons name="chevron-down" size={18} color={Colors.gray} />
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          </>
        )}

        {/* ── START BUTTON ── */}
        <Pressable
          style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 20, paddingVertical: 16 },
            (!isReady || submitting) && { opacity: 0.5 }]}
          onPress={handleContinue}
          disabled={!isReady || submitting}
        >
          {submitting ? <ActivityIndicator color="#fff" /> : (
            <>
              <Text style={[globalStyles.btnPrimaryText, { fontSize: 16 }]}>
                {isReady
                  ? (isOnline === false ? 'Start Offline Assessment' : 'Begin Assessment')
                  : 'Select Form & Homestay to Continue'}
              </Text>
              {isReady && <Ionicons name="arrow-forward" size={18} color={Colors.white} style={{ marginLeft: 8 }} />}
            </>
          )}
        </Pressable>

        <View style={{ height: 60 }} />
      </ScrollView>

      {/* ════════════════════════════════════
          MODALS
      ════════════════════════════════════ */}

      {/* FORM MODAL */}
      <Modal visible={activeModal === 'form'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.overlay} onPress={() => setActiveModal('none')}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <ModalHeader title="Select Assessment Form" onClose={() => setActiveModal('none')} />
            <ScrollView style={S.modalBody}>
              {forms.length === 0 ? (
                <View style={globalStyles.emptyState}>
                  <Text style={globalStyles.emptyTitle}>No published forms</Text>
                  <Text style={globalStyles.emptyDesc}>Ask your admin to publish an assessment form first.</Text>
                </View>
              ) : forms.map(f => (
                <Pressable key={f.id} style={S.listItem}
                  onPress={() => { setSelectedForm(f); setActiveModal('none'); }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[S.listText, selectedForm?.id === f.id && { color: Colors.orange }]}>{f.title}</Text>
                    <Text style={S.listSub}>{f.version}{f.target ? ` · ${f.target}` : ''}</Text>
                  </View>
                  {selectedForm?.id === f.id && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* CLUSTER MODAL */}
      <Modal visible={activeModal === 'cluster'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.overlay} onPress={() => setActiveModal('none')}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <ModalHeader title="Select Cluster" onClose={() => setActiveModal('none')} />
            <ScrollView style={S.modalBody}>
              <Pressable style={S.listItem} onPress={() => handleClusterSelect(null)}>
                <View style={{ flex: 1 }}>
                  <Text style={[S.listText, !selectedCluster && { color: Colors.orange }]}>All Clusters / Unassigned</Text>
                  <Text style={S.listSub}>Show all your assigned homestays</Text>
                </View>
                {!selectedCluster && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
              </Pressable>
              {clusters.map(c => (
                <Pressable key={c.id} style={S.listItem} onPress={() => handleClusterSelect(c)}>
                  <View style={{ flex: 1 }}>
                    <Text style={[S.listText, selectedCluster?.id === c.id && { color: Colors.orange }]}>{c.name}</Text>
                    <Text style={S.listSub}>{c.region ?? ''} · {c.homestay_count} homestays</Text>
                  </View>
                  {selectedCluster?.id === c.id && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                </Pressable>
              ))}
              {clusters.length === 0 && (
                <View style={globalStyles.emptyState}>
                  <Text style={globalStyles.emptyDesc}>No clusters assigned to you yet.</Text>
                </View>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* HOMESTAY MODAL */}
      <Modal visible={activeModal === 'homestay'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.overlay} onPress={() => { setActiveModal('none'); setHomestaySearch(''); }}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <ModalHeader title="Select Homestay" onClose={() => { setActiveModal('none'); setHomestaySearch(''); }} />
            {/* Search bar */}
            <View style={S.modalSearch}>
              <Ionicons name="search-outline" size={14} color={Colors.gray} />
              <TextInput style={S.modalSearchInput} value={homestaySearch} onChangeText={setHomestaySearch}
                placeholder="Search by name, owner, or reg. number…"
                placeholderTextColor={Colors.grayLight} autoFocus />
              {homestaySearch ? <Pressable onPress={() => setHomestaySearch('')} hitSlop={8}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable> : null}
            </View>
            <Text style={S.modalCount}>
              {filteredHomestays.length} of {homestays.length} homestays
            </Text>
            <ScrollView style={S.modalBody} keyboardShouldPersistTaps="handled">
              {filteredHomestays.length === 0 ? (
                <View style={globalStyles.emptyState}>
                  <Ionicons name="home-outline" size={40} color={Colors.grayLight} />
                  <Text style={globalStyles.emptyTitle}>{homestaySearch ? 'No results' : 'No homestays found'}</Text>
                  <Text style={globalStyles.emptyDesc}>
                    {homestaySearch ? `Try a different search term.` : selectedCluster ? 'No homestays assigned in this cluster.' : 'No homestays assigned to you yet.'}
                  </Text>
                </View>
              ) : filteredHomestays.map(home => (
                <Pressable key={home.id} style={S.listItem} onPress={() => handleHomestaySelect(home)}>
                  <View style={{ flex: 1 }}>
                    <Text style={[S.listText, selectedHomestay?.id === home.id && { color: Colors.orange }]}>{home.name}</Text>
                    <Text style={S.listSub}>
                      {home.owner_name}
                      {home.village_name ? ` · ${home.village_name}` : ''}
                      {home.cluster_name ? ` · ${home.cluster_name}` : ' · Unassigned'}
                    </Text>
                    {home.registration_number && <Text style={[S.listSub, { color: Colors.gray }]}>Reg: {home.registration_number}</Text>}
                    {home.latest_score > 0 && <Text style={S.listSub}>Last score: {home.latest_score}% · {home.status}</Text>}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    {selectedHomestay?.id === home.id && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                    {home.latest_score > 0 && (
                      <View style={[S.miniScore, { backgroundColor: home.latest_score > 70 ? Colors.greenLight : Colors.orangeLight }]}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: home.latest_score > 70 ? Colors.green : Colors.orange }}>
                          {home.latest_score}%
                        </Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ASSESSMENT TYPE MODAL */}
      <Modal visible={activeModal === 'type'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.overlay} onPress={() => setActiveModal('none')}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <ModalHeader title="Assessment Type" onClose={() => setActiveModal('none')} />
            <ScrollView style={S.modalBody}>
              {ASSESSMENT_TYPES.map(t => (
                <Pressable key={t} style={S.listItem} onPress={() => { setSelectedAssessmentType(t); setActiveModal('none'); }}>
                  <Text style={[S.listText, selectedAssessmentType === t && { color: Colors.orange }]}>{t}</Text>
                  {selectedAssessmentType === t && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* VISIT MODE MODAL */}
      <Modal visible={activeModal === 'mode'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.overlay} onPress={() => setActiveModal('none')}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <ModalHeader title="Visit Mode" onClose={() => setActiveModal('none')} />
            <ScrollView style={S.modalBody}>
              {VISIT_MODES.map(m => (
                <Pressable key={m} style={S.listItem} onPress={() => { setSelectedVisitMode(m); setActiveModal('none'); }}>
                  <Text style={[S.listText, selectedVisitMode === m && { color: Colors.orange }]}>{m}</Text>
                  {selectedVisitMode === m && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* RELATION MODAL */}
      <Modal visible={activeModal === 'relation'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.overlay} onPress={() => setActiveModal('none')}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <ModalHeader title="Relation to Owner" onClose={() => setActiveModal('none')} />
            <ScrollView style={S.modalBody}>
              {RELATIONS.map(r => (
                <Pressable key={r} style={S.listItem} onPress={() => { setRepRelation(r); setActiveModal('none'); }}>
                  <Text style={[S.listText, repRelation === r && { color: Colors.orange }]}>{r}</Text>
                  {repRelation === r && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

    </AppShell>
  );
}

// ── HELPER COMPONENTS ────────────────────────────────────────────
const StepCard = ({ num, title, required, hint, children }: any) => (
  <View style={S.card}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
      <View style={S.stepBubble}><Text style={S.stepBubbleText}>{num}</Text></View>
      <Text style={S.stepTitle}>{title}</Text>
      {required && <Text style={{ fontSize: 13, color: Colors.red, fontWeight: '700' }}>*</Text>}
      {hint && <Text style={{ fontSize: 11, color: Colors.gray }}>{hint}</Text>}
    </View>
    {children}
  </View>
);

const ModalHeader = ({ title, onClose }: { title: string; onClose: () => void }) => (
  <View style={S.modalHeader}>
    <Text style={S.modalTitle}>{title}</Text>
    <Pressable onPress={onClose} hitSlop={10}>
      <Ionicons name="close" size={24} color={Colors.dark} />
    </Pressable>
  </View>
);

const InfoPair = ({ label, value }: { label: string; value: string }) => (
  <View style={S.infoPair}>
    <Text style={S.infoPairLabel}>{label}</Text>
    <Text style={S.infoPairValue}>{value}</Text>
  </View>
);

const TextFieldRow = ({ label, value, onChange, placeholder, keyboard }: any) => (
  <View style={S.fieldGroup}>
    <Text style={S.fieldLabel}>{label}</Text>
    <TextInput style={S.textInput} value={value} onChangeText={onChange}
      placeholder={placeholder} placeholderTextColor={Colors.grayLight}
      keyboardType={keyboard ?? 'default'} />
  </View>
);

// ── STYLES ───────────────────────────────────────────────────────
const S = StyleSheet.create({
  topBar:       { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  backBtn:      { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  backBtnText:  { fontSize: 12, fontWeight: '600', color: Colors.dark },
  pageTitle:    { fontSize: 20, fontWeight: '800', color: Colors.dark },
  pageSub:      { fontSize: 12, color: Colors.gray, marginTop: 2 },

  card:            { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 20, marginBottom: 14 },
  cardSectionTitle:{ fontSize: 13, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 16 },

  stepBubble:     { width: 26, height: 26, borderRadius: 13, backgroundColor: Colors.orange, alignItems: 'center', justifyContent: 'center' },
  stepBubbleText: { fontSize: 13, fontWeight: '800', color: Colors.white },
  stepTitle:      { fontSize: 15, fontWeight: '700', color: Colors.dark, flex: 1 },

  selectBox:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 13, minHeight: 50 },
  selectText:  { fontSize: 14, color: Colors.dark, fontWeight: '500', flex: 1 },
  selectSub:   { fontSize: 11, color: Colors.gray, marginTop: 3 },
  warningText: { fontSize: 12, color: Colors.red, marginTop: 8, fontWeight: '500' },

  // Auto-filled cards
  infoCard:       { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.teal + '40', padding: 16, marginBottom: 14 },
  infoCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  infoCardTitle:  { fontSize: 13, fontWeight: '700', color: Colors.teal, flex: 1 },
  autoTag:        { backgroundColor: Colors.tealLight, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  autoTagText:    { fontSize: 9, fontWeight: '800', color: Colors.teal, textTransform: 'uppercase', letterSpacing: 0.5 },
  infoPair:       { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  infoPairLabel:  { fontSize: 12, color: Colors.gray, flex: 1 },
  infoPairValue:  { fontSize: 12, fontWeight: '700', color: Colors.dark, flex: 1, textAlign: 'right' },

  // Yes/No owner present
  yesNoBtn:     { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  yesNoBtnYes:  { borderColor: Colors.green, backgroundColor: Colors.greenLight },
  yesNoBtnNo:   { borderColor: Colors.red,   backgroundColor: Colors.redLight   },
  yesNoBtnText: { fontSize: 12, fontWeight: '600', color: Colors.dark, flex: 1 },

  // Representative box
  repBox:      { backgroundColor: Colors.orangeLight, borderRadius: 10, borderWidth: 1, borderColor: Colors.orange + '40', padding: 14, marginTop: 10 },

  // Field groups
  fieldGroup:  { marginBottom: 14 },
  fieldLabel:  { fontSize: 12, fontWeight: '700', color: Colors.dark, marginBottom: 8 },
  textInput:   { backgroundColor: Colors.bg, borderRadius: 8, padding: 12, fontSize: 14, borderWidth: 1, borderColor: Colors.border, color: Colors.dark },

  // Modals
  overlay:      { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet:        { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 600, maxHeight: '82%', overflow: 'hidden' },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:   { fontSize: 18, fontWeight: '800', color: Colors.dark },
  modalBody:    { padding: 16 },
  modalSearch:  { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalSearchInput: { flex: 1, fontSize: 14, color: Colors.dark, outlineStyle: 'none' } as any,
  modalCount:   { fontSize: 11, color: Colors.gray, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  listItem:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  listText:     { fontSize: 14, color: Colors.dark, fontWeight: '600' },
  listSub:      { fontSize: 11, color: Colors.gray, marginTop: 3 },
  miniScore:    { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
});