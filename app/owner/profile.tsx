import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, LayoutAnimation, Modal, Platform, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, TextInput, UIManager, View
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchOwnerProfile, requestOwnerProfileUpdate } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getOwnerCache, saveOwnerCache } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

// Enable LayoutAnimation for Android accordions
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ==========================================
// 1. CONFIGURATION
// ==========================================
const EDITABLE_FIELD_CONFIG: Record<string, { requestKey: string }> = {
  'Room Rate (single, per night)':  { requestKey: 'room_rate_single' },
  'Room Rate (double, per night)':  { requestKey: 'room_rate_double' },
  'Full-board rate (per person)':   { requestKey: 'fullboard_rate' },
  'Peak season premium':            { requestKey: 'peak_premium' },
  'Payment methods accepted':       { requestKey: 'payment_methods' },
  'Check-in Time':                  { requestKey: 'check_in_time' },
  'Check-out Time':                 { requestKey: 'check_out_time' },
  'Advance Booking Required?':      { requestKey: 'advance_booking' },
  'Maximum Simultaneous Guests':    { requestKey: 'max_guests' },
  'Peak Season Months':             { requestKey: 'peak_months' },
  'Google Maps URL / Plus Code':    { requestKey: 'google_maps_url' },
  'WhatsApp Business Account?':     { requestKey: 'whatsapp_number' },
  'Instagram / Social Media?':      { requestKey: 'instagram_handle' },
  'Primary Booking Channel':        { requestKey: 'booking_channel' },
};

// ==========================================
// 2. HELPER FUNCTIONS
// ==========================================
const ratingLabel = (v: string) => {
  const n = parseInt(v);
  if (isNaN(n)) return v;
  const stars = '★'.repeat(Math.min(n, 5)) + '☆'.repeat(Math.max(0, 5 - n));
  return `${stars}  ${n}/5`;
};

const getDynamicIcon = (title: string): keyof typeof Ionicons.glyphMap => {
  const t = title.toLowerCase();
  if (t.includes('physical') || t.includes('room')) return 'bed-outline';
  if (t.includes('washroom') || t.includes('water')) return 'water-outline';
  if (t.includes('kitchen') || t.includes('meal')) return 'restaurant-outline';
  if (t.includes('cleanliness') || t.includes('hygiene')) return 'sparkles-outline';
  if (t.includes('pricing') || t.includes('service')) return 'pricetag-outline';
  if (t.includes('market') || t.includes('digital')) return 'globe-outline';
  if (t.includes('training') || t.includes('capacity')) return 'school-outline';
  if (t.includes('assessor') || t.includes('compliance')) return 'shield-checkmark-outline';
  return 'document-text-outline';
};

// ==========================================
// 3. SUB-COMPONENTS
// ==========================================
const FieldRow = ({ label, value, type, last, editable, pending, onEdit }: any) => {
  const displayValue = type === 'Range Slider' ? ratingLabel(value) : (value || '—');
  const isYesNo = type === 'Yes/No';
  const isRating = type === 'Range Slider';

  return (
    <View style={[S.row, last && { borderBottomWidth: 0 }]}>
      <Text style={S.rowLabel} numberOfLines={2}>{label}</Text>
      
      <View style={{ alignItems: 'flex-end', flex: 1, marginLeft: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {isYesNo ? (
            <View style={[S.yesNoBadge, { backgroundColor: value === 'Yes' ? Colors.greenLight : Colors.redLight }]}>
              <Ionicons name={value === 'Yes' ? 'checkmark-circle' : 'close-circle'} size={11} color={value === 'Yes' ? Colors.green : Colors.red} />
              <Text style={[S.yesNoBadgeText, { color: value === 'Yes' ? Colors.green : Colors.red }]}>{value}</Text>
            </View>
          ) : isRating ? (
            <Text style={[S.rowValue, { color: Colors.orange, fontSize: 11 }]}>{displayValue}</Text>
          ) : (
            <Text style={S.rowValue}>{displayValue}</Text>
          )}

          {/* Inline Edit Button */}
          {editable && (
            <Pressable onPress={onEdit} hitSlop={10} style={S.inlineEditBtn}>
              <Ionicons name="pencil" size={12} color={Colors.orange} />
            </Pressable>
          )}
        </View>

        {pending && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 }}>
            <Ionicons name="hourglass-outline" size={10} color={Colors.orange} />
            <Text style={{ fontSize: 10, color: Colors.orange, fontWeight: '600' }}>
              Pending: "{pending.requested_value}"
            </Text>
          </View>
        )}
      </View>
    </View>
  );
};

