import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, Modal, Pressable,
  RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import ChangeRequestsTab from '../../components/ChangeRequestsTab';
import { Colors } from '../../constants/Theme';
import { BASE_URL } from '../../src/api/client';
import {
  fetchAssessorHomestayById,
  updateAssessorActionStatus,
} from '../../src/api/service';
import { getDB } from '../../src/db';
import { getHomestays } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { getToken } from '../../src/storage/secureStore';
import { globalStyles } from '../../styles/globalStyles';

// ── Types ───────────────────────────────────────────────────────
interface Block    { id: number; title: string; fields: Field[]; }
interface Section  { id: number; title: string; score: number | null; blocks: Block[]; }
interface Field    { label: string; type: string; value: string | null; score: number | null; }
interface Assessment {
  id: number; assessment_number: string; assessment_type: string;
  status: string; overall_score: number; score_band: string;
  submitted_at: string; created_at: string; form_title: string;
  assessor_name: string; assessor_notes: string; recommendation: string;
  visit_mode: string; gps_lat: string; gps_lng: string;
  reassessment_flag: number; reassessment_reason: string;
  sections: Section[]; media: Media[];
}
interface Media    { id: number; url: string; field_label: string; media_type: string; gps_lat?: string; }
interface Action   { id: number; action_point: string; action_type: string; action_owner: string; status: string; due_date: string; }
interface Training { id: number; batch_code: string; batch_title: string; training_status: string; attendance_days: number; total_days: number; start_date: string; end_date: string; }

// ── Helpers ─────────────────────────────────────────────────────
const scoreColor = (s: number) =>
  s >= 75 ? Colors.green : s >= 50 ? Colors.yellow : s > 0 ? Colors.orange : Colors.grayLight;

const statusBadge = (s: string) => {
  const m: Record<string, { bg: string; fg: string }> = {
    'Submitted':    { bg: Colors.blueLight,   fg: Colors.blue   },
    'Under Review': { bg: Colors.yellowLight, fg: Colors.yellow },
    'Approved':     { bg: Colors.greenLight,  fg: Colors.green  },
    'Rejected':     { bg: Colors.redLight,    fg: Colors.red    },
  };
  return m[s] ?? { bg: Colors.bg, fg: Colors.gray };
};

const actionStatusColor = (s: string) => {
  if (s === 'completed')   return { bg: Colors.greenLight,  fg: Colors.green  };
  if (s === 'in_progress') return { bg: Colors.blueLight,   fg: Colors.blue   };
  if (s === 'overdue')     return { bg: Colors.redLight,    fg: Colors.red    };
  return { bg: Colors.orangeLight, fg: Colors.orange };
};

const isMediaField = (type: string) =>
  ['Live Photo', 'GPS + Photo', 'Photo', 'Video', 'File Upload'].includes(type);

const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const ACTION_STATUSES = ['pending', 'in_progress', 'completed', 'overdue'];

// Actions tab shows when:
// 1. Homestay is assigned to at least one training batch, AND
// 2. The latest approved/reviewed assessment recommends Handholding or HHSF
const shouldShowActions = (homestay: any, training: Training[], assessments: any[]): boolean => {
  // Condition 1 — must be enrolled in a training batch
  const hasTraining = training.length > 0;
  if (!hasTraining) return false;

  // Condition 2 — latest non-draft assessment with a recommendation
  const reviewed = assessments
    .filter((a: any) => a.recommendation && a.status !== 'Draft')
    .sort((a: any, b: any) => new Date(b.submitted_at ?? b.created_at).getTime() - new Date(a.submitted_at ?? a.created_at).getTime());

  if (reviewed.length === 0) return false;

  const rec = (reviewed[0].recommendation ?? '').toLowerCase();
  return (
    rec === 'recommend for handholding' ||
    rec === 'recommend under hhsf'
  );
};

