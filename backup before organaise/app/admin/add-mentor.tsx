import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { createAssessor, fetchClusters } from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

const SPECIALIZATIONS = [
  'Hospitality & Guest Experience',
  'Rural Tourism Development',
  'Food Safety & Kitchen Hygiene',
  'Digital Marketing & OTA Listing',
  'Infrastructure & Room Readiness',
  'Community & Cultural Engagement',
];

export default function AdminAddMentor() {
  const router = useRouter();

  const [formData, setFormData] = useState({
    photo: null as string | null,
    name: '',
    email: '',
    phone: '',
    cluster: 'Select Cluster',
    specialization: 'Select Specialization',
    experience: '',
    bio: '',
    is_mentor: false,
  });

  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(null);
  const [clusters, setClusters] = useState<{ id: number; name: string }[]>([]);
  const [clusterModalVisible, setClusterModalVisible] = useState(false);
  const [specializationModalVisible, setSpecializationModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingClusters, setLoadingClusters] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetchClusters()
      .then(res => setClusters(res.data))
      .catch(() => setFeedback({ type: 'error', message: 'Could not load clusters. Check your connection.' }))
      .finally(() => setLoadingClusters(false));
  }, []);

  const handleSelectPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission required', 'Please allow access to your photo library.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true, aspect: [1, 1], quality: 0.7,
    });
    if (!result.canceled && result.assets[0]) {
      setFormData({ ...formData, photo: result.assets[0].uri });
    }
  };

  const handleRemovePhoto = () => setFormData({ ...formData, photo: null });

  const handleSave = async () => {
    setFeedback(null);
    if (!formData.name.trim()) {
      setFeedback({ type: 'error', message: "Please enter the assessor's full name." }); return;
    }
    if (!formData.email.trim()) {
      setFeedback({ type: 'error', message: 'Please enter an email address.' }); return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      setFeedback({ type: 'error', message: 'Please enter a valid email address.' }); return;
    }

    setLoading(true);
    try {
      await createAssessor({
        name:           formData.name.trim(),
        email:          formData.email.trim().toLowerCase(),
        phone:          formData.phone.trim()  || undefined,
        cluster_id:     selectedClusterId ? String(selectedClusterId) : null,
        specialization: formData.specialization !== 'Select Specialization' ? formData.specialization : undefined,
        experience:     formData.experience.trim() || undefined,
        bio:            formData.bio.trim()    || undefined,
        photoUri:       formData.photo         || null,
        is_mentor:      formData.is_mentor ? 1 : 0,
      } as any);

      setFeedback({ type: 'success', message: `${formData.name} has been added. Login credentials have been sent to ${formData.email}.` });
      setTimeout(() => router.back(), 2000);
    } catch (error: any) {
      setFeedback({ type: 'error', message: error.message || 'Failed to add assessor. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell currentRole="admin">
      <KeyboardAvoidingView behavior='padding' style={{ flex: 1 }}>
        <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}>

          {feedback && (
            <View style={[styles.feedbackBanner, feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError]}>
              <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={18}
                color={feedback.type === 'success' ? Colors.green : Colors.red} />
              <Text style={[styles.feedbackText, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>
                {feedback.message}
              </Text>
              <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
                <Ionicons name="close" size={16} color={feedback.type === 'success' ? Colors.green : Colors.red} />
              </Pressable>
            </View>
          )}

          {/* ── SECTION 1: IDENTITY ── */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Identity & Contact</Text>

            <View style={styles.photoUploadContainer}>
              <Pressable style={styles.photoCircle} onPress={handleSelectPhoto}>
                {formData.photo
                  ? <Image source={{ uri: formData.photo }} style={styles.photoImage} />
                  : <Ionicons name="camera" size={32} color={Colors.grayLight} />
                }
                <View style={styles.editBadge}><Ionicons name="pencil" size={12} color={Colors.white} /></View>
              </Pressable>
              <View style={styles.photoTextWrap}>
                <Text style={styles.photoTitle}>Profile Photo</Text>
                <Text style={styles.photoSubtitle}>High resolution, clear face</Text>
                {formData.photo && (
                  <Pressable onPress={handleRemovePhoto} style={{ marginTop: 6 }}>
                    <Text style={styles.removeText}>Remove photo</Text>
                  </Pressable>
                )}
              </View>
            </View>

            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Full Name <Text style={styles.required}>*</Text></Text>
              <TextInput style={globalStyles.input} placeholder="e.g. Tashi Namgyal"
                placeholderTextColor={Colors.gray} value={formData.name}
                onChangeText={(val) => setFormData({ ...formData, name: val })} />
            </View>
            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Email Address <Text style={styles.required}>*</Text></Text>
              <TextInput style={globalStyles.input} placeholder="name@email.com"
                keyboardType="email-address" autoCapitalize="none" value={formData.email}
                onChangeText={(val) => setFormData({ ...formData, email: val })} />
            </View>
            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Phone Number</Text>
              <TextInput style={globalStyles.input} placeholder="+91 XXXXX XXXXX"
                keyboardType="phone-pad" value={formData.phone}
                onChangeText={(val) => setFormData({ ...formData, phone: val })} />
            </View>
          </View>

          {/* ── SECTION 2: ASSIGNMENT ── */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Cluster & Expertise</Text>

            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Assigned Cluster</Text>
              <Pressable style={styles.mockSelect} onPress={() => !loadingClusters && setClusterModalVisible(true)}>
                {loadingClusters ? <ActivityIndicator size="small" color={Colors.gray} /> : (
                  <>
                    <Text style={[styles.selectText, selectedClusterId !== null && { color: Colors.dark }]}>
                      {formData.cluster}
                    </Text>
                    <Ionicons name="chevron-down" size={18} color={Colors.gray} />
                  </>
                )}
              </Pressable>
            </View>

            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Primary Specialization</Text>
              <Pressable style={styles.mockSelect} onPress={() => setSpecializationModalVisible(true)}>
                <Text style={[styles.selectText, formData.specialization !== 'Select Specialization' && { color: Colors.dark }]}>
                  {formData.specialization}
                </Text>
                <Ionicons name="chevron-down" size={18} color={Colors.gray} />
              </Pressable>
            </View>

            <View style={globalStyles.formGroup}>
              <Text style={globalStyles.label}>Years of Experience</Text>
              <TextInput style={globalStyles.input} placeholder="e.g. 5 Years"
                value={formData.experience} onChangeText={(val) => setFormData({ ...formData, experience: val })} />
            </View>
          </View>

          {/* ── SECTION 3: MENTOR ROLE ── */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Role & Responsibilities</Text>

            <Pressable
              onPress={() => setFormData({ ...formData, is_mentor: !formData.is_mentor })}
              style={[styles.mentorToggleRow, formData.is_mentor && styles.mentorToggleRowActive]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.mentorToggleTitle, formData.is_mentor && { color: Colors.dark }]}>
                  Designate as Field Mentor
                </Text>
                <Text style={styles.mentorToggleDesc}>
                  This person will be available for homestay-level mentorship assignments — including on-site support visits, hands-on training follow-ups, and owner handholding under the 6-Month Support Programme.
                </Text>
              </View>
              <View style={[styles.toggle, formData.is_mentor && styles.toggleActive]}>
                <View style={[styles.toggleThumb, formData.is_mentor && styles.toggleThumbActive]} />
              </View>
            </Pressable>

            {formData.is_mentor && (
              <View style={styles.mentorInfoBox}>
                <Ionicons name="information-circle-outline" size={15} color={Colors.blue} />
                <Text style={styles.mentorInfoText}>
                  This assessor will appear in the mentor assignment dropdown on homestay profiles and can be selected for 6-month support assignments.
                </Text>
              </View>
            )}
          </View>

          {/* ── SECTION 4: BIO ── */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Professional Bio</Text>
            <View style={globalStyles.formGroup}>
              <TextInput
                style={[styles.input, styles.textArea]}
                multiline numberOfLines={4}
                placeholder="Briefly describe this person's background, skills and field experience..."
                placeholderTextColor={Colors.gray}
                value={formData.bio}
                onChangeText={(val) => setFormData({ ...formData, bio: val })}
              />
            </View>
          </View>

          {/* ── FOOTER ── */}
          <View style={styles.footer}>
            <Pressable style={[globalStyles.btn, styles.cancelBtn]} onPress={() => router.back()} disabled={loading}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[globalStyles.btn, globalStyles.btnPrimary, styles.saveBtn, loading && { opacity: 0.7 }]}
              onPress={handleSave} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : (
                <Text style={globalStyles.btnPrimaryText}>Add Assessor</Text>
              )}
            </Pressable>
          </View>

          <View style={{ height: 40 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Cluster Modal */}
      <Modal visible={clusterModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Cluster</Text>
              <Pressable onPress={() => setClusterModalVisible(false)}>
                <Ionicons name="close-circle" size={26} color={Colors.gray} />
              </Pressable>
            </View>
            <ScrollView>
              {clusters.map(c => (
                <Pressable key={c.id}
                  style={[styles.modalItem, selectedClusterId === c.id && styles.modalItemActive]}
                  onPress={() => { setSelectedClusterId(c.id); setFormData({ ...formData, cluster: c.name }); setClusterModalVisible(false); }}>
                  <Text style={[styles.modalItemText, selectedClusterId === c.id && styles.modalItemTextActive]}>{c.name}</Text>
                  {selectedClusterId === c.id && <Ionicons name="checkmark-circle" size={20} color={Colors.teal} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Specialization Modal */}
      <Modal visible={specializationModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Specialization</Text>
              <Pressable onPress={() => setSpecializationModalVisible(false)}>
                <Ionicons name="close-circle" size={26} color={Colors.gray} />
              </Pressable>
            </View>
            <ScrollView>
              {SPECIALIZATIONS.map((spec) => (
                <Pressable key={spec}
                  style={[styles.modalItem, formData.specialization === spec && styles.modalItemActive]}
                  onPress={() => { setFormData({ ...formData, specialization: spec }); setSpecializationModalVisible(false); }}>
                  <Text style={[styles.modalItemText, formData.specialization === spec && styles.modalItemTextActive]}>{spec}</Text>
                  {formData.specialization === spec && <Ionicons name="checkmark-circle" size={20} color={Colors.teal} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  sectionCard:      { backgroundColor: Colors.white, borderRadius: 16, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: Colors.border },
  sectionTitle:     { fontSize: 14, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 20 },
  required:         { color: Colors.red },
  photoUploadContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 24, paddingBottom: 24, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  photoCircle:      { width: 80, height: 80, borderRadius: 40, backgroundColor: Colors.bg, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.grayLight, position: 'relative' },
  photoImage:       { width: '100%', height: '100%', borderRadius: 40 },
  editBadge:        { position: 'absolute', bottom: 0, right: 0, backgroundColor: Colors.primary, width: 24, height: 24, borderRadius: 12, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: Colors.white },
  photoTextWrap:    { marginLeft: 16, flex: 1 },
  photoTitle:       { fontSize: 15, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  photoSubtitle:    { fontSize: 12, color: Colors.gray },
  removeText:       { fontSize: 12, fontWeight: '600', color: Colors.red },
  input:            { backgroundColor: Colors.bg, borderRadius: 10, padding: 14, fontSize: 15, borderWidth: 1, borderColor: Colors.border, color: Colors.dark },
  textArea:         { minHeight: 100, textAlignVertical: 'top' },
  mockSelect:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.bg, borderRadius: 10, padding: 14, borderWidth: 1, borderColor: Colors.border, minHeight: 50 },
  selectText:       { fontSize: 15, color: Colors.gray },

  // Mentor toggle
  mentorToggleRow:       { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  mentorToggleRowActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  mentorToggleTitle:     { fontSize: 14, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  mentorToggleDesc:      { fontSize: 12, color: Colors.gray, lineHeight: 18 },
  toggle:                { width: 44, height: 26, borderRadius: 13, backgroundColor: Colors.border, justifyContent: 'center', padding: 2 },
  toggleActive:          { backgroundColor: Colors.orange },
  toggleThumb:           { width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.white },
  toggleThumbActive:     { transform: [{ translateX: 18 }] },
  mentorInfoBox:         { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: Colors.blueLight, borderRadius: 8, padding: 12, marginTop: 12 },
  mentorInfoText:        { fontSize: 12, color: Colors.blue, flex: 1, lineHeight: 18 },

  footer:       { flexDirection: 'row', gap: 12, marginTop: 8 },
  cancelBtn:    { flex: 1, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border },
  cancelBtnText:{ fontSize: 14, fontWeight: '700', color: Colors.gray },
  saveBtn:      { flex: 2 },

  feedbackBanner:  { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 10, padding: 14, marginBottom: 16, borderWidth: 1 },
  feedbackSuccess: { backgroundColor: Colors.greenLight, borderColor: Colors.green + '40' },
  feedbackError:   { backgroundColor: Colors.redLight, borderColor: Colors.red + '40' },
  feedbackText:    { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center' },
  modalSheet:   { backgroundColor: Colors.white, borderRadius: 16, maxHeight: '60%', paddingBottom: 30 },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:   { fontSize: 16, fontWeight: '800', color: Colors.dark },
  modalItem:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  modalItemActive: { backgroundColor: Colors.tealLight },
  modalItemText:   { fontSize: 15, color: Colors.dark, flex: 1 },
  modalItemTextActive: { fontWeight: '700', color: Colors.teal },
});