// Accordion Component for Blocks
const CollapsibleBlock = ({ block, pendingMap, isFirst, onEditField }: any) => {
  const [expanded, setExpanded] = useState(isFirst); // Open first block by default

  const toggleExpand = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(!expanded);
  };

  return (
    <View style={S.accordionContainer}>
      <Pressable style={S.accordionHeader} onPress={toggleExpand}>
        <Text style={S.accordionTitle}>{block.title || 'General Information'}</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={Colors.gray} />
      </Pressable>
      
      {expanded && (
        <View style={S.accordionContent}>
          {block.fields.map((field: any, fi: number) => {
            const config = EDITABLE_FIELD_CONFIG[field.label];
            return (
              <FieldRow
                key={field.id}
                label={field.label}
                value={field.value ?? '—'}
                type={field.type}
                last={fi === block.fields.length - 1}
                editable={!!config}
                pending={pendingMap[field.label]}
                onEdit={() => onEditField({ ...field, requestKey: config.requestKey })}
              />
            );
          })}
        </View>
      )}
    </View>
  );
};

// ==========================================
// 4. MAIN SCREEN COMPONENT
// ==========================================
export default function OwnerProfile() {
  const { isOnline } = useNetwork();
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(false);

  // Field-Level Edit Modal State
  const [editModal, setEditModal] = useState(false);
  const [activeEditField, setActiveEditField] = useState<any>(null); // Holds the single field being edited
  const [editValue, setEditValue] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      if (isOnline !== false) {
        const res = await fetchOwnerProfile();
        setData(res.data);
        const db = await getDB();
        await saveOwnerCache(db, 'owner_profile', res.data);
        setFromCache(false);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB();
      const cached = await getOwnerCache(db, 'owner_profile');
      if (cached) { setData(cached); setFromCache(true); }
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOnline]);

  useEffect(() => { load(); }, [load]);

  const owner = data?.owner ?? {};
  const homestay = data?.homestay ?? {};
  const profileSections: any[] = data?.profile_sections ?? [];
  const pending: any[] = data?.pending_changes ?? [];

  // Flat map for the custom Overview dashboard
  const pf = useMemo(() => {
    const map: Record<string, string> = {};
    for (const section of profileSections) {
      for (const block of section.blocks ?? []) {
        for (const field of block.fields ?? []) {
          if (field.label && field.value) map[field.label] = field.value;
        }
      }
    }
    return map;
  }, [profileSections]);
  const pf_val = (label: string, fallback = '—') => pf[label] ?? fallback;

  // Pending changes map
  const pendingMap = useMemo(() => {
    const m: Record<string, any> = {};
    for (const p of pending) {
      m[p.field_label] = p;
    }
    return m;
  }, [pending]);

  // Build dynamic tabs
  const dynamicTabs = useMemo(() => {
    const tabs = [{ id: 'overview', label: 'Overview', icon: 'home-outline', hasEditable: false }];
    if (!profileSections) return tabs;

    for (const sec of profileSections) {
      let isEditable = false;
      for (const block of sec.blocks ?? []) {
        for (const field of block.fields ?? []) {
          if (EDITABLE_FIELD_CONFIG[field.label]) isEditable = true;
        }
      }
      tabs.push({
        id: sec.id,
        label: sec.title.replace(/^[A-Z]\.\s*/, ''), 
        icon: getDynamicIcon(sec.title),
        hasEditable: isEditable
      });
    }
    return tabs;
  }, [profileSections]);

  const activeSectionData = profileSections.find(s => s.id === activeTab);

  // --- Handlers ---
  const handleOpenEdit = (fieldData: any) => {
    setActiveEditField(fieldData);
    setEditValue(fieldData.value ?? '');
    setEditModal(true);
  };

  const handleSubmitChange = async () => {
    if (!activeEditField || editValue === activeEditField.value) {
      setEditModal(false);
      return;
    }

    setSaving(true);
    try {
      const payload = [{
        field_name: activeEditField.requestKey,
        field_label: activeEditField.label,
        current_value: activeEditField.value ?? '',
        value: editValue,
      }];
      
      await requestOwnerProfileUpdate(payload);
      setEditModal(false);
      setFeedback({ type: 'success', msg: 'Change request submitted successfully.' });
      await load(true);
      setTimeout(() => setFeedback(null), 5000);
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e?.message || 'Failed to submit changes.' });
    } finally { 
      setSaving(false); 
    }
  };

  if (loading) return (
    <AppShell currentRole="owner">
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={Colors.orange} />
      </View>
    </AppShell>
  );

  return (
    <AppShell currentRole="owner">
      {fromCache && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orange, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 }}>Offline — showing cached profile.</Text>
        </View>
      )}

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.orange} />}
      >
        {feedback && (
          <View style={[S.feedback, { backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight }]}>
            <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={14} color={feedback.type === 'success' ? Colors.green : Colors.red} />
            <Text style={[S.feedbackText, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>{feedback.msg}</Text>
            <Pressable onPress={() => setFeedback(null)} hitSlop={8}><Ionicons name="close" size={13} color={Colors.gray} /></Pressable>
          </View>
        )}

        {/* Hero Dashboard */}
        <View style={S.hero}>
          <View style={S.heroScoreRing}>
            <Text style={[S.heroScore, { color: homestay.latest_score > 0 ? (homestay.latest_score >= 75 ? Colors.green : homestay.latest_score >= 50 ? Colors.orange : Colors.red) : Colors.grayLight }]}>
              {homestay.latest_score > 0 ? `${homestay.latest_score}%` : '—'}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.heroName}>{homestay.name ?? 'My Homestay'}</Text>
            <Text style={S.heroOwner}>{owner.name}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {homestay.village_name && (
                <View style={S.heroChip}>
                  <Ionicons name="location-outline" size={10} color={Colors.gray} />
                  <Text style={S.heroChipText}>{homestay.village_name}</Text>
                </View>
              )}
              {homestay.status && (
                <View style={[S.heroChip, { backgroundColor: Colors.greenLight, borderColor: Colors.green }]}>
                  <Text style={[S.heroChipText, { color: Colors.green }]}>{homestay.status}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {pending.length > 0 && (
          <View style={S.pendingBanner}>
            <Ionicons name="hourglass-outline" size={14} color={Colors.orange} />
            <Text style={S.pendingBannerText}>You have {pending.length} pending change request(s) awaiting review.</Text>
          </View>
        )}

        {/* Dynamic Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
          {dynamicTabs.map(t => (
            <Pressable key={t.id} style={[S.tab, activeTab === t.id && S.tabActive]} onPress={() => setActiveTab(t.id)}>
              <Ionicons name={t.icon as any} size={12} color={activeTab === t.id ? Colors.white : Colors.gray} />
              <Text style={[S.tabText, activeTab === t.id && S.tabTextActive]}>{t.label}</Text>
              {t.hasEditable && <View style={S.editableDot} />}
            </Pressable>
          ))}
        </ScrollView>

        {/* --- OVERVIEW TAB --- */}
        {activeTab === 'overview' && (
          <View style={{ gap: 14 }}>
            <View style={S.card}>
              <Text style={S.cardTitle}>Owner & Family</Text>
              <FieldRow label="Owner Name"         value={owner.name ?? '—'}              type="Short Text" />
              <FieldRow label="Primary Mobile"     value={owner.phone ?? '—'}             type="Short Text" />
              <FieldRow label="Email"              value={owner.email ?? '—'}             type="Short Text" />
              <FieldRow label="Preferred Language" value={pf_val('Preferred Language')}   type="Short Text" />
              <FieldRow label="Other Occupation"   value={pf_val('Other Occupation')}     type="Short Text" last />
            </View>
            <View style={S.card}>
              <Text style={S.cardTitle}>Location & Governance</Text>
              <FieldRow label="Village"            value={homestay.village_name ?? '—'}          type="Short Text" />
              <FieldRow label="District"           value={pf_val('District', homestay.district ?? '—')} type="Short Text" />
              <FieldRow label="Registration No."   value={homestay.registration_number ?? '—'}   type="Short Text" />
              <FieldRow label="GPS Coordinates"    value={pf_val('GPS Coordinates (fetch or enter manually)', homestay.gps_lat ? `${homestay.gps_lat}, ${homestay.gps_lng}` : '—')} type="Short Text" last />
            </View>
          </View>
        )}

        {/* --- DYNAMIC TABS WITH ACCORDIONS --- */}
        {activeTab !== 'overview' && activeSectionData && (
          <View style={{ gap: 12 }}>
            <Text style={S.sectionMainTitle}>{activeSectionData.title}</Text>
            {activeSectionData.blocks.map((block: any, index: number) => (
              <CollapsibleBlock 
                key={block.id} 
                block={block} 
                isFirst={index === 0} 
                pendingMap={pendingMap}
                onEditField={handleOpenEdit} 
              />
            ))}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* --- FLEXIBLE FIELD-LEVEL EDIT MODAL --- */}
      <Modal
        visible={editModal}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setEditModal(false)}
      >
        <Pressable style={S.overlay} onPress={() => setEditModal(false)}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <View style={S.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={S.sheetTitle}>Request Change</Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>
                  Editing: {activeEditField?.label}
                </Text>
              </View>
              <Pressable onPress={() => setEditModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            <View style={{ padding: 20 }}>
              <Text style={S.fieldLabel}>New Value</Text>

              {/* DYNAMIC INPUT BASED ON FIELD TYPE */}
              {activeEditField?.type === 'Yes/No' ? (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                  <Pressable 
                    style={[S.toggleBtn, editValue === 'Yes' && S.toggleBtnActive]} 
                    onPress={() => setEditValue('Yes')}
                  >
                    <Text style={[S.toggleBtnText, editValue === 'Yes' && S.toggleBtnTextActive]}>Yes</Text>
                  </Pressable>
                  <Pressable 
                    style={[S.toggleBtn, editValue === 'No' && S.toggleBtnActive]} 
                    onPress={() => setEditValue('No')}
                  >
                    <Text style={[S.toggleBtnText, editValue === 'No' && S.toggleBtnTextActive]}>No</Text>
                  </Pressable>
                </View>
              ) : (
                <TextInput
                  style={[S.fieldInput, activeEditField?.type === 'Long Text' && { minHeight: 80, textAlignVertical: 'top' }]}
                  value={editValue}
                  onChangeText={setEditValue}
                  multiline={activeEditField?.type === 'Long Text'}
                  keyboardType={activeEditField?.type === 'Number' ? 'numeric' : 'default'}
                  placeholder={`Current: ${activeEditField?.value || 'Empty'}`}
                  placeholderTextColor={Colors.grayLight}
                />
              )}

              {pendingMap[activeEditField?.label] && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12 }}>
                  <Ionicons name="hourglass-outline" size={13} color={Colors.orange} />
                  <Text style={{ fontSize: 12, color: Colors.orange, fontWeight: '600' }}>
                    A request for "{pendingMap[activeEditField.label]?.requested_value}" is already pending.
                  </Text>
                </View>
              )}
            </View>

            <View style={S.sheetFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setEditModal(false)}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, (saving || editValue === activeEditField?.value) && { opacity: 0.7 }]}
                onPress={handleSubmitChange}
                disabled={saving || editValue === activeEditField?.value}
              >
                {saving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>Submit Change</Text>
                }
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </AppShell>
  );
}

