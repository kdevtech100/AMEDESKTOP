import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { Colors } from '../../constants/Theme';
import {
  assignTicket,
  changeTicketPriority,
  escalateTicket,
  fetchAdminTickets,
  fetchAssessors,
  fetchTicketThread,
  reopenTicket,
  replyToTicket,
  resolveTicket,
} from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

// ─── types ───────────────────────────────────────────────────
interface Ticket {
  id: number;
  subject: string;
  category?: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  homestay_name?: string;
  owner_name?: string;
  owner_phone?: string;
  assessor_name?: string;
  hours_open: number;
  message_count: number;
  description?: string;
  created_at: string;
  escalated_by_assessor?: number;
  escalated_by_name?: string;
  escalated_at?: string;
}

interface Kpis {
  open: number; escalated: number; unassigned: number; avg_days: number;
}

// ─── constants ───────────────────────────────────────────────
const STATUS_OPTIONS = [
  { value: '',           label: 'All Statuses' },
  { value: 'open',       label: 'Open' },
  { value: 'in_progress',label: 'In Progress' },
  { value: 'escalated',  label: '🔺 Escalated by Assessor' },
  { value: 'resolved',   label: 'Resolved' },
  { value: 'closed',     label: 'Closed' },
];

const PRIORITY_OPTIONS = [
  { value: '',       label: 'All Priorities' },
  { value: 'urgent', label: 'Urgent / Escalated' },
  { value: 'high',   label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low',    label: 'Low' },
];

const CATEGORIES = [
  'All Categories', 'General', 'Infrastructure', 'Hygiene', 'Marketing', 'Hospitality', 'Visit', 'Call',
];

const statusMeta: Record<string, { bg: string; fg: string; label: string }> = {
  open:        { bg: Colors.blueLight,   fg: Colors.blue,      label: 'Open'        },
  in_progress: { bg: Colors.orangeLight, fg: Colors.orange,    label: 'In Progress' },
  resolved:    { bg: Colors.greenLight,  fg: Colors.green,     label: 'Resolved'    },
  closed:      { bg: Colors.bg,          fg: Colors.gray,      label: 'Closed'      },
};

const priorityMeta: Record<string, { color: string; label: string }> = {
  urgent: { color: Colors.red,    label: '🔴 Urgent'  },
  high:   { color: Colors.orange, label: '🟠 High'    },
  normal: { color: Colors.dark,   label: '🟡 Normal'  },
  low:    { color: Colors.gray,   label: '⚪ Low'     },
};

const fmtAge = (hours: number) => {
  if (hours < 1)   return '<1h';
  if (hours < 24)  return `${hours}h`;
  const d = Math.floor(hours / 24);
  return d === 1 ? '1 day' : `${d} days`;
};

const ageColor = (hours: number, status: string) => {
  if (status === 'resolved' || status === 'closed') return Colors.gray;
  if (hours > 72) return Colors.red;
  if (hours > 24) return Colors.orange;
  return Colors.dark;
};

type ActiveModal = 'none' | 'thread' | 'resolve' | 'assign' | 'escalate' | 'priority' | 'reopen' | 'picker';
type PickerTarget = { key: string; title: string; options: {value:string;label:string}[] } | null;

// ─── component ───────────────────────────────────────────────
export default function AdminTickets() {
  const router = useRouter();

  // data
  const [tickets, setTickets]     = useState<Ticket[]>([]);
  const [kpis, setKpis]           = useState<Kpis | null>(null);
  const [assessors, setAssessors] = useState<any[]>([]);
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving]       = useState(false);

  // filters
  const [search, setSearch]           = useState('');
  const [filterStatus, setFilterStatus]     = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterCategory, setFilterCategory] = useState('');

  // selected ticket + thread
  const [selected, setSelected]   = useState<Ticket | null>(null);
  const [thread, setThread]       = useState<any[]>([]);
  const [threadTicket, setThreadTicket] = useState<any>(null);
  const [loadingThread, setLoadingThread] = useState(false);

  // modal
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);

  // form fields
  const [replyText, setReplyText]         = useState('');
  const [resolveNote, setResolveNote]     = useState('');
  const [escalateNote, setEscalateNote]   = useState('');
  const [reopenNote, setReopenNote]       = useState('');
  const [assignId, setAssignId]           = useState<number>(0);
  const [assignSearch, setAssignSearch]   = useState('');
  const [newPriority, setNewPriority]     = useState('');

  // ── load ─────────────────────────────────────────────────
  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const [tickRes, assRes] = await Promise.all([
        fetchAdminTickets({
          status:   filterStatus   || undefined,
          priority: filterPriority || undefined,
          category: filterCategory && filterCategory !== 'All Categories' ? filterCategory : undefined,
          search:   search         || undefined,
        }),
        fetchAssessors(),
      ]);
      setTickets(tickRes.data?.tickets ?? []);
      setKpis(tickRes.data?.kpis ?? null);
      setAssessors(assRes.data ?? []);
    } catch { /* silent */ }
    finally { setLoading(false); setRefreshing(false); }
  }, [filterStatus, filterPriority, filterCategory, search]);

  useEffect(() => { load(); }, [load]);

  // ── open thread ───────────────────────────────────────────
  const openThread = async (ticket: Ticket) => {
    setSelected(ticket);
    setReplyText('');
    setActiveModal('thread');
    setLoadingThread(true);
    try {
      const res = await fetchTicketThread(ticket.id);
      setThread(res.data?.messages ?? []);
      setThreadTicket(res.data?.ticket ?? null);
    } catch { setThread([]); }
    finally { setLoadingThread(false); }
  };

  // ── actions ───────────────────────────────────────────────
  const handleReply = async () => {
    if (!replyText.trim() || !selected) return;
    setSaving(true);
    try {
      await replyToTicket(selected.id, replyText.trim());
      setReplyText('');
      const res = await fetchTicketThread(selected.id);
      setThread(res.data?.messages ?? []);
      // update ticket status locally
      setTickets(prev => prev.map(t => t.id === selected.id ? { ...t, status: 'in_progress' } : t));
    } catch { /* silent */ }
    finally { setSaving(false); }
  };

  const handleResolve = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await resolveTicket(selected.id, resolveNote.trim() || undefined);
      closeModal(); await load();
    } catch { /* silent */ }
    finally { setSaving(false); }
  };

  const handleAssign = async () => {
    if (!selected || !assignId) return;
    setSaving(true);
    try {
      await assignTicket(selected.id, assignId);
      closeModal(); await load();
    } catch { /* silent */ }
    finally { setSaving(false); }
  };

  const handleEscalate = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await escalateTicket(selected.id, escalateNote.trim() || undefined);
      closeModal(); await load();
    } catch { /* silent */ }
    finally { setSaving(false); }
  };

  const handleReopen = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await reopenTicket(selected.id, reopenNote.trim() || undefined);
      closeModal(); await load();
    } catch { /* silent */ }
    finally { setSaving(false); }
  };

  const handlePriorityChange = async (priority: string) => {
    if (!selected) return;
    setSaving(true);
    try {
      await changeTicketPriority(selected.id, priority);
      closeModal(); await load();
    } catch { /* silent */ }
    finally { setSaving(false); }
  };

  // ── modal helpers ─────────────────────────────────────────
  const openModal = (type: ActiveModal, ticket: Ticket) => {
    setSelected(ticket);
    setActiveModal(type);
    setResolveNote(''); setEscalateNote(''); setReopenNote('');
    setAssignId(0); setAssignSearch('');
    setNewPriority(ticket.priority);
  };

  const openPicker = (target: PickerTarget) => {
    setPickerTarget(target);
    setActiveModal('picker');
  };

  const closeModal = () => {
    setActiveModal('none');
    setTimeout(() => { setSelected(null); setThread([]); setThreadTicket(null); }, 300);
  };

  const clearFilters = () => { setSearch(''); setFilterStatus(''); setFilterPriority(''); setFilterCategory(''); };
  const hasFilters = !!(search || filterStatus || filterPriority || (filterCategory && filterCategory !== 'All Categories'));

  // ─────────────────────────────────────────────────────────
  return (
    <AppShell currentRole="admin">
      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.orange} />}>

        {/* ── Header ── */}
        <View style={S.pageHeader}>
          <View>
            <Text style={S.pageTitle}>Support Tickets</Text>
            <Text style={S.pageSub}>{tickets.length} ticket{tickets.length !== 1 ? 's' : ''} · pull to refresh</Text>
          </View>
        </View>

        {/* ── KPI Strip ── */}
        {kpis && (
          <View style={S.kpiStrip}>
            <KpiChip icon="folder-open-outline"   label="Open"         val={String(kpis.open)}       color={Colors.blue}   onPress={() => { setFilterStatus('open'); setFilterPriority(''); }} />
            <KpiChip icon="alert-circle-outline"  label="Escalated"    val={String(kpis.escalated)}  color={Colors.red}    onPress={() => { setFilterStatus('escalated'); setFilterPriority(''); }} />
            <KpiChip icon="person-remove-outline" label="Unassigned"   val={String(kpis.unassigned)} color={Colors.orange} onPress={() => {}} />
            <KpiChip icon="time-outline"          label="Avg Days"     val={String(kpis.avg_days)}   color={Colors.green}  onPress={() => {}} />
            <KpiChip icon="checkmark-done-outline" label="Resolved"    val={String(tickets.filter(t => t.status === 'resolved').length)} color={Colors.teal} onPress={() => setFilterStatus('resolved')} />
          </View>
        )}

        {/* ── Filter bar ── */}
        <View style={S.filterBar}>
          {/* Search */}
          <View style={S.searchBox}>
            <Ionicons name="search-outline" size={14} color={Colors.gray} />
            <TextInput style={S.searchInput} placeholder="Search ticket, homestay, owner…"
              placeholderTextColor={Colors.grayLight} value={search} onChangeText={setSearch}
              returnKeyType="search" onSubmitEditing={() => load()} />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={8}><Ionicons name="close-circle" size={14} color={Colors.gray} /></Pressable> : null}
          </View>

          {/* Status picker */}
          <Pressable style={[S.filterBtn, !!filterStatus && S.filterBtnActive]}
            onPress={() => openPicker({ key:'status', title:'Status', options: STATUS_OPTIONS })}>
            <Text style={[S.filterBtnText, !!filterStatus && { color: Colors.orange }]}>
              {filterStatus ? (STATUS_OPTIONS.find(o=>o.value===filterStatus)?.label ?? filterStatus) : 'Status'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={!!filterStatus ? Colors.orange : Colors.gray} />
          </Pressable>

          {/* Priority picker */}
          <Pressable style={[S.filterBtn, !!filterPriority && S.filterBtnActive]}
            onPress={() => openPicker({ key:'priority', title:'Priority', options: PRIORITY_OPTIONS })}>
            <Text style={[S.filterBtnText, !!filterPriority && { color: Colors.orange }]}>
              {filterPriority ? (PRIORITY_OPTIONS.find(o=>o.value===filterPriority)?.label ?? filterPriority) : 'Priority'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={!!filterPriority ? Colors.orange : Colors.gray} />
          </Pressable>

          {/* Category picker */}
          <Pressable style={[S.filterBtn, (!!filterCategory && filterCategory !== 'All Categories') && S.filterBtnActive]}
            onPress={() => openPicker({ key:'category', title:'Category', options: CATEGORIES.map(c=>({value:c,label:c})) })}>
            <Text style={[S.filterBtnText, (!!filterCategory && filterCategory !== 'All Categories') && { color: Colors.orange }]} numberOfLines={1}>
              {(filterCategory && filterCategory !== 'All Categories') ? filterCategory : 'Category'}
            </Text>
            <Ionicons name="chevron-down" size={12} color={(!!filterCategory && filterCategory !== 'All Categories') ? Colors.orange : Colors.gray} />
          </Pressable>

          {hasFilters && (
            <Pressable style={S.clearBtn} onPress={clearFilters}>
              <Ionicons name="close" size={13} color={Colors.red} />
              <Text style={S.clearBtnText}>Clear</Text>
            </Pressable>
          )}
        </View>

        {/* Active pills */}
        {hasFilters && (
          <View style={S.pillRow}>
            {filterStatus   && <FilterPill label={STATUS_OPTIONS.find(o=>o.value===filterStatus)?.label ?? filterStatus} onRemove={() => setFilterStatus('')} />}
            {filterPriority && <FilterPill label={PRIORITY_OPTIONS.find(o=>o.value===filterPriority)?.label ?? filterPriority} onRemove={() => setFilterPriority('')} />}
            {filterCategory && filterCategory !== 'All Categories' && <FilterPill label={filterCategory} onRemove={() => setFilterCategory('')} />}
          </View>
        )}

        {/* ── Table ── */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} size="large" />
        ) : tickets.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="ticket-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>No tickets found</Text>
            <Text style={globalStyles.emptyDesc}>{hasFilters ? 'Try clearing your filters.' : 'No support requests have been raised yet.'}</Text>
          </View>
        ) : (
          <View style={S.tableCard}>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View style={{ minWidth: 1100 }}>
                {/* Header */}
                <View style={S.thead}>
                  {[
                    [220,'TICKET'],   [160,'RAISED BY'],     [150,'ASSIGNED TO'],
                    [110,'CATEGORY'], [80,'AGE'],            [110,'STATUS'],
                    [90,'PRIORITY'],  [200,'ACTIONS'],
                  ].map(([w,lbl]) => (
                    <Text key={String(lbl)} style={[S.th, { width: Number(w) }]}>{lbl}</Text>
                  ))}
                </View>

                {tickets.map((t, idx) => {
                  const sm = statusMeta[t.status]   ?? statusMeta.open;
                  const pm = priorityMeta[t.priority] ?? priorityMeta.normal;
                  const isResolved = t.status === 'resolved' || t.status === 'closed';
                  return (
                    <View key={t.id} style={[S.tr, t.escalated_by_assessor ? S.trEscalated : {}, idx === tickets.length - 1 && { borderBottomWidth: 0 }]}>

                      {/* Ticket */}
                      <View style={{ width: 220, paddingRight: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <Text style={S.ticketId}>#{t.id}</Text>
                          {t.message_count > 0 && (
                            <View style={S.msgBadge}><Text style={S.msgBadgeText}>{t.message_count}</Text></View>
                          )}
                          {!!t.escalated_by_assessor && (
                            <View style={S.escalatedBadge}>
                              <Ionicons name="arrow-up-circle" size={9} color={Colors.red} />
                              <Text style={S.escalatedBadgeText}>ESCALATED</Text>
                            </View>
                          )}
                        </View>
                        <Text style={S.tdBold} numberOfLines={2}>{t.subject}</Text>
                        {!!t.escalated_by_assessor && t.escalated_by_name && (
                          <Text style={{ fontSize: 10, color: Colors.red, marginTop: 3, fontWeight: '600' }}>
                            ↑ by {t.escalated_by_name}
                          </Text>
                        )}
                      </View>

                      {/* Raised by (owner + homestay) */}
                      <View style={{ width: 160, paddingRight: 10 }}>
                        <Text style={S.tdBold} numberOfLines={1}>{t.owner_name ?? '—'}</Text>
                        <Text style={S.tdSub}  numberOfLines={1}>{t.homestay_name ?? '—'}</Text>
                        {t.owner_phone && <Text style={S.tdSub}>{t.owner_phone}</Text>}
                      </View>

                      {/* Assigned to */}
                      <View style={{ width: 150, paddingRight: 10 }}>
                        {t.assessor_name ? (
                          <Text style={S.tdText} numberOfLines={1}>{t.assessor_name}</Text>
                        ) : (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Ionicons name="alert-circle" size={13} color={Colors.red} />
                            <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.red }}>Unassigned</Text>
                          </View>
                        )}
                      </View>

                      {/* Category */}
                      <View style={{ width: 110, paddingRight: 10 }}>
                        <View style={S.categoryPill}>
                          <Text style={S.categoryPillText} numberOfLines={2}>{t.category ?? '—'}</Text>
                        </View>
                      </View>

                      {/* Age */}
                      <View style={{ width: 80, paddingRight: 10 }}>
                        <Text style={[S.tdBold, { color: ageColor(t.hours_open, t.status) }]}>
                          {fmtAge(t.hours_open)}
                        </Text>
                        <Text style={S.tdSub}>{isResolved ? 'closed' : 'open'}</Text>
                      </View>

                      {/* Status */}
                      <View style={{ width: 110, paddingRight: 10 }}>
                        <View style={[S.statusBadge, { backgroundColor: sm.bg }]}>
                          <Text style={[S.statusBadgeText, { color: sm.fg }]}>{sm.label}</Text>
                        </View>
                      </View>

                      {/* Priority */}
                      <View style={{ width: 90, paddingRight: 10 }}>
                        <Text style={[S.tdBold, { fontSize: 11, color: pm.color }]}>{pm.label}</Text>
                      </View>

                      {/* Actions */}
                      <View style={{ width: 200, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <ActionBtn label="View"     icon="chatbubble-outline"       onPress={() => openThread(t)} />
                        {!isResolved && <ActionBtn label="Assign"   icon="person-add-outline"      onPress={() => openModal('assign', t)} color={Colors.blue} />}
                        {!isResolved && <ActionBtn label="Resolve"  icon="checkmark-circle-outline" onPress={() => openModal('resolve', t)} color={Colors.green} />}
                        {!isResolved && t.priority !== 'urgent' && <ActionBtn label="Escalate" icon="arrow-up-circle-outline" onPress={() => openModal('escalate', t)} color={Colors.red} />}
                        {isResolved  && <ActionBtn label="Reopen"   icon="refresh-circle-outline"  onPress={() => openModal('reopen', t)} color={Colors.orange} />}
                        {!isResolved && <ActionBtn label="Priority" icon="flag-outline"            onPress={() => openModal('priority', t)} />}
                      </View>

                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ══════════════════════════════════════════
          FILTER PICKER MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={activeModal === 'picker'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <Pressable style={S.overlay} onPress={closeModal}>
          <Pressable style={[S.sheet, { maxWidth: 360, maxHeight: 420 }]} onPress={() => {}}>
            <View style={S.mHeader}>
              <Text style={S.mTitle}>{pickerTarget?.title}</Text>
              <Pressable onPress={closeModal} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {pickerTarget?.options.map((opt, i) => {
                const current =
                  pickerTarget.key === 'status'   ? filterStatus :
                  pickerTarget.key === 'priority' ? filterPriority : filterCategory;
                const active = opt.value === current;
                return (
                  <Pressable key={i} style={[S.pickerRow, active && { backgroundColor: Colors.orangeLight }]}
                    onPress={() => {
                      if (pickerTarget.key === 'status')   setFilterStatus(opt.value);
                      if (pickerTarget.key === 'priority') setFilterPriority(opt.value);
                      if (pickerTarget.key === 'category') setFilterCategory(opt.value);
                      closeModal();
                    }}>
                    <Text style={[S.pickerRowText, active && { color: Colors.orange, fontWeight: '700' }]}>{opt.label}</Text>
                    {active && <Ionicons name="checkmark-circle" size={18} color={Colors.orange} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ══════════════════════════════════════════
          THREAD MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={activeModal === 'thread'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <View style={S.overlay}>
          <View style={[S.sheet, { maxWidth: 620 }]}>
            <View style={S.mHeader}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={S.mTitle}>#{selected?.id} — {selected?.subject}</Text>
                </View>
                {threadTicket && (
                  <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 3 }}>
                    Raised by {threadTicket.owner_name ?? '—'} · {threadTicket.homestay_name ?? '—'} ·{' '}
                    {threadTicket.category ?? '—'} · {fmtAge(selected?.hours_open ?? 0)} old
                  </Text>
                )}
              </View>
              <Pressable onPress={closeModal} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>

            {/* Ticket meta strip */}
            {threadTicket && (
              <View style={S.metaStrip}>
                <MetaChip label="Status"   val={(statusMeta[threadTicket.status]?.label ?? threadTicket.status)}   color={statusMeta[threadTicket.status]?.fg ?? Colors.gray} />
                <MetaChip label="Priority" val={(priorityMeta[threadTicket.priority]?.label ?? threadTicket.priority)} color={priorityMeta[threadTicket.priority]?.color ?? Colors.gray} />
                <MetaChip label="Assigned" val={threadTicket.assessor_name ?? 'Unassigned'} color={threadTicket.assessor_name ? Colors.dark : Colors.red} />
              </View>
            )}

            {/* Description */}
            {threadTicket?.description && (
              <View style={S.descBox}>
                <Text style={S.descLabel}>ORIGINAL REQUEST</Text>
                <Text style={S.descText}>{threadTicket.description}</Text>
              </View>
            )}

            <ScrollView style={{ maxHeight: 360, padding: 16 }} showsVerticalScrollIndicator={false}>
              {loadingThread ? (
                <ActivityIndicator color={Colors.orange} style={{ marginVertical: 40 }} />
              ) : thread.length === 0 ? (
                <View style={{ alignItems: 'center', paddingVertical: 30 }}>
                  <Ionicons name="chatbubble-outline" size={32} color={Colors.grayLight} />
                  <Text style={{ color: Colors.gray, fontSize: 13, marginTop: 8 }}>No messages yet.</Text>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  {thread.map((msg: any, idx: number) => {
                    const isAdmin = msg.sender_role === 'admin';
                    return (
                      <View key={idx} style={isAdmin ? S.bubbleRight : S.bubbleLeft}>
                        <Text style={S.bubbleSender}>
                          {msg.sender_name} · {new Date(msg.created_at).toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })}
                        </Text>
                        <Text style={S.bubbleText}>{msg.message}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>

            {/* Reply + actions footer */}
            <View style={S.threadFooter}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                <TextInput style={[S.replyInput, { flex: 1 }]} value={replyText}
                  onChangeText={setReplyText} placeholder="Type reply…" placeholderTextColor={Colors.grayLight}
                  multiline maxLength={1000} />
                <Pressable style={[S.sendBtn, (!replyText.trim() || saving) && { opacity: 0.5 }]}
                  onPress={handleReply} disabled={!replyText.trim() || saving}>
                  {saving ? <ActivityIndicator color="#fff" size="small" />
                    : <Ionicons name="send" size={16} color={Colors.white} />}
                </Pressable>
              </View>
              {selected && !(selected.status === 'resolved' || selected.status === 'closed') && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  <Pressable style={S.actionBtnBlue}  onPress={() => { closeModal(); setTimeout(() => openModal('assign', selected!), 200); }}>
                    <Ionicons name="person-add-outline" size={13} color={Colors.blue} />
                    <Text style={[S.actionBtnText, { color: Colors.blue }]}>Assign</Text>
                  </Pressable>
                  <Pressable style={S.actionBtnGreen} onPress={() => { closeModal(); setTimeout(() => openModal('resolve', selected!), 200); }}>
                    <Ionicons name="checkmark-circle-outline" size={13} color={Colors.green} />
                    <Text style={[S.actionBtnText, { color: Colors.green }]}>Resolve</Text>
                  </Pressable>
                  {selected.priority !== 'urgent' && (
                    <Pressable style={S.actionBtnRed} onPress={() => { closeModal(); setTimeout(() => openModal('escalate', selected!), 200); }}>
                      <Ionicons name="arrow-up-circle-outline" size={13} color={Colors.red} />
                      <Text style={[S.actionBtnText, { color: Colors.red }]}>Escalate</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {selected && (selected.status === 'resolved' || selected.status === 'closed') && (
                <Pressable style={[S.actionBtnBlue, { marginTop: 10 }]}
                  onPress={() => { closeModal(); setTimeout(() => openModal('reopen', selected!), 200); }}>
                  <Ionicons name="refresh-circle-outline" size={13} color={Colors.orange} />
                  <Text style={[S.actionBtnText, { color: Colors.orange }]}>Reopen Ticket</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </Modal>

      {/* ══════════════════════════════════════════
          RESOLVE MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={activeModal === 'resolve'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <Pressable style={S.overlay} onPress={closeModal}>
          <Pressable style={[S.sheet, { maxWidth: 460 }]} onPress={() => {}}>
            <View style={S.mHeader}>
              <View>
                <Text style={S.mTitle}>Resolve Ticket</Text>
                <Text style={S.mSub}>#{selected?.id} · {selected?.subject}</Text>
              </View>
              <Pressable onPress={closeModal} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>
            <View style={{ padding: 20, gap: 14 }}>
              <View style={S.confirmBox}>
                <Ionicons name="checkmark-circle" size={20} color={Colors.green} />
                <Text style={{ fontSize: 13, color: Colors.dark, flex: 1, lineHeight: 18 }}>
                  This will mark the ticket as <Text style={{ fontWeight: '700' }}>Resolved</Text> and notify the owner.
                </Text>
              </View>
              <View>
                <Text style={S.fieldLbl}>Resolution Note (optional)</Text>
                <TextInput style={[S.input, { minHeight: 80, textAlignVertical: 'top' }]}
                  value={resolveNote} onChangeText={setResolveNote} multiline
                  placeholder="Describe how the issue was resolved…" placeholderTextColor={Colors.grayLight} />
              </View>
            </View>
            <View style={S.mFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.green, borderRadius: 8, justifyContent: 'center', gap: 6 }, saving && { opacity: 0.7 }]}
                onPress={handleResolve} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 14 }}>Mark Resolved</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ══════════════════════════════════════════
          ASSIGN MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={activeModal === 'assign'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <Pressable style={S.overlay} onPress={closeModal}>
          <Pressable style={[S.sheet, { maxWidth: 460 }]} onPress={() => {}}>
            <View style={S.mHeader}>
              <View>
                <Text style={S.mTitle}>Assign Ticket</Text>
                <Text style={S.mSub}>#{selected?.id} · {selected?.subject}</Text>
              </View>
              <Pressable onPress={closeModal} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>
            <View style={{ padding: 20, gap: 12 }}>
              <View style={S.searchBox}>
                <Ionicons name="search-outline" size={13} color={Colors.gray} />
                <TextInput style={S.searchInput} value={assignSearch} onChangeText={setAssignSearch}
                  placeholder="Search assessor…" placeholderTextColor={Colors.grayLight} />
              </View>
              <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false}>
                {assessors
                  .filter((a: any) => !assignSearch || a.name.toLowerCase().includes(assignSearch.toLowerCase()))
                  .map((a: any) => (
                    <Pressable key={a.id}
                      style={[S.pickerRow, assignId === a.id && { backgroundColor: Colors.blueLight }]}
                      onPress={() => setAssignId(a.id)}>
                      <View style={{ flex: 1 }}>
                        <Text style={[S.pickerRowText, assignId === a.id && { color: Colors.blue, fontWeight: '700' }]}>{a.name}</Text>
                        {a.cluster_name && <Text style={S.tdSub}>{a.cluster_name}</Text>}
                      </View>
                      {assignId === a.id && <Ionicons name="checkmark-circle" size={18} color={Colors.blue} />}
                    </Pressable>
                  ))}
              </ScrollView>
            </View>
            <View style={S.mFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, (!assignId || saving) && { opacity: 0.5 }]}
                onPress={handleAssign} disabled={!assignId || saving}>
                {saving ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>Assign</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ══════════════════════════════════════════
          ESCALATE MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={activeModal === 'escalate'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <Pressable style={S.overlay} onPress={closeModal}>
          <Pressable style={[S.sheet, { maxWidth: 460 }]} onPress={() => {}}>
            <View style={S.mHeader}>
              <View>
                <Text style={S.mTitle}>Escalate to Urgent</Text>
                <Text style={S.mSub}>#{selected?.id} · {selected?.subject}</Text>
              </View>
              <Pressable onPress={closeModal} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>
            <View style={{ padding: 20, gap: 14 }}>
              <View style={[S.confirmBox, { backgroundColor: Colors.redLight, borderColor: Colors.red + '30' }]}>
                <Ionicons name="warning-outline" size={20} color={Colors.red} />
                <Text style={{ fontSize: 13, color: Colors.dark, flex: 1, lineHeight: 18 }}>
                  This will set priority to <Text style={{ fontWeight: '700', color: Colors.red }}>Urgent</Text> and flag it for immediate attention.
                </Text>
              </View>
              <View>
                <Text style={S.fieldLbl}>Escalation Reason (optional)</Text>
                <TextInput style={[S.input, { minHeight: 80, textAlignVertical: 'top' }]}
                  value={escalateNote} onChangeText={setEscalateNote} multiline
                  placeholder="Briefly describe why this needs urgent attention…" placeholderTextColor={Colors.grayLight} />
              </View>
            </View>
            <View style={S.mFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, { flex: 1, backgroundColor: Colors.red, borderRadius: 8, justifyContent: 'center' }, saving && { opacity: 0.7 }]}
                onPress={handleEscalate} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 14 }}>Escalate</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ══════════════════════════════════════════
          REOPEN MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={activeModal === 'reopen'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <Pressable style={S.overlay} onPress={closeModal}>
          <Pressable style={[S.sheet, { maxWidth: 460 }]} onPress={() => {}}>
            <View style={S.mHeader}>
              <View>
                <Text style={S.mTitle}>Reopen Ticket</Text>
                <Text style={S.mSub}>#{selected?.id} · {selected?.subject}</Text>
              </View>
              <Pressable onPress={closeModal} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>
            <View style={{ padding: 20, gap: 14 }}>
              <View>
                <Text style={S.fieldLbl}>Reason for Reopening (optional)</Text>
                <TextInput style={[S.input, { minHeight: 80, textAlignVertical: 'top' }]}
                  value={reopenNote} onChangeText={setReopenNote} multiline
                  placeholder="e.g. Issue persists after resolution…" placeholderTextColor={Colors.grayLight} />
              </View>
            </View>
            <View style={S.mFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]}
                onPress={handleReopen} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>Reopen</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ══════════════════════════════════════════
          CHANGE PRIORITY MODAL
      ══════════════════════════════════════════ */}
      <Modal visible={activeModal === 'priority'} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={closeModal}>
        <Pressable style={S.overlay} onPress={closeModal}>
          <Pressable style={[S.sheet, { maxWidth: 380 }]} onPress={() => {}}>
            <View style={S.mHeader}>
              <Text style={S.mTitle}>Change Priority</Text>
              <Pressable onPress={closeModal} hitSlop={8}><Ionicons name="close" size={22} color={Colors.gray} /></Pressable>
            </View>
            <View style={{ padding: 16, gap: 8 }}>
              {(['urgent','high','normal','low'] as const).map(p => {
                const pm2 = priorityMeta[p];
                const active = newPriority === p;
                return (
                  <Pressable key={p}
                    style={[S.priorityRow, active && { borderColor: pm2.color, backgroundColor: pm2.color + '15' }]}
                    onPress={() => setNewPriority(p)}>
                    <View style={[S.radioCircle, active && { borderColor: pm2.color }]}>
                      {active && <View style={[S.radioDot, { backgroundColor: pm2.color }]} />}
                    </View>
                    <Text style={[S.pickerRowText, active && { color: pm2.color, fontWeight: '700' }]}>{pm2.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={S.mFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]}
                onPress={() => handlePriorityChange(newPriority)} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={globalStyles.btnPrimaryText}>Save</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

    </AppShell>
  );
}

// ─── helper components ────────────────────────────────────────
const KpiChip = ({ icon, label, val, color, onPress }: any) => (
  <Pressable style={S.kpiChip} onPress={onPress}>
    <Ionicons name={icon} size={15} color={color} style={{ marginBottom: 4 }} />
    <Text style={[S.kpiVal, { color }]}>{val}</Text>
    <Text style={S.kpiLab}>{label}</Text>
  </Pressable>
);

const FilterPill = ({ label, onRemove }: any) => (
  <View style={S.pill}>
    <Text style={S.pillText}>{label}</Text>
    <Pressable onPress={onRemove} hitSlop={6}><Ionicons name="close" size={11} color={Colors.orange} /></Pressable>
  </View>
);

const MetaChip = ({ label, val, color }: any) => (
  <View style={S.metaChip}>
    <Text style={S.metaChipLabel}>{label}</Text>
    <Text style={[S.metaChipVal, { color }]}>{val}</Text>
  </View>
);

const ActionBtn = ({ label, icon, onPress, color = Colors.dark }: any) => (
  <Pressable style={S.actionBtn} onPress={onPress}>
    <Ionicons name={icon} size={11} color={color} />
    <Text style={[S.actionBtnLabel, { color }]}>{label}</Text>
  </Pressable>
);

// ─── styles ───────────────────────────────────────────────────
const S = StyleSheet.create({
  pageHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 },
  pageTitle:  { fontSize: 22, fontWeight: '800', color: Colors.dark },
  pageSub:    { fontSize: 12, color: Colors.gray, marginTop: 2 },

  kpiStrip:  { flexDirection: 'row', backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 16, overflow: 'hidden' },
  kpiChip:   { flex: 1, alignItems: 'center', paddingVertical: 14, borderRightWidth: 1, borderRightColor: Colors.border },
  kpiVal:    { fontSize: 18, fontWeight: '800' },
  kpiLab:    { fontSize: 8, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2, textAlign: 'center' },

  filterBar: { flexDirection: 'row', gap: 8, marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, flex: 1, maxWidth: 340 },
  searchInput:{ flex: 1, fontSize: 13, color: Colors.dark, outlineStyle: 'none' } as any,
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 180 },
  filterBtnActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  filterBtnText:   { fontSize: 12, color: Colors.gray, fontWeight: '500' },
  clearBtn:        { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 8 },
  clearBtnText:    { fontSize: 12, color: Colors.red, fontWeight: '600' },
  pillRow:   { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  pill:      { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.orangeLight, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.orange + '40' },
  pillText:  { fontSize: 12, color: Colors.orange, fontWeight: '600' },

  tableCard: { backgroundColor: Colors.white, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden', marginBottom: 8 },
  thead:     { flexDirection: 'row', backgroundColor: Colors.bg, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  th:        { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.4, paddingRight: 8 },
  tr:        { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  trEscalated: { borderLeftWidth: 3, borderLeftColor: Colors.red, backgroundColor: Colors.redLight + '40' },
  tdBold:    { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  tdText:    { fontSize: 12, color: Colors.dark },
  tdSub:     { fontSize: 11, color: Colors.gray, marginTop: 2 },
  ticketId:  { fontSize: 11, fontWeight: '800', color: Colors.gray, letterSpacing: 0.5 },
  escalatedBadge:     { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: Colors.redLight, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, borderWidth: 1, borderColor: Colors.red + '40' },
  escalatedBadgeText: { fontSize: 8, fontWeight: '800', color: Colors.red, letterSpacing: 0.5 },
  msgBadge:  { backgroundColor: Colors.orange, borderRadius: 99, minWidth: 18, height: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  msgBadgeText: { fontSize: 9, fontWeight: '800', color: Colors.white },
  categoryPill:     { backgroundColor: Colors.bg, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, borderWidth: 1, borderColor: Colors.border, alignSelf: 'flex-start' },
  categoryPillText: { fontSize: 9, fontWeight: '700', color: Colors.gray },
  statusBadge:      { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  statusBadgeText:  { fontSize: 10, fontWeight: '700' },
  actionBtn:        { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  actionBtnLabel:   { fontSize: 10, fontWeight: '700' },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet:   { backgroundColor: Colors.white, borderRadius: 16, overflow: 'hidden', width: '100%', maxHeight: '90%' },
  mHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  mTitle:  { fontSize: 17, fontWeight: '800', color: Colors.dark },
  mSub:    { fontSize: 12, color: Colors.gray, marginTop: 2 },
  mFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },

  metaStrip: { flexDirection: 'row', gap: 0, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  metaChip:  { flex: 1, padding: 10, alignItems: 'center', borderRightWidth: 1, borderRightColor: Colors.border },
  metaChipLabel: { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 2 },
  metaChipVal:   { fontSize: 12, fontWeight: '700' },
  descBox:  { backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border, padding: 14 },
  descLabel:{ fontSize: 9, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  descText: { fontSize: 13, color: Colors.dark, lineHeight: 20 },

  bubbleLeft:  { backgroundColor: Colors.bg, padding: 12, borderRadius: 12, borderBottomLeftRadius: 3, alignSelf: 'flex-start', maxWidth: '80%' },
  bubbleRight: { backgroundColor: Colors.orangeLight, padding: 12, borderRadius: 12, borderBottomRightRadius: 3, alignSelf: 'flex-end', maxWidth: '80%' },
  bubbleSender:{ fontSize: 10, fontWeight: '700', color: Colors.gray, marginBottom: 5 },
  bubbleText:  { fontSize: 13, color: Colors.dark, lineHeight: 18 },

  threadFooter:   { padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },
  replyInput:     { backgroundColor: Colors.bg, borderRadius: 8, padding: 12, fontSize: 13, borderWidth: 1, borderColor: Colors.border, color: Colors.dark, maxHeight: 100 },
  sendBtn:        { width: 44, height: 44, borderRadius: 10, backgroundColor: Colors.orange, alignItems: 'center', justifyContent: 'center' },
  actionBtnBlue:  { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.blue, backgroundColor: Colors.blueLight },
  actionBtnGreen: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.green, backgroundColor: Colors.greenLight },
  actionBtnRed:   { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: Colors.red, backgroundColor: Colors.redLight },
  actionBtnText:  { fontSize: 12, fontWeight: '700' },

  pickerRow:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  pickerRowText: { fontSize: 14, color: Colors.dark, fontWeight: '500', flex: 1 },
  fieldLbl:      { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  input:         { backgroundColor: Colors.bg, borderRadius: 8, padding: 12, fontSize: 13, borderWidth: 1, borderColor: Colors.border, color: Colors.dark },
  confirmBox:    { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: Colors.greenLight, borderRadius: 8, padding: 14, borderWidth: 1, borderColor: Colors.green + '30' },
  priorityRow:   { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  radioCircle:   { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  radioDot:      { width: 10, height: 10, borderRadius: 5 },
});