import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchOwnerRequests, replyToOwnerRequest } from '../../src/api/service';
import { getDB } from '../../src/db';
import { getOwnerCache, saveOwnerCache } from '../../src/db/cache.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { globalStyles } from '../../styles/globalStyles';

// ── TYPES & CONFIG ──
type TicketStatus = string; // all API status values supported

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  // API values
  open:        { label: 'Open',        bg: Colors.blueLight,   text: Colors.blue },
  in_progress: { label: 'In Progress', bg: Colors.orangeLight, text: Colors.orange },
  resolved:    { label: 'Resolved',    bg: Colors.greenLight,  text: Colors.green },
  closed:      { label: 'Closed',      bg: Colors.bg,          text: Colors.gray },
  // normalised values used internally
  inprogress:  { label: 'In Progress', bg: Colors.orangeLight, text: Colors.orange },
  pending:     { label: 'Pending',     bg: Colors.yellowLight, text: Colors.yellowDark },
};

// Safe getter — never crashes on unknown status
const getStatusConfig = (status: string) =>
  STATUS_CONFIG[status] ?? { label: status, bg: Colors.bg, text: Colors.gray };

// ── SUB-COMPONENTS ──

const StatusBadge = ({ status }: { status: string }) => {
  const config = getStatusConfig(status);
  return (
    <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
      <Text style={[styles.statusText, { color: config.text }]}>{config.label}</Text>
    </View>
  );
};

const ChatBubble = ({ msg }: { msg: any }) => {
  const isSent = msg.type === 'sent';
  return (
    <View style={[styles.msgWrapper, isSent ? styles.msgSent : styles.msgRecv]}>
      <View style={[styles.msgBubble, isSent ? styles.bubbleSent : styles.bubbleRecv]}>
        <Text style={[styles.msgText, isSent && styles.textSent]}>{msg.text}</Text>
      </View>
      <Text style={styles.msgTime}>{msg.time}</Text>
    </View>
  );
};

