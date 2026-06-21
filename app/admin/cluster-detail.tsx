import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import * as DocumentPicker from 'expo-document-picker';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  bulkUploadHomestays,
  createCluster,
  createHomestay,
  createVillage,
  fetchAssessors,
  fetchClusterAssessments,
  fetchClusterFilters,
  fetchClusterHomestays,
  fetchClusterStats,
  fetchClusters,
  fetchVillages,
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

// ── TYPES ──────────────────────────────────────────────────────────
interface Cluster {
  id: number;
  name: string;
  code?: string;
  region?: string;
  coordinator?: string;
  councilor_name?: string;
  councilor_contact?: string;
  phase?: string;
  notes?: string;
  assessor_name?: string;
  mentor_name?: string;
  resource_persons?: { id: number; name: string; contact?: string }[];
  villages: number;
  homestays: number;
  avg_score: number;
}

interface Village {
  id: number;
  name: string;
  sarpanch_name?: string;   // = Nambardar
  sarpanch_contact?: string;
  coordinator_name?: string;
  resource_persons?: { id: number; name: string; contact?: string }[];
  road_type?: string;
  terrain?: string;
  is_vvp?: number;
  electricity_type?: string;
  is_extreme_remote?: number;
  homes: number;
  assessed: number;
}

interface Homestay {
  id: number;
  name: string;
  village_name?: string;
  latest_score: number;
  status: string;
  assessor_name?: string;
  contact?: string;
  room_count?: number;
  registration_number?: string;
  owner_name?: string;
}

interface Stats {
  villages: number;
  homestays: number;
  assessed: number;
  avg_score: number;
  market_ready: number;
}

interface ClusterFilters {
  regions: string[];
  clusters: string[];
  districts: { name: string; state: string }[];
}

type ResourcePerson = { name: string; contact: string };

// ── HELPERS ────────────────────────────────────────────────────────
const scoreColor = (score: number) => {
  if (score >= 80) return Colors.green;
  if (score >= 60) return Colors.yellow;
  if (score > 0) return Colors.orange;
  return Colors.grayLight;
};

const statusBg = (status: string) => {
  const s = status?.toLowerCase();
  if (s === 'approved' || s === 'market ready') return { bg: Colors.greenLight, fg: Colors.green };
  if (s === 'under review') return { bg: Colors.yellowLight, fg: Colors.yellow };
  if (s === 'rejected') return { bg: Colors.redLight, fg: Colors.red };
  return { bg: Colors.bg, fg: Colors.gray };
};

// ── TABLE COMPONENTS ───────────────────────────────────────────────
const Th = ({ label, flex = 1, align = 'left' }: { label: string; flex?: number; align?: 'left' | 'right' | 'center' }) => (
  <View style={[tStyles.th, { flex }]}>
    <Text style={[tStyles.thText, { textAlign: align }]}>{label}</Text>
  </View>
);

