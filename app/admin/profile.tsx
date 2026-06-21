import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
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
  View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import ChangeRequestsTab from '../../components/ChangeRequestsTab';
import { Colors } from '../../constants/Theme';
import { apiRequest } from '../../src/api/client';
import {
  addHomestaySupport,
  assignAssessorToHomestay,
  assignHomestayTraining,
  assignTicket,
  fetchAIReview,
  fetchAssessors,
  fetchHomestayProfile,
  fetchTicketThread,
  fetchTrainingBatches,
  replyToTicket,
  resolveTicket,
  runAIReview,
  updateHomestayStatus,
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────
type ModalType =
  | 'none' | 'assign_mentor' | 'assign_training'
  | 'mentor_action' | 'update_status' | 'schedule_visit'
  | 'export' | 'review_evidence'
  | 'support_detail' | 'ticket_detail';

const TABS = [
  { id: 'basic', label: 'Basic Profile' },
  { id: 'amenities', label: 'Amenities' },
  { id: 'experiences', label: 'Experiences' },
  { id: 'assessment', label: 'Assessments' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'training', label: 'Training' },
  { id: 'support', label: '6-Month Support' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'changes', label: 'Owner Changes' },
];

const NEW_STATUSES = [
  'Recommended For HHSF',
  'Market Ready',
  'Training Assigned',
  'Non operational',
  'Pending Assessment',
  'Not Ready',
];

// Status → DB value map (mirrors HomestayController)
const STATUS_DB_MAP: Record<string, string> = {
  'Recommended For HHSF': 'Recommend for Holistic Homestay Support Framework',
  'Market Ready': 'Market Ready',
  'Training Assigned': 'Training Assigned',
  'Non operational': 'Non-operational',
  'Pending Assessment': 'Pending',
  'Not Ready': 'Not Ready',
};

const ACTION_OWNERS = ['owner', 'mentor', 'assessor', 'admin'];
const MODES = ['Physical', 'Online', 'Hybrid'];
const VISIT_MODES = ['Field Visit', 'Phone Call', 'Video Call', 'WhatsApp'];

const scoreBandColor = (band: string) => {
  if (band === 'Recommend for Holistic Homestay Support Framework') return Colors.green;
  if (band === 'Market Ready') return Colors.green;
  if (band === 'Minor Fix') return Colors.blue;
  if (band === 'Moderate Support') return Colors.yellow;
  if (band === 'Major Intervention') return Colors.orange;
  if (band === 'Not Ready') return Colors.red;
  return Colors.gray;
};

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const fmtDateTime = (d?: string | null) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

// ─────────────────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────────────────
export default function AdminHomestayProfile() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const homestayId = Number(id);

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  const [activeModal, setActiveModal] = useState<ModalType>('none');

  // reference lists
  const [assessorList, setAssessorList] = useState<any[]>([]);
  const [trainingBatches, setTrainingBatches] = useState<any[]>([]);
  const [mentorSearch, setMentorSearch] = useState('');
  const [batchSearch, setBatchSearch] = useState('');

  // form state
  const [statusForm, setStatusForm] = useState({ status: '', notes: '' });
  const [supportForm, setSupportForm] = useState({ action_point: '', action_owner: 'owner', due_date: '' });
  const [trainingForm, setTrainingForm] = useState({
    batch_id: 0, training_batch: '', mode: 'Physical', start_date: '', completion_requirement: '',
  });
  const [assignForm, setAssignForm] = useState({ assessor_id: 0, assessor_name: '' });
  const [visitForm, setVisitForm] = useState({ purpose: '', date: '', time: '', notes: '', mode: 'Field Visit' });

  // support detail
  const [selectedSupport, setSelectedSupport] = useState<any>(null);

  // ticket detail
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  const [ticketThread, setTicketThread] = useState<any[]>([]);
  const [ticketReply, setTicketReply] = useState('');
  const [ticketAssignId, setTicketAssignId] = useState(0);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketView, setTicketView] = useState<'thread' | 'assign'>('thread');
  const [supportFilter, setSupportFilter] = useState('');

  // AI review
  const [aiReview, setAiReview] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiFeedback, setAiFeedback] = useState('');

  // export
  const [exporting, setExporting] = useState(false);

  // ─────────────────────────────────────────
  // LOAD
  // ─────────────────────────────────────────
  useEffect(() => {
    loadProfile();
    fetchAssessors().then(r => setAssessorList(r?.data ?? [])).catch(() => { });
    fetchTrainingBatches().then(r => setTrainingBatches(r?.data ?? [])).catch(() => { });
  }, []);

  const loadProfile = async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const res = await fetchHomestayProfile(homestayId);
      setData(res.data);
      const hs = res.data.homestay;
      setStatusForm({ status: hs.status ?? '', notes: '' });
    } catch {
      Alert.alert('Error', 'Failed to load homestay profile.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // ─────────────────────────────────────────
  // MODAL HELPERS
  // ─────────────────────────────────────────
  const openModal = async (type: ModalType, payload?: any) => {
    if (type === 'review_evidence') {
      const assessment = data?.assessment;
      if (assessment?.id) {
        setAiReview(null); setAiFeedback(''); setAiLoading(true);
        try {
          const res = await fetchAIReview(assessment.id);
          const review = res?.data;
          setAiReview(review && (review.summary || review.items?.length > 0 || review.overall_verdict) ? review : null);
        } catch { setAiReview(null); }
        finally { setAiLoading(false); }
      }
    }
    if (type === 'support_detail' && payload) {
      setSelectedSupport(payload);
    }
    if (type === 'ticket_detail' && payload) {
      setSelectedTicket(payload);
      setTicketThread([]);
      setTicketReply('');
      setTicketAssignId(0);
      setTicketView('thread');
      setTicketLoading(true);
      try {
        const res = await fetchTicketThread(payload.id);
        setTicketThread(res?.data?.messages ?? []);
      } catch { } finally { setTicketLoading(false); }
    }
    setActiveModal(type);
  };

  const closeModal = () => {
    setActiveModal('none');
    setSelectedSupport(null);
    setSelectedTicket(null);
    setMentorSearch('');
    setBatchSearch('');
  };

  // ─────────────────────────────────────────
  // SAVE HANDLERS
  // ─────────────────────────────────────────
  const handleUpdateStatus = async () => {
    if (!statusForm.status) { Alert.alert('Required', 'Please select a status.'); return; }
    setSaving(true);
    try {
      // Map display label → DB value
      const dbStatus = STATUS_DB_MAP[statusForm.status] ?? statusForm.status;
      await updateHomestayStatus(homestayId, { status: dbStatus, notes: statusForm.notes });
      closeModal();
      await loadProfile();
      Alert.alert('Updated', 'Status updated successfully.');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleAddSupport = async () => {
    if (!supportForm.action_point.trim()) { Alert.alert('Required', 'Action point is required.'); return; }
    setSaving(true);
    try {
      await addHomestaySupport(homestayId, supportForm);
      closeModal();
      setSupportForm({ action_point: '', action_owner: 'owner', due_date: '' });
      await loadProfile();
      Alert.alert('Added', 'Support action added.');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleAssignTraining = async () => {
    const batchName = trainingForm.training_batch.trim();
    if (!batchName) { Alert.alert('Required', 'Please select a training batch.'); return; }
    setSaving(true);
    try {
      await assignHomestayTraining(homestayId, {
        training_batch: batchName,
        mode: trainingForm.mode,
        start_date: trainingForm.start_date || undefined,
        completion_requirement: trainingForm.completion_requirement || undefined,
      });
      closeModal();
      setBatchSearch('');
      setTrainingForm({ batch_id: 0, training_batch: '', mode: 'Physical', start_date: '', completion_requirement: '' });
      await loadProfile();
      Alert.alert('Assigned', 'Training assigned successfully.');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleAssignMentor = async () => {
    if (!assignForm.assessor_id) { Alert.alert('Required', 'Please select a mentor.'); return; }
    setSaving(true);
    try {
      await assignAssessorToHomestay(homestayId, assignForm.assessor_id);
      closeModal();
      setMentorSearch('');
      await loadProfile();
      Alert.alert('Assigned', `${assignForm.assessor_name} has been assigned.`);
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleScheduleVisit = async () => {
    if (!visitForm.date.trim() || !visitForm.purpose.trim()) {
      Alert.alert('Required', 'Please enter a visit date and purpose.'); return;
    }
    setSaving(true);
    try {
      await addHomestaySupport(homestayId, {
        action_point: `[${visitForm.mode}] ${visitForm.purpose}${visitForm.notes ? ` — ${visitForm.notes}` : ''}`,
        action_owner: 'mentor',
        due_date: visitForm.date,
      });
      closeModal();
      setVisitForm({ purpose: '', date: '', time: '', notes: '', mode: 'Field Visit' });
      await loadProfile();
      Alert.alert('Scheduled', 'Visit scheduled successfully.');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  // Ticket actions
  const handleTicketReply = async () => {
    if (!selectedTicket || !ticketReply.trim()) return;
    setSaving(true);
    try {
      await replyToTicket(selectedTicket.id, ticketReply.trim());
      setTicketReply('');
      const res = await fetchTicketThread(selectedTicket.id);
      setTicketThread(res?.data?.messages ?? []);
      await loadProfile();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleTicketResolve = async () => {
    if (!selectedTicket) return;
    setSaving(true);
    try {
      await resolveTicket(selectedTicket.id, 'Resolved by admin.');
      closeModal();
      await loadProfile();
      Alert.alert('Resolved', 'Ticket marked as resolved.');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleTicketReopen = async () => {
    if (!selectedTicket) return;
    setSaving(true);
    try {
      await apiRequest(`/api/admin/tickets/${selectedTicket.id}/reopen`, { method: 'POST' });
      closeModal();
      await loadProfile();
      Alert.alert('Reopened', 'Ticket has been reopened.');
    } catch (e: any) { Alert.alert('Error', e.message || 'Failed to reopen.'); }
    finally { setSaving(false); }
  };

  const handleTicketAssign = async () => {
    if (!selectedTicket || !ticketAssignId) { Alert.alert('Required', 'Select a mentor/assessor.'); return; }
    setSaving(true);
    try {
      await assignTicket(selectedTicket.id, ticketAssignId);
      closeModal();
      await loadProfile();
      Alert.alert('Assigned', 'Ticket assigned successfully.');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  // AI review
  const handleRunAIReview = async () => {
    const assessment = data?.assessment;
    if (!assessment?.id) return;
    setAiRunning(true);
    try {
      const res = await runAIReview(assessment.id);
      setAiReview(res.data ?? null);
      Alert.alert('Done', 'AI review completed.');
    } catch (e: any) { Alert.alert('Error', e.message || 'AI review failed.'); }
    finally { setAiRunning(false); }
  };

  // Export PDF
  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await apiRequest(`/api/admin/homestays/${homestayId}/export?type=full`);
      const d = res.data;
      const hs = d.homestay;
      const scoreRows = (d.section_scores ?? []).map((s: any) =>
        `<tr><td>${s.section_title}</td><td style="text-align:right;font-weight:700;color:${Number(s.avg_score) >= 70 ? '#22c55e' : '#f97316'}">${Math.round(s.avg_score ?? 0)}%</td></tr>`
      ).join('');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>body{font-family:Arial,sans-serif;font-size:12px;padding:30px;}h1{font-size:22px;}h2{font-size:14px;border-bottom:1px solid #eee;padding-bottom:4px;margin:20px 0 8px;}table{width:100%;border-collapse:collapse;margin-top:8px;}th{background:#f9fafb;text-align:left;padding:8px;font-size:10px;text-transform:uppercase;border-bottom:1px solid #eee;}td{padding:8px;border-bottom:1px solid #f3f4f6;}</style>
</head><body>
<div style="font-weight:700;color:#f97316;font-size:18px">Firgun</div>
<h1>${hs.name ?? '—'}</h1>
<p style="color:#888">${d.generated_at} · ${hs.assessor_name ?? 'Unassigned'} · ${hs.cluster_name ?? '—'}</p>
<h2>Assessment History</h2>
<table><tr><th>No.</th><th>Type</th><th>Assessor</th><th>Score</th><th>Date</th></tr>
${(d.assessments ?? []).map((a: any) => `<tr><td>${a.assessment_number}</td><td>${a.assessment_type}</td><td>${a.assessor_name}</td><td>${a.overall_score}%</td><td>${fmtDate(a.submitted_at)}</td></tr>`).join('') || '<tr><td colspan="5">No assessments</td></tr>'}
</table>
${scoreRows ? `<h2>Section Scorecard</h2><table><tr><th>Section</th><th>Score</th></tr>${scoreRows}</table>` : ''}
<div style="margin-top:40px;font-size:10px;color:#aaa;text-align:center">Firgun Homestay Assessment Platform · Confidential</div>
</body></html>`;
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const fileName = `${hs.name.replace(/\s+/g, '_')}_Firgun_Report.pdf`;
      try {
        const link = document.createElement('a');
        link.href = uri; link.download = fileName;
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
        Alert.alert('Exported', `Saved as ${fileName}`);
      } catch { Alert.alert('Export Error', 'Could not save PDF.'); }
      closeModal();
    } catch (e: any) { Alert.alert('Export Failed', e.message); }
    finally { setExporting(false); }
  };

  const handleSave = () => {
    switch (activeModal) {
      case 'update_status': return handleUpdateStatus();
      case 'mentor_action': return handleAddSupport();
      case 'assign_training': return handleAssignTraining();
      case 'assign_mentor': return handleAssignMentor();
      case 'schedule_visit': return handleScheduleVisit();
      case 'export': return handleExport();
      default: closeModal();
    }
  };

  // ─────────────────────────────────────────
  // LOADING / ERROR
  // ─────────────────────────────────────────
  if (loading) {
    return (
      <AppShell currentRole="admin">
        <View style={S.centred}>
          <ActivityIndicator color={Colors.orange} size="large" />
          <Text style={[globalStyles.textLight, { marginTop: 10 }]}>Loading profile…</Text>
        </View>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell currentRole="admin">
        <View style={globalStyles.emptyState}>
          <Ionicons name="warning-outline" size={48} color={Colors.red} />
          <Text style={globalStyles.emptyTitle}>Homestay not found</Text>
          <Pressable onPress={() => router.back()}>
            <Text style={S.linkText}>← Go Back</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const hs = data.homestay;
  const assessment = data.assessment;
  const pf = data.profile_fields ?? {};  // keyed map: label → value
  const evidence = data.evidence ?? [];
  const training = data.training ?? [];
  const support = data.support_actions ?? [];
  const tickets = data.tickets ?? [];
  const timeline = data.timeline ?? [];
  const allAssessments = data.all_assessments ?? [];
  const benefits = data.benefits ?? [];

  // ── Support KPIs ──
  const visitItems  = support.filter((s: any) => s.action_point?.startsWith('['));
  const callItems   = support.filter((s: any) => s.action_type === 'call');
  const fieldVisits = support.filter((s: any) => s.action_type === 'visit');
  const nonVisit    = support.filter((s: any) => !s.action_point?.startsWith('['));
  const resolved    = support.filter((s: any) => s.status === 'completed').length;
  const pending     = support.filter((s: any) => s.status === 'pending').length;

  // Avg resolution time (days) for completed actions that have both created_at and updated_at
  const completedWithDates = support.filter((s: any) => s.status === 'completed' && s.created_at && s.updated_at);
  const avgResolutionDays  = completedWithDates.length
    ? Math.round(completedWithDates.reduce((acc: number, s: any) => {
        const diff = (new Date(s.updated_at).getTime() - new Date(s.created_at).getTime()) / (1000 * 3600 * 24);
        return acc + diff;
      }, 0) / completedWithDates.length)
    : null;

  // ── Ticket KPIs ──
  const openTickets     = tickets.filter((t: any) => ['open', 'in_progress'].includes(t.status)).length;
  const resolvedTickets = tickets.filter((t: any) => t.status === 'resolved').length;

  const modalTitle: Record<ModalType, string> = {
    none: '',
    assign_mentor: 'Assign Mentor',
    assign_training: 'Assign Training',
    mentor_action: 'Add Support Action',
    update_status: 'Update Status',
    schedule_visit: 'Schedule Visit / Call',
    export: 'Export Report',
    review_evidence: 'Review AI Evidence',
    support_detail: 'Support Action Detail',
    ticket_detail: selectedTicket ? `Ticket #${selectedTicket.id}` : 'Ticket',
  };

  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadProfile(true)} />}
      >
        {/* ── BACK ── */}
        <Pressable style={S.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={15} color={Colors.dark} />
          <Text style={S.backBtnText}>Back to All Homestays</Text>
        </Pressable>

        {/* ── TABS ── */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 20 }}
          contentContainerStyle={{ flexDirection: 'row', gap: 6 }}>
          {TABS.map(tab => (
            <Pressable key={tab.id}
              style={[S.tabBtn, activeTab === tab.id && S.tabBtnActive]}
              onPress={() => setActiveTab(tab.id)}>
              <Text style={[S.tabBtnText, activeTab === tab.id && S.tabBtnTextActive]}>{tab.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* ══════════════ TAB 1 — BASIC PROFILE ══════════════ */}
        {activeTab === 'basic' && (
          <View style={{ gap: 16 }}>

            {/* ── HERO CARD ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <View style={S.heroRow}>
                <View style={S.avatar}><Text style={{ fontSize: 26 }}>🏠</Text></View>
                <View style={{ flex: 1 }}>
                  <Text style={S.heroTitle}>{hs.name}</Text>
                  <Text style={S.heroSub}>
                    {hs.owner_name}{hs.village_name ? ` · ${hs.village_name}` : ''}{hs.district ? `, ${hs.district}` : ''}
                  </Text>
                  <View style={S.pillRow}>
                    {hs.cluster_name && <Pill label={hs.cluster_name} />}
                    {hs.workflow_stage && <Pill label={hs.workflow_stage} />}
                    <Pill label={hs.score_band ?? 'Not Assessed'}
                      bg={scoreBandColor(hs.score_band) + '20'}
                      border={scoreBandColor(hs.score_band)}
                      fg={scoreBandColor(hs.score_band)} />
                  </View>
                </View>
                {hs.latest_score > 0 && (
                  <View style={{ alignItems: 'center' }}>
                    <Text style={{ fontSize: 24, fontWeight: '900', color: scoreBandColor(hs.score_band) }}>
                      {hs.latest_score}%
                    </Text>
                    <Text style={{ fontSize: 9, color: Colors.gray, fontWeight: '700', letterSpacing: 0.5 }}>SCORE</Text>
                  </View>
                )}
              </View>
              <View style={S.heroActions}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => openModal('update_status')}>
                  <Text style={globalStyles.btnOutlineText}>Update Status</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]} onPress={() => openModal('assign_mentor')}>
                  <Text style={globalStyles.btnPrimaryText}>Assign Mentor</Text>
                </Pressable>
              </View>
            </View>

            {/* ── ADMIN ACTIONS ── */}
            <View style={[globalStyles.card, { padding: 20, borderWidth: 2, borderColor: Colors.dark }]}>
              <Text style={S.sectionTitle}>Admin Actions</Text>
              <View style={S.actionGrid}>
                <ActionBtn label="Assign Mentor" icon="person-outline" onPress={() => openModal('assign_mentor')} />
                <ActionBtn label="Assign Training" icon="school-outline" onPress={() => openModal('assign_training')} />
                <ActionBtn label="Update Status" icon="checkmark-circle-outline" onPress={() => openModal('update_status')} />
                <ActionBtn label="Schedule Visit" icon="calendar-outline" onPress={() => openModal('schedule_visit')} />
                <ActionBtn label="Add Support Action" icon="add-circle-outline" onPress={() => openModal('mentor_action')} />
                <ActionBtn label="Export PDF" icon="download-outline" primary onPress={() => openModal('export')} />
              </View>
            </View>

            {/* ── 1. OWNER & FAMILY ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Owner & Family Details</Text>
              <View style={S.kvGrid}>
                <KV label="Owner Name" value={hs.owner_name ?? pf['Owner Name'] ?? '—'} />
                <KV label="Gender" value={pf['Owner Gender'] ?? '—'} />
                <KV label="Age Group" value={pf['Owner Age Group'] ?? '—'} />
                <KV label="Primary Contact" value={hs.contact ?? pf['Primary Mobile'] ?? '—'} />
                <KV label="Alternate Contact" value={pf['Alternate Mobile'] ?? '—'} />
                <KV label="Preferred Contact" value={pf['Preferred Contact Method'] ?? '—'} />
                <KV label="Preferred Language" value={pf['Preferred Language'] ?? '—'} />
                <KV label="Literacy Level" value={pf['Literacy Level'] ?? '—'} />
                <KV label="Family in Homestay" value={pf['Family Members Involved in Homestay'] ?? '—'} wide />
                <KV label="Other Occupation" value={pf['Other Occupation'] ?? '—'} wide />
              </View>
            </View>

            {/* ── 2. PROPERTY & ROOMS ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Property & Rooms</Text>
              <View style={S.kvGrid}>
                <KV label="Homestay ID" value={`HS-${hs.id}`} />
                <KV label="Registration No." value={hs.registration_number ?? pf['Registration / Licence No.'] ?? '—'} />
                <KV label="Total Guest Rooms" value={pf['Total Guest Rooms'] ?? (hs.room_count ? String(hs.room_count) : '—')} />
                <KV label="Family / Owner Rooms" value={pf['Family / Owner Rooms'] ?? '—'} />
                <KV label="Total Bed Capacity" value={pf['Total Bed Capacity'] ?? '—'} />
                <KV label="Rooms — Attached WC" value={pf['Attached Washroom Rooms'] ?? '—'} />
                <KV label="Rooms — Shared WC" value={pf['Shared Washroom Rooms'] ?? '—'} />
                <KV label="Room Types" value={pf['Room Types Available'] ?? '—'} />
                <KV label="Common Area" value={pf['Common Area Available?'] ?? '—'} />
                <KV label="Total Floors" value={pf['Total Building Floors'] ?? '—'} />
                <KV label="Construction Type" value={pf['Construction Type'] ?? '—'} />
                <KV label="Build Year" value={pf['Approximate Build Year'] ?? '—'} />
                <KV label="Renovation Done?" value={pf['Renovation Done?'] ?? '—'} />
                <KV label="Structural Condition" value={pf['Structural Condition'] ?? '—'} />
                <KV label="Infrastructure Quality" value={pf['Overall Infrastructure Quality'] ?? '—'} />
                <KV label="Risk Level" value={hs.risk_level ?? 'Normal'} />
              </View>
            </View>

            {/* ── 3. ADDRESS & LOCATION ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Address & Location</Text>
              <View style={S.kvGrid}>
                <KV label="Village" value={hs.village_name ?? pf['Village / Ward'] ?? '—'} />
                <KV label="Block / Tehsil" value={pf['Block / Tehsil'] ?? '—'} />
                <KV label="District" value={hs.district ?? pf['District'] ?? '—'} />
                <KV label="Cluster" value={hs.cluster_name ?? '—'} />
                <KV label="Cluster Code" value={hs.cluster_code ?? '—'} />
                <KV label="Nearest Landmark" value={pf['Nearest Landmark'] ?? '—'} />
                <KV label="Altitude" value={pf['Altitude (approx.)'] ?? '—'} />
                <KV label="Road Access" value={pf['Road Access Type'] ?? '—'} />
              </View>
              {(hs.geo_lat || hs.geo_lng) ? (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, alignItems: 'center' }}>
                  <Ionicons name="location" size={16} color={Colors.orange} />
                  <Text style={{ fontSize: 12, color: Colors.dark, fontWeight: '600' }}>
                    {hs.geo_lat}, {hs.geo_lng}
                  </Text>
                  <Pressable style={{ marginLeft: 'auto' }}
                    onPress={() => {
                      const url = `https://maps.google.com/?q=${hs.geo_lat},${hs.geo_lng}`;
                      if (typeof window !== 'undefined') window.open(url, '_blank');
                    }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: Colors.orangeLight }}>
                      <Ionicons name="map-outline" size={13} color={Colors.orange} />
                      <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.orange }}>Open in Maps</Text>
                    </View>
                  </Pressable>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 8 }}>
                  <Ionicons name="location-outline" size={14} color={Colors.grayLight} />
                  <Text style={{ fontSize: 12, color: Colors.grayLight }}>No geo tag recorded</Text>
                </View>
              )}
              {hs.google_maps_address && (
                <View style={{ marginTop: 8 }}>
                  <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '600', marginBottom: 2 }}>GOOGLE MAPS / PLUS CODE</Text>
                  <Text style={{ fontSize: 12, color: Colors.dark }}>{hs.google_maps_address}</Text>
                </View>
              )}
            </View>

            {/* ── 4. OPERATIONS & BOOKING ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Operations & Booking</Text>
              <View style={S.kvGrid}>
                <KV label="Operating Season" value={pf['Operating Season'] ?? '—'} />
                <KV label="Peak Season Months" value={pf['Peak Season Months'] ?? '—'} />
                <KV label="Off-Season Arrangement" value={pf['Off-Season Arrangement'] ?? '—'} wide />
                <KV label="Check-in Time" value={pf['Check-in Time'] ?? '—'} />
                <KV label="Check-out Time" value={pf['Check-out Time'] ?? '—'} />
                <KV label="Advance Booking?" value={pf['Advance Booking Required?'] ?? '—'} />
                <KV label="Max Simultaneous Guests" value={pf['Maximum Simultaneous Guests'] ?? '—'} />
                <KV label="Framework Enrollment" value={pf['Framework Enrollment Status'] ?? '—'} />
                <KV label="Operational Status" value={pf['Current Operational Status'] ?? hs.operational_stage ?? '—'} />
                <KV label="Training Status" value={hs.training_status ?? '—'} wide />
              </View>
            </View>

            {/* ── 5. COMPLIANCE & SAFETY ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Compliance & Safety</Text>
              <View style={S.kvGrid}>
                <KV label="Signboard Present?" value={pf['Signboard Present?'] ?? '—'} />
                <KV label="Framework Branding?" value={pf['Framework Branding Displayed?'] ?? '—'} />
                <KV label="Visitor Register?" value={pf['Visitor Register Maintained?'] ?? '—'} />
                <KV label="Tariff Card Displayed?" value={pf['Tariff / Pricing Card Displayed?'] ?? '—'} />
                <KV label="ID Proof Collected?" value={pf['ID Proof Collection from Guests?'] ?? '—'} />
                <KV label="Emergency Contact Displayed?" value={pf['Emergency Contact Displayed?'] ?? '—'} />
                <KV label="First Aid Kit?" value={pf['First aid kit present and accessible'] ?? '—'} />
                <KV label="Fire Extinguisher?" value={pf['Fire extinguisher present'] ?? '—'} />
                <KV label="Emergency Exit Marked?" value={pf['Emergency exit or evacuation route marked'] ?? '—'} />
                <KV label="Safe Drinking Water?" value={pf['Safe drinking water arrangement for guests'] ?? '—'} />
                <KV label="Handrail on Stairs?" value={pf['Stairs/access area with handrail'] ?? '—'} />
                <KV label="No Exposed Wiring?" value={pf['No exposed wiring visible'] ?? '—'} />
              </View>
            </View>

            {/* ── 6. DIGITAL PRESENCE & MARKET ── */}
            {(pf['Google Maps Listed?'] || pf['Booking.com Listed?'] || pf['Airbnb Listed?'] || pf['Primary Booking Channel']) && (
              <View style={[globalStyles.card, { padding: 20 }]}>
                <Text style={S.sectionTitle}>Digital Presence & Market</Text>
                <View style={S.kvGrid}>
                  <KV label="Google Maps Listed?" value={pf['Google Maps Listed?'] ?? '—'} />
                  <KV label="Booking.com Listed?" value={pf['Booking.com Listed?'] ?? '—'} />
                  <KV label="Airbnb Listed?" value={pf['Airbnb Listed?'] ?? '—'} />
                  <KV label="MakeMyTrip / GoIbibo?" value={pf['MakeMyTrip / GoIbibo?'] ?? '—'} />
                  <KV label="J&K Tourism Portal?" value={pf['J&K Tourism / State Portal?'] ?? '—'} />
                  <KV label="Personal Website?" value={pf['Personal Website?'] ?? '—'} />
                  <KV label="WhatsApp Business?" value={pf['WhatsApp Business Account?'] ?? '—'} />
                  <KV label="Instagram / Social?" value={pf['Instagram / Social Media?'] ?? '—'} />
                  <KV label="Review Rating" value={pf['Review Rating (if any)'] ?? '—'} />
                  <KV label="Primary Booking Channel" value={pf['Primary Booking Channel'] ?? '—'} wide />
                  <KV label="Annual Guests (approx.)" value={pf['Approximate Annual Guests'] ?? '—'} />
                  <KV label="Peak Occupancy Rate" value={pf['Peak Occupancy Rate'] ?? '—'} />
                  <KV label="Repeat Guests?" value={pf['Repeat Guests?'] ?? '—'} />
                </View>
              </View>
            )}

            {/* ── 7. ASSESSOR RECOMMENDATIONS ── */}
            {(pf['Key Strengths of This Homestay'] || pf['Critical Gaps & Issues to Address'] || pf['Operational Status Recommendation']) && (
              <View style={[globalStyles.card, { padding: 20 }]}>
                <Text style={S.sectionTitle}>Assessor Recommendations</Text>
                <View style={S.kvGrid}>
                  <KV label="Status Recommendation" value={pf['Operational Status Recommendation'] ?? '—'} wide />
                  <KV label="6-Month Support?" value={pf['Recommend for 6-Month Support Programme?'] ?? '—'} />
                  <KV label="Training Priority" value={pf['Training Priority'] ?? '—'} />
                  <KV label="Training Module" value={pf['Training Module Priority'] ?? '—'} wide />
                </View>
                {pf['Key Strengths of This Homestay'] && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={{ fontSize: 11, color: Colors.green, fontWeight: '700', marginBottom: 4 }}>KEY STRENGTHS</Text>
                    <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 20 }}>{pf['Key Strengths of This Homestay']}</Text>
                  </View>
                )}
                {pf['Critical Gaps & Issues to Address'] && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={{ fontSize: 11, color: Colors.red, fontWeight: '700', marginBottom: 4 }}>CRITICAL GAPS</Text>
                    <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 20 }}>{pf['Critical Gaps & Issues to Address']}</Text>
                  </View>
                )}
                {pf['Recommended Action Points (numbered list)'] && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={{ fontSize: 11, color: Colors.orange, fontWeight: '700', marginBottom: 4 }}>RECOMMENDED ACTIONS</Text>
                    <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 20 }}>{pf['Recommended Action Points (numbered list)']}</Text>
                  </View>
                )}
                {pf['Escalation / Red Flags'] && (
                  <View style={{ marginTop: 10, backgroundColor: Colors.redLight, borderRadius: 8, padding: 12 }}>
                    <Text style={{ fontSize: 11, color: Colors.red, fontWeight: '700', marginBottom: 4 }}>⚠ ESCALATION / RED FLAGS</Text>
                    <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 20 }}>{pf['Escalation / Red Flags'] ?? pf['Escalation / Red Flags (if any)'] ?? ''}</Text>
                  </View>
                )}
              </View>
            )}

            {/* ── 8. ASSIGNED PERSONNEL ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Assigned Personnel</Text>
              <View style={S.kvGrid}>
                <KV label="Assessor" value={hs.assessor_name ?? 'Unassigned'} />
                <KV label="Assessor Email" value={hs.assessor_email ?? '—'} />
                <KV label="Assessor Phone" value={hs.assessor_phone ?? '—'} />
                <KV label="Mentor" value={hs.mentor_name ?? '—'} />
                <KV label="Mentor Contact" value={hs.mentor_contact ?? '—'} />
                <KV label="Representative Name" value={hs.representative_name ?? '—'} />
                <KV label="Representative Number" value={hs.representative_number ?? '—'} />
              </View>
            </View>

            {/* ── 9. PROGRAMME & SCHEMES ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Programme & Scheme Participation</Text>
              <View style={S.kvGrid}>
                <KV label="PM Juga Scheme"
                  value={hs.pm_juga_scheme === 1 || hs.pm_juga_scheme === '1' ? 'Yes' : hs.pm_juga_scheme === 0 || hs.pm_juga_scheme === '0' ? 'No' : '—'} />
                <KV label="Framework Enrollment" value={pf['Framework Enrollment Status'] ?? '—'} />
              </View>
            </View>

            {/* ── 10. BENEFITS ── */}
            <View style={[globalStyles.card, { padding: 20 }]}>
              <Text style={S.sectionTitle}>Benefits Received</Text>
              {benefits.length === 0 ? (
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: Colors.bg, borderRadius: 8, padding: 12 }}>
                  <Ionicons name="information-circle-outline" size={15} color={Colors.gray} />
                  <Text style={{ fontSize: 12, color: Colors.gray, flex: 1 }}>No benefits recorded. Use the CSV upload on the cluster page to bulk-import LAHDC / Department records.</Text>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  {benefits.map((b: any, i: number) => {
                    const typeLabel: Record<string, string> = { ngo_csr: 'NGO / CSR', lahdc: 'LAHDC', tourism_dept: 'Tourism Dept.' };
                    return (
                      <View key={i} style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 12, gap: 4 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <View style={[S.statusBadge, { backgroundColor: Colors.blueLight }]}>
                            <Text style={[S.statusBadgeText, { color: Colors.blue }]}>{typeLabel[b.benefit_type] ?? b.benefit_type}</Text>
                          </View>
                          {b.year && <Text style={{ fontSize: 11, color: Colors.gray }}>{b.year}</Text>}
                        </View>
                        {b.org_name && <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>{b.org_name}</Text>}
                        {b.support_type && <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>{b.support_type}</Text>}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* ── 11. VILLAGE GOVERNANCE ── */}
            {(hs.village_name || hs.sarpanch_name) && (
              <View style={[globalStyles.card, { padding: 20 }]}>
                <Text style={S.sectionTitle}>Village Governance & Contacts</Text>
                <View style={S.kvGrid}>
                  <KV label="Village" value={hs.village_name ?? '—'} wide />
                  <KV label="Sarpanch / Nambardar" value={hs.sarpanch_name ?? '—'} />
                  <KV label="Nambardar Contact" value={hs.sarpanch_contact ?? '—'} />
                  {hs.coordinator_name && <KV label="Village Resource Person" value={hs.coordinator_name} />}
                  {hs.support_contact_1 && <KV label="VRP Contact" value={hs.support_contact_1} />}
                  {hs.support_contact_2 && <KV label="Support Contact 2" value={hs.support_contact_2} />}
                </View>
              </View>
            )}
          </View>
        )}

        {/* ══════════════ TAB 2 — AMENITIES ══════════════ */}
        {activeTab === 'amenities' && (() => {
          // These field labels map to Yes/No answers in the assessment form
          const amenityFields = [
            { label: 'Wi-Fi / Internet', icon: 'wifi-outline' },
            { label: 'Parking Available?', icon: 'car-outline' },
            { label: 'Solar Panel Present?', icon: 'sunny-outline' },
            { label: 'Room Heating Type', icon: 'flame-outline' },
            { label: 'Charging Points in Rooms?', icon: 'battery-charging-outline' },
            { label: 'Hot Water Type', icon: 'water-outline' },
            { label: 'Geyser / Water Heater Working?', icon: 'thermometer-outline' },
            { label: 'Common Area Available?', icon: 'home-outline' },
            { label: 'Compound / Garden', icon: 'leaf-outline' },
            { label: 'Laundry service', icon: 'shirt-outline' },
            { label: 'Airport / bus stand pickup', icon: 'car-sport-outline' },
            { label: 'Local taxi arrangement', icon: 'navigate-outline' },
            { label: 'Medical / pharmacy assistance', icon: 'medkit-outline' },
            { label: 'Pet-friendly stay', icon: 'paw-outline' },
            { label: 'Child-friendly arrangements', icon: 'people-outline' },
            { label: 'Breakfast offered?', icon: 'restaurant-outline' },
            { label: 'Lunch offered?', icon: 'restaurant-outline' },
            { label: 'Dinner offered?', icon: 'restaurant-outline' },
            { label: 'Packed lunch for treks', icon: 'bag-outline' },
          ];
          const hasAny = amenityFields.some(f => pf[f.label]);
          return (
            <View style={{ gap: 16 }}>
              {!hasAny ? (
                <EmptyState icon="bed-outline" title="No amenities data yet"
                  desc="Amenities are captured from the assessment form. Submit an assessment to populate this tab." />
              ) : (
                <View style={[globalStyles.card, { padding: 20 }]}>
                  <Text style={S.sectionTitle}>Amenities & Services</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                    {amenityFields.filter(f => pf[f.label]).map((f, i) => (
                      <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: Colors.bg, borderRadius: 8, borderWidth: 1, borderColor: Colors.border }}>
                        <Ionicons name={f.icon as any} size={14} color={Colors.green} />
                        <View>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: Colors.dark }}>{f.label.replace('?', '')}</Text>
                          <Text style={{ fontSize: 10, color: Colors.gray }}>{pf[f.label]}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {/* Room pricing from assessment */}
              {(pf['Room Rate (single, per night)'] || pf['Room Rate (double, per night)']) && (
                <View style={[globalStyles.card, { padding: 20 }]}>
                  <Text style={S.sectionTitle}>Room Pricing</Text>
                  <View style={S.kvGrid}>
                    <KV label="Single Room / Night" value={pf['Room Rate (single, per night)'] ?? '—'} />
                    <KV label="Double Room / Night" value={pf['Room Rate (double, per night)'] ?? '—'} />
                    <KV label="Full-board / Person" value={pf['Full-board rate (per person)'] ?? '—'} />
                    <KV label="Peak Season Premium" value={pf['Peak season premium'] ?? '—'} />
                    <KV label="Payment Methods" value={pf['Payment methods accepted'] ?? '—'} wide />
                  </View>
                </View>
              )}
            </View>
          );
        })()}

        {/* ══════════════ TAB 3 — EXPERIENCES ══════════════ */}
        {activeTab === 'experiences' && (() => {
          const experienceFields = [
            'Traditional Ladakhi meal experience',
            'Village walk / heritage tour',
            'Monastery circuit guidance',
            'Apricot / fruit orchard visit',
            'Farming / field activity',
            'Night sky / astro viewing',
            'Local handicraft demonstration',
            'Bonfire / cultural evening',
            'Local market orientation',
            'Trekking route guidance',
            'Winter sports support (skiing etc.)',
            'Photography tour / locations',
            'Traditional cooking class',
            'Spiritual / meditation space',
            'Bird watching / nature walk',
            'Chang (local barley beer) experience',
          ];
          const offered = experienceFields.filter(f => {
            const val = pf[f];
            return val && val !== 'No' && val !== '0' && val !== 'false';
          });
          return (
            <View style={{ gap: 16 }}>
              {offered.length === 0 ? (
                <EmptyState icon="compass-outline" title="No experiences recorded"
                  desc="Experiences are captured from the assessment form. Submit an assessment to populate this tab." />
              ) : (
                <View style={[globalStyles.card, { padding: 20 }]}>
                  <Text style={S.sectionTitle}>Experiences Offered</Text>
                  <View style={{ gap: 10 }}>
                    {offered.map((exp, i) => (
                      <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i < offered.length - 1 ? 1 : 0, borderBottomColor: Colors.border }}>
                        <Ionicons name="checkmark-circle" size={16} color={Colors.green} />
                        <Text style={{ fontSize: 13, fontWeight: '600', color: Colors.dark, flex: 1 }}>{exp}</Text>
                        {pf[exp] && pf[exp] !== 'Yes' && pf[exp] !== '1' && (
                          <Text style={{ fontSize: 11, color: Colors.gray }}>{pf[exp]}</Text>
                        )}
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {/* Meals section */}
              {(pf['Breakfast offered?'] || pf['Lunch offered?'] || pf['Dinner offered?']) && (
                <View style={[globalStyles.card, { padding: 20 }]}>
                  <Text style={S.sectionTitle}>Meals Offered</Text>
                  <View style={S.kvGrid}>
                    <KV label="Breakfast" value={pf['Breakfast offered?'] ?? '—'} />
                    <KV label="Lunch" value={pf['Lunch offered?'] ?? '—'} />
                    <KV label="Dinner" value={pf['Dinner offered?'] ?? '—'} />
                    <KV label="Tea/Snacks" value={pf['Tea & Snacks offered?'] ?? '—'} />
                    <KV label="Packed Lunch for Treks" value={pf['Packed lunch for treks'] ?? '—'} />
                    <KV label="Dining Location" value={pf['Guest Dining Location'] ?? '—'} wide />
                    <KV label="Local Ingredients" value={pf['Uses Locally Sourced Ingredients?'] ?? '—'} />
                    <KV label="Special Dietary" value={pf['Special Dietary Needs Handled?'] ?? '—'} />
                  </View>
                </View>
              )}
            </View>
          );
        })()}

        {/* ══════════════ TAB 4 — ASSESSMENTS ══════════════ */}
        {activeTab === 'assessment' && (
          <View style={{ gap: 16 }}>
            {assessment ? (
              <View style={[globalStyles.card, { padding: 0 }]}>
                <View style={S.cardHeader}>
                  <View>
                    <Text style={S.cardTitle}>Latest: {assessment.assessment_number}</Text>
                    <Text style={S.cardSub}>{assessment.assessment_type} · {assessment.assessor_name}</Text>
                  </View>
                  <View style={[S.scorePill, { backgroundColor: scoreBandColor(assessment.score_band ?? '') + '20' }]}>
                    <Text style={[S.scorePillText, { color: scoreBandColor(assessment.score_band ?? '') }]}>
                      {assessment.overall_score}%
                    </Text>
                  </View>
                </View>
                <View style={{ padding: 16 }}>
                  <InfoRow label="Form" value={assessment.form_title ?? '—'} />
                  <InfoRow label="Status" value={assessment.status ?? '—'} />
                  <InfoRow label="Score Band" value={assessment.score_band ?? '—'} />
                  <InfoRow label="Submitted" value={assessment.submitted_at ? fmtDate(assessment.submitted_at) : 'Draft'} />
                  {assessment.assessor_notes && (
                    <View style={S.notesBox}>
                      <Text style={S.notesLabel}>ASSESSOR NOTES</Text>
                      <Text style={S.notesText}>{assessment.assessor_notes}</Text>
                    </View>
                  )}
                  <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 16 }]}
                    onPress={() => router.push({ pathname: '/admin/assessment-detail' as any, params: { id: String(assessment.id) } })}>
                    <Ionicons name="document-text-outline" size={16} color={Colors.white} />
                    <Text style={globalStyles.btnPrimaryText}>View Full Assessment</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <EmptyState icon="clipboard-outline" title="No approved assessments yet" />
            )}
            {allAssessments.length > 0 && (
              <View style={[globalStyles.card, { padding: 0 }]}>
                <View style={S.cardHeader}>
                  <Text style={S.cardTitle}>All Assessments ({allAssessments.length})</Text>
                </View>
                {allAssessments.map((a: any, i: number) => {
                  const sc: Record<string, { bg: string; fg: string }> = {
                    'Draft': { bg: Colors.bg, fg: Colors.gray },
                    'Submitted': { bg: Colors.blueLight, fg: Colors.blue },
                    'Under Review': { bg: Colors.yellowLight, fg: Colors.yellow },
                    'Approved': { bg: Colors.greenLight, fg: Colors.green },
                    'Rejected': { bg: Colors.redLight, fg: Colors.red },
                  };
                  const c = sc[a.status] ?? { bg: Colors.bg, fg: Colors.gray };
                  return (
                    <Pressable key={a.id}
                      style={[S.listRow, i < allAssessments.length - 1 && S.borderBottom]}
                      onPress={() => router.push({ pathname: '/admin/assessment-detail' as any, params: { id: String(a.id) } })}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={S.listTitle}>{a.assessment_number}</Text>
                        <Text style={S.listSub}>{a.assessment_type} · {a.assessor_name}</Text>
                        <Text style={S.listSub}>{a.submitted_at ? fmtDate(a.submitted_at) : fmtDate(a.created_at)}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: scoreBandColor(a.score_band ?? '') }}>
                          {a.overall_score > 0 ? `${a.overall_score}%` : '—'}
                        </Text>
                        <View style={[S.statusBadge, { backgroundColor: c.bg }]}>
                          <Text style={[S.statusBadgeText, { color: c.fg }]}>{a.status}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 3 }}>
                          <Text style={{ fontSize: 10, color: Colors.orange, fontWeight: '700' }}>View</Text>
                          <Ionicons name="chevron-forward" size={12} color={Colors.orange} />
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* ══════════════ TAB 5 — EVIDENCE ══════════════ */}
        {activeTab === 'evidence' && (
          <View style={{ gap: 16 }}>
            <View style={[globalStyles.card, { padding: 0 }]}>
              <View style={S.cardHeader}>
                <Text style={S.cardTitle}>Evidence Gallery ({evidence.length})</Text>
                <Pressable style={S.smBtn} onPress={() => openModal('review_evidence')}>
                  <Text style={S.smBtnText}>AI Review</Text>
                </Pressable>
              </View>
              {evidence.length === 0 ? <EmptyState icon="images-outline" title="No evidence uploaded" /> : (
                <View style={{ padding: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                  {evidence.map((e: any) => (
                    <View key={e.id} style={S.thumbCard}>
                      {e.url
                        ? <Image source={{ uri: e.url }} style={S.thumbImg} />
                        : <View style={[S.thumbImg, S.thumbPlaceholder]}><Ionicons name="image-outline" size={24} color={Colors.grayLight} /></View>
                      }
                      <View style={{ padding: 8 }}>
                        <Text style={S.thumbTitle} numberOfLines={1}>{e.field_label ?? e.media_type}</Text>
                        <Text style={S.thumbSub}>{e.media_type} · {fmtDate(e.captured_at)}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        )}

        {/* ══════════════ TAB 6 — TRAINING ══════════════ */}
        {activeTab === 'training' && (
          <View style={{ gap: 16 }}>
            <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { alignSelf: 'flex-end' }]}
              onPress={() => openModal('assign_training')}>
              <Ionicons name="add" size={16} color={Colors.white} />
              <Text style={globalStyles.btnPrimaryText}>Assign Training</Text>
            </Pressable>
            {training.length === 0 ? <EmptyState icon="school-outline" title="No training assigned" /> : (
              <View style={[globalStyles.card, { padding: 0 }]}>
                {/* Header */}
                <View style={S.tblHeader}>
                  <Text style={[S.tblHeaderCell, { flex: 3 }]}>Batch</Text>
                  <Text style={[S.tblHeaderCell, { flex: 2 }]}>Mode</Text>
                  <Text style={[S.tblHeaderCell, { flex: 2 }]}>Start Date</Text>
                  <Text style={[S.tblHeaderCell, { flex: 2 }]}>Status</Text>
                  <Text style={[S.tblHeaderCell, { flex: 2 }]}>Completion Req.</Text>
                </View>
                {training.map((t: any, i: number) => (
                  <View key={t.id} style={[S.tblRow, i === training.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={[S.tblCell, { flex: 3 }]}>
                      <Text style={S.cellTitle} numberOfLines={2}>{t.training_batch}</Text>
                    </View>
                    <View style={[S.tblCell, { flex: 2 }]}>
                      <Text style={S.cellText}>{t.mode}</Text>
                    </View>
                    <View style={[S.tblCell, { flex: 2 }]}>
                      <Text style={S.cellText}>{fmtDate(t.start_date)}</Text>
                    </View>
                    <View style={[S.tblCell, { flex: 2 }]}>
                      <StatusBadge status={t.status} />
                    </View>
                    <View style={[S.tblCell, { flex: 2 }]}>
                      <Text style={S.cellSub} numberOfLines={2}>{t.completion_requirement ?? '—'}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* ══════════════ TAB 7 — 6-MONTH SUPPORT ══════════════ */}
        {activeTab === 'support' && (
          <View style={{ gap: 16 }}>

            {/* KPI Strip — Row 1: Activity */}
            <View style={S.kpiStrip}>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.dark }]}>{support.length}</Text>
                <Text style={S.kpiLab}>Total Actions</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.blue }]}>{fieldVisits.length}</Text>
                <Text style={S.kpiLab}>Field Visits</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.teal }]}>{callItems.length}</Text>
                <Text style={S.kpiLab}>Calls</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.green }]}>{resolved}</Text>
                <Text style={S.kpiLab}>Resolved</Text>
              </View>
              <View style={[S.kpiItem, { borderRightWidth: 0 }]}>
                <Text style={[S.kpiVal, { color: Colors.red }]}>{pending}</Text>
                <Text style={S.kpiLab}>Pending</Text>
              </View>
            </View>

            {/* KPI Strip — Row 2: Tickets + Avg Resolution */}
            <View style={S.kpiStrip}>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.dark }]}>{tickets.length}</Text>
                <Text style={S.kpiLab}>Tickets Raised</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.orange }]}>{openTickets}</Text>
                <Text style={S.kpiLab}>Open Tickets</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.green }]}>{resolvedTickets}</Text>
                <Text style={S.kpiLab}>Resolved Tickets</Text>
              </View>
              <View style={[S.kpiItem, { borderRightWidth: 0 }]}>
                <Text style={[S.kpiVal, { color: avgResolutionDays !== null ? Colors.blue : Colors.grayLight }]}>
                  {avgResolutionDays !== null ? `${avgResolutionDays}d` : '—'}
                </Text>
                <Text style={S.kpiLab}>Avg Resolution</Text>
              </View>
            </View>

            {/* Action bar + Filters */}
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
              {/* Filter pills */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}
                contentContainerStyle={{ flexDirection: 'row', gap: 6 }}>
                {([
                  { key: '',        label: 'All' },
                  { key: 'visit',   label: '🏠 Visits' },
                  { key: 'call',    label: '📞 Calls' },
                  { key: 'task',    label: '✅ Action Points' },
                  { key: 'message', label: '💬 Messages' },
                ] as { key: string; label: string }[]).map(f => (
                  <Pressable
                    key={f.key}
                    style={[S.filterPill, supportFilter === f.key && S.filterPillActive]}
                    onPress={() => setSupportFilter(f.key)}
                  >
                    <Text style={[S.filterPillText, supportFilter === f.key && S.filterPillTextActive]}>{f.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              {/* Buttons */}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline]} onPress={() => openModal('schedule_visit')}>
                  <Ionicons name="calendar-outline" size={14} color={Colors.dark} />
                  <Text style={globalStyles.btnOutlineText}>Schedule Visit</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={() => openModal('mentor_action')}>
                  <Ionicons name="add" size={16} color={Colors.white} />
                  <Text style={globalStyles.btnPrimaryText}>Add Action</Text>
                </Pressable>
              </View>
            </View>

            {(() => {
              // Messages filter — show support tickets with their threads
              if (supportFilter === 'message') {
                return (
                  <View style={{ gap: 10 }}>
                    {tickets.length === 0 ? (
                      <EmptyState icon="chatbubble-outline" title="No support messages" />
                    ) : tickets.map((t: any) => (
                      <Pressable key={t.id}
                        style={[globalStyles.card, { padding: 14 }]}
                        onPress={() => openModal('ticket_detail', t)}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.gray }}>#{t.id}</Text>
                              <View style={[S.statusBadge, { backgroundColor: t.status === 'resolved' ? Colors.greenLight : Colors.orangeLight }]}>
                                <Text style={[S.statusBadgeText, { color: t.status === 'resolved' ? Colors.green : Colors.orange }]}>{t.status?.replace('_', ' ')}</Text>
                              </View>
                            </View>
                            <Text style={S.supportActionText}>{t.subject}</Text>
                            <Text style={S.supportSubText}>{t.category ?? '—'} · {fmtDate(t.created_at)}</Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            {t.message_count > 0 && (
                              <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
                                <Ionicons name="chatbubble-outline" size={11} color={Colors.gray} />
                                <Text style={{ fontSize: 10, color: Colors.gray }}>{t.message_count}</Text>
                              </View>
                            )}
                            <Ionicons name="chevron-forward" size={16} color={Colors.grayLight} />
                          </View>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                );
              }

              const filteredSupport = support.filter((s: any) => {
                if (!supportFilter) return true;
                if (supportFilter === 'visit') return s.action_type === 'visit';
                if (supportFilter === 'call')  return s.action_type === 'call';
                if (supportFilter === 'task')  return s.action_type === 'task';
                return true;
              });

              return filteredSupport.length === 0 ? (
                <EmptyState icon="ribbon-outline" title="No items match this filter" />
              ) : (
                <View style={[globalStyles.card, { padding: 0 }]}>
                  <View style={S.cardHeader}>
                    <Text style={S.cardTitle}>Activity Log</Text>
                    <Text style={{ fontSize: 11, color: Colors.gray }}>{filteredSupport.length} item{filteredSupport.length !== 1 ? 's' : ''}</Text>
                  </View>
                  {filteredSupport.map((s: any, i: number) => {
                    const iconName = s.action_type === 'visit' ? 'calendar' : s.action_type === 'call' ? 'call' : 'checkmark-done';
                    const iconBg   = s.action_type === 'visit' ? Colors.blueLight : s.action_type === 'call' ? Colors.tealLight : Colors.orangeLight;
                    const iconColor= s.action_type === 'visit' ? Colors.blue : s.action_type === 'call' ? Colors.teal : Colors.orange;
                    const statusColor: Record<string, { bg: string; fg: string }> = {
                      pending:     { bg: Colors.yellowLight, fg: Colors.orange },
                      in_progress: { bg: Colors.blueLight,   fg: Colors.blue   },
                      completed:   { bg: Colors.greenLight,  fg: Colors.green  },
                    };
                    const sc = statusColor[s.status?.toLowerCase()] ?? { bg: Colors.bg, fg: Colors.gray };
                    return (
                      <Pressable
                        key={s.id}
                        style={[S.supportRow, i === filteredSupport.length - 1 && { borderBottomWidth: 0 }]}
                        onPress={() => openModal('support_detail', s)}
                      >
                        <View style={S.supportDateCol}>
                          <View style={[S.supportTypeIcon, { backgroundColor: iconBg }]}>
                            <Ionicons name={iconName as any} size={14} color={iconColor} />
                          </View>
                          <Text style={S.supportDate}>{s.due_date ? fmtDate(s.due_date) : fmtDate(s.created_at)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={S.supportActionText} numberOfLines={2}>{s.action_point}</Text>
                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, alignItems: 'center' }}>
                            <View style={S.ownerPill}>
                              <Text style={S.ownerPillText}>{s.action_owner?.toUpperCase()}</Text>
                            </View>
                            <View style={[S.statusBadge, { backgroundColor: sc.bg }]}>
                              <Text style={[S.statusBadgeText, { color: sc.fg }]}>{s.status}</Text>
                            </View>
                            {s.assessor_name && (
                              <Text style={{ fontSize: 10, color: Colors.gray }}>by {s.assessor_name}</Text>
                            )}
                          </View>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={Colors.grayLight} />
                      </Pressable>
                    );
                  })}
                </View>
              );
            })()}
          </View>
        )}

        {/* ══════════════ TAB 8 — TICKETS ══════════════ */}
        {activeTab === 'tickets' && (
          <View style={{ gap: 16 }}>

            {/* Ticket KPI strip */}
            <View style={S.kpiStrip}>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.dark }]}>{tickets.length}</Text>
                <Text style={S.kpiLab}>Total</Text>
              </View>
              <View style={S.kpiItem}>
                <Text style={[S.kpiVal, { color: Colors.orange }]}>{openTickets}</Text>
                <Text style={S.kpiLab}>Open</Text>
              </View>
              <View style={[S.kpiItem, { borderRightWidth: 0 }]}>
                <Text style={[S.kpiVal, { color: Colors.green }]}>{resolvedTickets}</Text>
                <Text style={S.kpiLab}>Resolved</Text>
              </View>
            </View>

            {tickets.length === 0 ? (
              <EmptyState icon="ticket-outline" title="No tickets raised" desc="Support requests for this homestay will appear here." />
            ) : (
              <View style={[globalStyles.card, { padding: 0 }]}>
                <View style={S.cardHeader}>
                  <Text style={S.cardTitle}>All Tickets</Text>
                </View>
                {tickets.map((t: any, i: number) => {
                  const tc: Record<string, { bg: string; fg: string }> = {
                    open: { bg: Colors.orangeLight, fg: Colors.orange },
                    in_progress: { bg: Colors.blueLight, fg: Colors.blue },
                    resolved: { bg: Colors.greenLight, fg: Colors.green },
                    closed: { bg: Colors.bg, fg: Colors.gray },
                  };
                  const pc: Record<string, { fg: string }> = {
                    urgent: { fg: Colors.red },
                    high: { fg: Colors.orange },
                    normal: { fg: Colors.blue },
                    low: { fg: Colors.gray },
                  };
                  const c = tc[t.status?.toLowerCase()] ?? { bg: Colors.bg, fg: Colors.gray };
                  return (
                    <Pressable key={t.id}
                      style={[S.supportRow, i === tickets.length - 1 && { borderBottomWidth: 0 }]}
                      onPress={() => openModal('ticket_detail', t)}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.gray }}>#{t.id}</Text>
                          <View style={[S.statusBadge, { backgroundColor: c.bg }]}>
                            <Text style={[S.statusBadgeText, { color: c.fg }]}>{t.status?.replace('_', ' ')}</Text>
                          </View>
                          <View style={[S.statusBadge, { backgroundColor: Colors.bg }]}>
                            <Text style={[S.statusBadgeText, { color: pc[t.priority]?.fg ?? Colors.gray }]}>
                              {t.priority?.toUpperCase()}
                            </Text>
                          </View>
                        </View>
                        <Text style={S.supportActionText}>{t.subject}</Text>
                        <Text style={S.supportSubText}>{t.category ?? '—'} · {fmtDate(t.created_at)}</Text>
                        {t.assessor_name && <Text style={S.supportSubText}>Assigned: {t.assessor_name}</Text>}
                      </View>
                      {/* Quick actions */}
                      <View style={{ alignItems: 'flex-end', gap: 6 }}>
                        {t.message_count > 0 && (
                          <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
                            <Ionicons name="chatbubble-outline" size={11} color={Colors.gray} />
                            <Text style={{ fontSize: 10, color: Colors.gray }}>{t.message_count}</Text>
                          </View>
                        )}
                        <Ionicons name="chevron-forward" size={16} color={Colors.grayLight} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* ══════════════ TAB 9 — TIMELINE ══════════════ */}
        {activeTab === 'timeline' && (
          <View style={{ gap: 16 }}>
            {timeline.length === 0 ? <EmptyState icon="time-outline" title="No activity yet" /> : (
              <View style={[globalStyles.card, { padding: 20 }]}>
                {timeline.map((t: any, i: number) => (
                  <TimelineItem key={t.id}
                    date={fmtDateTime(t.created_at)}
                    title={t.action}
                    desc={`${t.performed_by_name} · ${t.performed_by_type}`}
                    detail={t.description}
                    isLast={i === timeline.length - 1}
                  />
                ))}
              </View>
            )}
          </View>
        )}

        {activeTab === 'changes' && (
          <ChangeRequestsTab homestayId={homestayId} role="admin" />
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ══════════════════════════════════════════════════════
          MODAL ENGINE
      ══════════════════════════════════════════════════════ */}
      <Modal visible={activeModal !== 'none'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <Pressable style={S.modalBackdrop} onPress={closeModal} />
        <View style={S.modalWrapper} pointerEvents="box-none">
          <View style={S.modalSheet}>

            {/* Header */}
            <View style={S.modalHeader}>
              <Text style={S.modalTitle}>{modalTitle[activeModal]}</Text>
              <Pressable onPress={closeModal} style={{ padding: 4 }} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            {/* Body */}
            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 12 }}
              showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" bounces={false}>

              {/* ── ASSIGN MENTOR ── */}
              {activeModal === 'assign_mentor' && (() => {
                const filtered = assessorList.filter(a =>
                  a.name.toLowerCase().includes(mentorSearch.toLowerCase())
                );
                return (
                  <View>
                    <Text style={S.formLabel}>Select Mentor</Text>
                    <View style={[S.searchBox, { marginBottom: 12 }]}>
                      <Ionicons name="search" size={15} color={Colors.gray} />
                      <TextInput style={S.searchInput} placeholder="Search by name..."
                        placeholderTextColor={Colors.grayLight}
                        value={mentorSearch} onChangeText={setMentorSearch} />
                      {mentorSearch.length > 0 && (
                        <Pressable onPress={() => setMentorSearch('')}>
                          <Ionicons name="close-circle" size={15} color={Colors.gray} />
                        </Pressable>
                      )}
                    </View>
                    <View style={{ maxHeight: 240 }}>
                      <ScrollView>
                        {filtered.length === 0
                          ? <Text style={{ color: Colors.gray, textAlign: 'center', padding: 16 }}>No mentors found.</Text>
                          : filtered.map((a: any) => (
                            <Pressable key={a.id}
                              style={[S.optionRow, assignForm.assessor_id === a.id && S.optionRowActive]}
                              onPress={() => setAssignForm({ assessor_id: a.id, assessor_name: a.name })}>
                              <View style={{ flex: 1 }}>
                                <Text style={[S.optionTitle, assignForm.assessor_id === a.id && { color: Colors.orange }]}>{a.name}</Text>
                                {a.cluster_name && <Text style={S.optionSub}>{a.cluster_name}</Text>}
                              </View>
                              {assignForm.assessor_id === a.id && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                            </Pressable>
                          ))}
                      </ScrollView>
                    </View>
                  </View>
                );
              })()}

              {/* ── UPDATE STATUS ── */}
              {activeModal === 'update_status' && (
                <View>
                  <Text style={S.formLabel}>Status</Text>
                  <View style={{ gap: 8, marginBottom: 16 }}>
                    {NEW_STATUSES.map(s => (
                      <Pressable key={s} style={[S.optionRow, statusForm.status === s && S.optionRowActive]}
                        onPress={() => setStatusForm({ ...statusForm, status: s })}>
                        <Text style={[S.optionTitle, statusForm.status === s && { color: Colors.orange }]}>{s}</Text>
                        {statusForm.status === s && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                      </Pressable>
                    ))}
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Decision Note</Text>
                    <TextInput style={[globalStyles.input, { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
                      multiline value={statusForm.notes}
                      onChangeText={v => setStatusForm({ ...statusForm, notes: v })}
                      placeholder="Add classification reason…" placeholderTextColor={Colors.grayLight} />
                  </View>
                </View>
              )}

              {/* ── ADD SUPPORT ACTION ── */}
              {activeModal === 'mentor_action' && (
                <View>
                  <Text style={S.formLabel}>Action Owner</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                    {ACTION_OWNERS.map(o => (
                      <Pressable key={o} style={[S.chipBtn, supportForm.action_owner === o && S.chipBtnActive]}
                        onPress={() => setSupportForm({ ...supportForm, action_owner: o })}>
                        <Text style={[S.chipBtnText, supportForm.action_owner === o && { color: Colors.orange }]}>
                          {o.charAt(0).toUpperCase() + o.slice(1)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Due Date</Text>
                    <TextInput style={globalStyles.input} value={supportForm.due_date}
                      onChangeText={v => setSupportForm({ ...supportForm, due_date: v })}
                      placeholder="YYYY-MM-DD" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Action Point *</Text>
                    <TextInput style={[globalStyles.input, { height: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                      multiline value={supportForm.action_point}
                      onChangeText={v => setSupportForm({ ...supportForm, action_point: v })}
                      placeholder="Describe the required action…" placeholderTextColor={Colors.grayLight} />
                  </View>
                </View>
              )}

              {/* ── SCHEDULE VISIT ── */}
              {activeModal === 'schedule_visit' && (
                <View>
                  <Text style={S.formLabel}>Visit Mode</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                    {VISIT_MODES.map(m => (
                      <Pressable key={m} style={[S.chipBtn, visitForm.mode === m && S.chipBtnActive]}
                        onPress={() => setVisitForm({ ...visitForm, mode: m })}>
                        <Text style={[S.chipBtnText, visitForm.mode === m && { color: Colors.orange }]}>{m}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Visit Purpose *</Text>
                    <TextInput style={globalStyles.input} value={visitForm.purpose}
                      onChangeText={v => setVisitForm({ ...visitForm, purpose: v })}
                      placeholder="e.g. 6-Month Support Check-in" placeholderTextColor={Colors.grayLight} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={[globalStyles.formGroup, { flex: 1 }]}>
                      <Text style={globalStyles.label}>Date *</Text>
                      <TextInput style={globalStyles.input} value={visitForm.date}
                        onChangeText={v => setVisitForm({ ...visitForm, date: v })}
                        placeholder="YYYY-MM-DD" placeholderTextColor={Colors.grayLight} />
                    </View>
                    <View style={[globalStyles.formGroup, { flex: 1 }]}>
                      <Text style={globalStyles.label}>Time</Text>
                      <TextInput style={globalStyles.input} value={visitForm.time}
                        onChangeText={v => setVisitForm({ ...visitForm, time: v })}
                        placeholder="10:00 AM" placeholderTextColor={Colors.grayLight} />
                    </View>
                  </View>
                  <View style={globalStyles.formGroup}>
                    <Text style={globalStyles.label}>Agenda / Notes</Text>
                    <TextInput style={[globalStyles.input, { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
                      multiline value={visitForm.notes}
                      onChangeText={v => setVisitForm({ ...visitForm, notes: v })}
                      placeholder="What will be discussed?" placeholderTextColor={Colors.grayLight} />
                  </View>
                </View>
              )}

              {/* ── ASSIGN TRAINING ── */}
              {activeModal === 'assign_training' && (() => {
                const filteredBatches = trainingBatches.filter((b: any) =>
                  b.title.toLowerCase().includes(batchSearch.toLowerCase()) ||
                  b.batch_code.toLowerCase().includes(batchSearch.toLowerCase())
                );
                return (
                  <View>
                    <Text style={S.formLabel}>Select Training Batch</Text>
                    <View style={[S.searchBox, { marginBottom: 12 }]}>
                      <Ionicons name="search" size={15} color={Colors.gray} />
                      <TextInput style={S.searchInput} placeholder="Search by title or code..."
                        placeholderTextColor={Colors.grayLight}
                        value={batchSearch} onChangeText={setBatchSearch} />
                      {batchSearch.length > 0 && (
                        <Pressable onPress={() => setBatchSearch('')}>
                          <Ionicons name="close-circle" size={15} color={Colors.gray} />
                        </Pressable>
                      )}
                    </View>
                    <View style={{ maxHeight: 200, marginBottom: 12 }}>
                      <ScrollView>
                        {trainingBatches.length === 0
                          ? <Text style={{ color: Colors.gray, textAlign: 'center', padding: 16 }}>No training batches found. Create one first.</Text>
                          : filteredBatches.length === 0
                            ? <Text style={{ color: Colors.gray, textAlign: 'center', padding: 16 }}>No matches.</Text>
                            : filteredBatches.map((b: any) => (
                              <Pressable key={b.id}
                                onPress={() => {
                                  setTrainingForm({
                                    batch_id: b.id, training_batch: b.title,
                                    mode: b.mode ?? 'Physical', start_date: b.start_date ?? '',
                                    completion_requirement: b.completion_requirement ?? ''
                                  });
                                  setBatchSearch(b.title);
                                }}
                                style={{
                                  paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: Colors.border,
                                  borderRadius: 6, backgroundColor: trainingForm.batch_id === b.id ? Colors.orangeLight : 'transparent'
                                }}>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>{b.title}</Text>
                                    <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>
                                      {b.batch_code} · {b.mode} · {b.status}
                                    </Text>
                                  </View>
                                  {trainingForm.batch_id === b.id && <Ionicons name="checkmark-circle" size={18} color={Colors.orange} />}
                                </View>
                              </Pressable>
                            ))}
                      </ScrollView>
                    </View>
                    {trainingForm.training_batch !== '' && (
                      <View style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 14, gap: 8 }}>
                        <Text style={S.formLabel}>Batch Details</Text>
                        <InfoRow label="Mode" value={trainingForm.mode || '—'} />
                        <InfoRow label="Start Date" value={trainingForm.start_date || '—'} />
                        <InfoRow label="Completion Requirement" value={trainingForm.completion_requirement || '—'} />
                      </View>
                    )}
                  </View>
                );
              })()}

              {/* ── EXPORT ── */}
              {activeModal === 'export' && (
                <View>
                  <View style={S.infoBox}>
                    <Ionicons name="document-text-outline" size={18} color={Colors.blue} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 4 }}>Complete Homestay Dossier</Text>
                      <Text style={globalStyles.textLight}>
                        Full PDF: basic profile, assessments, section scorecard, training history, support actions, and timeline.
                      </Text>
                    </View>
                  </View>
                  <View style={[globalStyles.card, { padding: 14 }]}>
                    {[
                      { icon: 'home-outline', label: 'Basic profile, contacts & governance' },
                      { icon: 'clipboard-outline', label: `${allAssessments.length} assessment(s) with scores` },
                      { icon: 'school-outline', label: `${training.length} training record(s)` },
                      { icon: 'ribbon-outline', label: `${support.length} support action(s)` },
                      { icon: 'images-outline', label: `${evidence.length} evidence item(s)` },
                    ].map((item, i) => (
                      <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <Ionicons name={item.icon as any} size={14} color={Colors.teal} />
                        <Text style={{ fontSize: 13, color: Colors.dark }}>{item.label}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* ── REVIEW AI EVIDENCE ── */}
              {activeModal === 'review_evidence' && (
                <View>
                  <Text style={S.formLabel}>Uploaded Evidence ({evidence.length})</Text>
                  <View style={[S.infoBox, { flexDirection: 'column', gap: 6, marginBottom: 16 }]}>
                    {evidence.length === 0
                      ? <Text style={globalStyles.textLight}>No evidence uploaded yet.</Text>
                      : evidence.slice(0, 8).map((e: any) => (
                        <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 }}>
                          <Text style={{ fontSize: 13, color: Colors.dark, flex: 1 }} numberOfLines={1}>{e.field_label ?? e.media_type}</Text>
                          <View style={{ backgroundColor: Colors.greenLight, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: Colors.green }}>Uploaded</Text>
                          </View>
                        </View>
                      ))}
                    {evidence.length > 8 && <Text style={{ fontSize: 11, color: Colors.gray }}>+{evidence.length - 8} more</Text>}
                  </View>
                  <View style={{ borderWidth: 1, borderColor: Colors.border, borderRadius: 12, padding: 14 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <View>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: Colors.dark }}>AI Evidence Review</Text>
                        <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>{aiReview ? 'Review available' : 'No review yet'}</Text>
                      </View>
                      <Pressable
                        style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
                        aiReview ? { backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border } : { backgroundColor: Colors.dark },
                        (aiRunning || !assessment?.id) && { opacity: 0.6 }]}
                        onPress={handleRunAIReview} disabled={aiRunning || !assessment?.id}>
                        {aiRunning
                          ? <ActivityIndicator size="small" color={aiReview ? Colors.dark : Colors.white} />
                          : <Ionicons name={aiReview ? 'refresh' : 'sparkles'} size={14} color={aiReview ? Colors.dark : Colors.white} />}
                        <Text style={{ fontSize: 12, fontWeight: '700', color: aiReview ? Colors.dark : Colors.white }}>
                          {aiReview ? 'Re-run' : 'Run AI Review'}
                        </Text>
                      </Pressable>
                    </View>
                    {aiLoading && <ActivityIndicator color={Colors.teal} style={{ margin: 16 }} />}
                    {!aiLoading && !aiReview && assessment?.id && (
                      <Text style={[globalStyles.textLight, { textAlign: 'center', padding: 10 }]}>Run AI Review to analyse uploaded evidence.</Text>
                    )}
                    {!aiLoading && aiReview && (
                      <View style={{ gap: 10 }}>
                        {aiReview.overall_score != null && (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: Colors.bg, borderRadius: 10, padding: 14 }}>
                            <View>
                              <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '700' }}>AI OVERALL SCORE</Text>
                              <Text style={{ fontSize: 28, fontWeight: '900', color: scoreBandColor(aiReview.score_band ?? '') }}>{aiReview.overall_score}%</Text>
                            </View>
                          </View>
                        )}
                        {aiReview.summary && (
                          <View style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 14 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.gray, marginBottom: 6 }}>AI OBSERVATIONS</Text>
                            <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 20 }}>{aiReview.summary}</Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                  <View style={[globalStyles.formGroup, { marginTop: 16 }]}>
                    <Text style={globalStyles.label}>Admin Feedback to Assessor</Text>
                    <TextInput style={[globalStyles.input, { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
                      multiline value={aiFeedback} onChangeText={setAiFeedback}
                      placeholder="Add feedback about evidence quality…" placeholderTextColor={Colors.grayLight} />
                  </View>
                </View>
              )}

              {/* ── SUPPORT DETAIL ── */}
              {activeModal === 'support_detail' && selectedSupport && (
                <View style={{ gap: 14 }}>
                  <View style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 14, gap: 10 }}>
                    <InfoRow label="Date" value={selectedSupport.due_date ? fmtDate(selectedSupport.due_date) : fmtDate(selectedSupport.created_at)} />
                    <InfoRow label="Action Owner" value={selectedSupport.action_owner ?? '—'} />
                    <InfoRow label="Status" value={selectedSupport.status ?? '—'} />
                    <InfoRow label="By" value={selectedSupport.assessor_name ?? 'Admin'} />
                    <InfoRow label="Created" value={fmtDateTime(selectedSupport.created_at)} />
                  </View>
                  <View>
                    <Text style={S.formLabel}>Action / Notes</Text>
                    <View style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 14 }}>
                      <Text style={{ fontSize: 14, color: Colors.dark, lineHeight: 22 }}>{selectedSupport.action_point}</Text>
                    </View>
                  </View>
                </View>
              )}

              {/* ── TICKET DETAIL ── */}
              {activeModal === 'ticket_detail' && selectedTicket && (
                <View>
                  {/* Ticket meta */}
                  <View style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 14, marginBottom: 14, gap: 8 }}>
                    <InfoRow label="Category" value={selectedTicket.category ?? '—'} />
                    <InfoRow label="Priority" value={selectedTicket.priority ?? '—'} />
                    <InfoRow label="Status" value={selectedTicket.status ?? '—'} />
                    <InfoRow label="Raised" value={fmtDateTime(selectedTicket.created_at)} />
                    {selectedTicket.assessor_name && <InfoRow label="Assigned To" value={selectedTicket.assessor_name} />}
                  </View>

                  {selectedTicket.description && (
                    <View style={{ marginBottom: 14 }}>
                      <Text style={S.formLabel}>Description</Text>
                      <View style={{ backgroundColor: Colors.bg, borderRadius: 10, padding: 12 }}>
                        <Text style={{ fontSize: 13, color: Colors.dark, lineHeight: 20 }}>{selectedTicket.description}</Text>
                      </View>
                    </View>
                  )}

                  {/* View toggle: Thread / Assign */}
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                    <Pressable style={[S.chipBtn, ticketView === 'thread' && S.chipBtnActive, { flex: 1 }]}
                      onPress={() => setTicketView('thread')}>
                      <Text style={[S.chipBtnText, ticketView === 'thread' && { color: Colors.orange }]}>Message Thread</Text>
                    </Pressable>
                    <Pressable style={[S.chipBtn, ticketView === 'assign' && S.chipBtnActive, { flex: 1 }]}
                      onPress={() => setTicketView('assign')}>
                      <Text style={[S.chipBtnText, ticketView === 'assign' && { color: Colors.orange }]}>Assign / Actions</Text>
                    </Pressable>
                  </View>

                  {/* Thread view */}
                  {ticketView === 'thread' && (
                    <View>
                      {ticketLoading ? <ActivityIndicator color={Colors.orange} style={{ margin: 16 }} /> : (
                        <ScrollView style={{ maxHeight: 220, marginBottom: 12 }}>
                          {ticketThread.length === 0
                            ? <Text style={{ color: Colors.gray, textAlign: 'center', padding: 12 }}>No messages yet.</Text>
                            : ticketThread.map((msg: any) => {
                              const isAdmin = msg.sender_role === 'admin';
                              return (
                                <View key={msg.id} style={{
                                  alignSelf: isAdmin ? 'flex-end' : 'flex-start',
                                  maxWidth: '80%', marginBottom: 10,
                                  backgroundColor: isAdmin ? Colors.dark : Colors.bg,
                                  borderRadius: 10, padding: 10,
                                }}>
                                  <Text style={{ fontSize: 10, fontWeight: '700', color: isAdmin ? 'rgba(255,255,255,0.6)' : Colors.gray, marginBottom: 4 }}>
                                    {msg.sender_name} · {msg.sender_role?.toUpperCase()}
                                  </Text>
                                  <Text style={{ fontSize: 13, color: isAdmin ? Colors.white : Colors.dark, lineHeight: 18 }}>{msg.message}</Text>
                                  <Text style={{ fontSize: 10, color: isAdmin ? 'rgba(255,255,255,0.4)' : Colors.grayLight, marginTop: 4 }}>
                                    {fmtDateTime(msg.created_at)}
                                  </Text>
                                </View>
                              );
                            })}
                        </ScrollView>
                      )}
                      {/* Reply box */}
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                        <TextInput
                          style={[globalStyles.input, { flex: 1, minHeight: 40, textAlignVertical: 'top', paddingTop: 10 }]}
                          multiline value={ticketReply} onChangeText={setTicketReply}
                          placeholder="Type a reply…" placeholderTextColor={Colors.grayLight} />
                        <Pressable
                          style={[globalStyles.btn, globalStyles.btnPrimary, { paddingHorizontal: 14 }, (!ticketReply.trim() || saving) && { opacity: 0.5 }]}
                          onPress={handleTicketReply} disabled={!ticketReply.trim() || saving}>
                          {saving ? <ActivityIndicator size="small" color={Colors.white} /> : <Ionicons name="send" size={16} color={Colors.white} />}
                        </Pressable>
                      </View>
                    </View>
                  )}

                  {/* Assign / Actions view */}
                  {ticketView === 'assign' && (
                    <View style={{ gap: 12 }}>
                      {/* Resolve / Reopen */}
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        {['open', 'in_progress'].includes(selectedTicket.status) ? (
                          <Pressable style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.green, borderRadius: 8 }]}
                            onPress={handleTicketResolve} disabled={saving}>
                            <Ionicons name="checkmark-circle-outline" size={16} color={Colors.white} />
                            <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 13 }}>Mark Resolved</Text>
                          </Pressable>
                        ) : (
                          <Pressable style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.orange, borderRadius: 8 }]}
                            onPress={handleTicketReopen} disabled={saving}>
                            <Ionicons name="refresh-outline" size={16} color={Colors.white} />
                            <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 13 }}>Reopen Ticket</Text>
                          </Pressable>
                        )}
                      </View>
                      {/* Assign to mentor */}
                      <Text style={S.formLabel}>Assign to Mentor / Assessor</Text>
                      <ScrollView style={{ maxHeight: 180 }}>
                        {assessorList.map((a: any) => (
                          <Pressable key={a.id}
                            style={[S.optionRow, ticketAssignId === a.id && S.optionRowActive]}
                            onPress={() => setTicketAssignId(a.id)}>
                            <View style={{ flex: 1 }}>
                              <Text style={[S.optionTitle, ticketAssignId === a.id && { color: Colors.orange }]}>{a.name}</Text>
                              {a.cluster_name && <Text style={S.optionSub}>{a.cluster_name}</Text>}
                            </View>
                            {ticketAssignId === a.id && <Ionicons name="checkmark-circle" size={18} color={Colors.orange} />}
                          </Pressable>
                        ))}
                      </ScrollView>
                      <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, (!ticketAssignId || saving) && { opacity: 0.5 }]}
                        onPress={handleTicketAssign} disabled={!ticketAssignId || saving}>
                        <Text style={globalStyles.btnPrimaryText}>Assign Ticket</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              )}

            </ScrollView>

            {/* Footer — hide for support/ticket detail (they have inline actions) */}
            {!['support_detail', 'ticket_detail', 'review_evidence'].includes(activeModal) && (
              <View style={S.modalFooter}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                  onPress={closeModal} disabled={saving || exporting}>
                  <Text style={globalStyles.btnOutlineText}>Cancel</Text>
                </Pressable>
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, (saving || exporting) && { opacity: 0.6 }]}
                  onPress={handleSave} disabled={saving || exporting}>
                  {(saving || exporting)
                    ? <ActivityIndicator color={Colors.white} size="small" />
                    : <Text style={globalStyles.btnPrimaryText}>
                      {activeModal === 'export' ? 'Generate PDF' : 'Save'}
                    </Text>
                  }
                </Pressable>
              </View>
            )}
            {activeModal === 'review_evidence' && (
              <View style={S.modalFooter}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal}>
                  <Text style={globalStyles.btnOutlineText}>Close</Text>
                </Pressable>
              </View>
            )}
            {activeModal === 'support_detail' && (
              <View style={S.modalFooter}>
                <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal}>
                  <Text style={globalStyles.btnOutlineText}>Close</Text>
                </Pressable>
              </View>
            )}

          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────
// SMALL COMPONENTS
// ─────────────────────────────────────────
const Pill = ({ label, bg, border, fg }: { label: string; bg?: string; border?: string; fg?: string }) => (
  <View style={{ backgroundColor: bg ?? Colors.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: border ?? Colors.border }}>
    <Text style={{ fontSize: 11, fontWeight: '600', color: fg ?? Colors.gray }}>{label}</Text>
  </View>
);

const KV = ({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) => (
  <View style={{ width: wide ? '100%' : '48%', marginBottom: 16 }}>
    <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '600', marginBottom: 3 }}>{label}</Text>
    <Text style={{ fontSize: 13, color: Colors.dark, fontWeight: '700' }}>{value}</Text>
  </View>
);

const InfoRow = ({ label, value }: { label: string; value: string }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: Colors.bg }}>
    <Text style={{ fontSize: 12, color: Colors.gray, flex: 1 }}>{label}</Text>
    <Text style={{ fontSize: 12, color: Colors.dark, fontWeight: '700', textAlign: 'right', flex: 1 }}>{value}</Text>
  </View>
);

const ActionBtn = ({ label, icon, primary, onPress }: any) => (
  <Pressable onPress={onPress} style={[S.actionBtn, primary && S.actionBtnPrimary]}>
    <Ionicons name={icon} size={14} color={primary ? Colors.white : Colors.dark} />
    <Text style={[S.actionBtnText, primary && { color: Colors.white }]}>{label}</Text>
  </Pressable>
);

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { bg: string; text: string }> = {
    completed: { bg: Colors.greenLight, text: Colors.green },
    upcoming: { bg: Colors.blueLight, text: Colors.blue },
    in_progress: { bg: Colors.orangeLight, text: Colors.orange },
    pending: { bg: Colors.yellowLight, text: Colors.yellow },
    open: { bg: Colors.orangeLight, text: Colors.orange },
    resolved: { bg: Colors.greenLight, text: Colors.green },
    closed: { bg: Colors.bg, text: Colors.gray },
    cancelled: { bg: Colors.redLight, text: Colors.red },
  };
  const c = map[status?.toLowerCase()] ?? { bg: Colors.bg, text: Colors.gray };
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: c.bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
      <Text style={{ fontSize: 10, fontWeight: '700', color: c.text, textTransform: 'capitalize' }}>{status}</Text>
    </View>
  );
};