// ==========================================
// 5. STYLES
// ==========================================
const S = StyleSheet.create({
  feedback:       { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 12, marginBottom: 14 },
  feedbackText:   { flex: 1, fontSize: 13, fontWeight: '600' },

  hero:           { flexDirection: 'row', gap: 16, backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 18, marginBottom: 16, alignItems: 'flex-start' },
  heroScoreRing:  { width: 72, height: 72, borderRadius: 36, borderWidth: 5, borderColor: Colors.orange, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  heroScore:      { fontSize: 16, fontWeight: '900' },
  heroName:       { fontSize: 18, fontWeight: '900', color: Colors.dark },
  heroOwner:      { fontSize: 13, color: Colors.gray, marginTop: 2 },
  heroChip:       { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  heroChipText:   { fontSize: 10, fontWeight: '600', color: Colors.gray },

  pendingBanner:     { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orangeLight, borderRadius: 10, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: Colors.orange + '40' },
  pendingBannerText: { fontSize: 13, color: Colors.orange, fontWeight: '600', flex: 1 },

  tab:            { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  tabActive:      { backgroundColor: Colors.orange, borderColor: Colors.orange },
  tabText:        { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabTextActive:  { color: Colors.white },
  editableDot:    { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.orange, marginLeft: 2 },

  sectionMainTitle: { fontSize: 15, fontWeight: '800', color: Colors.dark, marginVertical: 4, marginLeft: 4 },
  
  // Accordion Styles
  accordionContainer: { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  accordionHeader:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: Colors.white },
  accordionTitle:     { fontSize: 13, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase', letterSpacing: 0.4 },
  accordionContent:   { paddingHorizontal: 16, paddingBottom: 16, paddingTop: 0, borderTopWidth: 1, borderTopColor: Colors.bg },

  // For overview cards
  card:           { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, padding: 16, marginBottom: 0 },
  cardTitle:      { fontSize: 13, fontWeight: '800', color: Colors.dark, marginBottom: 14, textTransform: 'uppercase', letterSpacing: 0.4 },

  row:            { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  rowLabel:       { fontSize: 13, color: Colors.gray, flex: 1, paddingTop: 2 },
  rowValue:       { fontSize: 13, fontWeight: '700', color: Colors.dark, textAlign: 'right' },
  
  inlineEditBtn:  { padding: 6, backgroundColor: Colors.orangeLight, borderRadius: 6, marginLeft: 4 },

  yesNoBadge:     { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  yesNoBadgeText: { fontSize: 11, fontWeight: '700' },

  overlay:        { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet:          { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 400, overflow: 'hidden' },
  sheetHeader:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  sheetTitle:     { fontSize: 17, fontWeight: '800', color: Colors.dark },
  sheetFooter:    { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border },

  fieldLabel:     { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  fieldInput:     { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 14, fontSize: 14, color: Colors.dark, backgroundColor: Colors.bg, marginTop: 4 },
  
  // Toggle buttons for Yes/No
  toggleBtn:      { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  toggleBtnActive:{ backgroundColor: Colors.orange, borderColor: Colors.orange },
  toggleBtnText:  { fontSize: 14, fontWeight: '700', color: Colors.gray },
  toggleBtnTextActive: { color: Colors.white },
});