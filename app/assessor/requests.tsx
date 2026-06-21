import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Modal, Pressable, RefreshControl,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  closeAssessorTicket,
  escalateAssessorTicket,
  fetchAssessorRequests,
  fetchAssessorTicketThread,
  replyToAssessorTicket,
  scheduleAssessorVisit,
} from '../../src/api/service';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

// ── Types ────────────────────────────────────────────────────
interface Ticket {
  id: number; subject: string; category: string;
  status: string; priority: string; description: string;
  homestay_name: string; owner_name: string; owner_phone: string;
  hours_open: number; message_count: number; unread_count: number;
  is_overdue?: number;
  computed_status?: string;
}

interface Message {
  id: number;
  sender_role: string;
  sender_name: string;
  message: string;
  created_at: string;
}

// ── Helpers ───────────────────────────────────────────────────
const priorityColor = (p: string) =>
  p === 'urgent' ? Colors.red : p === 'high' ? Colors.orange : Colors.gray;

const statusBg = (s: string) => {
  if (s === 'overdue')     return { bg: Colors.redLight,    fg: Colors.red   };
  if (s === 'open')        return { bg: Colors.greenLight,  fg: Colors.green };
  if (s === 'in_progress') return { bg: Colors.blueLight,   fg: Colors.blue  };
  if (s === 'resolved')    return { bg: Colors.bg,          fg: Colors.gray  };
  if (s === 'urgent')      return { bg: Colors.orangeLight, fg: Colors.orange };
  return { bg: Colors.bg, fg: Colors.gray };
};

const displayStatus = (t: Ticket) =>
  t.computed_status ?? (t.is_overdue ? 'overdue' : t.status);

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

const CHAT_TYPES = ['All', 'General', 'Infrastructure', 'Hygiene', 'Marketing', 'Hospitality', 'Visit', 'Call'];

