import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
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

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { createOwnerRequest } from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

// ── Constants ──────────────────────────────────────────────────────
const CATEGORIES = [
  'General',
  'Infrastructure',
  'Hygiene',
  'Marketing',
  'Hospitality',
  'Visit',
  'Call',
];

const PRIORITIES = ['Normal', 'High', 'Urgent'];

const TIMELINE = [
  { title: 'Mentor reviews your request', desc: 'They can reply, assign action points or schedule a call or visit.' },
  { title: 'Action points assigned', desc: 'Each task can be tracked until completed.' },
  { title: 'Visit or call proof added', desc: 'GPS photo through the app, outcome summary and next steps are recorded.' },
];

export default function OwnerRequestSupport() {
  const router = useRouter();

  // ── Form state ──
  const [category,    setCategory]    = useState(CATEGORIES[0]);
  const [priority,    setPriority]    = useState('Normal');
  const [subject,     setSubject]     = useState('');
  const [description, setDescription] = useState('');
  const [submitting,  setSubmitting]  = useState(false);
  const [submitted,   setSubmitted]   = useState(false);

  // ── Picker modal ──
  const [pickerModal, setPickerModal] = useState<'none' | 'category' | 'priority'>('none');

  // ── Plan visit modal ──
  const [visitModal, setVisitModal] = useState(false);

  // ── Submit ──
  const handleSubmit = async () => {
    if (!subject.trim()) {
      Alert.alert('Required', 'Please enter a subject for your request.');
      return;
    }
    setSubmitting(true);
    try {
      await createOwnerRequest({
        subject:     subject.trim(),
        description: description.trim() || undefined,
        category,
        priority,
      });
      setSubmitted(true);
      setSubject('');
      setDescription('');
      setCategory(CATEGORIES[0]);
      setPriority('Normal');
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to submit request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell currentRole="owner">

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}>

        {/* ── PAGE HEADER ── */}
        <View style={styles.pageHeader}>
          <View>
            <Text style={styles.pageSubtitle}>My Homestay</Text>
            <Text style={styles.pageTitle}>Request Support</Text>
          </View>
          <Pressable style={styles.btnOutline} onPress={() => setVisitModal(true)}>
            <Ionicons name="calendar-outline" size={15} color={Colors.dark} />
            <Text style={styles.btnOutlineText}>Plan Visit / Call</Text>
          </Pressable>
        </View>

        <View style={styles.twoCol}>

          {/* ── LEFT COL: FORM ── */}
          <View style={styles.col}>

            {/* Success banner */}
            {submitted && (
              <View style={styles.successBanner}>
                <Ionicons name="checkmark-circle" size={22} color={Colors.green} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.successTitle}>Request submitted!</Text>
                  <Text style={styles.successDesc}>
                    Your mentor will review and respond shortly.
                  </Text>
                </View>
                <Pressable onPress={() => router.push('/owner/requests' as any)}>
                  <Text style={{ fontSize: 12, color: Colors.teal, fontWeight: '700' }}>View →</Text>
                </Pressable>
              </View>
            )}

            <View style={globalStyles.card}>
              <View style={globalStyles.cardHeader}>
                <Text style={globalStyles.cardTitle}>Raise a support request</Text>
              </View>
              <View style={globalStyles.cardBody}>

                {/* Category + Priority */}
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={globalStyles.label}>Category</Text>
                    <Pressable style={styles.selectBtn} onPress={() => setPickerModal('category')}>
                      <Text style={styles.selectBtnText} numberOfLines={1}>{category}</Text>
                      <Ionicons name="chevron-down" size={14} color={Colors.gray} />
                    </Pressable>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={globalStyles.label}>Priority</Text>
                    <Pressable style={styles.selectBtn} onPress={() => setPickerModal('priority')}>
                      <Text style={[
                        styles.selectBtnText,
                        priority === 'Urgent' && { color: Colors.red },
                        priority === 'High'   && { color: Colors.orange },
                      ]}>{priority}</Text>
                      <Ionicons name="chevron-down" size={14} color={Colors.gray} />
                    </Pressable>
                  </View>
                </View>

                {/* Subject */}
                <View style={globalStyles.formGroup}>
                  <Text style={globalStyles.label}>Subject *</Text>
                  <TextInput
                    style={globalStyles.input}
                    value={subject}
                    onChangeText={setSubject}
                    placeholder="e.g. Need help with OTA listing setup"
                    placeholderTextColor={Colors.grayLight}
                    maxLength={120}
                  />
                </View>

                {/* Description */}
                <View style={globalStyles.formGroup}>
                  <Text style={globalStyles.label}>Detailed description</Text>
                  <TextInput
                    style={[globalStyles.input, { height: 110, textAlignVertical: 'top', paddingTop: 12 }]}
                    value={description}
                    onChangeText={setDescription}
                    multiline
                    placeholder="Describe what you need help with. The more detail you give, the faster your mentor can respond."
                    placeholderTextColor={Colors.grayLight}
                  />
                </View>

                {/* Attach proof */}
                <View style={globalStyles.formGroup}>
                  <Text style={globalStyles.label}>Attach relevant proof (optional)</Text>
                  <View style={styles.uploadZone}>
                    <Ionicons name="attach-outline" size={26} color={Colors.gray} />
                    <Text style={styles.uploadZoneTitle}>Attach board / room / washroom / visitor book photos</Text>
                    <Text style={styles.uploadZoneDesc}>These help your mentor respond with specific action points</Text>
                  </View>
                </View>

                {/* Submit */}
                <Pressable
                  style={[globalStyles.btn, globalStyles.btnPrimary, { alignSelf: 'flex-start', opacity: submitting ? 0.7 : 1 }]}
                  onPress={handleSubmit}
                  disabled={submitting}
                >
                  {submitting
                    ? <ActivityIndicator color={Colors.white} size="small" />
                    : <Ionicons name="send-outline" size={15} color={Colors.white} />
                  }
                  <Text style={globalStyles.btnPrimaryText}>
                    {submitting ? 'Submitting…' : 'Submit Request'}
                  </Text>
                </Pressable>

              </View>
            </View>
          </View>

          {/* ── RIGHT COL: TIMELINE + QUICK LINK ── */}
          <View style={styles.col}>
            <View style={globalStyles.card}>
              <View style={globalStyles.cardHeader}>
                <Text style={globalStyles.cardTitle}>What happens next</Text>
              </View>
              <View style={globalStyles.cardBody}>
                {TIMELINE.map((item, idx) => {
                  const isLast = idx === TIMELINE.length - 1;
                  return (
                    <View key={idx} style={styles.timelineRow}>
                      <View style={styles.timelineVisual}>
                        <View style={styles.timelineDot} />
                        {!isLast && <View style={styles.timelineLine} />}
                      </View>
                      <View style={styles.timelineContent}>
                        <Text style={styles.timelineTitle}>{item.title}</Text>
                        <Text style={styles.timelineDesc}>{item.desc}</Text>
                      </View>
                    </View>
                  );
                })}
                <View style={styles.infoBanner}>
                  <Ionicons name="information-circle-outline" size={16} color={Colors.blue} />
                  <Text style={styles.infoBannerText}>
                    Admin and assessor can also assign you to a training directly from their dashboard.
                  </Text>
                </View>
              </View>
            </View>

            {/* View existing requests */}
            <Pressable
              style={styles.viewRequestsBtn}
              onPress={() => router.push('/owner/requests' as any)}
            >
              <Ionicons name="mail-unread-outline" size={18} color={Colors.teal} />
              <View style={{ flex: 1 }}>
                <Text style={styles.viewRequestsTitle}>View My Requests</Text>
                <Text style={styles.viewRequestsSub}>Track replies and open action points</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.gray} />
            </Pressable>
          </View>

        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ═══════════════════════════════════════════════
          PICKER MODAL — Category / Priority
      ═══════════════════════════════════════════════ */}
      <Modal visible={pickerModal !== 'none'} transparent animationType="fade">
        <Pressable style={styles.pickerOverlay} onPress={() => setPickerModal('none')}>
          <Pressable style={styles.pickerCard} onPress={e => e.stopPropagation()}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>
                {pickerModal === 'category' ? 'Select Category' : 'Select Priority'}
              </Text>
              <Pressable onPress={() => setPickerModal('none')} hitSlop={8}>
                <Ionicons name="close" size={20} color={Colors.gray} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {(pickerModal === 'category' ? CATEGORIES : PRIORITIES).map(opt => {
                const isActive = pickerModal === 'category' ? category === opt : priority === opt;
                return (
                  <Pressable
                    key={opt}
                    style={[styles.pickerOption, isActive && styles.pickerOptionActive]}
                    onPress={() => {
                      if (pickerModal === 'category') setCategory(opt);
                      else setPriority(opt);
                      setPickerModal('none');
                    }}
                  >
                    <Text style={[styles.pickerOptionText, isActive && styles.pickerOptionTextActive]}>
                      {opt}
                    </Text>
                    {isActive && <Ionicons name="checkmark-circle" size={18} color={Colors.orange} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ═══════════════════════════════════════════════
          MODAL: PLAN MENTOR VISIT / CALL
      ═══════════════════════════════════════════════ */}
      <Modal visible={visitModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Plan Mentor Visit / Call</Text>
              <Pressable onPress={() => setVisitModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false}>

              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Mode</Text>
                <View style={styles.selectBtn}>
                  <Text style={styles.selectBtnText}>Field visit</Text>
                  <Ionicons name="chevron-down" size={14} color={Colors.gray} />
                </View>
              </View>

              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Preferred Date & Time</Text>
                <TextInput
                  style={globalStyles.input}
                  placeholder="YYYY-MM-DD HH:MM"
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Visit Objective</Text>
                <TextInput
                  style={[globalStyles.input, { height: 90, textAlignVertical: 'top', paddingTop: 12 }]}
                  multiline
                  placeholder="What would you like the mentor to help with during this visit?"
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 12, marginBottom: 8 }}>
                <View style={[styles.infoBox, { flex: 1 }]}>
                  <Text style={styles.infoBoxTitle}>Proof required</Text>
                  <Text style={styles.infoBoxDesc}>Geo-tagged image captured in-app before visit can be marked complete.</Text>
                </View>
                <View style={[styles.infoBox, { flex: 1 }]}>
                  <Text style={styles.infoBoxTitle}>Visit closure</Text>
                  <Text style={styles.infoBoxDesc}>Outcome summary and owner acknowledgement mandatory to close.</Text>
                </View>
              </View>

            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setVisitModal(false)}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]} onPress={() => setVisitModal(false)}>
                <Text style={globalStyles.btnPrimaryText}>Schedule Visit</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ── Styles ───────────────────────────────────────────────────────────