const TicketItem = ({ ticket, isExpanded, onToggle, messages, replyText, onReplyChange, onSendReply, sending }: any) => {
  const isResolved = ticket.status === 'resolved';

  return (
    <View style={styles.card}>
      <Pressable style={styles.cardHeader} onPress={() => onToggle(ticket.id)}>
        <View style={{ flex: 1 }}>
          <Text style={styles.ticketTitle}>{ticket.title}</Text>
          <Text style={styles.ticketMeta}>{ticket.category} · {ticket.date}</Text>
        </View>
        <View style={styles.headerRight}>
          <StatusBadge status={ticket.status} />
          <Ionicons name={isExpanded ? "chevron-up" : "chevron-down"} size={18} color={Colors.gray} />
        </View>
      </Pressable>

      {isExpanded && (
        <View style={styles.chatSection}>
          <View style={styles.chatBody}>
            {(!messages || messages.length === 0) ? (
              <Text style={{ color: Colors.gray, fontSize: 13, textAlign: 'center', padding: 16 }}>No messages yet.</Text>
            ) : (
              messages.map((msg: any, i: number) => (
                <ChatBubble key={msg.id ?? i} msg={msg} />
              ))
            )}
          </View>

          <View style={styles.chatFooter}>
            {isResolved ? (
              <View style={styles.resolvedBox}>
                <Ionicons name="checkmark-circle" size={16} color={Colors.green} />
                <Text style={styles.resolvedText}>This request has been resolved.</Text>
              </View>
            ) : (
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.chatInput}
                  placeholder="Type your reply..."
                  placeholderTextColor={Colors.gray}
                  value={replyText ?? ''}
                  onChangeText={onReplyChange}
                />
                <Pressable
                  style={[styles.sendBtn, sending && { opacity: 0.6 }]}
                  onPress={onSendReply}
                  disabled={!!sending}
                >
                  {sending
                    ? <ActivityIndicator size="small" color={Colors.white} />
                    : <Text style={styles.sendBtnText}>Send</Text>
                  }
                </Pressable>
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
};

// ── Message normaliser — raw API row → { id, type, text, time } ──
const normaliseMsg = (m: any) => ({
  id:   m.id,
  type: (m.sender_role === 'owner' ? 'sent' : 'recv') as 'sent' | 'recv',
  text: m.message ?? m.text ?? '',
  time: m.created_at
    ? new Date(m.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : '',
});

// ── MAIN COMPONENT ──

export default function OwnerRequestsList() {
  const router = useRouter();
  const { isOnline } = useNetwork();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [tickets,    setTickets]    = useState<any[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache,  setFromCache]  = useState(false);
  // reply state per ticket id
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [sending,    setSending]    = useState<string | null>(null);
  // thread messages loaded on expand
  const [threadMap,  setThreadMap]  = useState<Record<string, any[]>>({});

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      if (isOnline !== false) {
        const res = await fetchOwnerRequests();
        const data = res.data ?? [];
        setTickets(data);
        // Pre-populate threadMap from embedded messages in list response
        const initialThreads: Record<string, any[]> = {};
        data.forEach((t: any) => {
          if (Array.isArray(t.messages)) {
            initialThreads[String(t.id)] = t.messages.map(normaliseMsg);
          }
        });
        setThreadMap(initialThreads);
        const db = await getDB();
        await saveOwnerCache(db, 'owner_requests', data);
        setFromCache(false);
      } else { throw new Error('offline'); }
    } catch {
      const db = await getDB();
      const cached = await getOwnerCache(db, 'owner_requests');
      if (cached) {
        setTickets(cached);
        // Restore threads from cache too
        const cachedThreads: Record<string, any[]> = {};
        cached.forEach((t: any) => {
          if (Array.isArray(t.messages)) {
            cachedThreads[String(t.id)] = t.messages.map(normaliseMsg);
          }
        });
        setThreadMap(cachedThreads);
        setFromCache(true);
      }
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOnline]);

  useEffect(() => { load(); }, [load]);

  // Toggle expand — messages already loaded from list response
  const handleToggle = (id: string) => {
    setExpandedId(prev => prev === id ? null : id);
  };

  const handleSendReply = async (ticketId: string) => {
    const msg = replyTexts[ticketId]?.trim();
    if (!msg) return;
    setSending(ticketId);
    try {
      await replyToOwnerRequest(Number(ticketId), msg);
      setReplyTexts(prev => ({ ...prev, [ticketId]: '' }));
      // Reload full list to get fresh embedded messages
      const res = await fetchOwnerRequests();
      const data = res.data ?? [];
      setTickets(data);
      const freshThreads: Record<string, any[]> = {};
      data.forEach((t: any) => {
        if (Array.isArray(t.messages)) freshThreads[String(t.id)] = t.messages.map(normaliseMsg);
      });
      setThreadMap(freshThreads);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to send reply.');
    } finally { setSending(null); }
  };

  const TICKETS = tickets.map(t => ({
    id:       String(t.id),
    title:    t.subject,
    category: t.category ?? 'General',
    date:     t.created_at ? new Date(t.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '---',
    status:   (t.status ?? 'open') as string,

  }));

  if (loading) return (
    <AppShell currentRole="owner">
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={Colors.orange} /></View>
    </AppShell>
  );

  return (
    <AppShell currentRole="owner">

      {fromCache && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.orange, paddingHorizontal: 20, paddingVertical: 10 }}>
          <Ionicons name="cloud-offline-outline" size={14} color={Colors.white} />
          <Text style={{ fontSize: 12, color: Colors.white, fontWeight: '600', flex: 1 }}>Offline — showing cached requests.</Text>
        </View>
      )}

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.orange} />}
      >
        <View style={styles.headerActionRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text style={globalStyles.h2}>My Requests</Text>
              <Text style={globalStyles.textLight}>Track support threads and replies</Text>
            </View>
            <Pressable
              style={[globalStyles.btn, globalStyles.btnPrimary]}
              onPress={() => router.push('/owner/request' as any)}
            >
              <Ionicons name="add" size={15} color={Colors.white} />
              <Text style={globalStyles.btnPrimaryText}>New Request</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.listContainer}>
          {TICKETS.length === 0 ? (
            <View style={globalStyles.emptyState}>
              <Ionicons name="chatbubbles-outline" size={44} color={Colors.grayLight} />
              <Text style={globalStyles.emptyTitle}>No requests yet</Text>
              <Text style={globalStyles.emptyDesc}>Tap "+ New Request" to ask your mentor for support.</Text>
            </View>
          ) : TICKETS.map((ticket) => (
            <TicketItem
              key={ticket.id}
              ticket={ticket}
              isExpanded={expandedId === ticket.id}
              onToggle={handleToggle}
              messages={threadMap[ticket.id] ?? []}
              replyText={replyTexts[ticket.id] ?? ''}
                  onReplyChange={(v: string) => setReplyTexts(prev => ({ ...prev, [ticket.id]: v }))}
                  onSendReply={() => handleSendReply(ticket.id)}
                  sending={sending === ticket.id}
            />
          ))}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  headerActionRow: { marginBottom: 20 },
  listContainer: { gap: 16 },
  card: { 
    backgroundColor: Colors.white, 
    borderRadius: 12, 
    borderWidth: 1, 
    borderColor: Colors.border, 
    overflow: 'hidden' 
  },
  cardHeader: { 
    padding: 16, 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: Colors.white 
  },
  headerRight: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 8 
  },
  ticketTitle: { 
    fontSize: 14, 
    fontWeight: '700', 
    color: Colors.dark, 
    marginBottom: 4 
  },
  ticketMeta: { 
    fontSize: 11, 
    color: Colors.gray 
  },

  // Status Badges
  statusBadge: { 
    paddingHorizontal: 8, 
    paddingVertical: 4, 
    borderRadius: 6 
  },
  statusText: { 
    fontSize: 10, 
    fontWeight: '800', 
    textTransform: 'uppercase' 
  },

  // Chat Section
  chatSection: { 
    borderTopWidth: 1, 
    borderTopColor: Colors.border 
  },
  chatBody: { 
    padding: 16, 
    backgroundColor: Colors.bg, 
    gap: 12 
  },
  msgWrapper: { 
    maxWidth: '85%' 
  },
  msgSent: { alignSelf: 'flex-end' },
  msgRecv: { alignSelf: 'flex-start' },
  
  msgBubble: { 
    padding: 12, 
    borderRadius: 12 
  },
  bubbleSent: { 
    backgroundColor: Colors.orange, 
    borderTopRightRadius: 2 
  },
  bubbleRecv: { 
    backgroundColor: Colors.white, 
    borderWidth: 1, 
    borderColor: Colors.border, 
    borderTopLeftRadius: 2 
  },
  
  msgText: { 
    fontSize: 13, 
    color: Colors.dark, 
    lineHeight: 18 
  },
  textSent: { color: Colors.white },
  msgTime: { 
    fontSize: 10, 
    color: Colors.gray, 
    marginTop: 4, 
    paddingHorizontal: 4 
  },

  // Footer
  chatFooter: { 
    padding: 12, 
    borderTopWidth: 1, 
    borderTopColor: Colors.border, 
    backgroundColor: Colors.white 
  },
  inputRow: { 
    flexDirection: 'row', 
    gap: 8 
  },
  chatInput: { 
    flex: 1, 
    height: 40, 
    backgroundColor: Colors.bg, 
    borderRadius: 8, 
    paddingHorizontal: 12, 
    fontSize: 13, 
    color: Colors.dark, 
    borderWidth: 1, 
    borderColor: Colors.border 
  },
  sendBtn: { 
    backgroundColor: Colors.orange, 
    paddingHorizontal: 16, 
    borderRadius: 8, 
    justifyContent: 'center' 
  },
  sendBtnText: { 
    color: Colors.white, 
    fontSize: 13, 
    fontWeight: '700' 
  },
  
  resolvedBox: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: 6, 
    paddingVertical: 4 
  },
  resolvedText: { 
    fontSize: 12, 
    color: Colors.gray, 
    fontWeight: '600' 
  },
});