// ── Component ─────────────────────────────────────────────────
export default function AssessorRequests() {
  const { isOnline } = useNetwork();
  const [tickets, setTickets]         = useState<Ticket[]>([]);
  const [meta, setMeta]               = useState<any>({});
  const [loading, setLoading]         = useState(true);
  const [refreshing, setRefreshing]   = useState(false);
  const [search, setSearch]           = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType]   = useState('All');
  const [selectedId, setSelectedId]   = useState<number | null>(null);
  const [thread, setThread]           = useState<Message[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyText, setReplyText]     = useState('');
  const [sending, setSending]         = useState(false);
  const [scheduleModal, setScheduleModal] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({ visit_date: '', mode: 'field_visit', note: '' });
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [closeModal, setCloseModal]       = useState(false);
  const [escalateModal, setEscalateModal] = useState(false);
  const [actionNote, setActionNote]       = useState('');
  const [savingAction, setSavingAction]   = useState(false);
  const [feedback, setFeedback]       = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const chatScrollRef = useRef<ScrollView>(null);

  const selectedTicket = tickets.find(t => t.id === selectedId) ?? null;

  const load = useCallback(async (isRefresh = false) => {
    if (isOnline === false) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetchAssessorRequests({
        search: search || undefined,
        status: filterStatus || undefined,
        type:   filterType !== 'All' ? filterType : undefined,
      });
      setTickets(res.data ?? []);
      setMeta(res.meta ?? {});
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Failed to load requests.' });
    } finally { setLoading(false); setRefreshing(false); }
  }, [search, filterStatus, filterType]);

  useEffect(() => { load(); }, [load, isOnline]);

  const openTicket = async (id: number) => {
    setSelectedId(id);
    setLoadingThread(true);
    try {
      const res = await fetchAssessorTicketThread(id);
      setThread(res.data?.messages ?? []);
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: false }), 100);
    } catch { setThread([]); }
    finally { setLoadingThread(false); }
  };

  const handleReply = async () => {
    if (!replyText.trim() || !selectedId) return;
    setSending(true);
    try {
      await replyToAssessorTicket(selectedId, replyText.trim());
      setReplyText('');
      const res = await fetchAssessorTicketThread(selectedId);
      setThread(res.data?.messages ?? []);
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
      // update local ticket status
      setTickets(prev => prev.map(t => t.id === selectedId ? { ...t, status: 'in_progress' } : t));
    } catch (e: any) { setFeedback({ type: 'error', msg: e.message || 'Send failed.' }); }
    finally { setSending(false); }
  };

  const handleSchedule = async () => {
    if (!selectedId || !scheduleForm.visit_date || !scheduleForm.mode) {
      setFeedback({ type: 'error', msg: 'Visit date and mode are required.' }); return;
    }
    setSavingSchedule(true);
    try {
      await scheduleAssessorVisit(selectedId, scheduleForm);
      setScheduleModal(false);
      setScheduleForm({ visit_date: '', mode: 'field_visit', note: '' });
      const res = await fetchAssessorTicketThread(selectedId);
      setThread(res.data?.messages ?? []);
      setFeedback({ type: 'success', msg: 'Visit scheduled and logged in thread.' });
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e: any) { setFeedback({ type: 'error', msg: e.message || 'Failed to schedule.' }); }
    finally { setSavingSchedule(false); }
  };

  const handleClose = async () => {
    if (!selectedId) return;
    setSavingAction(true);
    try {
      await closeAssessorTicket(selectedId, actionNote.trim() || undefined);
      setCloseModal(false);
      setActionNote('');
      setTickets(prev => prev.map(t => t.id === selectedId ? { ...t, status: 'resolved', computed_status: 'resolved' } : t));
      const res = await fetchAssessorTicketThread(selectedId);
      setThread(res.data?.messages ?? []);
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
      setFeedback({ type: 'success', msg: 'Ticket resolved successfully.' });
    } catch (e: any) { setFeedback({ type: 'error', msg: e.message || 'Failed to close ticket.' }); }
    finally { setSavingAction(false); }
  };

  const handleEscalate = async () => {
    if (!selectedId) return;
    setSavingAction(true);
    try {
      await escalateAssessorTicket(selectedId, actionNote.trim() || undefined);
      setEscalateModal(false);
      setActionNote('');
      setTickets(prev => prev.map(t => t.id === selectedId ? { ...t, priority: 'urgent', status: 'in_progress' } : t));
      const res = await fetchAssessorTicketThread(selectedId);
      setThread(res.data?.messages ?? []);
      setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
      setFeedback({ type: 'success', msg: 'Ticket escalated to Admin with urgent priority.' });
    } catch (e: any) { setFeedback({ type: 'error', msg: e.message || 'Failed to escalate ticket.' }); }
    finally { setSavingAction(false); }
  };

  // Filtered list
  const displayed = tickets.filter(t => {
    if (search && !t.subject.toLowerCase().includes(search.toLowerCase()) &&
        !t.homestay_name?.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterType !== 'All' && t.category !== filterType) return false;
    if (!filterStatus) return true;
    if (filterStatus === 'overdue')  return displayStatus(t) === 'overdue';
    if (filterStatus === 'pending')  return t.status === 'open' && !t.is_overdue;
    if (filterStatus === 'urgent')   return t.priority === 'urgent';
    if (filterStatus === 'resolved') return t.status === 'resolved';
    return true;
  });

  return (
    <View style={{ flex: 1 }}>
    <AppShell currentRole="assessor">
      <View style={S.root}>

        {/* ══ LEFT SIDEBAR ══════════════════════════════════════ */}
        <View style={S.sidebar}>

          {/* Search */}
          <View style={S.sidebarSearch}>
            <Ionicons name="search-outline" size={14} color={Colors.gray} />
            <TextInput
              style={S.sidebarSearchInput}
              placeholder="Search homestay or subject…"
              placeholderTextColor={Colors.grayLight}
              value={search}
              onChangeText={setSearch}
            />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable> : null}
          </View>

          {/* Status filter pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={S.filterRow}
            style={{ flexGrow: 0, marginBottom: 4 }}
          >
            {([
              { val: '',            label: 'All',          color: Colors.dark   },
              { val: 'pending',     label: 'Pending',      color: Colors.green  },
              { val: 'urgent',      label: '🔴 Urgent',    color: Colors.red    },
              { val: 'overdue',     label: '⏰ Overdue',   color: Colors.orange },
              { val: 'in_progress', label: '🔵 In Progress', color: Colors.blue },
              { val: 'resolved',    label: 'Resolved',     color: Colors.gray   },
            ]).map(s => (
              <Pressable
                key={s.val || 'all'}
                style={[S.filterPill, filterStatus === s.val && { backgroundColor: s.color + '20', borderColor: s.color }]}
                onPress={() => setFilterStatus(s.val)}
              >
                <Text style={[S.filterPillText, filterStatus === s.val && { color: s.color, fontWeight: '700' }]}>{s.label}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* Chat type pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingBottom: 8 }}
            style={{ flexGrow: 0, marginBottom: 4 }}
          >
            {CHAT_TYPES.map(t => (
              <Pressable
                key={t}
                style={[S.typePill, filterType === t && S.typePillActive]}
                onPress={() => setFilterType(t)}
              >
                <Text style={[S.typePillText, filterType === t && S.typePillTextActive]}>{t}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {/* KPI strip */}
          <View style={S.kpiRow}>
            <View style={S.kpiChip}>
              <Text style={S.kpiVal}>{meta.pending ?? 0}</Text>
              <Text style={S.kpiLab}>Pending</Text>
            </View>
            <View style={S.kpiChip}>
              <Text style={[S.kpiVal, { color: Colors.red }]}>{meta.urgent ?? 0}</Text>
              <Text style={S.kpiLab}>Urgent</Text>
            </View>
            <View style={S.kpiChip}>
              <Text style={[S.kpiVal, { color: Colors.orange }]}>{meta.overdue ?? 0}</Text>
              <Text style={S.kpiLab}>Overdue</Text>
            </View>
            <View style={S.kpiChip}>
              <Text style={S.kpiVal}>{displayed.length}</Text>
              <Text style={S.kpiLab}>Shown</Text>
            </View>
          </View>

          {/* Ticket list */}
          <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.teal} />}
          >
            {loading ? (
              <ActivityIndicator color={Colors.teal} style={{ marginTop: 40 }} />
            ) : isOnline === false ? (
              <View style={{ alignItems: 'center', padding: 32, gap: 8 }}>
                <Ionicons name="cloud-offline-outline" size={36} color={Colors.orange} />
                <Text style={{ color: Colors.orange, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>You're offline</Text>
                <Text style={{ color: Colors.gray, fontSize: 12, textAlign: 'center', lineHeight: 18 }}>
                  Support tickets require an internet connection.{'\n'}Connect to view and reply to requests.
                </Text>
              </View>
            ) : displayed.length === 0 ? (
              <View style={{ alignItems: 'center', padding: 32 }}>
                <Ionicons name="chatbubbles-outline" size={36} color={Colors.grayLight} />
                <Text style={{ color: Colors.gray, fontSize: 13, marginTop: 8 }}>No requests found</Text>
              </View>
            ) : displayed.map(t => {
              const sc = statusBg(displayStatus(t));
              const isActive = t.id === selectedId;
              return (
                <Pressable
                  key={t.id}
                  style={[S.ticketRow, isActive && S.ticketRowActive, t.priority === 'urgent' && S.ticketRowUrgent]}
                  onPress={() => openTicket(t.id)}
                >
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <Text style={[S.ticketRowTitle, isActive && { color: Colors.teal }]} numberOfLines={1}>
                        {t.homestay_name || t.owner_name || '—'}
                      </Text>
                      <Text style={S.ticketRowTime}>
                        {t.hours_open < 24 ? `${t.hours_open}h` : `${Math.round(t.hours_open / 24)}d`}
                      </Text>
                    </View>
                    <Text style={S.ticketRowSub} numberOfLines={1}>{t.subject}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, alignItems: 'center' }}>
                      <View style={[S.statusDot, { backgroundColor: sc.fg }]} />
                      <Text style={[S.ticketRowMeta, { color: sc.fg }]}>{t.status.replace('_', ' ')}</Text>
                      {t.category ? <Text style={S.ticketRowMeta}>· {t.category}</Text> : null}
                      {t.priority === 'urgent' && (
                        <View style={{ backgroundColor: Colors.redLight, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
                          <Text style={{ fontSize: 9, fontWeight: '800', color: Colors.red }}>URGENT</Text>
                        </View>
                      )}
                      {t.unread_count > 0 && (
                        <View style={S.unreadBadge}>
                          <Text style={S.unreadBadgeText}>{t.unread_count}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                </Pressable>
              );
            })}
            <View style={{ height: 20 }} />
          </ScrollView>
        </View>

        {/* ══ CHAT PANE ═════════════════════════════════════════ */}
        <View style={S.chatPane}>
          {!selectedTicket ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 }}>
              <Ionicons name="chatbubble-ellipses-outline" size={52} color={Colors.grayLight} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.gray }}>Select a request to open chat</Text>
              <Text style={{ fontSize: 12, color: Colors.grayLight }}>All owner support conversations appear here</Text>
            </View>
          ) : (
            <>
              {/* Chat header */}
              <View style={S.chatHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={S.chatHeaderTitle}>{selectedTicket.homestay_name || selectedTicket.owner_name}</Text>
                  <Text style={S.chatHeaderSub}>
                    {selectedTicket.subject} · {selectedTicket.category}
                    {selectedTicket.owner_phone ? ` · ${selectedTicket.owner_phone}` : ''}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  {(() => { const sc = statusBg(selectedTicket.status); return (
                    <View style={[S.statusBadge, { backgroundColor: sc.bg }]}>
                      <Text style={[S.statusBadgeText, { color: sc.fg }]}>{selectedTicket.status.replace('_', ' ')}</Text>
                    </View>
                  ); })()}
                  <Pressable
                    style={[globalStyles.btn, globalStyles.btnOutline]}
                    onPress={() => setScheduleModal(true)}
                  >
                    <Ionicons name="calendar-outline" size={13} color={Colors.dark} />
                    <Text style={globalStyles.btnOutlineText}>Schedule</Text>
                  </Pressable>
                  {selectedTicket.status !== 'resolved' && (
                    <Pressable
                      style={[globalStyles.btn, { backgroundColor: Colors.orangeLight, borderWidth: 1, borderColor: Colors.orange }]}
                      onPress={() => { setActionNote(''); setEscalateModal(true); }}
                    >
                      <Ionicons name="arrow-up-circle-outline" size={13} color={Colors.orange} />
                      <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.orange }}>Escalate</Text>
                    </Pressable>
                  )}
                  {selectedTicket.status !== 'resolved' && (
                    <Pressable
                      style={[globalStyles.btn, { backgroundColor: Colors.greenLight, borderWidth: 1, borderColor: Colors.green }]}
                      onPress={() => { setActionNote(''); setCloseModal(true); }}
                    >
                      <Ionicons name="checkmark-circle-outline" size={13} color={Colors.green} />
                      <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.green }}>Close</Text>
                    </Pressable>
                  )}
                </View>
              </View>

              {/* Feedback banner */}
              {feedback && (
                <View style={[S.feedbackBanner, { backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight }]}>
                  <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={14} color={feedback.type === 'success' ? Colors.green : Colors.red} />
                  <Text style={[S.feedbackText, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>{feedback.msg}</Text>
                  <Pressable onPress={() => setFeedback(null)} hitSlop={8}><Ionicons name="close" size={13} color={feedback.type === 'success' ? Colors.green : Colors.red} /></Pressable>
                </View>
              )}

              {/* Messages */}
              <ScrollView
                ref={chatScrollRef}
                style={S.chatMessages}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingVertical: 16, paddingHorizontal: 16, gap: 12 }}
              >
                {loadingThread ? (
                  <ActivityIndicator color={Colors.teal} style={{ marginTop: 40 }} />
                ) : thread.length === 0 ? (
                  <View style={{ alignItems: 'center', paddingVertical: 40 }}>
                    <Text style={{ color: Colors.gray, fontSize: 13 }}>No messages yet. Start the conversation below.</Text>
                  </View>
                ) : thread.map((msg, i) => {
                  const isMe = msg.sender_role === 'assessor';
                  const isSystem = msg.message.startsWith('[SCHEDULED]') || msg.message.startsWith('[RESOLVED]');
                  if (isSystem) return (
                    <View key={i} style={S.systemMsg}>
                      <Ionicons name="calendar-outline" size={12} color={Colors.blue} />
                      <Text style={S.systemMsgText}>{msg.message.replace(/^\[.*?\]\s*/, '')}</Text>
                      <Text style={S.msgTime}>{fmtDate(msg.created_at)}</Text>
                    </View>
                  );
                  return (
                    <View key={i} style={[S.msgRow, isMe && S.msgRowMe]}>
                      <View style={[S.bubble, isMe ? S.bubbleMe : S.bubbleThem]}>
                        <Text style={[S.bubbleText, isMe && S.bubbleTextMe]}>{msg.message}</Text>
                      </View>
                      <Text style={[S.msgTime, isMe && { textAlign: 'right' }]}>
                        {msg.sender_name} · {fmtTime(msg.created_at)}
                      </Text>
                    </View>
                  );
                })}
              </ScrollView>

              {/* Reply bar */}
              <View style={S.replyBar}>
                <TextInput
                  style={S.replyInput}
                  value={replyText}
                  onChangeText={setReplyText}
                  placeholder="Type your reply to the owner…"
                  placeholderTextColor={Colors.grayLight}
                  multiline
                  onSubmitEditing={handleReply}
                  blurOnSubmit={false}
                />
                <Pressable
                  style={[S.sendBtn, (!replyText.trim() || sending) && { opacity: 0.5 }]}
                  onPress={handleReply}
                  disabled={!replyText.trim() || sending}
                >
                  {sending
                    ? <ActivityIndicator color={Colors.white} size="small" />
                    : <Ionicons name="send" size={18} color={Colors.white} />}
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>

      {/* ── CLOSE TICKET MODAL ────────────────────────────────── */}
      <Modal visible={closeModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={S.overlay}>
          <View style={S.sheet}>
            <View style={S.sheetHeader}>
              <Text style={S.sheetTitle}>Close Ticket</Text>
              <Pressable onPress={() => setCloseModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ padding: 20, gap: 14 }}>
              <Text style={{ fontSize: 13, color: Colors.gray, lineHeight: 18 }}>
                Mark this ticket as resolved. The owner will be notified it has been closed.
              </Text>
              <View>
                <Text style={S.fieldLabel}>Resolution note (optional)</Text>
                <TextInput
                  style={[S.fieldInput, { minHeight: 72, textAlignVertical: 'top' }]}
                  placeholder="Describe how the issue was resolved…"
                  placeholderTextColor={Colors.grayLight}
                  value={actionNote}
                  onChangeText={setActionNote}
                  multiline
                />
              </View>
            </View>
            <View style={S.sheetFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setCloseModal(false)}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.green, borderRadius: 8, justifyContent: 'center', alignItems: 'center', gap: 6, flexDirection: 'row', paddingVertical: 10 }, savingAction && { opacity: 0.7 }]}
                onPress={handleClose} disabled={savingAction}
              >
                {savingAction
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <><Ionicons name="checkmark-circle-outline" size={15} color="#fff" /><Text style={{ fontSize: 13, fontWeight: '700', color: '#fff' }}>Confirm Close</Text></>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── ESCALATE TICKET MODAL ─────────────────────────────── */}
      <Modal visible={escalateModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={S.overlay}>
          <View style={S.sheet}>
            <View style={S.sheetHeader}>
              <Text style={S.sheetTitle}>Escalate to Admin</Text>
              <Pressable onPress={() => setEscalateModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ padding: 20, gap: 14 }}>
              <Text style={{ fontSize: 13, color: Colors.gray, lineHeight: 18 }}>
                This will flag the ticket as <Text style={{ fontWeight: '700', color: Colors.red }}>Urgent</Text> and notify Admin for immediate attention.
              </Text>
              <View>
                <Text style={S.fieldLabel}>Reason for escalation *</Text>
                <TextInput
                  style={[S.fieldInput, { minHeight: 72, textAlignVertical: 'top' }]}
                  placeholder="Explain why this needs Admin attention…"
                  placeholderTextColor={Colors.grayLight}
                  value={actionNote}
                  onChangeText={setActionNote}
                  multiline
                />
              </View>
            </View>
            <View style={S.sheetFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setEscalateModal(false)}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.orange, borderRadius: 8, justifyContent: 'center', alignItems: 'center', gap: 6, flexDirection: 'row', paddingVertical: 10 }, savingAction && { opacity: 0.7 }]}
                onPress={handleEscalate} disabled={savingAction}
              >
                {savingAction
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <><Ionicons name="arrow-up-circle-outline" size={15} color="#fff" /><Text style={{ fontSize: 13, fontWeight: '700', color: '#fff' }}>Escalate to Admin</Text></>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── SCHEDULE VISIT MODAL ───────────────────────────────── */}
      <Modal visible={scheduleModal} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={S.overlay}>
          <View style={S.sheet}>
            <View style={S.sheetHeader}>
              <Text style={S.sheetTitle}>Schedule Visit / Call</Text>
              <Pressable onPress={() => setScheduleModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ padding: 20, gap: 14 }}>
              <View>
                <Text style={S.fieldLabel}>Visit Date *</Text>
                <TextInput
                  style={S.fieldInput}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={Colors.grayLight}
                  value={scheduleForm.visit_date}
                  onChangeText={v => setScheduleForm(f => ({ ...f, visit_date: v }))}
                />
              </View>
              <View>
                <Text style={S.fieldLabel}>Mode *</Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {[
                    { val: 'field_visit', label: '🏠 Field Visit' },
                    { val: 'phone_call',  label: '📞 Phone Call' },
                    { val: 'video_call',  label: '📹 Video Call' },
                    { val: 'whatsapp',    label: '💬 WhatsApp' },
                  ].map(opt => (
                    <Pressable
                      key={opt.val}
                      style={[S.modeChip, scheduleForm.mode === opt.val && S.modeChipActive]}
                      onPress={() => setScheduleForm(f => ({ ...f, mode: opt.val }))}
                    >
                      <Text style={[S.modeChipText, scheduleForm.mode === opt.val && { color: Colors.white }]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View>
                <Text style={S.fieldLabel}>Note to owner (optional)</Text>
                <TextInput
                  style={[S.fieldInput, { minHeight: 72, textAlignVertical: 'top' }]}
                  placeholder="Let the owner know what to expect…"
                  placeholderTextColor={Colors.grayLight}
                  value={scheduleForm.note}
                  onChangeText={v => setScheduleForm(f => ({ ...f, note: v }))}
                  multiline
                />
              </View>
            </View>
            <View style={S.sheetFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => setScheduleModal(false)}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, savingSchedule && { opacity: 0.7 }]}
                onPress={handleSchedule} disabled={savingSchedule}
              >
                {savingSchedule
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>Confirm Schedule</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </AppShell>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────
const S = StyleSheet.create({
  root:          { flex: 1, flexDirection: 'row' },

  // Sidebar
  sidebar:       { width: 320, borderRightWidth: 1, borderRightColor: Colors.border, backgroundColor: Colors.white, flexDirection: 'column' },
  sidebarSearch: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, backgroundColor: Colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: Colors.border },
  sidebarSearchInput: { flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterRow:     { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 4, alignItems: 'center' },
  filterPill:    { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  filterPillActive: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  filterPillText:   { fontSize: 11, fontWeight: '600', color: Colors.gray },
  filterPillTextActive: { color: Colors.white },
  typePill:      { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  typePillActive: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  typePillText:   { fontSize: 11, fontWeight: '600', color: Colors.gray },
  typePillTextActive: { color: Colors.white },
  kpiRow:        { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  kpiChip:       { flex: 1, alignItems: 'center', paddingVertical: 8 },
  kpiVal:        { fontSize: 16, fontWeight: '800', color: Colors.dark },
  kpiLab:        { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase' },

  // Ticket row
  ticketRow:        { paddingHorizontal: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  ticketRowActive:  { backgroundColor: Colors.tealLight },
  ticketRowUrgent:  { borderLeftWidth: 3, borderLeftColor: Colors.red },
  ticketRowTitle:   { fontSize: 13, fontWeight: '700', color: Colors.dark, flex: 1 },
  ticketRowSub:     { fontSize: 12, color: Colors.gray, marginTop: 2 },
  ticketRowTime:    { fontSize: 10, color: Colors.gray, fontWeight: '600' },
  ticketRowMeta:    { fontSize: 11, color: Colors.gray },
  statusDot:        { width: 6, height: 6, borderRadius: 3 },
  unreadBadge:      { backgroundColor: Colors.teal, borderRadius: 99, width: 18, height: 18, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' as any },
  unreadBadgeText:  { fontSize: 10, fontWeight: '800', color: Colors.white },

  // Chat pane
  chatPane:      { flex: 1, backgroundColor: Colors.bg, flexDirection: 'column' },
  chatHeader:    { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  chatHeaderTitle: { fontSize: 15, fontWeight: '800', color: Colors.dark },
  chatHeaderSub:   { fontSize: 12, color: Colors.gray, marginTop: 2 },
  statusBadge:     { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },

  chatMessages:  { flex: 1 },
  msgRow:        { alignItems: 'flex-start', gap: 4, marginBottom: 4 },
  msgRowMe:      { alignItems: 'flex-end' },
  bubble:        { maxWidth: '72%', padding: 12, borderRadius: 14 },
  bubbleMe:      { backgroundColor: Colors.teal, borderBottomRightRadius: 4 },
  bubbleThem:    { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderBottomLeftRadius: 4 },
  bubbleText:    { fontSize: 13, color: Colors.dark, lineHeight: 18 },
  bubbleTextMe:  { color: Colors.white },
  msgTime:       { fontSize: 10, color: Colors.gray, paddingHorizontal: 4 },
  systemMsg:     { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', backgroundColor: Colors.blueLight, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginVertical: 4 },
  systemMsgText: { fontSize: 11, color: Colors.blue, fontWeight: '600', flex: 1 },

  replyBar:      { flexDirection: 'row', gap: 10, padding: 12, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.border, alignItems: 'flex-end' },
  replyInput:    { flex: 1, borderWidth: 1, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontSize: 13, color: Colors.dark, backgroundColor: Colors.bg, maxHeight: 120 },
  sendBtn:       { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.teal, justifyContent: 'center', alignItems: 'center' },

  feedbackBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, marginHorizontal: 16, marginTop: 8, borderRadius: 8 },
  feedbackText:   { flex: 1, fontSize: 12, fontWeight: '600' },

  // Modal
  overlay:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 32 },
  sheet:      { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 480, overflow: 'hidden' },
  sheetHeader:{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: Colors.dark },
  sheetFooter:{ flexDirection: 'row', gap: 10, padding: 20, borderTopWidth: 1, borderTopColor: Colors.border },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 6 },
  fieldInput: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, fontSize: 13, color: Colors.dark, backgroundColor: Colors.bg },
  modeChip:   { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  modeChipActive: { backgroundColor: Colors.teal, borderColor: Colors.teal },
  modeChipText:   { fontSize: 13, fontWeight: '600', color: Colors.dark },
});