const Td = ({ children, flex = 1, align = 'left' }: { children: React.ReactNode; flex?: number; align?: 'left' | 'right' | 'center' }) => (
  <View style={[tStyles.td, { flex }]}>
    <View style={{ alignItems: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start' }}>
      {children}
    </View>
  </View>
);

const TRow = ({ children, onPress, isLast }: { children: React.ReactNode; onPress?: () => void; isLast?: boolean }) => (
  <Pressable style={[tStyles.row, isLast && { borderBottomWidth: 0 }]} onPress={onPress} disabled={!onPress}>
    {children}
  </Pressable>
);

// ── MAIN COMPONENT ─────────────────────────────────────────────────
export default function AdminClusters() {
  const router = useRouter();

  // ── Navigation ──
  const [view, setView]                   = useState<'list' | 'detail'>('list');
  const [selectedCluster, setSelectedCluster] = useState<Cluster | null>(null);
  const [activeTab, setActiveTab]         = useState('Overview');
  const [modalType, setModalType]         = useState<string | null>(null);

  // ── Data ──
  const [clusters, setClusters]           = useState<Cluster[]>([]);
  const [filteredClusters, setFilteredClusters] = useState<Cluster[]>([]);
  const [villages, setVillages]           = useState<Village[]>([]);
  const [homestays, setHomestays]         = useState<Homestay[]>([]);
  const [stats, setStats]                 = useState<Stats | null>(null);
  const [assessmentsList, setAssessments] = useState<any[]>([]);
  const [filterOptions, setFilterOptions] = useState<ClusterFilters>({ regions: [], clusters: [], districts: [] });
  const [assessorList, setAssessorList]   = useState<any[]>([]);

  // ── Filters ──
  const [searchText, setSearchText]       = useState('');
  const [filterRegion, setFilterRegion]   = useState('');
  const [filterBlock, setFilterBlock]     = useState('');
  const [filterDropdown, setFilterDropdown] = useState<'region' | 'block' | null>(null);
  const [dropdownAnchor, setDropdownAnchor] = useState<{ x: number; y: number; width: number } | null>(null);
  const regionBtnRef = useRef<any>(null);
  const blockBtnRef  = useRef<any>(null);

  // ── Sub-filters ──
  const [homestaySearch, setHomestaySearch]     = useState('');
  const [homestayFilterStatus, setHomestayFilterStatus] = useState('');

  // ── Loading ──
  const [loadingList, setLoadingList]     = useState(true);
  const [loadingTab, setLoadingTab]       = useState(false);
  const [saving, setSaving]               = useState(false);
  const [refreshing, setRefreshing]       = useState(false);
  const [gpsLoading, setGpsLoading]       = useState(false);

  // ── Bulk upload ──
  const [bulkResult, setBulkResult]       = useState<any>(null);
  const [selectedFile, setSelectedFile]   = useState<any>(null);

  // ── Cluster form ──
  const emptyClusterForm = {
    name: '', code: '', region: '', phase: '',
    coordinator: '', coordinator_id: 0,
    councilor_name: '', councilor_contact: '',
    notes: '',
    resource_persons: [{ name: '', contact: '' }] as ResourcePerson[],
  };
  const [clusterForm, setClusterForm]     = useState(emptyClusterForm);
  const [showCoordinatorDrop, setShowCoordinatorDrop] = useState(false);
  const [showDistrictDrop, setShowDistrictDrop]       = useState(false);

  // ── Village form ──
  const emptyVillageForm = {
    name: '', gps_lat: '', gps_lng: '',
    nambardar_name: '', nambardar_contact: '',
    resource_persons: [{ name: '', contact: '' }] as ResourcePerson[],
    notes: '',
    road_type: '', terrain: '',
    is_vvp: '', electricity_type: '', is_extreme_remote: '',
  };
  const [villageForm, setVillageForm]     = useState(emptyVillageForm);

  // ── Homestay form ──
  const [homestayForm, setHomestayForm]   = useState({
    name: '', owner_name: '', registration_number: '',
    contact: '', room_count: '', district: '',
    village_id: 0, village_name: '',
    operational_stage: 'Profile Created',
  });
  const [showVillagePicker, setShowVillagePicker] = useState(false);

  const tabs = ['Overview', 'Villages', 'Homestays', 'Assessments'];

  // ── Load cluster list ──
  const loadClusters = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoadingList(true);
    try {
      const [resC, resF, resA] = await Promise.all([
        fetchClusters(),
        fetchClusterFilters(),
        fetchAssessors(),
      ]);
      setClusters(resC.data);
      setFilteredClusters(resC.data);
      if (resF?.data) setFilterOptions(resF.data);
      setAssessorList(resA?.data ?? []);
    } catch {
      Alert.alert('Error', 'Failed to load clusters.');
    } finally {
      setLoadingList(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadClusters(); }, []);

  // ── Apply filters ──
  useEffect(() => {
    let result = [...clusters];
    if (searchText.trim()) {
      const q = searchText.toLowerCase();
      result = result.filter(c =>
        c.name.toLowerCase().includes(q) ||
        (c.code ?? '').toLowerCase().includes(q) ||
        (c.coordinator ?? '').toLowerCase().includes(q)
      );
    }
    if (filterRegion) result = result.filter(c => c.region === filterRegion);
    if (filterBlock)  result = result.filter(c => c.name === filterBlock);
    setFilteredClusters(result);
  }, [searchText, filterRegion, filterBlock, clusters]);

  // ── Load tab data ──
  useEffect(() => {
    if (view !== 'detail' || !selectedCluster) return;
    loadTabData(activeTab);
  }, [activeTab, view, selectedCluster]);

  const loadTabData = async (tab: string) => {
    if (!selectedCluster) return;
    setLoadingTab(true);
    try {
      if (tab === 'Overview') {
        const res = await fetchClusterStats(selectedCluster.id);
        setStats(res.data);
      } else if (tab === 'Villages') {
        const res = await fetchVillages(selectedCluster.id);
        setVillages(res.data);
      } else if (tab === 'Homestays') {
        const res = await fetchClusterHomestays(selectedCluster.id);
        setHomestays(res.data);
      } else if (tab === 'Assessments') {
        const res = await fetchClusterAssessments(selectedCluster.id);
        setAssessments(res.data);
      }
    } catch {
      Alert.alert('Error', `Failed to load ${tab} data.`);
    } finally {
      setLoadingTab(false);
    }
  };

  const openCluster = (cluster: Cluster) => {
    setSelectedCluster(cluster);
    setView('detail');
    setActiveTab('Overview');
    setHomestaySearch('');
    setHomestayFilterStatus('');
  };

  const clearFilters = () => { setSearchText(''); setFilterRegion(''); setFilterBlock(''); };

  const openDropdown = (which: 'region' | 'block') => {
    const ref = which === 'region' ? regionBtnRef : blockBtnRef;
    if (ref.current) {
      ref.current.measureInWindow((x: number, y: number, width: number, height: number) => {
        setDropdownAnchor({ x, y: y + height + 4, width });
        setFilterDropdown(which);
      });
    }
  };

  const closeDropdown = () => { setFilterDropdown(null); setDropdownAnchor(null); };

  const hasActiveFilters = !!(searchText || filterRegion || filterBlock);

  const displayedHomestays = homestays.filter(h => {
    const q = homestaySearch.toLowerCase();
    const matchSearch = !q || h.name.toLowerCase().includes(q) || (h.village_name ?? '').toLowerCase().includes(q);
    const matchStatus = !homestayFilterStatus || h.status === homestayFilterStatus;
    return matchSearch && matchStatus;
  });

  // ── GPS auto-fetch via Nominatim ──────────────────────────────
  const fetchGPS = async (villageName: string) => {
    if (!villageName.trim()) return;
    setGpsLoading(true);
    try {
      const region = selectedCluster?.region ?? 'Ladakh';
      const query  = encodeURIComponent(`${villageName}, ${region}, India`);
      const res    = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${query}&format=json&limit=1`,
        { headers: { 'Accept-Language': 'en', 'User-Agent': 'FirgunApp/1.0' } }
      );
      const data = await res.json();
      if (data.length > 0) {
        setVillageForm(prev => ({ ...prev, gps_lat: data[0].lat, gps_lng: data[0].lon }));
      } else {
        Alert.alert('Not found', `No GPS coordinates found for "${villageName}". Please enter manually.`);
      }
    } catch {
      Alert.alert('Error', 'GPS fetch failed. Check your connection or enter coordinates manually.');
    } finally {
      setGpsLoading(false);
    }
  };

  // ── Resource person helpers ──
  const addRP = (type: 'cluster' | 'village') => {
    if (type === 'cluster') {
      setClusterForm(prev => ({ ...prev, resource_persons: [...prev.resource_persons, { name: '', contact: '' }] }));
    } else {
      setVillageForm(prev => ({ ...prev, resource_persons: [...prev.resource_persons, { name: '', contact: '' }] }));
    }
  };

  const removeRP = (type: 'cluster' | 'village', idx: number) => {
    if (type === 'cluster') {
      setClusterForm(prev => ({ ...prev, resource_persons: prev.resource_persons.filter((_, i) => i !== idx) }));
    } else {
      setVillageForm(prev => ({ ...prev, resource_persons: prev.resource_persons.filter((_, i) => i !== idx) }));
    }
  };

  const updateRP = (type: 'cluster' | 'village', idx: number, field: 'name' | 'contact', value: string) => {
    if (type === 'cluster') {
      setClusterForm(prev => {
        const rps = [...prev.resource_persons];
        rps[idx] = { ...rps[idx], [field]: value };
        return { ...prev, resource_persons: rps };
      });
    } else {
      setVillageForm(prev => {
        const rps = [...prev.resource_persons];
        rps[idx] = { ...rps[idx], [field]: value };
        return { ...prev, resource_persons: rps };
      });
    }
  };

  // ── SAVE HANDLERS ──────────────────────────────────────────────
  const handleSave = async () => {
    if      (modalType === 'Cluster')    await saveCluster();
    else if (modalType === 'Village')    await saveVillage();
    else if (modalType === 'Homestay')   await saveHomestay();
    else if (modalType === 'BulkUpload') await saveBulkUpload();
    else setModalType(null);
  };

  const saveBulkUpload = async () => {
    if (!selectedFile) { Alert.alert('No file', 'Please select a CSV or Excel file first.'); return; }
    setSaving(true);
    try {
      const res = await bulkUploadHomestays(selectedFile.uri, selectedFile.name, selectedFile.mimeType ?? 'text/csv');
      setBulkResult(res.data);
      loadTabData('Homestays');
    } catch (e: any) {
      Alert.alert('Upload Failed', e.message || 'Could not process the file.');
    } finally { setSaving(false); }
  };

  const saveCluster = async () => {
    if (!clusterForm.name.trim()) { Alert.alert('Required', 'Cluster name is required.'); return; }
    setSaving(true);
    try {
      await createCluster({
        name:              clusterForm.name.trim(),
        code:              clusterForm.code.trim()        || undefined,
        region:            clusterForm.region             || undefined,
        coordinator:       clusterForm.coordinator.trim() || undefined,
        councilor_name:    clusterForm.councilor_name.trim()    || undefined,
        councilor_contact: clusterForm.councilor_contact.trim() || undefined,
        phase:             clusterForm.phase.trim()       || undefined,
        notes:             clusterForm.notes.trim()       || undefined,
        resource_persons:  clusterForm.resource_persons.filter(rp => rp.name.trim()),
      } as any);
      setModalType(null);
      setClusterForm(emptyClusterForm);
      loadClusters();
      Alert.alert('✅ Success', 'Cluster created successfully.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to create cluster.');
    } finally { setSaving(false); }
  };

  const saveVillage = async () => {
    if (!selectedCluster) return;
    if (!villageForm.name.trim()) { Alert.alert('Required', 'Village name is required.'); return; }
    setSaving(true);
    try {
      await createVillage(selectedCluster.id, {
        name:              villageForm.name.trim(),
        gps_lat:           villageForm.gps_lat.trim()  || undefined,
        gps_lng:           villageForm.gps_lng.trim()  || undefined,
        nambardar_name:    villageForm.nambardar_name.trim()    || undefined,
        nambardar_contact: villageForm.nambardar_contact.trim() || undefined,
        resource_persons:  villageForm.resource_persons.filter(rp => rp.name.trim()),
        notes:             villageForm.notes.trim()    || undefined,
        road_type:         villageForm.road_type       || undefined,
        terrain:           villageForm.terrain         || undefined,
        is_vvp:            villageForm.is_vvp === '' ? undefined : villageForm.is_vvp === 'Yes' ? 1 : 0,
        electricity_type:  villageForm.electricity_type || undefined,
        is_extreme_remote: villageForm.is_extreme_remote === '' ? undefined : villageForm.is_extreme_remote === 'Yes' ? 1 : 0,
      } as any);
      setModalType(null);
      setVillageForm(emptyVillageForm);
      loadTabData('Villages');
      Alert.alert('✅ Success', 'Village added.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to add village.');
    } finally { setSaving(false); }
  };

  const saveHomestay = async () => {
    if (!selectedCluster) return;
    if (!homestayForm.name.trim() || !homestayForm.owner_name.trim()) {
      Alert.alert('Required', 'Homestay name and owner name are required.'); return;
    }
    setSaving(true);
    try {
      await createHomestay(selectedCluster.id, {
        name:                homestayForm.name.trim(),
        owner_name:          homestayForm.owner_name.trim(),
        registration_number: homestayForm.registration_number.trim() || undefined,
        contact:             homestayForm.contact.trim() || undefined,
        room_count:          homestayForm.room_count ? parseInt(homestayForm.room_count) : undefined,
        district:            homestayForm.district.trim() || undefined,
        village_id:          homestayForm.village_id || undefined,
        operational_stage:   homestayForm.operational_stage || undefined,
      } as any);
      setModalType(null);
      setHomestayForm({ name: '', owner_name: '', registration_number: '', contact: '', room_count: '', district: '', village_id: 0, village_name: '', operational_stage: 'Profile Created' });
      loadTabData('Homestays');
      Alert.alert('✅ Success', 'Homestay added.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to add homestay.');
    } finally { setSaving(false); }
  };

  // ── MODAL CONTENT ──────────────────────────────────────────────
  const renderModalContent = () => {
    switch (modalType) {

      // ── NEW CLUSTER ──────────────────────────────────────────
      case 'Cluster':
        return (
          <View>
            <SectionHeader num="1" title="Cluster details" />
            <View style={styles.formSectionBody}>
              <FormRow>
                <FormField label="Cluster Name *" placeholder="e.g. Nubra Cluster" value={clusterForm.name}
                  onChangeText={(v: string) => setClusterForm({ ...clusterForm, name: v })} />
                <FormField label="Cluster Code" placeholder="e.g. NC-04" value={clusterForm.code}
                  onChangeText={(v: string) => setClusterForm({ ...clusterForm, code: v })} />
              </FormRow>
              <FormRow>
                {/* District — dropdown */}
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>District</Text>
                  <Pressable style={[styles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
                    onPress={() => setShowDistrictDrop(!showDistrictDrop)}>
                    <Text style={{ color: clusterForm.region ? Colors.dark : Colors.grayLight, fontSize: 13 }}>
                      {clusterForm.region || 'Select district...'}
                    </Text>
                    <Ionicons name="chevron-down" size={14} color={Colors.gray} />
                  </Pressable>
                  {showDistrictDrop && (
                    <View style={styles.inlineDropdown}>
                      <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                      {(() => {
                        // Group by state
                        const grouped: Record<string, string[]> = {};
                        (filterOptions.districts.length > 0
                          ? filterOptions.districts
                          : [{ name: 'Leh', state: 'Ladakh' }, { name: 'Kargil', state: 'Ladakh' }]
                        ).forEach(d => {
                          if (!grouped[d.state]) grouped[d.state] = [];
                          grouped[d.state].push(d.name);
                        });
                        return Object.entries(grouped).map(([state, names]) => (
                          <View key={state}>
                            <View style={{ paddingHorizontal: 14, paddingVertical: 6, backgroundColor: Colors.bg }}>
                              <Text style={{ fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 }}>{state}</Text>
                            </View>
                            {names.map(name => (
                              <Pressable key={name} style={styles.inlineDropdownItem}
                                onPress={() => { setClusterForm({ ...clusterForm, region: name }); setShowDistrictDrop(false); }}>
                                <Text style={[styles.dropdownItemText, clusterForm.region === name && styles.dropdownItemActive]}>{name}</Text>
                              </Pressable>
                            ))}
                          </View>
                        ));
                      })()}
                      </ScrollView>
                    </View>
                  )}
                </View>
                <FormField label="Implementation Phase" placeholder="e.g. Phase 1" value={clusterForm.phase}
                  onChangeText={(v: string) => setClusterForm({ ...clusterForm, phase: v })} />
              </FormRow>

              {/* Coordinator — dropdown from assessors */}
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Coordinator</Text>
                <Pressable style={[styles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
                  onPress={() => setShowCoordinatorDrop(!showCoordinatorDrop)}>
                  <Text style={{ color: clusterForm.coordinator ? Colors.dark : Colors.grayLight, fontSize: 13 }}>
                    {clusterForm.coordinator || 'Select coordinator...'}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={Colors.gray} />
                </Pressable>
                {showCoordinatorDrop && (
                  <View style={styles.inlineDropdown}>
                    <ScrollView style={{ maxHeight: 200 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                    {assessorList.map((a: any) => (
                      <Pressable key={a.id} style={styles.inlineDropdownItem}
                        onPress={() => { setClusterForm({ ...clusterForm, coordinator: a.name, coordinator_id: a.id }); setShowCoordinatorDrop(false); }}>
                        <Text style={[styles.dropdownItemText, clusterForm.coordinator_id === a.id && styles.dropdownItemActive]}>
                          {a.name}{a.cluster_name ? ` · ${a.cluster_name}` : ''}
                        </Text>
                      </Pressable>
                    ))}
                    </ScrollView>
                  </View>
                )}
              </View>
            </View>

            <SectionHeader num="2" title="Councilor details" />
            <View style={styles.formSectionBody}>
              <FormRow>
                <FormField label="Councilor Name" placeholder="Councilor name" value={clusterForm.councilor_name}
                  onChangeText={(v: string) => setClusterForm({ ...clusterForm, councilor_name: v })} />
                <FormField label="Councilor Contact" placeholder="+91..." value={clusterForm.councilor_contact}
                  onChangeText={(v: string) => setClusterForm({ ...clusterForm, councilor_contact: v })} keyboardType="phone-pad" />
              </FormRow>
            </View>

            <SectionHeader num="3" title="Village Local Resource Persons" />
            <View style={styles.formSectionBody}>
              {clusterForm.resource_persons.map((rp, idx) => (
                <View key={idx} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                  <View style={{ flex: 1 }}>
                    <FormField label={`LRP ${idx + 1} — Name`} placeholder="Name" value={rp.name}
                      onChangeText={(v: string) => updateRP('cluster', idx, 'name', v)} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <FormField label="Contact" placeholder="+91..." value={rp.contact}
                      onChangeText={(v: string) => updateRP('cluster', idx, 'contact', v)} keyboardType="phone-pad" />
                  </View>
                  {clusterForm.resource_persons.length > 1 && (
                    <Pressable onPress={() => removeRP('cluster', idx)} style={{ paddingBottom: 12 }}>
                      <Ionicons name="remove-circle" size={22} color={Colors.red} />
                    </Pressable>
                  )}
                </View>
              ))}
              <Pressable onPress={() => addRP('cluster')} style={styles.addMoreBtn}>
                <Ionicons name="add-circle-outline" size={16} color={Colors.orange} />
                <Text style={styles.addMoreText}>Add another LRP</Text>
              </Pressable>
            </View>

            <SectionHeader num="4" title="Notes" />
            <View style={styles.formSectionBody}>
              <FormField label="Cluster Notes" placeholder="Field notes, seasonal issues, travel constraints"
                value={clusterForm.notes} onChangeText={(v: string) => setClusterForm({ ...clusterForm, notes: v })} isTextArea />
            </View>
          </View>
        );

      // ── NEW VILLAGE ──────────────────────────────────────────
      case 'Village':
        return (
          <View>
            <SectionHeader num="1" title="Village identity & GPS" />
            <View style={styles.formSectionBody}>
              {/* Village name + GPS fetch */}
              <View>
                <FormField label="Village Name *" placeholder="Village name" value={villageForm.name}
                  onChangeText={(v: string) => setVillageForm({ ...villageForm, name: v })} />
                <Pressable
                  style={[styles.gpsFetchBtn, gpsLoading && { opacity: 0.6 }]}
                  onPress={() => fetchGPS(villageForm.name)}
                  disabled={gpsLoading || !villageForm.name.trim()}>
                  {gpsLoading
                    ? <ActivityIndicator size="small" color={Colors.white} />
                    : <Ionicons name="locate" size={14} color={Colors.white} />}
                  <Text style={styles.gpsFetchBtnText}>
                    {gpsLoading ? 'Fetching GPS...' : 'Auto-fetch GPS from name'}
                  </Text>
                </Pressable>
              </View>
              <FormRow>
                <FormField label="GPS Latitude" placeholder="e.g. 34.1526" value={villageForm.gps_lat}
                  onChangeText={(v: string) => setVillageForm({ ...villageForm, gps_lat: v })} keyboardType="decimal-pad" />
                <FormField label="GPS Longitude" placeholder="e.g. 77.5771" value={villageForm.gps_lng}
                  onChangeText={(v: string) => setVillageForm({ ...villageForm, gps_lng: v })} keyboardType="decimal-pad" />
              </FormRow>
            </View>

            <SectionHeader num="2" title="Nambardar (Village Head)" />
            <View style={styles.formSectionBody}>
              <FormRow>
                <FormField label="Nambardar Name" placeholder="Village head name" value={villageForm.nambardar_name}
                  onChangeText={(v: string) => setVillageForm({ ...villageForm, nambardar_name: v })} />
                <FormField label="Nambardar Contact" placeholder="+91..." value={villageForm.nambardar_contact}
                  onChangeText={(v: string) => setVillageForm({ ...villageForm, nambardar_contact: v })} keyboardType="phone-pad" />
              </FormRow>
            </View>

            <SectionHeader num="3" title="Village Resource Persons" />
            <View style={styles.formSectionBody}>
              {villageForm.resource_persons.map((rp, idx) => (
                <View key={idx} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                  <View style={{ flex: 1 }}>
                    <FormField label={`VRP ${idx + 1} — Name`} placeholder="Name" value={rp.name}
                      onChangeText={(v: string) => updateRP('village', idx, 'name', v)} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <FormField label="Contact" placeholder="+91..." value={rp.contact}
                      onChangeText={(v: string) => updateRP('village', idx, 'contact', v)} keyboardType="phone-pad" />
                  </View>
                  {villageForm.resource_persons.length > 1 && (
                    <Pressable onPress={() => removeRP('village', idx)} style={{ paddingBottom: 12 }}>
                      <Ionicons name="remove-circle" size={22} color={Colors.red} />
                    </Pressable>
                  )}
                </View>
              ))}
              <Pressable onPress={() => addRP('village')} style={styles.addMoreBtn}>
                <Ionicons name="add-circle-outline" size={16} color={Colors.orange} />
                <Text style={styles.addMoreText}>Add another VRP</Text>
              </Pressable>
            </View>

            <SectionHeader num="4" title="Village geography & access" />
            <View style={styles.formSectionBody}>
              <FormRow>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Road Type</Text>
                  {['Motorable (All Year)', 'Motorable (Summer Only)', 'Jeep Track', 'Trek Only', 'No Access'].map(opt => (
                    <Pressable key={opt} onPress={() => setVillageForm({ ...villageForm, road_type: opt })}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                      <View style={[styles.radio, villageForm.road_type === opt && styles.radioActive]} />
                      <Text style={{ fontSize: 12, color: Colors.dark }}>{opt}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Terrain</Text>
                  {['Plains', 'Hilly', 'High Altitude', 'Desert', 'River Valley'].map(opt => (
                    <Pressable key={opt} onPress={() => setVillageForm({ ...villageForm, terrain: opt })}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                      <View style={[styles.radio, villageForm.terrain === opt && styles.radioActive]} />
                      <Text style={{ fontSize: 12, color: Colors.dark }}>{opt}</Text>
                    </Pressable>
                  ))}
                </View>
              </FormRow>
              <View>
                <Text style={styles.inputLabel}>Electricity Type</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {['Grid', 'Solar', 'Power Grid', 'Other', 'None'].map(opt => (
                    <Pressable key={opt} onPress={() => setVillageForm({ ...villageForm, electricity_type: opt })}
                      style={[styles.selectChip, villageForm.electricity_type === opt && styles.selectChipActive]}>
                      <Text style={[styles.selectChipText, villageForm.electricity_type === opt && { color: Colors.orange }]}>{opt}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <FormRow>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Is Village VVP?</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {['Yes', 'No'].map(opt => (
                      <Pressable key={opt} onPress={() => setVillageForm({ ...villageForm, is_vvp: opt })}
                        style={[styles.selectChip, villageForm.is_vvp === opt && styles.selectChipActive]}>
                        <Text style={[styles.selectChipText, villageForm.is_vvp === opt && { color: Colors.orange }]}>{opt}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Extreme Remote?</Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {['Yes', 'No'].map(opt => (
                      <Pressable key={opt} onPress={() => setVillageForm({ ...villageForm, is_extreme_remote: opt })}
                        style={[styles.selectChip, villageForm.is_extreme_remote === opt && styles.selectChipActive]}>
                        <Text style={[styles.selectChipText, villageForm.is_extreme_remote === opt && { color: Colors.orange }]}>{opt}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </FormRow>
            </View>

            <SectionHeader num="5" title="Notes" />
            <View style={styles.formSectionBody}>
              <FormField label="Village Notes" placeholder="Access conditions, seasonal notes, local context"
                value={villageForm.notes} onChangeText={(v: string) => setVillageForm({ ...villageForm, notes: v })} isTextArea />
            </View>
          </View>
        );

      // ── NEW HOMESTAY ──────────────────────────────────────────
      case 'Homestay':
        return (
          <View>
            <SectionHeader num="1" title="Homestay details" />
            <View style={styles.formSectionBody}>
              <FormRow>
                <FormField label="Homestay Name *" placeholder="Homestay name" value={homestayForm.name}
                  onChangeText={(v: string) => setHomestayForm({ ...homestayForm, name: v })} />
                <FormField label="Owner Name *" placeholder="Owner" value={homestayForm.owner_name}
                  onChangeText={(v: string) => setHomestayForm({ ...homestayForm, owner_name: v })} />
              </FormRow>
              <FormRow>
                <FormField label="Registration Number" placeholder="TRM/PGH-92-2017" value={homestayForm.registration_number}
                  onChangeText={(v: string) => setHomestayForm({ ...homestayForm, registration_number: v })} />
                <FormField label="Contact" placeholder="+91..." value={homestayForm.contact}
                  onChangeText={(v: string) => setHomestayForm({ ...homestayForm, contact: v })} keyboardType="phone-pad" />
              </FormRow>
              <FormRow>
                <FormField label="Room Count" placeholder="e.g. 3" value={homestayForm.room_count}
                  onChangeText={(v: string) => setHomestayForm({ ...homestayForm, room_count: v })} keyboardType="numeric" />
                <FormField label="District" placeholder="e.g. Leh"
                  value={homestayForm.district || selectedCluster?.region || ''}
                  onChangeText={(v: string) => setHomestayForm({ ...homestayForm, district: v })} />
              </FormRow>

              {/* Village picker */}
              <View>
                <Text style={styles.inputLabel}>Village</Text>
                <Pressable style={[styles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
                  onPress={() => setShowVillagePicker(!showVillagePicker)}>
                  <Text style={{ color: homestayForm.village_id ? Colors.dark : Colors.grayLight, fontSize: 13 }}>
                    {homestayForm.village_name || 'Select village...'}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={Colors.gray} />
                </Pressable>
                {showVillagePicker && (
                  <View style={styles.inlineDropdown}>
                    <ScrollView style={{ maxHeight: 200 }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                    <Pressable style={styles.inlineDropdownItem}
                      onPress={() => { setHomestayForm({ ...homestayForm, village_id: 0, village_name: '' }); setShowVillagePicker(false); }}>
                      <Text style={styles.dropdownItemText}>No village</Text>
                    </Pressable>
                    {villages.map((v) => (
                      <Pressable key={v.id} style={styles.inlineDropdownItem}
                        onPress={() => { setHomestayForm({ ...homestayForm, village_id: v.id, village_name: v.name }); setShowVillagePicker(false); }}>
                        <Text style={[styles.dropdownItemText, homestayForm.village_id === v.id && styles.dropdownItemActive]}>{v.name}</Text>
                      </Pressable>
                    ))}
                    {villages.length === 0 && (
                      <Text style={{ padding: 12, fontSize: 12, color: Colors.gray }}>No villages yet — add one first.</Text>
                    )}
                    </ScrollView>
                  </View>
                )}
              </View>
            </View>
          </View>
        );

      case 'BulkUpload':
        return (
          <View>
            <View style={styles.infoBanner}>
              <Ionicons name="information-circle-outline" size={16} color="#1D4ED8" style={{ marginRight: 8 }} />
              <Text style={styles.infoBannerText}>
                Upload a CSV or Excel file matching the Tourism Dept format. Clusters and villages will be auto-created.
              </Text>
            </View>
            <SectionHeader num="1" title="Expected Column Format" />
            <View style={[styles.formSectionBody, { gap: 6, flexDirection: 'row', flexWrap: 'wrap' }]}>
              {['registration_number', 'name', 'owner_name', 'address', 'area', 'contact', 'renewed_upto'].map(col => (
                <View key={col} style={styles.colChip}>
                  <Ionicons name="checkmark-circle" size={12} color={Colors.teal} />
                  <Text style={styles.colChipText}>{col}</Text>
                </View>
              ))}
            </View>
            <SectionHeader num="2" title="Select File" />
            <View style={styles.formSectionBody}>
              <Pressable style={styles.uploadArea} onPress={async () => {
                const result = await DocumentPicker.getDocumentAsync({
                  type: ['text/csv', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
                  copyToCacheDirectory: true,
                });
                if (!result.canceled && result.assets[0]) { setSelectedFile(result.assets[0]); setBulkResult(null); }
              }}>
                <Ionicons name="cloud-upload-outline" size={36} color={Colors.gray} style={{ marginBottom: 8 }} />
                {selectedFile ? (
                  <>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.teal }}>{selectedFile.name}</Text>
                    <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 4 }}>Tap to change file</Text>
                  </>
                ) : (
                  <>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.dark }}>Tap to browse files</Text>
                    <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 4, textAlign: 'center' }}>
                      Accepts .csv or .xlsx{'\n'}Max 500 rows per upload
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
            {bulkResult && (
              <View style={{ backgroundColor: Colors.greenLight, borderRadius: 12, padding: 16, marginTop: 8 }}>
                <Text style={{ fontWeight: '800', color: Colors.green, marginBottom: 8 }}>✅ Upload Complete</Text>
                <Text style={{ fontSize: 13, color: Colors.dark }}>Total: <Text style={{ fontWeight: '700' }}>{bulkResult.total}</Text></Text>
                <Text style={{ fontSize: 13, color: Colors.dark }}>Inserted: <Text style={{ fontWeight: '700', color: Colors.green }}>{bulkResult.inserted}</Text></Text>
                <Text style={{ fontSize: 13, color: Colors.dark }}>Skipped: <Text style={{ fontWeight: '700', color: Colors.orange }}>{bulkResult.skipped}</Text></Text>
              </View>
            )}
          </View>
        );

      default:
        return null;
    }
  };

  // ── RENDER ─────────────────────────────────────────────────────
  return (
    <View style={{ flex: 1 }}>
    <AppShell currentRole="admin">
      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => view === 'list' ? loadClusters(true) : loadTabData(activeTab)}
          />
        }
      >

        {/* ═══════════════════════════════════════
            LIST VIEW
        ═══════════════════════════════════════ */}
        {view === 'list' && (
          <View>
            <View style={styles.pageHeader}>
              <View>
                <Text style={styles.pageTitle}>Clusters</Text>
                <Text style={styles.pageSubtitle}>
                  {filteredClusters.length} of {clusters.length} clusters
                </Text>
              </View>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={() => setModalType('Cluster')}>
                <Ionicons name="add" size={16} color={Colors.white} />
                <Text style={globalStyles.btnPrimaryText}>New Cluster</Text>
              </Pressable>
            </View>

            <View style={styles.filterBar}>
              <View style={styles.searchWrap}>
                <Ionicons name="search-outline" size={15} color={Colors.gray} />
                <TextInput style={styles.searchInput} placeholder="Search cluster, code, coordinator..."
                  placeholderTextColor={Colors.grayLight} value={searchText} onChangeText={setSearchText} />
                {searchText ? (
                  <Pressable onPress={() => setSearchText('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={15} color={Colors.gray} />
                  </Pressable>
                ) : null}
              </View>

              <Pressable ref={regionBtnRef} style={[styles.filterBtn, filterRegion ? styles.filterBtnActive : null]}
                onPress={() => filterDropdown === 'region' ? closeDropdown() : openDropdown('region')}>
                <Ionicons name="location-outline" size={14} color={filterRegion ? Colors.orange : Colors.gray} />
                <Text style={[styles.filterBtnText, filterRegion ? { color: Colors.orange } : null]}>
                  {filterRegion || 'District'}
                </Text>
                <Ionicons name="chevron-down" size={12} color={filterRegion ? Colors.orange : Colors.gray} />
              </Pressable>

              <Pressable ref={blockBtnRef} style={[styles.filterBtn, filterBlock ? styles.filterBtnActive : null]}
                onPress={() => filterDropdown === 'block' ? closeDropdown() : openDropdown('block')}>
                <Ionicons name="layers-outline" size={14} color={filterBlock ? Colors.orange : Colors.gray} />
                <Text style={[styles.filterBtnText, filterBlock ? { color: Colors.orange } : null]}>
                  {filterBlock || 'Cluster'}
                </Text>
                <Ionicons name="chevron-down" size={12} color={filterBlock ? Colors.orange : Colors.gray} />
              </Pressable>

              {hasActiveFilters && (
                <Pressable style={styles.clearBtn} onPress={clearFilters}>
                  <Ionicons name="close" size={13} color={Colors.red} />
                  <Text style={styles.clearBtnText}>Clear</Text>
                </Pressable>
              )}
            </View>

            {hasActiveFilters && (
              <View style={styles.pillRow}>
                {filterRegion ? (
                  <View style={styles.pill}>
                    <Text style={styles.pillText}>District: {filterRegion}</Text>
                    <Pressable onPress={() => setFilterRegion('')} hitSlop={6}>
                      <Ionicons name="close" size={11} color={Colors.orange} />
                    </Pressable>
                  </View>
                ) : null}
                {filterBlock ? (
                  <View style={styles.pill}>
                    <Text style={styles.pillText}>Cluster: {filterBlock}</Text>
                    <Pressable onPress={() => setFilterBlock('')} hitSlop={6}>
                      <Ionicons name="close" size={11} color={Colors.orange} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            )}

            {loadingList ? (
              <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} />
            ) : filteredClusters.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="map-outline" size={48} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>
                  {hasActiveFilters ? 'No clusters match filters' : 'No clusters yet'}
                </Text>
                <Text style={globalStyles.emptyDesc}>
                  {hasActiveFilters ? 'Try adjusting your filters.' : 'Tap + New Cluster to get started.'}
                </Text>
              </View>
            ) : (
              <View style={styles.tableCard}>
                <View style={styles.tableHeader}>
                  <Th label="CLUSTER NAME" flex={3} />
                  <Th label="DISTRICT" flex={2} />
                  <Th label="COORDINATOR" flex={2} />
                  <Th label="VILLAGES" flex={1} align="right" />
                  <Th label="HOMESTAYS" flex={1} align="right" />
                  <Th label="AVG SCORE" flex={1} align="right" />
                  <Th label="PHASE" flex={1} align="center" />
                  <Th label="" flex={1} align="right" />
                </View>

                {filteredClusters.map((c, idx) => (
                  <TRow key={c.id} onPress={() => openCluster(c)} isLast={idx === filteredClusters.length - 1}>
                    <Td flex={3}>
                      <Text style={tStyles.nameText}>{c.name}</Text>
                      {c.code ? <Text style={tStyles.subText}>{c.code}</Text> : null}
                    </Td>
                    <Td flex={2}><Text style={tStyles.bodyText}>{c.region || '—'}</Text></Td>
                    <Td flex={2}><Text style={tStyles.bodyText}>{c.coordinator || '—'}</Text></Td>
                    <Td flex={1} align="right"><Text style={tStyles.numText}>{c.villages}</Text></Td>
                    <Td flex={1} align="right"><Text style={tStyles.numText}>{c.homestays}</Text></Td>
                    <Td flex={1} align="right">
                      <Text style={[tStyles.numText, { color: scoreColor(c.avg_score) }]}>{Math.round(c.avg_score)}%</Text>
                    </Td>
                    <Td flex={1} align="center">
                      {c.phase ? (
                        <View style={styles.phasePill}><Text style={styles.phasePillText}>{c.phase}</Text></View>
                      ) : <Text style={tStyles.subText}>—</Text>}
                    </Td>
                    <Td flex={1} align="right">
                      <View style={styles.openBtn}>
                        <Text style={styles.openBtnText}>Open</Text>
                        <Ionicons name="arrow-forward" size={12} color={Colors.orange} />
                      </View>
                    </Td>
                  </TRow>
                ))}
              </View>
            )}
          </View>
        )}

        {/* ═══════════════════════════════════════
            DETAIL VIEW
        ═══════════════════════════════════════ */}
        {view === 'detail' && selectedCluster && (
          <View>
            {/* Breadcrumb */}
            <View style={styles.breadcrumb}>
              <Pressable style={styles.backBtn} onPress={() => setView('list')}>
                <Ionicons name="arrow-back" size={16} color={Colors.gray} />
                <Text style={styles.backBtnText}>All Clusters</Text>
              </Pressable>
              <Ionicons name="chevron-forward" size={14} color={Colors.grayLight} />
              <Text style={styles.breadcrumbCurrent}>{selectedCluster.name}</Text>
              {selectedCluster.region ? (
                <>
                  <Ionicons name="chevron-forward" size={14} color={Colors.grayLight} />
                  <Text style={styles.breadcrumbSub}>{selectedCluster.region}</Text>
                </>
              ) : null}
            </View>

            {/* Detail action bar */}
            <View style={styles.detailActionBar}>
              <View style={styles.detailTitleGroup}>
                <Text style={styles.detailTitle}>{selectedCluster.name}</Text>
                {selectedCluster.phase ? (
                  <View style={styles.phasePill}><Text style={styles.phasePillText}>{selectedCluster.phase}</Text></View>
                ) : null}
              </View>
              <View style={styles.detailActions}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => { loadTabData('Villages'); setModalType('Village'); }}>
                  <Ionicons name="add" size={14} color={Colors.dark} />
                  <Text style={globalStyles.btnOutlineText}>Village</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => { loadTabData('Villages'); setModalType('Homestay'); }}>
                  <Ionicons name="add" size={14} color={Colors.dark} />
                  <Text style={globalStyles.btnOutlineText}>Homestay</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => setModalType('BulkUpload')}>
                  <Ionicons name="cloud-upload-outline" size={14} color={Colors.dark} />
                  <Text style={globalStyles.btnOutlineText}>Bulk CSV</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={() => router.push('/admin/training' as any)}>
                  <Ionicons name="school-outline" size={14} color={Colors.white} />
                  <Text style={globalStyles.btnPrimaryText}>Training</Text>
                </Pressable>
              </View>
            </View>

            {/* KPI strip */}
            {stats && (
              <View style={styles.kpiStrip}>
                <KpiChip label="Villages"    val={String(stats.villages)}           icon="map-outline" />
                <KpiChip label="Homestays"   val={String(stats.homestays)}          icon="home-outline" />
                <KpiChip label="Assessed"    val={String(stats.assessed)}           icon="clipboard-outline" color={Colors.blue} />
                <KpiChip label="Avg Score"   val={`${Math.round(stats.avg_score)}%`} icon="analytics-outline" color={Colors.teal} />
                <KpiChip label="Market Ready" val={String(stats.market_ready)}      icon="checkmark-circle-outline" color={Colors.green} />
                <KpiChip label="Pending"     val={String(stats.homestays - stats.assessed)} icon="time-outline" color={Colors.orange} />
              </View>
            )}

            {/* Tabs */}
            <View style={globalStyles.tabNav}>
              {tabs.map(t => (
                <Pressable key={t} onPress={() => setActiveTab(t)}
                  style={[globalStyles.tabItem, activeTab === t && globalStyles.tabItemActive]}>
                  <Text style={[globalStyles.tabItemText, activeTab === t && globalStyles.tabItemTextActive]}>{t}</Text>
                </Pressable>
              ))}
            </View>

            {loadingTab && <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />}

            {/* ── OVERVIEW ── */}
            {!loadingTab && activeTab === 'Overview' && stats && (
              <View style={styles.overviewGrid}>
                <View style={styles.overviewCard}>
                  <Text style={styles.overviewCardTitle}>Coverage Funnel</Text>
                  <InfoRow label="Homestays identified"   val={String(stats.homestays)} />
                  <InfoRow label="Assessments completed"  val={String(stats.assessed)} />
                  <InfoRow label="Market ready"           val={String(stats.market_ready)} />
                  <InfoRow label="Pending assessment"     val={String(stats.homestays - stats.assessed)} />
                </View>
                <View style={styles.overviewCard}>
                  <Text style={styles.overviewCardTitle}>Cluster Info</Text>
                  <InfoRow label="District"     val={selectedCluster.region ?? '—'} />
                  <InfoRow label="Phase"        val={selectedCluster.phase ?? '—'} />
                  <InfoRow label="Coordinator"  val={selectedCluster.coordinator ?? '—'} />
                  <InfoRow label="Assessor"     val={selectedCluster.assessor_name ?? '—'} />
                  <InfoRow label="Mentor"       val={selectedCluster.mentor_name ?? '—'} />
                  <InfoRow label="Councilor"    val={selectedCluster.councilor_name ?? '—'} />
                  {selectedCluster.councilor_contact ? <InfoRow label="Councilor Contact" val={selectedCluster.councilor_contact} /> : null}
                  {(selectedCluster.resource_persons ?? []).length > 0 && (
                    <View style={{ marginTop: 10 }}>
                      <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '700', marginBottom: 6 }}>LOCAL RESOURCE PERSONS</Text>
                      {(selectedCluster.resource_persons ?? []).map((rp, i) => (
                        <InfoRow key={i} label={rp.name} val={rp.contact ?? '—'} />
                      ))}
                    </View>
                  )}
                </View>
              </View>
            )}

            {/* ── VILLAGES TABLE ── */}
            {!loadingTab && activeTab === 'Villages' && (
              <View>
                {villages.length === 0 ? (
                  <View style={globalStyles.emptyState}>
                    <Ionicons name="map-outline" size={40} color={Colors.grayLight} />
                    <Text style={globalStyles.emptyTitle}>No villages yet</Text>
                    <Text style={globalStyles.emptyDesc}>Tap + Village to add one.</Text>
                  </View>
                ) : (
                  <View style={styles.tableCard}>
                    <View style={styles.tableHeader}>
                      <Th label="VILLAGE NAME" flex={3} />
                      <Th label="NAMBARDAR" flex={2} />
                      <Th label="CONTACT" flex={2} />
                      <Th label="ROAD TYPE" flex={2} />
                      <Th label="FLAGS" flex={2} />
                      <Th label="HOMES" flex={1} align="right" />
                      <Th label="ASSESSED" flex={1} align="right" />
                    </View>
                    {villages.map((v, idx) => (
                      <TRow key={v.id} isLast={idx === villages.length - 1}>
                        <Td flex={3}>
                          <Text style={tStyles.nameText}>{v.name}</Text>
                          {(v.resource_persons ?? []).length > 0 && (
                            <Text style={tStyles.subText}>VRP: {v.resource_persons![0].name}</Text>
                          )}
                        </Td>
                        <Td flex={2}><Text style={tStyles.bodyText}>{v.sarpanch_name || '—'}</Text></Td>
                        <Td flex={2}><Text style={tStyles.bodyText}>{v.sarpanch_contact || '—'}</Text></Td>
                        <Td flex={2}><Text style={tStyles.bodyText}>{v.road_type || '—'}</Text></Td>
                        <Td flex={2}>
                          <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
                            {v.is_vvp   === 1 && <View style={styles.flagChip}><Text style={styles.flagChipText}>VVP</Text></View>}
                            {v.is_extreme_remote === 1 && <View style={[styles.flagChip, { backgroundColor: Colors.redLight }]}><Text style={[styles.flagChipText, { color: Colors.red }]}>Remote</Text></View>}
                            {v.electricity_type && <View style={[styles.flagChip, { backgroundColor: Colors.blueLight }]}><Text style={[styles.flagChipText, { color: Colors.blue }]}>{v.electricity_type}</Text></View>}
                          </View>
                        </Td>
                        <Td flex={1} align="right"><Text style={tStyles.numText}>{v.homes}</Text></Td>
                        <Td flex={1} align="right">
                          <Text style={[tStyles.numText, { color: scoreColor(v.homes > 0 ? Math.round((v.assessed / v.homes) * 100) : 0) }]}>
                            {v.homes > 0 ? Math.round((v.assessed / v.homes) * 100) : 0}%
                          </Text>
                        </Td>
                      </TRow>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* ── HOMESTAYS TABLE ── */}
            {!loadingTab && activeTab === 'Homestays' && (
              <View>
                <View style={styles.subFilterBar}>
                  <View style={[styles.searchWrap, { flex: 1, maxWidth: 320 }]}>
                    <Ionicons name="search-outline" size={14} color={Colors.gray} />
                    <TextInput style={styles.searchInput} placeholder="Search homestay or village..."
                      placeholderTextColor={Colors.grayLight} value={homestaySearch} onChangeText={setHomestaySearch} />
                  </View>
                  {(['', 'Pending', 'Approved', 'Under Review', 'Market Ready'] as string[]).map(s => (
                    <Pressable key={s || 'all'}
                      style={[styles.statusChip, homestayFilterStatus === s && styles.statusChipActive]}
                      onPress={() => setHomestayFilterStatus(s)}>
                      <Text style={[styles.statusChipText, homestayFilterStatus === s && styles.statusChipTextActive]}>
                        {s || 'All'}
                      </Text>
                    </Pressable>
                  ))}
                  <Text style={styles.subFilterCount}>{displayedHomestays.length} rows</Text>
                </View>

                {displayedHomestays.length === 0 ? (
                  <View style={globalStyles.emptyState}>
                    <Ionicons name="home-outline" size={40} color={Colors.grayLight} />
                    <Text style={globalStyles.emptyTitle}>No homestays found</Text>
                  </View>
                ) : (
                  <View style={styles.tableCard}>
                    <View style={styles.tableHeader}>
                      <Th label="HOMESTAY" flex={3} />
                      <Th label="VILLAGE" flex={2} />
                      <Th label="OWNER" flex={2} />
                      <Th label="ASSESSOR" flex={2} />
                      <Th label="ROOMS" flex={1} align="right" />
                      <Th label="SCORE" flex={1} align="right" />
                      <Th label="STATUS" flex={2} align="center" />
                      <Th label="" flex={1} align="right" />
                    </View>
                    {displayedHomestays.map((h, idx) => {
                      const sc = statusBg(h.status);
                      return (
                        <TRow key={h.id} onPress={() => router.push({ pathname: '/admin/profile' as any, params: { id: String(h.id) } })} isLast={idx === displayedHomestays.length - 1}>
                          <Td flex={3}>
                            <Text style={tStyles.nameText}>{h.name}</Text>
                            {h.registration_number ? <Text style={tStyles.subText}>{h.registration_number}</Text> : null}
                          </Td>
                          <Td flex={2}><Text style={tStyles.bodyText}>{h.village_name || '—'}</Text></Td>
                          <Td flex={2}><Text style={tStyles.bodyText}>{h.owner_name || '—'}</Text></Td>
                          <Td flex={2}><Text style={tStyles.bodyText}>{h.assessor_name || '—'}</Text></Td>
                          <Td flex={1} align="right"><Text style={tStyles.numText}>{h.room_count ?? '—'}</Text></Td>
                          <Td flex={1} align="right">
                            <Text style={[tStyles.numText, { color: scoreColor(h.latest_score) }]}>
                              {h.latest_score > 0 ? `${h.latest_score}%` : '—'}
                            </Text>
                          </Td>
                          <Td flex={2} align="center">
                            <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
                              <Text style={[styles.statusBadgeText, { color: sc.fg }]}>{h.status}</Text>
                            </View>
                          </Td>
                          <Td flex={1} align="right">
                            <View style={styles.openBtn}>
                              <Text style={styles.openBtnText}>View</Text>
                              <Ionicons name="arrow-forward" size={12} color={Colors.orange} />
                            </View>
                          </Td>
                        </TRow>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {/* ── ASSESSMENTS TABLE ── */}
            {!loadingTab && activeTab === 'Assessments' && (
              <View>
                {assessmentsList.length === 0 ? (
                  <View style={globalStyles.emptyState}>
                    <Ionicons name="clipboard-outline" size={40} color={Colors.grayLight} />
                    <Text style={globalStyles.emptyTitle}>No assessments yet</Text>
                    <Text style={globalStyles.emptyDesc}>Assessments for this cluster will appear here.</Text>
                  </View>
                ) : (
                  <View style={styles.tableCard}>
                    <View style={styles.tableHeader}>
                      <Th label="REF #" flex={2} />
                      <Th label="HOMESTAY" flex={3} />
                      <Th label="ASSESSOR" flex={2} />
                      <Th label="FORM" flex={2} />
                      <Th label="SCORE" flex={1} align="right" />
                      <Th label="STATUS" flex={2} align="center" />
                      <Th label="" flex={1} align="right" />
                    </View>
                    {assessmentsList.map((item: any, idx: number) => {
                      const sc = statusBg(item.status);
                      return (
                        <TRow key={item.id || idx} onPress={() => router.push({ pathname: '/admin/assessment-detail' as any, params: { id: String(item.id) } })} isLast={idx === assessmentsList.length - 1}>
                          <Td flex={2}><Text style={tStyles.monoText}>{item.assessment_number}</Text></Td>
                          <Td flex={3}><Text style={tStyles.nameText}>{item.homestay_name || '—'}</Text></Td>
                          <Td flex={2}><Text style={tStyles.bodyText}>{item.assessor_name || '—'}</Text></Td>
                          <Td flex={2}><Text style={tStyles.bodyText} numberOfLines={1}>{item.form_title || '—'}</Text></Td>
                          <Td flex={1} align="right">
                            <Text style={[tStyles.numText, { color: scoreColor(Number(item.overall_score)) }]}>
                              {Number(item.overall_score) > 0 ? `${item.overall_score}%` : '—'}
                            </Text>
                          </Td>
                          <Td flex={2} align="center">
                            <View style={[styles.statusBadge, { backgroundColor: sc.bg }]}>
                              <Text style={[styles.statusBadgeText, { color: sc.fg }]}>{item.status}</Text>
                            </View>
                          </Td>
                          <Td flex={1} align="right">
                            <View style={styles.openBtn}>
                              <Text style={styles.openBtnText}>Review</Text>
                              <Ionicons name="arrow-forward" size={12} color={Colors.orange} />
                            </View>
                          </Td>
                        </TRow>
                      );
                    })}
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ── MODAL ─────────────────────────────────────────────── */}
      <Modal visible={!!modalType} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={styles.modalOverlay} onPress={() => setModalType(null)}>
          <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {modalType === 'Cluster'    ? 'Add New Cluster' :
                 modalType === 'BulkUpload' ? 'Import Records'  :
                 `Add ${modalType}`}
              </Text>
              <Pressable onPress={() => setModalType(null)} hitSlop={10}>
                <Ionicons name="close" size={22} color={Colors.dark} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {renderModalContent()}
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setModalType(null)} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : (
                  <Text style={globalStyles.btnPrimaryText}>
                    {modalType === 'BulkUpload' ? 'Upload & Process' : 'Save'}
                  </Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </AppShell>

      {/* ── FLOATING DROPDOWN OVERLAY ── */}
      {filterDropdown && dropdownAnchor && (
        <>
          <Pressable style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000 }} onPress={closeDropdown} />
          <View style={[styles.floatingDropdown, { top: dropdownAnchor.y, left: dropdownAnchor.x }]}>
            {filterDropdown === 'region' && (
              <>
                <Pressable style={styles.dropdownItem} onPress={() => { setFilterRegion(''); closeDropdown(); }}>
                  <Text style={[styles.dropdownItemText, !filterRegion && styles.dropdownItemActive]}>All Districts</Text>
                </Pressable>
                {filterOptions.districts.map(d => (
                  <Pressable key={d.name} style={styles.dropdownItem} onPress={() => { setFilterRegion(d.name); closeDropdown(); }}>
                    <Text style={[styles.dropdownItemText, filterRegion === d.name && styles.dropdownItemActive]}>{d.name}</Text>
                  </Pressable>
                ))}
              </>
            )}
            {filterDropdown === 'block' && (
              <>
                <Pressable style={styles.dropdownItem} onPress={() => { setFilterBlock(''); closeDropdown(); }}>
                  <Text style={[styles.dropdownItemText, !filterBlock && styles.dropdownItemActive]}>All Clusters</Text>
                </Pressable>
                {filterOptions.clusters.map(b => (
                  <Pressable key={b} style={styles.dropdownItem} onPress={() => { setFilterBlock(b); closeDropdown(); }}>
                    <Text style={[styles.dropdownItemText, filterBlock === b && styles.dropdownItemActive]}>{b}</Text>
                  </Pressable>
                ))}
              </>
            )}
          </View>
        </>
      )}
    </View>
  );
}

// ── HELPER COMPONENTS ──────────────────────────────────────────────

const KpiChip = ({ label, val, icon, color = Colors.dark }: any) => (
  <View style={styles.kpiChip}>
    <Ionicons name={icon} size={14} color={color} style={{ marginBottom: 4 }} />
    <Text style={[styles.kpiChipVal, { color }]}>{val}</Text>
    <Text style={styles.kpiChipLabel}>{label}</Text>
  </View>
);

const InfoRow = ({ label, val }: { label: string; val: string }) => (
  <View style={styles.infoRow}>
    <Text style={styles.infoLabel}>{label}</Text>
    <Text style={styles.infoVal}>{val}</Text>
  </View>
);

const SectionHeader = ({ num, title }: { num: string; title: string }) => (
  <View style={styles.sectionHeaderRow}>
    <View style={styles.sectionNum}><Text style={styles.sectionNumText}>{num}</Text></View>
    <Text style={styles.sectionTitle}>{title}</Text>
  </View>
);

const FormRow = ({ children }: { children: React.ReactNode }) => (
  <View style={{ flexDirection: 'row', gap: 14 }}>{children}</View>
);

const FormField = ({ label, placeholder, value, onChangeText, isTextArea, keyboardType }: any) => (
  <View style={[styles.formField, { flex: 1 }]}>
    <Text style={styles.inputLabel}>{label}</Text>
    <TextInput
      style={[styles.input, isTextArea && styles.textArea]}
      placeholder={placeholder}
      placeholderTextColor={Colors.grayLight}
      value={value}
      onChangeText={onChangeText}
      multiline={isTextArea}
      numberOfLines={isTextArea ? 4 : 1}
      keyboardType={keyboardType ?? 'default'}
    />
  </View>
);

// ── TABLE STYLES ────────────────────────────────────────────────────
const tStyles = StyleSheet.create({
  th:       { paddingVertical: 10, paddingHorizontal: 12 },
  thText:   { fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.6 },
  td:       { paddingVertical: 14, paddingHorizontal: 12, justifyContent: 'center' },
  row:      { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.bg },
  nameText: { fontSize: 13, fontWeight: '700', color: Colors.dark },
  bodyText: { fontSize: 13, color: Colors.dark },
  subText:  { fontSize: 11, color: Colors.gray, marginTop: 2 },
  numText:  { fontSize: 13, fontWeight: '700', color: Colors.dark },
  monoText: { fontSize: 12, fontFamily: 'monospace', color: Colors.dark },
});

// ── PAGE STYLES ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
  pageHeader:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  pageTitle:     { fontSize: 22, fontWeight: '800', color: Colors.dark },
  pageSubtitle:  { fontSize: 12, color: Colors.gray, marginTop: 2 },

  filterBar:   { flexDirection: 'row', gap: 10, marginBottom: 12, alignItems: 'center', flexWrap: 'wrap' },
  searchWrap:  { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, flex: 1, maxWidth: 360 },
  searchInput: { flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterBtn:   { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  filterBtnActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  filterBtnText:   { fontSize: 13, color: Colors.gray, fontWeight: '500' },

  floatingDropdown:  { position: 'absolute', zIndex: 9999, backgroundColor: Colors.white, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, minWidth: 220, maxHeight: 320, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 16, elevation: 10, overflow: 'hidden' },
  dropdownItem:      { paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  dropdownItemText:  { fontSize: 13, color: Colors.dark },
  dropdownItemActive:{ color: Colors.orange, fontWeight: '700' },
  clearBtn:          { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 8 },
  clearBtnText:      { fontSize: 13, color: Colors.red, fontWeight: '600' },

  pillRow:  { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  pill:     { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.orangeLight, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.orange + '40' },
  pillText: { fontSize: 12, color: Colors.orange, fontWeight: '600' },

  tableCard:   { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 16 },
  tableHeader: { flexDirection: 'row', backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },

  phasePill:     { backgroundColor: Colors.blueLight, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3 },
  phasePillText: { fontSize: 11, fontWeight: '600', color: Colors.blue },
  openBtn:       { flexDirection: 'row', alignItems: 'center', gap: 4 },
  openBtnText:   { fontSize: 12, fontWeight: '700', color: Colors.orange },
  statusBadge:   { borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },

  flagChip:     { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: Colors.greenLight },
  flagChipText: { fontSize: 9, fontWeight: '700', color: Colors.green, textTransform: 'uppercase' },

  breadcrumb:        { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 20 },
  backBtn:           { flexDirection: 'row', alignItems: 'center', gap: 6 },
  backBtnText:       { fontSize: 13, color: Colors.gray, fontWeight: '600' },
  breadcrumbCurrent: { fontSize: 13, fontWeight: '700', color: Colors.dark },
  breadcrumbSub:     { fontSize: 13, color: Colors.gray },

  detailActionBar:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 },
  detailTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailTitle:      { fontSize: 22, fontWeight: '800', color: Colors.dark },
  detailActions:    { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },

  kpiStrip:     { flexDirection: 'row', gap: 10, marginBottom: 20, backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 16 },
  kpiChip:      { flex: 1, alignItems: 'center', paddingVertical: 4 },
  kpiChipVal:   { fontSize: 20, fontWeight: '800', color: Colors.dark },
  kpiChipLabel: { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2 },

  overviewGrid:      { flexDirection: 'row', gap: 16, alignItems: 'flex-start', marginBottom: 16 },
  overviewCard:      { flex: 1, backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 20 },
  overviewCardTitle: { fontSize: 13, fontWeight: '800', color: Colors.dark, marginBottom: 16 },
  infoRow:           { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  infoLabel:         { fontSize: 13, color: Colors.gray },
  infoVal:           { fontSize: 13, fontWeight: '700', color: Colors.dark },

  subFilterBar:        { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' },
  statusChip:          { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  statusChipActive:    { backgroundColor: Colors.orange, borderColor: Colors.orange },
  statusChipText:      { fontSize: 12, fontWeight: '600', color: Colors.gray },
  statusChipTextActive:{ color: Colors.white },
  subFilterCount:      { fontSize: 12, color: Colors.gray, marginLeft: 4 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 32 },
  modalSheet:   { backgroundColor: Colors.white, borderRadius: 16, overflow: 'hidden', width: '100%', maxWidth: 680, maxHeight: '90%' },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:   { fontSize: 17, fontWeight: '800', color: Colors.dark },
  modalScroll:  { padding: 20 },
  modalFooter:  { flexDirection: 'row', gap: 10, padding: 20, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },

  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14, marginTop: 8 },
  sectionNum:       { width: 24, height: 24, borderRadius: 6, backgroundColor: Colors.orange + '20', alignItems: 'center', justifyContent: 'center' },
  sectionNumText:   { fontSize: 12, fontWeight: '800', color: Colors.orange },
  sectionTitle:     { fontSize: 13, fontWeight: '700', color: Colors.dark },
  formSectionBody:  { gap: 14, marginBottom: 24 },
  formField:        { flexDirection: 'column', gap: 6 },
  inputLabel:       { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
  input:            { backgroundColor: Colors.bg, borderRadius: 8, padding: 12, fontSize: 13, borderWidth: 1, borderColor: Colors.border, color: Colors.dark },
  textArea:         { height: 90, textAlignVertical: 'top' },

  // Inline dropdown (inside modal form)
  inlineDropdown:     { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, marginTop: 4, overflow: 'hidden', zIndex: 100 },
  inlineDropdownItem: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.bg },

  // GPS fetch button
  gpsFetchBtn:     { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.dark, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, alignSelf: 'flex-start', marginTop: 8 },
  gpsFetchBtnText: { fontSize: 12, fontWeight: '700', color: Colors.white },

  // Radio button
  radio:       { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: Colors.grayLight, backgroundColor: Colors.white },
  radioActive: { borderColor: Colors.orange, backgroundColor: Colors.orange },

  // Select chips (inline)
  selectChip:       { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  selectChipActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  selectChipText:   { fontSize: 12, fontWeight: '600', color: Colors.gray },

  // Add more button
  addMoreBtn:  { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  addMoreText: { fontSize: 13, fontWeight: '600', color: Colors.orange },

  colChip:     { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.tealLight, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  colChipText: { fontSize: 12, color: Colors.teal, fontFamily: 'monospace' },
  uploadArea:  { borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.grayLight, borderRadius: 12, padding: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bg },
  infoBanner:  { flexDirection: 'row', backgroundColor: '#EFF6FF', borderColor: '#DBEAFE', borderWidth: 1, padding: 14, borderRadius: 10, marginBottom: 20, alignItems: 'flex-start' },
  infoBannerText: { fontSize: 12, color: '#1D4ED8', lineHeight: 18, flex: 1 },
});