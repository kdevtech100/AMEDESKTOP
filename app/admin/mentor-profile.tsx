import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
  View
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  fetchAssessorProfile,
  fetchClusters,
  reassignAssessorCluster,
  suspendAssessor,
  updateAssessor,
} from '../../src/api/service';
import { uploadFormWithFile } from '../../src/api/uploadWithProgress';
import { globalStyles } from '../../styles/globalStyles';

type Tab = 'overview' | 'homestays' | 'support';

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const scoreColor = (s: number) => s >= 75 ? Colors.green : s >= 50 ? Colors.yellow : s > 0 ? Colors.orange : Colors.grayLight;

export default function AdminMentorProfile() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const assessorId = Number(id);

  const [assessor, setAssessor]         = useState<any>(null);
  const [loading, setLoading]           = useState(true);
  const [refreshing, setRefreshing]     = useState(false);
  const [activeTab, setActiveTab]       = useState<Tab>('overview');
  const [clusters, setClusters]         = useState<any[]>([]);

  // Modals
  const [editModalVisible, setEditModal]       = useState(false);
  const [clusterModalVisible, setClusterModal] = useState(false);
  const [confirmModal, setConfirmModal]        = useState(false);  // suspend/reactivate confirm
  const [supportDetailModal, setSupportDetailModal] = useState(false);
  const [selectedHomestaySupport, setSelectedHomestaySupport] = useState<any>(null);

  const [saving, setSaving]     = useState(false);
  const [suspending, setSuspending] = useState(false);

  // Homestay tab filters
  const [hsSearch, setHsSearch]     = useState('');
  const [hsStatus, setHsStatus]     = useState('');

  // Edit form
  const [editForm, setEditForm] = useState({
    name: '', email: '', phone: '', specialization: '', experience: '', bio: '',
  });
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);

  useEffect(() => {
    loadProfile();
    fetchClusters().then(res => setClusters(res.data)).catch(() => {});
  }, []);

  const loadProfile = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetchAssessorProfile(assessorId);
      setAssessor(res.data);
      setEditForm({
        name: res.data.name ?? '', email: res.data.email ?? '',
        phone: res.data.phone ?? '', specialization: res.data.specialization ?? '',
        experience: res.data.experience ?? '', bio: res.data.bio ?? '',
      });
    } catch {
      Alert.alert('Error', 'Failed to load assessor profile.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  };

  const handleChangePhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Permission required', 'Please allow photo library access.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (!result.canceled && result.assets[0]) setNewPhotoUri(result.assets[0].uri);
  };

  const handleSaveChanges = async () => {
    if (!editForm.name.trim()) { Alert.alert('Required', 'Name is required.'); return; }
    setSaving(true);
    try {
      if (newPhotoUri) {
        await uploadFormWithFile(`/api/admin/assessors/${assessorId}`,
          { name: editForm.name.trim(), email: editForm.email.trim(), phone: editForm.phone.trim(), specialization: editForm.specialization.trim(), experience: editForm.experience.trim(), bio: editForm.bio.trim(), _method: 'PUT' },
          { fieldName: 'photo', uri: newPhotoUri }
        );
      } else {
        await updateAssessor(assessorId, { name: editForm.name.trim(), email: editForm.email.trim(), phone: editForm.phone.trim() || undefined, specialization: editForm.specialization.trim() || undefined, experience: editForm.experience.trim() || undefined, bio: editForm.bio.trim() || undefined });
      }
      setEditModal(false); setNewPhotoUri(null);
      await loadProfile();
      Alert.alert('✅ Updated', 'Profile updated.');
    } catch (e: any) { Alert.alert('Error', e.message || 'Failed to update.'); }
    finally { setSaving(false); }
  };

  const handleReassignCluster = async (clusterId: number, clusterName: string) => {
    try {
      await reassignAssessorCluster(assessorId, clusterId);
      setClusterModal(false);
      await loadProfile();
      Alert.alert('✅ Reassigned', `Moved to ${clusterName}.`);
    } catch (e: any) { Alert.alert('Error', e.message || 'Failed.'); }
  };

  // Suspend/reactivate — uses a proper Modal instead of Alert.alert (which fails on web)
  const handleSuspendConfirm = async () => {
    setConfirmModal(false);
    setSuspending(true);
    try {
      const res = await suspendAssessor(assessorId);
      await loadProfile();
      Alert.alert('Done', res.message ?? 'Status updated.');
    } catch (e: any) { Alert.alert('Error', e.message || 'Action failed.'); }
    finally { setSuspending(false); }
  };

  if (loading) {
    return <AppShell currentRole="admin"><ActivityIndicator color={Colors.orange} style={{ marginTop: 100 }} /></AppShell>;
  }
  if (!assessor) {
    return (
      <AppShell currentRole="admin">
        <View style={globalStyles.emptyState}>
          <Ionicons name="warning-outline" size={48} color={Colors.red} />
          <Text style={globalStyles.emptyTitle}>Assessor not found</Text>
          <Pressable onPress={() => router.back()}><Text style={{ color: Colors.orange, fontWeight: '700' }}>Go Back</Text></Pressable>
        </View>
      </AppShell>
    );
  }

  const isSuspended = assessor.status === 'suspended';
  const statusColor = isSuspended ? Colors.red : assessor.status === 'active' ? Colors.green : Colors.grayLight;
  const support     = assessor.support_summary ?? {};
  const homestaySupport = assessor.homestay_support ?? [];

  // Filtered homestays for Homestays tab
  const filteredHomestays = (assessor.homestays ?? []).filter((h: any) => {
    const q = hsSearch.toLowerCase();
    return (!q || h.name.toLowerCase().includes(q)) && (!hsStatus || h.status === hsStatus);
  });

  const getInitials = (name: string) => name.split(' ').map((n: string) => n[0]).join('').substring(0, 2).toUpperCase();

  return (
    <AppShell currentRole="admin">
      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadProfile(true)} />}>

        {/* ── IDENTITY HEADER ── */}
        <View style={S.identitySection}>
          <Pressable style={S.avatarWrapper} onPress={handleChangePhoto}>
            {assessor.photo_url
              ? <Image source={{ uri: assessor.photo_url }} style={S.avatarLarge} />
              : <View style={[S.avatarLarge, { backgroundColor: Colors.orangeLight }]}>
                  <Text style={S.avatarTxt}>{getInitials(assessor.name)}</Text>
                </View>
            }
            <View style={S.changePhotoBadge}><Ionicons name="camera" size={13} color={Colors.white} /></View>
          </Pressable>

          <View style={{ flex: 1, marginLeft: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={S.mentorName}>{assessor.name}</Text>
              <View style={[S.statusPill, { backgroundColor: statusColor + '20', borderColor: statusColor }]}>
                <Text style={[S.statusPillText, { color: statusColor }]}>
                  {assessor.status.charAt(0).toUpperCase() + assessor.status.slice(1)}
                </Text>
              </View>
              {assessor.is_mentor === 1 && (
                <View style={[S.statusPill, { backgroundColor: Colors.blueLight, borderColor: Colors.blue }]}>
                  <Text style={[S.statusPillText, { color: Colors.blue }]}>MENTOR</Text>
                </View>
              )}
            </View>
            <Text style={S.mentorRole}>
              {assessor.specialization ?? 'No specialization'} · Joined {new Date(assessor.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
            </Text>
            <View style={S.contactRow}>
              {assessor.phone && (
                <View style={S.contactChip}><Ionicons name="call-outline" size={13} color={Colors.gray} /><Text style={S.contactChipText}>{assessor.phone}</Text></View>
              )}
              <View style={S.contactChip}><Ionicons name="mail-outline" size={13} color={Colors.gray} /><Text style={S.contactChipText}>{assessor.email}</Text></View>
            </View>
            <Pressable style={S.editBtn} onPress={() => setEditModal(true)}>
              <Ionicons name="pencil" size={13} color={Colors.orange} />
              <Text style={S.editBtnText}>Edit Profile</Text>
            </Pressable>
          </View>
        </View>

        {/* ── KPI STRIP ── */}
        <View style={S.kpiRow}>
          {[
            { label: 'Homestays',   value: String(assessor.total_homestays),                     color: Colors.blue },
            { label: 'Assessments', value: String(assessor.total_assessments),                   color: Colors.teal },
            { label: 'Avg Score',   value: assessor.avg_score > 0 ? `${assessor.avg_score}%` : 'N/A', color: Colors.green },
            { label: 'Open Tasks',  value: String(assessor.open_tasks),                          color: Colors.orange },
          ].map((k, i) => (
            <View key={i} style={S.kpiCard}>
              <Text style={[S.kpiValue, { color: k.color }]}>{k.value}</Text>
              <Text style={S.kpiLabel}>{k.label}</Text>
            </View>
          ))}
        </View>

        {/* ── TABS ── */}
        <View style={S.tabNav}>
          {([['overview', 'Overview'], ['homestays', 'Homestays'], ['support', '6-Month Support']] as [Tab, string][]).map(([tab, label]) => (
            <Pressable key={tab} style={[S.tabBtn, activeTab === tab && S.tabBtnActive]} onPress={() => setActiveTab(tab)}>
              <Text style={[S.tabBtnText, activeTab === tab && S.tabBtnTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {/* ══ OVERVIEW TAB ══ */}
        {activeTab === 'overview' && (
          <View style={{ gap: 16 }}>
            {/* Cluster */}
            <View style={S.card}>
              <View style={S.cardHeaderRow}>
                <Text style={S.cardTitle}>Cluster Assignment</Text>
                <Pressable onPress={() => setClusterModal(true)}><Text style={S.actionText}>Change</Text></Pressable>
              </View>
              <Pressable style={S.clusterCard} onPress={() => setClusterModal(true)}>
                <Ionicons name="map-outline" size={24} color={Colors.orange} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={S.clusterTitle}>{assessor.cluster_name ?? 'No cluster assigned'}</Text>
                  <Text style={S.clusterDesc}>{assessor.specialization ?? '—'}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.gray} />
              </Pressable>
            </View>

            {/* Bio */}
            {assessor.bio && (
              <View style={S.card}>
                <Text style={S.cardTitle}>Bio</Text>
                <Text style={{ fontSize: 14, color: Colors.dark, lineHeight: 22, marginTop: 10 }}>{assessor.bio}</Text>
              </View>
            )}

            {/* Admin Controls */}
            <View style={S.card}>
              <Text style={S.cardTitle}>Account Controls</Text>
              <View style={{ gap: 10, marginTop: 12 }}>
                <Pressable
                  style={[S.adminBtn, isSuspended ? { borderColor: Colors.green, backgroundColor: Colors.greenLight } : { borderColor: Colors.red, backgroundColor: Colors.redLight }, suspending && { opacity: 0.6 }]}
                  onPress={() => setConfirmModal(true)}
                  disabled={suspending}
                >
                  {suspending
                    ? <ActivityIndicator color={isSuspended ? Colors.green : Colors.red} size="small" />
                    : <Text style={[S.adminBtnText, { color: isSuspended ? Colors.green : Colors.red }]}>
                        {isSuspended ? '✓ Re-enable Account Access' : '⊘ Suspend Account Access'}
                      </Text>
                  }
                </Pressable>
              </View>
            </View>
          </View>
        )}

        {/* ══ HOMESTAYS TAB ══ */}
        {activeTab === 'homestays' && (
          <View style={{ gap: 14 }}>
            {/* Search + status filter */}
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <View style={S.searchBox}>
                <Ionicons name="search-outline" size={14} color={Colors.gray} />
                <TextInput style={S.searchInput} placeholder="Search homestay..."
                  placeholderTextColor={Colors.grayLight} value={hsSearch} onChangeText={setHsSearch} />
                {hsSearch ? <Pressable onPress={() => setHsSearch('')}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable> : null}
              </View>
              {['', 'Pending', 'Market Ready', 'Recommended For HHSF', 'Training Assigned'].map(s => (
                <Pressable key={s || 'all'} style={[S.filterChip, hsStatus === s && S.filterChipActive]} onPress={() => setHsStatus(s)}>
                  <Text style={[S.filterChipText, hsStatus === s && { color: Colors.white }]}>{s || 'All'}</Text>
                </Pressable>
              ))}
              <Text style={{ fontSize: 12, color: Colors.gray }}>{filteredHomestays.length} rows</Text>
            </View>

            {filteredHomestays.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="home-outline" size={40} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>No homestays found</Text>
              </View>
            ) : (
              <View style={S.tableCard}>
                <View style={S.tableHeader}>
                  {['HOMESTAY', 'VILLAGE', 'SCORE', 'STATUS', 'LAST VISIT', 'TASKS', ''].map((h, i) => (
                    <View key={i} style={[S.th, { flex: [3, 2, 1, 2, 2, 1, 1][i] }]}>
                      <Text style={[S.thText, { textAlign: i >= 5 ? 'right' : 'left' }]}>{h}</Text>
                    </View>
                  ))}
                </View>
                {filteredHomestays.map((hs: any, idx: number) => (
                  <Pressable key={hs.id}
                    style={[S.tableRow, idx === filteredHomestays.length - 1 && { borderBottomWidth: 0 }]}
                    onPress={() => router.push({ pathname: '/admin/profile' as any, params: { id: String(hs.id) } })}>
                    <View style={[S.td, { flex: 3 }]}>
                      <Text style={S.nameText} numberOfLines={1}>{hs.name}</Text>
                    </View>
                    <View style={[S.td, { flex: 2 }]}>
                      <Text style={S.bodyText}>{hs.village_name ?? '—'}</Text>
                    </View>
                    <View style={[S.td, { flex: 1 }]}>
                      <Text style={[S.numText, { color: scoreColor(hs.latest_score) }]}>
                        {hs.latest_score > 0 ? `${hs.latest_score}%` : '—'}
                      </Text>
                    </View>
                    <View style={[S.td, { flex: 2 }]}>
                      <View style={{ backgroundColor: Colors.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: Colors.gray }}>{hs.status}</Text>
                      </View>
                    </View>
                    <View style={[S.td, { flex: 2 }]}>
                      <Text style={S.bodyText}>{fmtDate(hs.last_visit)}</Text>
                    </View>
                    <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                      <Text style={[S.numText, { color: hs.pending_tasks > 0 ? Colors.orange : Colors.gray }]}>{hs.pending_tasks}</Text>
                    </View>
                    <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.orange }}>View</Text>
                        <Ionicons name="arrow-forward" size={11} color={Colors.orange} />
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}

        {/* ══ 6-MONTH SUPPORT TAB ══ */}
        {activeTab === 'support' && (
          <View style={{ gap: 16 }}>
            {/* Support KPI strip */}
            <View style={S.supportKpiStrip}>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.blue }]}>{support.homestays_supported ?? 0}</Text>
                <Text style={S.kpiLab}>Homestays Supported</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.dark }]}>{support.total_interactions ?? 0}</Text>
                <Text style={S.kpiLab}>Total Interactions</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.teal }]}>{support.avg_per_week ?? 0}</Text>
                <Text style={S.kpiLab}>Avg / Week</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.green }]}>{support.resolved ?? 0}</Text>
                <Text style={S.kpiLab}>Resolved</Text>
              </View>
              <View style={[S.kpiItem, { borderRightWidth: 0 }]}>
                <Text style={[S.kpiVal, { color: Colors.blue }]}>{support.visits_calls ?? 0}</Text>
                <Text style={S.kpiLab}>Visits / Calls</Text>
              </View>
            </View>

            {/* Per-homestay support table */}
            {homestaySupport.length === 0 ? (
              <View style={globalStyles.emptyState}>
                <Ionicons name="ribbon-outline" size={40} color={Colors.grayLight} />
                <Text style={globalStyles.emptyTitle}>No support activity yet</Text>
                <Text style={globalStyles.emptyDesc}>Support actions will appear here as they are logged.</Text>
              </View>
            ) : (
              <View style={S.tableCard}>
                <View style={S.cardHeader}>
                  <Text style={S.cardTitle}>Homestay Support Activity</Text>
                </View>
                <View style={S.tableHeader}>
                  {['HOMESTAY', 'VILLAGE', 'INTERACTIONS', 'VISITS/CALLS', 'RESOLVED', 'PENDING', 'LAST ACTIVITY', ''].map((h, i) => (
                    <View key={i} style={[S.th, { flex: [3, 2, 1, 1, 1, 1, 2, 1][i] }]}>
                      <Text style={[S.thText, { textAlign: i >= 2 ? 'right' : 'left' }]}>{h}</Text>
                    </View>
                  ))}
                </View>
                {homestaySupport.map((hs: any, idx: number) => (
                  <Pressable key={hs.id}
                    style={[S.tableRow, idx === homestaySupport.length - 1 && { borderBottomWidth: 0 }]}
                    onPress={() => { setSelectedHomestaySupport(hs); setSupportDetailModal(true); }}>
                    <View style={[S.td, { flex: 3 }]}>
                      <Text style={S.nameText} numberOfLines={1}>{hs.name}</Text>
                    </View>
                    <View style={[S.td, { flex: 2 }]}>
                      <Text style={S.bodyText}>{hs.village_name ?? '—'}</Text>
                    </View>
                    <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                      <Text style={S.numText}>{hs.total_actions}</Text>
                    </View>
                    <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                      <Text style={[S.numText, { color: Colors.blue }]}>{hs.visits_calls}</Text>
                    </View>
                    <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                      <Text style={[S.numText, { color: Colors.green }]}>{hs.resolved}</Text>
                    </View>
                    <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                      <Text style={[S.numText, { color: hs.pending > 0 ? Colors.orange : Colors.gray }]}>{hs.pending}</Text>
                    </View>
                    <View style={[S.td, { flex: 2 }]}>
                      <Text style={S.bodyText}>{fmtDate(hs.last_interaction)}</Text>
                    </View>
                    <View style={[S.td, { flex: 1, alignItems: 'flex-end' }]}>
                      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.orange }}>View</Text>
                        <Ionicons name="arrow-forward" size={11} color={Colors.orange} />
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ══ CONFIRM SUSPEND/REACTIVATE MODAL ══ */}
      <Modal visible={confirmModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated
        onRequestClose={() => setConfirmModal(false)}>
        <Pressable style={S.modalOverlay} onPress={() => setConfirmModal(false)}>
          <View style={[S.modalContent, { maxWidth: 420, padding: 24 }]} onStartShouldSetResponder={() => true}>
            <View style={{ alignItems: 'center', marginBottom: 20 }}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: isSuspended ? Colors.greenLight : Colors.redLight, justifyContent: 'center', alignItems: 'center', marginBottom: 12 }}>
                <Ionicons name={isSuspended ? 'checkmark-circle-outline' : 'ban-outline'} size={28} color={isSuspended ? Colors.green : Colors.red} />
              </View>
              <Text style={{ fontSize: 18, fontWeight: '800', color: Colors.dark, marginBottom: 8 }}>
                {isSuspended ? 'Re-enable Account?' : 'Suspend Account?'}
              </Text>
              <Text style={{ fontSize: 14, color: Colors.gray, textAlign: 'center', lineHeight: 20 }}>
                {isSuspended
                  ? `${assessor.name} will regain full app access and can log in immediately.`
                  : `${assessor.name}'s login will be revoked and all active sessions terminated. They will not be able to access the app.`
                }
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setConfirmModal(false)}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, { flex: 1, backgroundColor: isSuspended ? Colors.green : Colors.red, borderRadius: 8, justifyContent: 'center' }]}
                onPress={handleSuspendConfirm}>
                <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 14 }}>
                  {isSuspended ? 'Yes, Re-enable' : 'Yes, Suspend'}
                </Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* ══ SUPPORT DETAIL MODAL ══ */}
      <Modal visible={supportDetailModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated
        onRequestClose={() => setSupportDetailModal(false)}>
        <Pressable style={S.modalOverlay} onPress={() => setSupportDetailModal(false)}>
          <View style={S.modalContent} onStartShouldSetResponder={() => true}>
            <View style={S.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={S.modalTitle}>{selectedHomestaySupport?.name}</Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>{selectedHomestaySupport?.village_name ?? '—'} · Support Summary</Text>
              </View>
              <Pressable onPress={() => setSupportDetailModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>
            <ScrollView style={{ padding: 20 }}>
              {/* Stats grid */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
                {[
                  { label: 'Total Interactions', value: selectedHomestaySupport?.total_actions ?? 0, color: Colors.dark },
                  { label: 'Visits / Calls',     value: selectedHomestaySupport?.visits_calls ?? 0, color: Colors.blue },
                  { label: 'Resolved',           value: selectedHomestaySupport?.resolved ?? 0,     color: Colors.green },
                  { label: 'Pending',            value: selectedHomestaySupport?.pending ?? 0,      color: Colors.orange },
                ].map((s, i) => (
                  <View key={i} style={{ flex: 1, minWidth: 100, backgroundColor: Colors.bg, borderRadius: 10, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: Colors.border }}>
                    <Text style={{ fontSize: 22, fontWeight: '800', color: s.color }}>{s.value}</Text>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2, textAlign: 'center' }}>{s.label}</Text>
                  </View>
                ))}
              </View>
              <View style={S.infoRow}><Text style={S.infoLabel}>Homestay Score</Text><Text style={[S.infoVal, { color: scoreColor(selectedHomestaySupport?.latest_score ?? 0) }]}>{selectedHomestaySupport?.latest_score > 0 ? `${selectedHomestaySupport.latest_score}%` : 'Not Assessed'}</Text></View>
              <View style={S.infoRow}><Text style={S.infoLabel}>Status</Text><Text style={S.infoVal}>{selectedHomestaySupport?.hs_status ?? '—'}</Text></View>
              <View style={S.infoRow}><Text style={S.infoLabel}>First Interaction</Text><Text style={S.infoVal}>{fmtDate(selectedHomestaySupport?.first_interaction)}</Text></View>
              <View style={S.infoRow}><Text style={S.infoLabel}>Last Interaction</Text><Text style={S.infoVal}>{fmtDate(selectedHomestaySupport?.last_interaction)}</Text></View>
              <View style={{ marginTop: 16 }}>
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]}
                  onPress={() => { setSupportDetailModal(false); setTimeout(() => router.push({ pathname: '/admin/profile' as any, params: { id: String(selectedHomestaySupport?.id) } }), 200); }}>
                  <Ionicons name="open-outline" size={16} color={Colors.white} />
                  <Text style={globalStyles.btnPrimaryText}>View Full Homestay Profile</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

      {/* ══ EDIT PROFILE MODAL ══ */}
      <Modal visible={editModalVisible} animationType="fade" transparent statusBarTranslucent hardwareAccelerated
        onRequestClose={() => { setEditModal(false); setNewPhotoUri(null); }}>
        <View style={S.modalOverlay}>
          <View style={S.modalContent}>
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>Edit Assessor Details</Text>
              <Pressable onPress={() => { setEditModal(false); setNewPhotoUri(null); }} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.dark} />
              </Pressable>
            </View>
            <ScrollView style={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              {newPhotoUri && (
                <View style={{ alignItems: 'center', marginBottom: 20 }}>
                  <Image source={{ uri: newPhotoUri }} style={{ width: 80, height: 80, borderRadius: 40 }} />
                  <Pressable onPress={() => setNewPhotoUri(null)} style={{ marginTop: 6 }}>
                    <Text style={{ fontSize: 12, color: Colors.red, fontWeight: '600' }}>Remove photo</Text>
                  </Pressable>
                </View>
              )}
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { marginBottom: 20 }]} onPress={handleChangePhoto}>
                <Ionicons name="camera-outline" size={16} color={Colors.dark} />
                <Text style={globalStyles.btnOutlineText}>{newPhotoUri ? 'Change Selected Photo' : 'Change Profile Photo'}</Text>
              </Pressable>
              {[
                { label: 'Full Name', key: 'name', keyboard: 'default' as any },
                { label: 'Email Address', key: 'email', keyboard: 'email-address' as any },
                { label: 'Phone Number', key: 'phone', keyboard: 'phone-pad' as any },
                { label: 'Specialization', key: 'specialization', keyboard: 'default' as any },
                { label: 'Experience', key: 'experience', keyboard: 'default' as any },
              ].map(field => (
                <View key={field.key} style={S.inputGroup}>
                  <Text style={S.inputLabel}>{field.label}</Text>
                  <TextInput style={S.input}
                    value={editForm[field.key as keyof typeof editForm]}
                    onChangeText={v => setEditForm({ ...editForm, [field.key]: v })}
                    keyboardType={field.keyboard}
                    autoCapitalize={field.keyboard === 'email-address' ? 'none' : 'sentences'} />
                </View>
              ))}
              <View style={S.inputGroup}>
                <Text style={S.inputLabel}>Professional Bio</Text>
                <TextInput style={[S.input, { minHeight: 100, textAlignVertical: 'top' }]}
                  value={editForm.bio} onChangeText={v => setEditForm({ ...editForm, bio: v })}
                  multiline numberOfLines={4} />
              </View>
              <View style={{ height: 16 }} />
            </ScrollView>
            <View style={S.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => { setEditModal(false); setNewPhotoUri(null); }} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]} onPress={handleSaveChanges} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={globalStyles.btnPrimaryText}>Save Changes</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ══ CLUSTER PICKER MODAL ══ */}
      <Modal visible={clusterModalVisible} animationType="fade" transparent statusBarTranslucent hardwareAccelerated onRequestClose={() => setClusterModal(false)}>
        <View style={S.modalOverlay}>
          <View style={[S.modalContent, { maxHeight: 480 }]}>
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>Assign to Cluster</Text>
              <Pressable onPress={() => setClusterModal(false)} hitSlop={8}><Ionicons name="close" size={24} color={Colors.dark} /></Pressable>
            </View>
            <ScrollView style={{ padding: 20 }}>
              {clusters.map(c => (
                <Pressable key={c.id}
                  style={[S.clusterListItem, assessor.cluster_id === c.id && S.clusterListItemActive]}
                  onPress={() => handleReassignCluster(c.id, c.name)}>
                  <Text style={[S.clusterListText, assessor.cluster_id === c.id && { color: Colors.orange, fontWeight: '700' }]}>{c.name}</Text>
                  {assessor.cluster_id === c.id && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </AppShell>
  );
}

const S = StyleSheet.create({
  identitySection:  { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 20 },
  avatarWrapper:    { position: 'relative' },
  avatarLarge:      { width: 72, height: 72, borderRadius: 36, justifyContent: 'center', alignItems: 'center' },
  avatarTxt:        { fontSize: 24, fontWeight: '800', color: Colors.orange },
  changePhotoBadge: { position: 'absolute', bottom: -2, right: -2, backgroundColor: Colors.dark, width: 26, height: 26, borderRadius: 13, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: Colors.white },
  mentorName:       { fontSize: 20, fontWeight: '800', color: Colors.dark },
  mentorRole:       { fontSize: 13, color: Colors.gray, marginTop: 2, marginBottom: 8 },
  statusPill:       { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, borderWidth: 1 },
  statusPillText:   { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  contactRow:       { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  contactChip:      { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.bg, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: Colors.border },
  contactChipText:  { fontSize: 11, color: Colors.gray, fontWeight: '600' },
  editBtn:          { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.orange, backgroundColor: Colors.orangeLight, alignSelf: 'flex-start' },
  editBtnText:      { fontSize: 12, fontWeight: '700', color: Colors.orange },

  kpiRow:   { flexDirection: 'row', gap: 10, marginBottom: 20 },
  kpiCard:  { flex: 1, backgroundColor: Colors.white, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, alignItems: 'center' },
  kpiValue: { fontSize: 18, fontWeight: '800', marginBottom: 4 },
  kpiLabel: { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', textAlign: 'center' },

  tabNav:        { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tabBtn:        { paddingVertical: 8, paddingHorizontal: 16, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 99 },
  tabBtnActive:  { backgroundColor: Colors.dark, borderColor: Colors.dark },
  tabBtnText:    { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabBtnTextActive: { color: Colors.white },

  card:         { backgroundColor: Colors.white, borderRadius: 14, padding: 20, borderWidth: 1, borderColor: Colors.border, marginBottom: 4 },
  cardHeaderRow:{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  cardHeader:   { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  cardTitle:    { fontSize: 14, fontWeight: '700', color: Colors.dark },
  actionText:   { fontSize: 13, fontWeight: '700', color: Colors.orange },
  clusterCard:  { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.bg, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border },
  clusterTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  clusterDesc:  { fontSize: 12, color: Colors.gray },
  adminBtn:     { paddingVertical: 14, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  adminBtnText: { fontSize: 14, fontWeight: '700' },
  infoRow:      { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  infoLabel:    { fontSize: 13, color: Colors.gray },
  infoVal:      { fontSize: 13, fontWeight: '700', color: Colors.dark },

  supportKpiStrip: { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  kpiItem:         { flex: 1, padding: 14, alignItems: 'center', borderRightWidth: 1, borderRightColor: Colors.border },
  kpiVal:          { fontSize: 20, fontWeight: '800', color: Colors.dark },
  kpiLab:          { fontSize: 8, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2, textAlign: 'center' },

  searchBox:       { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, flex: 1, maxWidth: 300 },
  searchInput:     { flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterChip:      { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  filterChipActive:{ backgroundColor: Colors.dark, borderColor: Colors.dark },
  filterChipText:  { fontSize: 12, fontWeight: '600', color: Colors.gray },

  tableCard:   { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 4 },
  tableHeader: { flexDirection: 'row', backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:          { paddingVertical: 10, paddingHorizontal: 12 },
  thText:      { fontSize: 10, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
  tableRow:    { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.bg, alignItems: 'center' },
  td:          { paddingVertical: 13, paddingHorizontal: 12 },
  nameText:    { fontSize: 13, fontWeight: '700', color: Colors.dark },
  bodyText:    { fontSize: 13, color: Colors.dark },
  numText:     { fontSize: 13, fontWeight: '700', color: Colors.dark },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalContent: { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 600, maxHeight: 700, overflow: 'hidden' },
  modalFooter:  { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle:   { fontSize: 18, fontWeight: '800', color: Colors.dark },
  inputGroup:   { marginBottom: 16 },
  inputLabel:   { fontSize: 12, fontWeight: '700', color: Colors.gray, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input:        { backgroundColor: Colors.bg, borderRadius: 10, padding: 14, fontSize: 14, borderWidth: 1, borderColor: Colors.border, color: Colors.dark },
  clusterListItem:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  clusterListItemActive:{ backgroundColor: Colors.orangeLight, paddingHorizontal: 12, borderRadius: 8, borderBottomWidth: 0, marginBottom: 4 },
  clusterListText:      { fontSize: 15, color: Colors.dark, fontWeight: '600' },
});