const styles = StyleSheet.create({

  pageHeader:    { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 24, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pageSubtitle:  { fontSize: 11, color: Colors.orange, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 },
  pageTitle:     { fontSize: 26, fontWeight: '800', color: Colors.dark },

  twoCol: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  col:    { flex: 1 },

  btnOutline:     { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  btnOutlineText: { fontSize: 13, fontWeight: '600', color: Colors.dark },

  selectBtn:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: Colors.white, marginBottom: 16 },
  selectBtnText:      { fontSize: 13, color: Colors.dark, flex: 1, marginRight: 6 },

  uploadZone:      { borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.grayLight, borderRadius: 10, padding: 24, backgroundColor: Colors.bg, alignItems: 'center', gap: 8 },
  uploadZoneTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark, textAlign: 'center' },
  uploadZoneDesc:  { fontSize: 11, color: Colors.gray, textAlign: 'center' },

  successBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: Colors.greenLight, borderWidth: 1, borderColor: Colors.green, borderRadius: 12, padding: 16, marginBottom: 16 },
  successTitle:  { fontSize: 14, fontWeight: '700', color: Colors.green, marginBottom: 2 },
  successDesc:   { fontSize: 12, color: Colors.dark, lineHeight: 17 },

  timelineRow:     { flexDirection: 'row', marginBottom: 6 },
  timelineVisual:  { width: 28, alignItems: 'center' },
  timelineDot:     { width: 12, height: 12, borderRadius: 6, backgroundColor: Colors.orange, marginTop: 3 },
  timelineLine:    { width: 2, flex: 1, minHeight: 28, marginVertical: 4, backgroundColor: Colors.border },
  timelineContent: { flex: 1, paddingBottom: 20, paddingLeft: 8 },
  timelineTitle:   { fontSize: 14, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  timelineDesc:    { fontSize: 13, color: Colors.gray, lineHeight: 18 },

  infoBanner:     { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: Colors.blueLight, padding: 14, borderRadius: 10, marginTop: 12 },
  infoBannerText: { fontSize: 12, color: Colors.dark, lineHeight: 18, flex: 1 },

  viewRequestsBtn:   { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, padding: 16, marginTop: 12 },
  viewRequestsTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  viewRequestsSub:   { fontSize: 12, color: Colors.gray, marginTop: 1 },

  pickerOverlay:          { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  pickerCard:             { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 400, overflow: 'hidden' },
  pickerHeader:           { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerTitle:            { fontSize: 15, fontWeight: '700', color: Colors.dark },
  pickerOption:           { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  pickerOptionActive:     { backgroundColor: Colors.orangeLight },
  pickerOptionText:       { fontSize: 14, color: Colors.dark, fontWeight: '500' },
  pickerOptionTextActive: { color: Colors.orange, fontWeight: '700' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard:    { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 560, maxHeight: '88%', overflow: 'hidden' },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle:   { fontSize: 16, fontWeight: '700', color: Colors.dark },
  modalFooter:  { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border },

  infoBox:      { backgroundColor: Colors.bg, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  infoBoxTitle: { fontSize: 11, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase', marginBottom: 6, letterSpacing: 0.5 },
  infoBoxDesc:  { fontSize: 12, color: Colors.gray, lineHeight: 17 },
});