const EmptyState = ({ icon, title, desc }: { icon: any; title: string; desc?: string }) => (
  <View style={globalStyles.emptyState}>
    <Ionicons name={icon} size={40} color={Colors.grayLight} />
    <Text style={globalStyles.emptyTitle}>{title}</Text>
    {desc && <Text style={globalStyles.emptyDesc}>{desc}</Text>}
  </View>
);

const TimelineItem = ({ date, title, desc, detail, isLast }: any) => (
  <View style={S.tlItem}>
    <View style={S.tlLeft}>
      <View style={S.tlDot} />
      {!isLast && <View style={S.tlLine} />}
    </View>
    <View style={S.tlRight}>
      <Text style={{ fontSize: 11, color: Colors.gray, fontWeight: '600', marginBottom: 2 }}>{date}</Text>
      <Text style={{ fontSize: 14, color: Colors.dark, fontWeight: '700', marginBottom: 2 }}>{title}</Text>
      <Text style={{ fontSize: 12, color: Colors.gray }}>{desc}</Text>
      {detail && <Text style={{ fontSize: 12, color: Colors.dark, marginTop: 4, lineHeight: 18 }}>{detail}</Text>}
    </View>
  </View>
);

// ─────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────
const S = StyleSheet.create({
  centred: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30 },
  linkText: { color: Colors.orange, fontWeight: '700', marginTop: 12 },

  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, alignSelf: 'flex-start', marginBottom: 16 },
  backBtnText: { fontSize: 12, fontWeight: '600', color: Colors.dark },

  tabBtn: { paddingVertical: 8, paddingHorizontal: 14, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 99 },
  tabBtnActive: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  tabBtnText: { fontSize: 12, fontWeight: '600', color: Colors.gray },
  tabBtnTextActive: { color: Colors.white },

  heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.border },
  heroTitle: { fontSize: 17, fontWeight: '800', color: Colors.dark, marginBottom: 2 },
  heroSub: { fontSize: 12, color: Colors.gray, marginBottom: 8 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: Colors.border },

  sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.dark, marginBottom: 14 },
  kvGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },

  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  actionBtnPrimary: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  actionBtnText: { fontSize: 11, fontWeight: '600', color: Colors.dark },

  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  cardTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  cardSub: { fontSize: 12, color: Colors.gray, marginTop: 2 },
  scorePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  scorePillText: { fontSize: 18, fontWeight: '900' },
  smBtn: { paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: Colors.border, borderRadius: 6, backgroundColor: Colors.white },
  smBtnText: { fontSize: 11, fontWeight: '700', color: Colors.dark },

  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14 },
  borderBottom: { borderBottomWidth: 1, borderBottomColor: Colors.border },
  listTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark },
  listSub: { fontSize: 11, color: Colors.gray, marginTop: 2 },

  notesBox: { marginTop: 12, backgroundColor: Colors.bg, padding: 12, borderRadius: 8 },
  notesLabel: { fontSize: 11, color: Colors.gray, fontWeight: '700', marginBottom: 4, letterSpacing: 0.5 },
  notesText: { fontSize: 13, color: Colors.dark, lineHeight: 20 },

  // KPI Strip
  kpiStrip: { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 4, overflow: 'hidden' },
  kpiItem: { flex: 1, padding: 14, alignItems: 'center', borderRightWidth: 1, borderRightColor: Colors.border },
  kpiVal: { fontSize: 20, fontWeight: '800', color: Colors.dark },
  kpiLab: { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2, textAlign: 'center' },

  // Support rows
  supportRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 12 },
  supportDateCol: { alignItems: 'center', width: 52 },
  supportTypeIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  supportDate: { fontSize: 9, color: Colors.gray, fontWeight: '600', textAlign: 'center' },
  supportActionText: { fontSize: 13, fontWeight: '600', color: Colors.dark, lineHeight: 20 },
  supportSubText: { fontSize: 11, color: Colors.gray, marginTop: 2 },

  ownerPill: { backgroundColor: Colors.bg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: Colors.border },
  ownerPillText: { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase' },

  thumbCard: { width: 130, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, overflow: 'hidden' },
  thumbImg: { width: '100%', height: 80, backgroundColor: Colors.bg },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  thumbTitle: { fontSize: 12, fontWeight: '700', color: Colors.dark },
  thumbSub: { fontSize: 10, color: Colors.gray, marginTop: 2 },

  tblHeader: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 10, backgroundColor: Colors.bg, paddingHorizontal: 14 },
  filterPill:         { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  filterPillActive:   { backgroundColor: Colors.dark, borderColor: Colors.dark },
  filterPillText:     { fontSize: 12, fontWeight: '600', color: Colors.gray },
  filterPillTextActive: { color: Colors.white },
  tblHeaderCell: { fontSize: 11, fontWeight: '700', color: Colors.gray, paddingRight: 10 },
  tblRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  tblCell: { paddingRight: 10, justifyContent: 'center' },
  cellTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark },
  cellText: { fontSize: 12, color: Colors.dark },
  cellSub: { fontSize: 11, color: Colors.gray },

  tlItem: { flexDirection: 'row', marginBottom: 4 },
  tlLeft: { width: 22, alignItems: 'center' },
  tlDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.dark, zIndex: 1 },
  tlLine: { flex: 1, width: 2, backgroundColor: Colors.border, marginTop: -2, marginBottom: -2 },
  tlRight: { flex: 1, paddingLeft: 12, paddingBottom: 22, marginTop: -2 },

  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  modalWrapper: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet: { backgroundColor: Colors.white, width: '100%', maxWidth: 600, borderRadius: 16, overflow: 'hidden', maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark, flex: 1, marginRight: 8 },
  modalFooter: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderTopColor: Colors.border },

  formLabel: { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },

  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.bg, borderRadius: 10, paddingHorizontal: 10, height: 40, borderWidth: 1, borderColor: Colors.border, gap: 6 },
  searchInput: { flex: 1, fontSize: 13, color: Colors.dark },

  optionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: Colors.bg, borderRadius: 8 },
  optionRowActive: { backgroundColor: Colors.orangeLight, borderBottomColor: 'transparent', marginBottom: 2 },
  optionTitle: { fontSize: 14, fontWeight: '600', color: Colors.dark },
  optionSub: { fontSize: 11, color: Colors.gray, marginTop: 2 },

  chipBtn: { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg, alignItems: 'center' },
  chipBtnActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  chipBtnText: { fontSize: 11, fontWeight: '700', color: Colors.gray },

  statusBadge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  statusBadgeText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },

  infoBox: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: Colors.bg, borderRadius: 8, padding: 12, marginBottom: 16 },
});