// ── Component ───────────────────────────────────────────────────
export default function AssessorHomestayProfile() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const homestayId = Number(id);
  const { isOnline } = useNetwork();

  const [data,          setData]          = useState<any>(null);
  const [fromCache,     setFromCache]     = useState(false);
  const [loading,       setLoading]       = useState(true);
  const [refreshing,    setRefreshing]    = useState(false);
  const [feedback,      setFeedback]      = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [exporting,     setExporting]     = useState(false);

  const [activeTab, setActiveTab] = useState<'overview' | 'assessments' | 'evidence' | 'actions' | 'changes' | 'training'>('overview');
  const [statusPicker,  setStatusPicker]  = useState<Action | null>(null);
  const [updatingAction, setUpdatingAction] = useState<number | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setFromCache(false);
    try {
      if (isOnline !== false) {
        const res = await fetchAssessorHomestayById(homestayId);
        setData(res.data);
      } else {
        throw new Error('offline');
      }
    } catch {
      // ── Offline fallback: use the list-shape entry from cache ──
      try {
        const db = await getDB();
        const cached = await getHomestays(db);
        const found = cached.find((h: any) => h.id === homestayId);
        if (found) {
          setData(found);
          setFromCache(true);
          // Restrict to overview only — rich tabs need full server data
          setActiveTab('overview');
        } else {
          setFeedback({ type: 'error', msg: 'Homestay not available offline.' });
        }
      } catch {
        setFeedback({ type: 'error', msg: 'Failed to load homestay.' });
      }
    } finally { setLoading(false); setRefreshing(false); }
  }, [homestayId, isOnline]);

  useEffect(() => { load(); }, [load]);

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const token = await getToken();
      const res   = await fetch(`${BASE_URL}/api/assessor/homestays/${homestayId}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const html = await res.text();
      const blob = new Blob([html], { type: 'text/html' });
      const url  = URL.createObjectURL(blob);
      const win  = window.open(url, '_blank');
      if (win) { win.onload = () => { win.print(); URL.revokeObjectURL(url); }; }
      setFeedback({ type: 'success', msg: 'Report opened for printing / save as PDF.' });
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Export failed.' });
    } finally { setExporting(false); }
  };

  const handleActionStatus = async (action: Action, newStatus: string) => {
    setUpdatingAction(action.id);
    setStatusPicker(null);
    try {
      await updateAssessorActionStatus(action.id, newStatus);
      setData((prev: any) => ({
        ...prev,
        actions: prev.actions.map((a: Action) => a.id === action.id ? { ...a, status: newStatus } : a),
      }));
      setFeedback({ type: 'success', msg: `Action marked ${newStatus}.` });
      setTimeout(() => setFeedback(null), 3000);
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Update failed.' });
    } finally { setUpdatingAction(null); }
  };

  if (loading) return (
    <AppShell currentRole="assessor">
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.teal} size="large" />
      </View>
    </AppShell>
  );

  if (!data) return (
    <AppShell currentRole="assessor">
      <View style={globalStyles.emptyState}>
        <Ionicons name="warning-outline" size={44} color={Colors.red} />
        <Text style={globalStyles.emptyTitle}>Homestay not found</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: Colors.teal, fontWeight: '700', marginTop: 12 }}>← Go Back</Text>
        </Pressable>
      </View>
    </AppShell>
  );

  const { homestay, profile_fields: pf = {}, assessments, actions, training, evidence } = data;
  const showActionsTab = shouldShowActions(homestay, training, assessments);

  const TABS = [
    { id: 'overview',    label: 'Overview',                           icon: 'home-outline'           },
    { id: 'assessments', label: `Assessments (${assessments.length})`, icon: 'clipboard-outline'      },
    { id: 'evidence',    label: `Evidence (${evidence.length})`,      icon: 'images-outline'         },
    ...(showActionsTab ? [{ id: 'actions', label: `Actions (${actions.length})`, icon: 'checkmark-done-outline' }] : []),
    { id: 'changes',     label: `Changes`,                                icon: 'create-outline'         },
    { id: 'training',    label: `Training (${training.length})`,      icon: 'school-outline'         },
  ] as const;

  return (
    <AppShell currentRole="assessor">
      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.teal} />}
      >
        {/* Back + Export */}
        <View style={S.topBar}>
          <Pressable style={S.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={15} color={Colors.dark} />
            <Text style={S.backBtnText}>My Homestays</Text>
          </Pressable>
          <Pressable style={[globalStyles.btn, globalStyles.btnOutline, exporting && { opacity: 0.6 }]}
            onPress={handleExportPdf} disabled={exporting}>
            {exporting ? <ActivityIndicator size="small" color={Colors.dark} />
              : <Ionicons name="download-outline" size={14} color={Colors.dark} />}
            <Text style={globalStyles.btnOutlineText}>Export PDF</Text>
          </Pressable>
        </View>

        {/* Feedback */}
        {feedback && (
          <View style={[S.feedback, { backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight }]}>
            <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={14} color={feedback.type === 'success' ? Colors.green : Colors.red} />
            <Text style={[S.feedbackTxt, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>{feedback.msg}</Text>
            <Pressable onPress={() => setFeedback(null)} hitSlop={8}><Ionicons name="close" size={13} color={feedback.type === 'success' ? Colors.green : Colors.red} /></Pressable>
          </View>
        )}

        {/* Hero */}
        <View style={S.hero}>
          <View style={[S.scoreRing, { borderColor: scoreColor(homestay.latest_score) }]}>
            <Text style={[S.scoreRingVal, { color: scoreColor(homestay.latest_score) }]}>
              {homestay.latest_score > 0 ? `${Math.round(homestay.latest_score)}%` : '—'}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={S.heroName}>{homestay.name}</Text>
            <Text style={S.heroSub}>{homestay.owner_name} · {homestay.registration_number ?? ''}</Text>
            <View style={S.heroChips}>
              {homestay.village_name ? <Chip icon="location-outline"  label={homestay.village_name} /> : null}
              {homestay.cluster_name ? <Chip icon="layers-outline"    label={homestay.cluster_name} /> : null}
              {homestay.score_band   ? (
                <View style={[S.bandPill, { backgroundColor: scoreColor(homestay.latest_score) + '20', borderColor: scoreColor(homestay.latest_score) }]}>
                  <Text style={[S.bandPillText, { color: scoreColor(homestay.latest_score) }]}>{homestay.score_band}</Text>
                </View>
              ) : null}
              {Number(homestay.reassessment_flag) === 1 && (
                <View style={[S.bandPill, { backgroundColor: Colors.redLight, borderColor: Colors.red }]}>
                  <Ionicons name="refresh-circle-outline" size={10} color={Colors.red} />
                  <Text style={[S.bandPillText, { color: Colors.red }]}>Reassessment Due</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {/* Tabs */}
        {fromCache && (
          <View style={S.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={14} color={Colors.orange} />
            <Text style={S.offlineBannerText}>Offline — showing cached overview only. Connect to view assessments, evidence, actions and training.</Text>
          </View>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
          {TABS.map(t => {
            const isDisabledOffline = fromCache && t.id !== 'overview';
            return (
              <Pressable
                key={t.id}
                style={[S.tabBtn, activeTab === t.id && S.tabBtnActive, isDisabledOffline && { opacity: 0.35 }]}
                onPress={() => { if (!isDisabledOffline) { setActiveTab(t.id as any); } }}
              >
                <Ionicons name={t.icon as any} size={13} color={activeTab === t.id ? Colors.white : Colors.gray} />
                <Text style={[S.tabBtnText, activeTab === t.id && S.tabBtnTextActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* ══ OVERVIEW ══════════════════════════════════════════ */}
        {activeTab === 'overview' && (
          <View style={{ gap: 14 }}>

            {/* 1. Owner & Family */}
            <View style={S.card}>
              <Text style={S.cardTitle}>Owner & Family Details</Text>
              <InfoRow label="Owner Name"           value={homestay.owner_name ?? pf['Owner Name'] ?? '—'} />
              <InfoRow label="Gender"               value={pf['Owner Gender'] ?? '—'} />
              <InfoRow label="Age Group"            value={pf['Owner Age Group'] ?? '—'} />
              <InfoRow label="Primary Contact"      value={homestay.contact ?? pf['Primary Mobile'] ?? '—'} />
              <InfoRow label="Alternate Contact"    value={pf['Alternate Mobile'] ?? '—'} />
              <InfoRow label="Preferred Language"   value={pf['Preferred Language'] ?? '—'} />
              <InfoRow label="Literacy Level"       value={pf['Literacy Level'] ?? '—'} />
              <InfoRow label="Family Involved"      value={pf['Family Members Involved in Homestay'] ?? '—'} />
              <InfoRow label="Other Occupation"     value={pf['Other Occupation'] ?? '—'} last />
            </View>

            {/* 2. Property & Rooms */}
            <View style={S.card}>
              <Text style={S.cardTitle}>Property & Rooms</Text>
              <InfoRow label="Registration No."     value={homestay.registration_number ?? pf['Registration / Licence No.'] ?? '—'} />
              <InfoRow label="Total Guest Rooms"    value={pf['Total Guest Rooms'] ?? (homestay.room_count ? String(homestay.room_count) : '—')} />
              <InfoRow label="Total Bed Capacity"   value={pf['Total Bed Capacity'] ?? '—'} />
              <InfoRow label="Attached WC Rooms"    value={pf['Attached Washroom Rooms'] ?? '—'} />
              <InfoRow label="Shared WC Rooms"      value={pf['Shared Washroom Rooms'] ?? '—'} />
              <InfoRow label="Construction Type"    value={pf['Construction Type'] ?? '—'} />
              <InfoRow label="Structural Condition" value={pf['Structural Condition'] ?? '—'} />
              <InfoRow label="Renovation Done?"     value={pf['Renovation Done?'] ?? '—'} last />
            </View>

            {/* 3. Address & Location */}
            <View style={S.card}>
              <Text style={S.cardTitle}>Address & Location</Text>
              <InfoRow label="Village"          value={homestay.village_name ?? pf['Village / Ward'] ?? '—'} />
              <InfoRow label="Block / Tehsil"   value={pf['Block / Tehsil'] ?? '—'} />
              <InfoRow label="District"         value={homestay.district ?? pf['District'] ?? '—'} />
              <InfoRow label="Cluster"          value={homestay.cluster_name ?? '—'} />
              <InfoRow label="Nearest Landmark" value={pf['Nearest Landmark'] ?? '—'} />
              <InfoRow label="Altitude"         value={pf['Altitude (approx.)'] ?? '—'} />
              <InfoRow label="Road Access"      value={pf['Road Access Type'] ?? '—'} last />
              {(homestay.gps_lat || homestay.gps_lng) && (
                <Pressable style={S.mapsBtn} onPress={() => {
                  const url = `https://maps.google.com/?q=${homestay.gps_lat},${homestay.gps_lng}`;
                  if (typeof window !== 'undefined') window.open(url, '_blank');
                }}>
                  <Ionicons name="location" size={14} color={Colors.teal} />
                  <Text style={S.mapsBtnText}>{homestay.gps_lat}, {homestay.gps_lng} — Open in Maps</Text>
                </Pressable>
              )}
            </View>

            {/* 4. Operations & Booking */}
            <View style={S.card}>
              <Text style={S.cardTitle}>Operations & Booking</Text>
              <InfoRow label="Operating Season"       value={pf['Operating Season'] ?? '—'} />
              <InfoRow label="Peak Season Months"     value={pf['Peak Season Months'] ?? '—'} />
              <InfoRow label="Check-in Time"          value={pf['Check-in Time'] ?? '—'} />
              <InfoRow label="Check-out Time"         value={pf['Check-out Time'] ?? '—'} />
              <InfoRow label="Advance Booking?"       value={pf['Advance Booking Required?'] ?? '—'} />
              <InfoRow label="Max Simultaneous Guests" value={pf['Maximum Simultaneous Guests'] ?? '—'} />
              <InfoRow label="Operational Status"     value={homestay.operational_stage ?? pf['Current Operational Status'] ?? '—'} last />
            </View>

            {/* 5. Compliance & Safety */}
            <View style={S.card}>
              <Text style={S.cardTitle}>Compliance & Safety</Text>
              <InfoRow label="Signboard Present?"          value={pf['Signboard Present?'] ?? '—'} />
              <InfoRow label="Visitor Register?"           value={pf['Visitor Register Maintained?'] ?? '—'} />
              <InfoRow label="Tariff Card Displayed?"      value={pf['Tariff / Pricing Card Displayed?'] ?? '—'} />
              <InfoRow label="First Aid Kit?"              value={pf['First aid kit present and accessible'] ?? '—'} />
              <InfoRow label="Fire Extinguisher?"          value={pf['Fire extinguisher present'] ?? '—'} />
              <InfoRow label="Emergency Exit Marked?"      value={pf['Emergency exit or evacuation route marked'] ?? '—'} />
              <InfoRow label="Safe Drinking Water?"        value={pf['Safe drinking water arrangement for guests'] ?? '—'} />
              <InfoRow label="No Exposed Wiring?"          value={pf['No exposed wiring visible'] ?? '—'} last />
            </View>

            {/* 6. Digital Presence (conditional) */}
            {(pf['Google Maps Listed?'] || pf['Booking.com Listed?'] || pf['Primary Booking Channel']) && (
              <View style={S.card}>
                <Text style={S.cardTitle}>Digital Presence & Market</Text>
                <InfoRow label="Google Maps Listed?"    value={pf['Google Maps Listed?'] ?? '—'} />
                <InfoRow label="Booking.com Listed?"    value={pf['Booking.com Listed?'] ?? '—'} />
                <InfoRow label="Airbnb Listed?"         value={pf['Airbnb Listed?'] ?? '—'} />
                <InfoRow label="WhatsApp Business?"     value={pf['WhatsApp Business Account?'] ?? '—'} />
                <InfoRow label="Instagram / Social?"    value={pf['Instagram / Social Media?'] ?? '—'} />
                <InfoRow label="Primary Booking Channel" value={pf['Primary Booking Channel'] ?? '—'} last />
              </View>
            )}

            {/* 7. Assessor Recommendations (conditional) */}
            {(pf['Key Strengths of This Homestay'] || pf['Critical Gaps & Issues to Address'] || pf['Operational Status Recommendation']) && (
              <View style={S.card}>
                <Text style={S.cardTitle}>Assessor Recommendations</Text>
                <InfoRow label="Status Recommendation"  value={pf['Operational Status Recommendation'] ?? '—'} />
                <InfoRow label="6-Month Support?"       value={pf['Recommend for 6-Month Support Programme?'] ?? '—'} />
                <InfoRow label="Training Priority"      value={pf['Training Priority'] ?? '—'} last />
                {pf['Key Strengths of This Homestay'] && (
                  <View style={[S.notesBox, { borderLeftColor: Colors.green, marginTop: 10 }]}>
                    <Text style={[S.notesLabel, { color: Colors.green }]}>KEY STRENGTHS</Text>
                    <Text style={S.notesText}>{pf['Key Strengths of This Homestay']}</Text>
                  </View>
                )}
                {pf['Critical Gaps & Issues to Address'] && (
                  <View style={[S.notesBox, { borderLeftColor: Colors.red, backgroundColor: Colors.redLight, marginTop: 10 }]}>
                    <Text style={[S.notesLabel, { color: Colors.red }]}>CRITICAL GAPS</Text>
                    <Text style={S.notesText}>{pf['Critical Gaps & Issues to Address']}</Text>
                  </View>
                )}
                {pf['Recommended Action Points (numbered list)'] && (
                  <View style={[S.notesBox, { borderLeftColor: Colors.orange, backgroundColor: Colors.orangeLight, marginTop: 10 }]}>
                    <Text style={[S.notesLabel, { color: Colors.orange }]}>RECOMMENDED ACTIONS</Text>
                    <Text style={S.notesText}>{pf['Recommended Action Points (numbered list)']}</Text>
                  </View>
                )}
              </View>
            )}

            {/* 8. Assigned Personnel */}
            <View style={S.card}>
              <Text style={S.cardTitle}>Assigned Personnel</Text>
              <InfoRow label="Assessor"      value={homestay.assessor_name ?? '—'} />
              <InfoRow label="Mentor"        value={homestay.mentor_name ?? '—'} last />
            </View>

            {/* 9. Village Governance */}
            {(homestay.sarpanch_name || homestay.coordinator_name) && (
              <View style={S.card}>
                <Text style={S.cardTitle}>Village Governance & Contacts</Text>
                {homestay.sarpanch_name    && <InfoRow label="Nambardar / Sarpanch" value={homestay.sarpanch_name} />}
                {homestay.sarpanch_contact && <InfoRow label="Nambardar Contact"    value={homestay.sarpanch_contact} />}
                {homestay.coordinator_name && <InfoRow label="Village Resource Person" value={homestay.coordinator_name} last />}
              </View>
            )}

          </View>
        )}

        {/* ══ ASSESSMENTS ═══════════════════════════════════════ */}
        {activeTab === 'assessments' && (
          <View style={{ gap: 10 }}>
            {assessments.length === 0 ? (
              <EmptyState icon="clipboard-outline" title="No assessments yet" />
            ) : assessments.map((a: Assessment) => {
              const sb = statusBadge(a.status);
              return (
                <Pressable
                  key={a.id}
                  style={S.asmCard}
                  onPress={() => router.push({
                    pathname: '/assessor/view-assessment' as any,
                    params: { assessmentId: String(a.id), assessmentNumber: a.assessment_number, homestayName: homestay.name },
                  })}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={S.asmNumber}>{a.assessment_number}</Text>
                    <Text style={S.asmMeta}>{a.assessment_type} · {a.form_title} · {fmtDate(a.submitted_at)}</Text>
                    <Text style={S.asmMeta}>{a.assessor_name}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    {a.overall_score > 0 && (
                      <Text style={[S.asmScore, { color: scoreColor(a.overall_score) }]}>{a.overall_score}%</Text>
                    )}
                    <View style={[S.smBadge, { backgroundColor: sb.bg }]}>
                      <Text style={[S.smBadgeText, { color: sb.fg }]}>{a.status}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.teal }}>View Assessment</Text>
                      <Ionicons name="chevron-forward" size={13} color={Colors.teal} />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* ══ EVIDENCE ═════════════════════════════════════════ */}
        {activeTab === 'evidence' && (
          evidence.length === 0 ? <EmptyState icon="images-outline" title="No evidence uploaded" /> : (
            <View style={S.evidenceGrid}>
              {evidence.map((m: Media) => (
                <View key={m.id} style={S.evidenceCard}>
                  {m.url ? (
                    <Image source={{ uri: m.url }} style={S.evidenceImg} resizeMode="cover" />
                  ) : (
                    <View style={[S.evidenceImg, { backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' }]}>
                      <Ionicons name="document-outline" size={24} color={Colors.grayLight} />
                    </View>
                  )}
                  <View style={{ padding: 8 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.dark }} numberOfLines={1}>
                      {m.field_label ?? m.media_type ?? 'Photo'}
                    </Text>
                    {m.gps_lat && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 }}>
                        <Ionicons name="location-outline" size={9} color={Colors.teal} />
                        <Text style={{ fontSize: 9, color: Colors.teal, fontWeight: '600' }}>GPS</Text>
                      </View>
                    )}
                  </View>
                </View>
              ))}
            </View>
          )
        )}

        {/* ══ ACTIONS ══════════════════════════════════════════ */}
        {activeTab === 'actions' && (
          actions.length === 0 ? <EmptyState icon="checkmark-done-outline" title="No action points assigned" /> : (
            <View style={{ gap: 10 }}>
              {actions.map((a: Action) => {
                const ac = actionStatusColor(a.status);
                const isUpdating = updatingAction === a.id;
                return (
                  <View key={a.id} style={S.card}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={S.actionTitle}>{a.action_point}</Text>
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                          {a.action_type  && <Text style={S.actionMeta}>{a.action_type}</Text>}
                          {a.action_owner && <Text style={S.actionMeta}>· {a.action_owner}</Text>}
                          {a.due_date     && <Text style={[S.actionMeta, a.status === 'overdue' && { color: Colors.red }]}>· Due {fmtDate(a.due_date)}</Text>}
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <View style={[S.smBadge, { backgroundColor: ac.bg }]}>
                          <Text style={[S.smBadgeText, { color: ac.fg }]}>{a.status.replace('_', ' ')}</Text>
                        </View>
                        {isUpdating ? (
                          <ActivityIndicator size="small" color={Colors.teal} />
                        ) : (
                          <Pressable style={S.updateBtn} onPress={() => setStatusPicker(a)}>
                            <Text style={S.updateBtnText}>Update</Text>
                            <Ionicons name="chevron-down" size={11} color={Colors.teal} />
                          </Pressable>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )
        )}

        {/* ══ CHANGES ════════════════════════════════════ */}
        {activeTab === 'changes' && (
          <ChangeRequestsTab homestayId={homestayId} role="assessor" />
        )}

        {/* ══ TRAINING ════════════════════════════════════════ */}
        {activeTab === 'training' && (
          training.length === 0 ? <EmptyState icon="school-outline" title="No training records" /> : (
            <View style={{ gap: 10 }}>
              {training.map((t: Training) => {
                const attPct = t.total_days > 0 ? Math.round((t.attendance_days / t.total_days) * 100) : 0;
                return (
                  <View key={t.id} style={S.card}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
                      <View>
                        <Text style={S.cardTitle}>{t.batch_title}</Text>
                        <Text style={S.asmMeta}>{t.batch_code} · {fmtDate(t.start_date)} – {fmtDate(t.end_date)}</Text>
                      </View>
                      <View style={[S.smBadge, { backgroundColor: Colors.tealLight }]}>
                        <Text style={[S.smBadgeText, { color: Colors.teal }]}>{(t.training_status ?? '').replace('_', ' ')}</Text>
                      </View>
                    </View>
                    <InfoRow label="Attendance" value={`${t.attendance_days} / ${t.total_days} days (${attPct}%)`} />
                    {/* Attendance bar */}
                    <View style={{ height: 6, backgroundColor: Colors.bg, borderRadius: 3, marginTop: 8, overflow: 'hidden' }}>
                      <View style={{ height: 6, width: `${attPct}%` as any, backgroundColor: attPct >= 75 ? Colors.green : attPct >= 50 ? Colors.orange : Colors.red, borderRadius: 3 }} />
                    </View>
                  </View>
                );
              })}
            </View>
          )
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Action Status Picker Modal */}
      <Modal visible={!!statusPicker} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <Pressable style={S.overlay} onPress={() => setStatusPicker(null)} />
        <View style={S.overlayWrapper} pointerEvents="box-none">
          <Pressable style={S.pickerSheet} onPress={() => {}}>
            <View style={S.pickerHeader}>
              <Text style={S.pickerTitle}>Update Action Status</Text>
              <Pressable onPress={() => setStatusPicker(null)} hitSlop={8}>
                <Ionicons name="close" size={20} color={Colors.gray} />
              </Pressable>
            </View>
            {statusPicker && (
              <Text style={{ fontSize: 12, color: Colors.gray, paddingHorizontal: 16, paddingBottom: 10 }} numberOfLines={2}>
                {statusPicker.action_point}
              </Text>
            )}
            {ACTION_STATUSES.map(s => {
              const ac = actionStatusColor(s);
              const isCurrent = statusPicker?.status === s;
              return (
                <Pressable key={s} style={[S.pickerOption, isCurrent && { backgroundColor: ac.bg }]}
                  onPress={() => statusPicker && handleActionStatus(statusPicker, s)}>
                  <View style={[S.pickerDot, { backgroundColor: ac.fg }]} />
                  <Text style={[S.pickerOptionText, isCurrent && { fontWeight: '800', color: ac.fg }]}>
                    {s.replace('_', ' ').charAt(0).toUpperCase() + s.replace('_', ' ').slice(1)}
                  </Text>
                  {isCurrent && <Ionicons name="checkmark-circle" size={16} color={ac.fg} />}
                </Pressable>
              );
            })}
          </Pressable>
        </View>
      </Modal>
    </AppShell>
  );
}

// ── Small components ────────────────────────────────────────────
const Chip = ({ icon, label }: { icon: any; label: string }) => (
  <View style={S.chip}>
    <Ionicons name={icon} size={10} color={Colors.gray} />
    <Text style={S.chipText}>{label}</Text>
  </View>
);

const InfoRow = ({ label, value, last }: { label: string; value: string; last?: boolean }) => (
  <View style={[S.infoRow, last && { borderBottomWidth: 0 }]}>
    <Text style={S.infoLabel}>{label}</Text>
    <Text style={S.infoValue} numberOfLines={3}>{value}</Text>
  </View>
);

const EmptyState = ({ icon, title }: { icon: any; title: string }) => (
  <View style={globalStyles.emptyState}>
    <Ionicons name={icon} size={44} color={Colors.grayLight} />
    <Text style={globalStyles.emptyTitle}>{title}</Text>
  </View>
);

// ── Styles ──────────────────────────────────────────────────────
const S = StyleSheet.create({
  topBar:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  backBtn:     { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, alignSelf: 'flex-start' },
  backBtnText: { fontSize: 12, fontWeight: '600', color: Colors.dark },
  feedback:    { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 12, marginBottom: 14 },
  feedbackTxt: { flex: 1, fontSize: 13, fontWeight: '600' },
  hero:        { flexDirection: 'row', gap: 16, backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, padding: 18, marginBottom: 16, alignItems: 'flex-start' },
  scoreRing:   { width: 72, height: 72, borderRadius: 36, borderWidth: 5, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  scoreRingVal:{ fontSize: 16, fontWeight: '900' },
  heroName:    { fontSize: 18, fontWeight: '900', color: Colors.dark },
  heroSub:     { fontSize: 12, color: Colors.gray, marginTop: 2 },
  heroChips:   { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip:        { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  chipText:    { fontSize: 10, fontWeight: '600', color: Colors.gray },
  bandPill:    { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  bandPillText:{ fontSize: 10, fontWeight: '700' },
  offlineBanner:     { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orangeLight, borderWidth: 1, borderColor: Colors.orange, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 12 },
  offlineBannerText: { fontSize: 12, color: Colors.orange, fontWeight: '600', flex: 1, lineHeight: 18 },
  tabBtn:           { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 99 },
  tabBtnActive:     { backgroundColor: Colors.teal, borderColor: Colors.teal },
  tabBtnText:       { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabBtnTextActive: { color: Colors.white },
  card:        { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, padding: 16 },
  cardTitle:   { fontSize: 13, fontWeight: '800', color: Colors.dark, marginBottom: 12 },
  infoRow:     { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  infoLabel:   { fontSize: 12, color: Colors.gray, flex: 1 },
  infoValue:   { fontSize: 12, fontWeight: '700', color: Colors.dark, textAlign: 'right', flex: 1, marginLeft: 16 },
  mapsBtn:     { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, padding: 10, backgroundColor: Colors.tealLight, borderRadius: 8 },
  mapsBtnText: { fontSize: 12, fontWeight: '600', color: Colors.teal, flex: 1 },
  asmCard:     { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  asmNumber:   { fontSize: 14, fontWeight: '800', color: Colors.dark },
  asmMeta:     { fontSize: 11, color: Colors.gray, marginTop: 3 },
  asmScore:    { fontSize: 18, fontWeight: '900' },
  smBadge:     { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  smBadgeText: { fontSize: 10, fontWeight: '700' },
  scoreRingSmall:    { width: 54, height: 54, borderRadius: 27, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  scoreRingSmallVal: { fontSize: 13, fontWeight: '900' },
  sectionTab:          { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTabActive:    { backgroundColor: Colors.teal, borderColor: Colors.teal },
  sectionTabText:      { fontSize: 12, fontWeight: '600', color: Colors.gray, maxWidth: 140 },
  sectionTabTextActive:{ color: Colors.white },
  sectionScorePill:    { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  sectionScorePillText:{ fontSize: 10, fontWeight: '700' },
  fieldRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 10 },
  fieldBorder: { borderBottomWidth: 1, borderBottomColor: Colors.bg },
  fieldLabel:  { fontSize: 13, color: Colors.dark, fontWeight: '600', flexWrap: 'wrap' },
  fieldType:   { fontSize: 10, color: Colors.grayLight, marginTop: 2 },
  notesBox:    { backgroundColor: Colors.bg, borderLeftWidth: 3, borderLeftColor: Colors.teal, padding: 12, borderRadius: 4, marginTop: 12 },
  notesLabel:  { fontSize: 9, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  notesText:   { fontSize: 13, color: Colors.dark, lineHeight: 18 },
  evidenceGrid:{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  evidenceCard:{ width: 140, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, overflow: 'hidden' },
  evidenceImg: { width: '100%', height: 100 },
  actionTitle: { fontSize: 13, fontWeight: '600', color: Colors.dark, lineHeight: 18 },
  actionMeta:  { fontSize: 11, color: Colors.gray },
  updateBtn:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  updateBtnText: { fontSize: 12, fontWeight: '700', color: Colors.teal },
  overlay:        { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  overlayWrapper: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', padding: 32 },
  pickerSheet:    { backgroundColor: Colors.white, borderRadius: 14, width: '100%', maxWidth: 360, overflow: 'hidden' },
  pickerHeader:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  pickerTitle:    { fontSize: 15, fontWeight: '800', color: Colors.dark },
  pickerOption:   { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  pickerDot:      { width: 10, height: 10, borderRadius: 5 },
  pickerOptionText: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.dark },
  blockHeader: { backgroundColor: Colors.bg, paddingHorizontal: 0, paddingVertical: 8, marginTop: 4, marginBottom: 2, borderTopWidth: 1, borderTopColor: Colors.border },
  blockTitle:  { fontSize: 11, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
});