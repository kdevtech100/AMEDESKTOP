import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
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
import { BASE_URL } from '../../src/api/client';
import { fetchAssessorMe, logout, updateAssessorMe, uploadAssessorPhoto } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getOfflineCredentials } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { getUser } from '../../src/storage/secureStore';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
interface AssessorProfile {
  id: number;
  name: string;
  email: string;
  phone?: string;
  specialization?: string;
  experience?: string;
  bio?: string;
  photo?: string;
  photo_url?: string;
  status: string;
  cluster_name?: string;
  cluster_id?: number;
  created_at: string;
  // stats from assessor_stats view
  total_homestays: number;
  total_assessments: number;
  avg_score: number;
  open_tasks: number;
}

// ─────────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────────
const InfoRow = ({ label, value, icon }: { label: string; value: string; icon: string }) => (
  <View style={styles.infoRow}>
    <View style={styles.infoIconBox}>
      <Ionicons name={icon as any} size={18} color={Colors.gray} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value || '—'}</Text>
    </View>
  </View>
);

const StatBox = ({ label, value, color }: { label: string; value: string; color: string }) => (
  <View style={styles.statBox}>
    <Text style={[styles.statValue, { color }]}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

// ─────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────
// Resolve relative photo paths to absolute URLs for web/Electron
const resolvePhotoUrl = (url?: string | null): string | null => {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return BASE_URL + (url.startsWith('/') ? '' : '/') + url;
};

export default function AssessorProfile() {
  const router = useRouter();

  const { isOnline } = useNetwork();
  const [profile,     setProfile]     = useState<AssessorProfile | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [refreshing,  setRefreshing]  = useState(false);
  const [fromCache,   setFromCache]   = useState(false);
  const [editModal,   setEditModal]   = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [loggingOut,  setLoggingOut]  = useState(false);

  // Edit form state
  const [editForm, setEditForm] = useState({
    name: '', phone: '', specialization: '', experience: '', bio: '',
  });
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);

  // ─────────────────────────────────────────────
  // LOAD
  // ─────────────────────────────────────────────
  useEffect(() => { loadProfile(); }, [isOnline]);

  const loadProfile = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      if (isOnline !== false) {
        // ── ONLINE: fetch fresh profile + save to offline_credentials ──
        const res = await fetchAssessorMe();
        const p   = res.data;
        setProfile(p);
        setEditForm({
          name:           p.name           ?? '',
          phone:          p.phone          ?? '',
          specialization: p.specialization ?? '',
          experience:     p.experience     ?? '',
          bio:            p.bio            ?? '',
        });
        // Cache the full profile in offline_credentials user_json
        // so we can restore it completely offline next time
        const user = await getUser();
        if (user?.email) {
          const db = await getDB();
          const creds = await getOfflineCredentials(db, user.email);
          if (creds) {
            await db.runAsync(
              'UPDATE offline_credentials SET user_json = ? WHERE email = ?',
              [JSON.stringify({ ...p, role: 'assessor' }), user.email],
            );
          }
        }
        setFromCache(false);
      } else {
        throw new Error('offline');
      }
    } catch (err: any) {
      // ── If online but API failed, still try to show cache but mark it as stale ──
      // ── OFFLINE fallback: restore from cached offline_credentials user_json ──
      const user = await getUser();
      if (user?.email) {
        const db = await getDB();
        const creds = await getOfflineCredentials(db, user.email);
        if (creds) {
          try {
            const cached = JSON.parse(creds.user_json) as AssessorProfile;
            setProfile(cached);
            setEditForm({
              name:           cached.name           ?? '',
              phone:          cached.phone          ?? '',
              specialization: cached.specialization ?? '',
              experience:     cached.experience     ?? '',
              bio:            cached.bio            ?? '',
            });
            setFromCache(true);
            return;
          } catch { /* bad JSON — fall through */ }
        }
      }
      // Last resort: basic info from SecureStore only
      if (user) {
        setProfile({
          id:                user.id,
          name:              user.name     ?? '',
          email:             user.email    ?? '',
          phone:             user.phone    ?? '',
          status:            'active',
          created_at:        '',
          total_homestays:   0,
          total_assessments: 0,
          avg_score:         0,
          open_tasks:        0,
        });
        setEditForm({ name: user.name ?? '', phone: user.phone ?? '', specialization: '', experience: '', bio: '' });
        setFromCache(true);
      } else {
        Alert.alert('Error', 'Failed to load profile and no cached data found.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // ─────────────────────────────────────────────
  // PHOTO
  // ─────────────────────────────────────────────
  // Shared picker — returns the chosen URI or null
  const pickPhoto = async (): Promise<string | null> => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission required', 'Please allow photo library access.');
      return null;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
    });
    if (!result.canceled && result.assets[0]) return result.assets[0].uri;
    return null;
  };

  // Header avatar tap — pick and upload immediately
  const handleAvatarPress = async () => {
    const uri = await pickPhoto();
    if (!uri || !profile) return;
    setSaving(true);
    try {
      await uploadAssessorPhoto(profile.id, uri);
      // Optimistically update the displayed photo
      setProfile(p => p ? { ...p, photo_url: uri } : p);
      Alert.alert('✅ Photo updated', 'Your profile photo has been changed.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to upload photo.');
    } finally {
      setSaving(false);
    }
  };

  // Inside the edit modal — just preview, save happens on form submit
  const handleSelectPhoto = async () => {
    const uri = await pickPhoto();
    if (uri) setNewPhotoUri(uri);
  };

  // ─────────────────────────────────────────────
  // SAVE
  // ─────────────────────────────────────────────
  const handleSave = async () => {
    if (!editForm.name.trim()) {
      Alert.alert('Required', 'Name is required.');
      return;
    }
    if (!profile) return;
    setSaving(true);
    try {
      // Step 1: always save text fields
      await updateAssessorMe({
        name:           editForm.name.trim(),
        phone:          editForm.phone.trim()          || undefined,
        specialization: editForm.specialization.trim() || undefined,
        experience:     editForm.experience.trim()     || undefined,
        bio:            editForm.bio.trim()            || undefined,
      });

      // Step 2: upload new photo separately if selected
      if (newPhotoUri) {
        await uploadAssessorPhoto(profile.id, newPhotoUri);
      }

      setEditModal(false);
      setNewPhotoUri(null);
      await loadProfile();
      Alert.alert('✅ Updated', 'Your profile has been updated.');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  // ─────────────────────────────────────────────
  // LOGOUT
  // ─────────────────────────────────────────────
  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            setLoggingOut(true);
            try {
              await logout('assessor');
              router.replace('/' as any);
            } catch {
              router.replace('/' as any);
            } finally {
              setLoggingOut(false);
            }
          },
        },
      ]
    );
  };

  // ─────────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────────
  const getInitials = (name: string) => {
    const parts = name.trim().split(' ').filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name ? name[0].toUpperCase() : '??';
  };

  const scoreColor = (score: number) =>
    score >= 70 ? Colors.green : score >= 50 ? Colors.orange : Colors.red;

  // ─────────────────────────────────────────────
  // LOADING
  // ─────────────────────────────────────────────
  if (loading) {
    return (
      <AppShell currentRole="assessor">
        <ActivityIndicator color={Colors.orange} size="large" style={{ marginTop: 80 }} />
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell currentRole="assessor">
        <View style={globalStyles.emptyState}>
          <Ionicons name="warning-outline" size={48} color={Colors.red} />
          <Text style={globalStyles.emptyTitle}>Could not load profile</Text>
          <Pressable onPress={() => loadProfile()} style={{ marginTop: 16 }}>
            <Text style={{ color: Colors.orange, fontWeight: '700' }}>Try Again</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const photoUri = newPhotoUri ?? resolvePhotoUrl(profile.photo_url);

  // ─────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────
  return (
    <AppShell currentRole="assessor">

      {fromCache && !isOnline && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orange, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 }}>
            Offline — showing cached profile. Stats may be outdated.
          </Text>
        </View>
      )}

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadProfile(true)} />}
      >

        {/* ── IDENTITY HEADER ── */}
        <View style={styles.headerCard}>
          <Pressable style={styles.avatarWrap} onPress={handleAvatarPress} disabled={saving}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarInitials}>{getInitials(profile.name)}</Text>
              </View>
            )}
            <View style={styles.cameraBadge}>
              {saving
                ? <ActivityIndicator size="small" color={Colors.white} />
                : <Ionicons name="camera" size={13} color={Colors.white} />
              }
            </View>
            {/* Status dot */}
            <View style={[
              styles.statusDot,
              { backgroundColor: profile.status === 'active' ? Colors.green : Colors.orange }
            ]} />
          </Pressable>

          <Text style={styles.profileName}>{profile.name}</Text>
          <Text style={styles.profileRole}>
            {profile.specialization ?? 'Assessor'}
            {profile.experience ? ` · ${profile.experience}` : ''}
          </Text>

          {profile.cluster_name ? (
            <View style={styles.clusterBadge}>
              <Ionicons name="location" size={12} color={Colors.orange} />
              <Text style={styles.clusterText}>{profile.cluster_name}</Text>
            </View>
          ) : null}

          <Pressable style={styles.editProfileBtn} onPress={() => setEditModal(true)}>
            <Ionicons name="pencil-outline" size={14} color={Colors.orange} />
            <Text style={styles.editProfileBtnText}>Edit Profile</Text>
          </Pressable>
        </View>

        {/* ── STATS ── */}
        <View style={styles.statsRow}>
          <StatBox label="Homestays"    value={String(profile.total_homestays ?? 0)}   color={Colors.blue} />
          <StatBox label="Assessments"  value={String(profile.total_assessments ?? 0)} color={Colors.teal} />
          <StatBox
            label="Avg Score"
            value={profile.avg_score > 0 ? `${Math.round(profile.avg_score)}%` : 'N/A'}
            color={scoreColor(profile.avg_score)}
          />
          <StatBox label="Open Tasks"   value={String(profile.open_tasks ?? 0)}        color={Colors.orange} />
        </View>

        {/* ── CONTACT INFORMATION ── */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Contact Information</Text>
            <Pressable onPress={() => setEditModal(true)}>
              <Text style={styles.editLink}>Edit</Text>
            </Pressable>
          </View>
          <InfoRow label="Email Address" value={profile.email}        icon="mail-outline" />
          <InfoRow label="Mobile Number" value={profile.phone ?? '—'} icon="call-outline" />
        </View>

        {/* ── PROFESSIONAL DETAILS ── */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Professional Details</Text>
          </View>
          <InfoRow label="Specialization" value={profile.specialization ?? '—'} icon="ribbon-outline" />
          <InfoRow label="Experience"     value={profile.experience ?? '—'}     icon="briefcase-outline" />
          <InfoRow label="Cluster"        value={profile.cluster_name ?? 'Unassigned'} icon="map-outline" />
          <InfoRow
            label="Member Since"
            value={profile.created_at
              ? new Date(profile.created_at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
              : '—'}
            icon="calendar-outline"
          />
          {profile.bio ? (
            <View style={styles.bioBox}>
              <Text style={styles.bioLabel}>Bio</Text>
              <Text style={styles.bioText}>{profile.bio}</Text>
            </View>
          ) : null}
        </View>

        {/* ── ACCOUNT STATUS ── */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Account</Text>
          <View style={styles.accountRow}>
            <View style={[styles.statusPill, {
              backgroundColor: profile.status === 'active' ? Colors.greenLight : Colors.orangeLight,
            }]}>
              <View style={[styles.statusDotSmall, {
                backgroundColor: profile.status === 'active' ? Colors.green : Colors.orange,
              }]} />
              <Text style={[styles.statusPillText, {
                color: profile.status === 'active' ? Colors.green : Colors.orange,
              }]}>
                {(profile.status ?? 'active').charAt(0).toUpperCase() + (profile.status ?? 'active').slice(1)}
              </Text>
            </View>
            <Text style={styles.accountIdText}>ID: ASS-{String(profile.id).padStart(4, '0')}</Text>
          </View>
        </View>

        {/* ── LOGOUT ── */}
        <Pressable
          style={[styles.logoutBtn, loggingOut && { opacity: 0.6 }]}
          onPress={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut
            ? <ActivityIndicator color={Colors.red} size="small" />
            : <><Ionicons name="log-out-outline" size={20} color={Colors.red} /><Text style={styles.logoutText}>Log Out</Text></>
          }
        </Pressable>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ═══════════════════════════════════════════
          EDIT PROFILE MODAL
      ═══════════════════════════════════════════ */}
      <Modal
        visible={editModal}
        animationType="fade"
        transparent
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => { setEditModal(false); setNewPhotoUri(null); }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>

            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <Pressable onPress={() => { setEditModal(false); setNewPhotoUri(null); }} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.dark} />
              </Pressable>
            </View>

            <ScrollView
              style={{ padding: 20 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Photo */}
              <View style={styles.photoRow}>
                <Pressable style={styles.photoCircle} onPress={handleSelectPhoto}>
                  {newPhotoUri || profile.photo_url ? (
                    <Image source={{ uri: newPhotoUri ?? resolvePhotoUrl(profile.photo_url)! }} style={styles.photoImage} />
                  ) : (
                    <View style={styles.photoPlaceholder}>
                      <Text style={styles.photoInitials}>{getInitials(editForm.name || profile.name)}</Text>
                    </View>
                  )}
                  <View style={styles.photoEditBadge}>
                    <Ionicons name="camera" size={13} color={Colors.white} />
                  </View>
                </Pressable>
                <View style={{ flex: 1, marginLeft: 16 }}>
                  <Text style={styles.photoTitle}>Profile Photo</Text>
                  <Text style={styles.photoSubtitle}>Tap the photo to change it</Text>
                  {newPhotoUri ? (
                    <Pressable onPress={() => setNewPhotoUri(null)} style={{ marginTop: 8 }}>
                      <Text style={{ fontSize: 12, color: Colors.red, fontWeight: '600' }}>Remove new photo</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {/* Fields */}
              {([
                { key: 'name',           label: 'Full Name',      placeholder: 'Your full name',            keyboard: 'default' as any },
                { key: 'phone',          label: 'Phone Number',   placeholder: '+91 XXXXX XXXXX',           keyboard: 'phone-pad' as any },
                { key: 'specialization', label: 'Specialization', placeholder: 'e.g. Hygiene & Digital',   keyboard: 'default' as any },
                { key: 'experience',     label: 'Experience',     placeholder: 'e.g. 4 years',             keyboard: 'default' as any },
              ] as { key: keyof typeof editForm; label: string; placeholder: string; keyboard: any }[]).map(f => (
                <View key={f.key} style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{f.label}</Text>
                  <TextInput
                    style={styles.input}
                    value={editForm[f.key]}
                    onChangeText={v => setEditForm(prev => ({ ...prev, [f.key]: v }))}
                    placeholder={f.placeholder}
                    placeholderTextColor={Colors.grayLight}
                    keyboardType={f.keyboard}
                    autoCapitalize={f.keyboard === 'phone-pad' ? 'none' : 'sentences'}
                  />
                </View>
              ))}

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Professional Bio</Text>
                <TextInput
                  style={[styles.input, { minHeight: 100, textAlignVertical: 'top' }]}
                  value={editForm.bio}
                  onChangeText={v => setEditForm(prev => ({ ...prev, bio: v }))}
                  placeholder="Tell assessors about your expertise and approach..."
                  placeholderTextColor={Colors.grayLight}
                  multiline
                  numberOfLines={4}
                />
              </View>

              <View style={{ height: 10 }} />
            </ScrollView>

            {/* Fixed footer */}
            <View style={styles.modalFooter}>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                onPress={() => { setEditModal(false); setNewPhotoUri(null); }}
                disabled={saving}
              >
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>Save Changes</Text>
                }
              </Pressable>
            </View>

          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const styles = StyleSheet.create({
  headerCard:       { backgroundColor: Colors.white, borderRadius: 16, padding: 24, alignItems: 'center', marginBottom: 16, borderWidth: 1, borderColor: Colors.border },

  avatarWrap:       { position: 'relative', marginBottom: 16 },
  avatarImage:      { width: 84, height: 84, borderRadius: 42 },
  avatarPlaceholder:{ width: 84, height: 84, borderRadius: 42, backgroundColor: Colors.orangeLight, justifyContent: 'center', alignItems: 'center' },
  avatarInitials:   { fontSize: 28, fontWeight: '800', color: Colors.orange },
  cameraBadge:      { position: 'absolute', bottom: 0, right: 0, backgroundColor: Colors.dark, width: 26, height: 26, borderRadius: 13, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: Colors.white },
  statusDot:        { position: 'absolute', top: 4, right: 4, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: Colors.white },

  profileName:      { fontSize: 20, fontWeight: '800', color: Colors.dark, marginBottom: 4 },
  profileRole:      { fontSize: 13, color: Colors.gray, marginBottom: 12, textAlign: 'center' },
  clusterBadge:     { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.bg, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, gap: 6, marginBottom: 14 },
  clusterText:      { fontSize: 12, fontWeight: '700', color: Colors.dark },
  editProfileBtn:   { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  editProfileBtnText: { fontSize: 13, fontWeight: '700', color: Colors.orange },

  statsRow:         { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statBox:          { flex: 1, backgroundColor: Colors.white, borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
  statValue:        { fontSize: 17, fontWeight: '900', marginBottom: 4 },
  statLabel:        { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', textAlign: 'center' },

  sectionCard:      { backgroundColor: Colors.white, borderRadius: 16, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: Colors.border },
  sectionHeader:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle:     { fontSize: 16, fontWeight: '800', color: Colors.dark },
  editLink:         { fontSize: 14, fontWeight: '700', color: Colors.orange },

  infoRow:          { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  infoIconBox:      { width: 38, height: 38, borderRadius: 10, backgroundColor: Colors.bg, justifyContent: 'center', alignItems: 'center' },
  infoLabel:        { fontSize: 11, color: Colors.gray, marginBottom: 2 },
  infoValue:        { fontSize: 14, fontWeight: '600', color: Colors.dark },

  bioBox:           { marginTop: 4, paddingTop: 16, borderTopWidth: 1, borderTopColor: Colors.bg },
  bioLabel:         { fontSize: 11, color: Colors.gray, fontWeight: '600', marginBottom: 6 },
  bioText:          { fontSize: 14, color: Colors.dark2, lineHeight: 22 },

  accountRow:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  statusPill:       { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  statusDotSmall:   { width: 8, height: 8, borderRadius: 4 },
  statusPillText:   { fontSize: 12, fontWeight: '700' },
  accountIdText:    { fontSize: 12, color: Colors.gray, fontWeight: '600' },

  logoutBtn:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 12, backgroundColor: Colors.redLight, borderWidth: 1, borderColor: 'rgba(220,38,38,0.15)', marginBottom: 10 },
  logoutText:       { fontSize: 14, fontWeight: '700', color: Colors.red },

  modalOverlay:     { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet:       { backgroundColor: Colors.white, width: '100%', maxWidth: 600, borderRadius: 16, maxHeight: 680, overflow: 'hidden' },
  modalHeader:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:       { fontSize: 18, fontWeight: '800', color: Colors.dark },
  modalFooter:      { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },

  photoRow:         { flexDirection: 'row', alignItems: 'center', marginBottom: 24, paddingBottom: 24, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  photoCircle:      { width: 76, height: 76, borderRadius: 38, position: 'relative' },
  photoImage:       { width: 76, height: 76, borderRadius: 38 },
  photoPlaceholder: { width: 76, height: 76, borderRadius: 38, backgroundColor: Colors.orangeLight, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.grayLight },
  photoInitials:    { fontSize: 22, fontWeight: '800', color: Colors.orange },
  photoEditBadge:   { position: 'absolute', bottom: 0, right: 0, backgroundColor: Colors.dark, width: 24, height: 24, borderRadius: 12, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: Colors.white },
  photoTitle:       { fontSize: 15, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  photoSubtitle:    { fontSize: 12, color: Colors.gray },

  inputGroup:       { marginBottom: 18 },
  inputLabel:       { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  input:            { backgroundColor: Colors.bg, borderRadius: 10, padding: 14, fontSize: 14, borderWidth: 1, borderColor: Colors.border, color: Colors.dark },
});