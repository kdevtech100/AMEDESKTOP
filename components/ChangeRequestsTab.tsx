// ─────────────────────────────────────────────────────────────
// ChangeRequestsTab — shared component for admin/profile.tsx
// and assessor/homestay-profile.tsx
//
// Props:
//   homestayId: number
//   role: 'admin' | 'assessor'
// ─────────────────────────────────────────────────────────────

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator, Modal, Pressable,
    StyleSheet, Text, TextInput, View
} from 'react-native';

import { Colors } from '../constants/Theme';
import {
    fetchAssessorHomestayChangeRequests,
    fetchHomestayChangeRequests,
    reviewAssessorHomestayChangeRequest,
    reviewHomestayChangeRequest,
} from '../src/api/service';
import { globalStyles } from '../styles/globalStyles';

interface ChangeRequest {
  id: number;
  owner_id: number;
  owner_name: string;
  owner_phone: string;
  field_name: string;
  field_label?: string;
  current_value?: string;
  requested_value: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by?: string;
  reviewed_at?: string;
  review_note?: string;
  created_at: string;
}

const STATUS_META = {
  pending:  { bg: Colors.orangeLight, fg: Colors.orange, icon: 'hourglass-outline'      },
  approved: { bg: Colors.greenLight,  fg: Colors.green,  icon: 'checkmark-circle-outline'},
  rejected: { bg: Colors.redLight,    fg: Colors.red,    icon: 'close-circle-outline'   },
};

const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

interface Props {
  homestayId: number;
  role: 'admin' | 'assessor';
}

export default function ChangeRequestsTab({ homestayId, role }: Props) {
  const [changes,   setChanges]   = useState<ChangeRequest[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [saving,    setSaving]    = useState(false);
  const [feedback,  setFeedback]  = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Review modal
  const [reviewModal, setReviewModal] = useState(false);
  const [selected,    setSelected]    = useState<ChangeRequest | null>(null);
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject'>('approve');
  const [reviewNote,   setReviewNote]   = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = role === 'admin'
        ? await fetchHomestayChangeRequests(homestayId)
        : await fetchAssessorHomestayChangeRequests(homestayId);
      setChanges(res.data ?? []);
    } catch { setChanges([]); }
    finally { setLoading(false); }
  }, [homestayId, role]);

  useEffect(() => { load(); }, [load]);

  const openReview = (change: ChangeRequest, action: 'approve' | 'reject') => {
    setSelected(change);
    setReviewAction(action);
    setReviewNote('');
    setReviewModal(true);
  };

  const handleSubmitReview = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      if (role === 'admin') {
        await reviewHomestayChangeRequest(homestayId, selected.id, reviewAction, reviewNote || undefined);
      } else {
        await reviewAssessorHomestayChangeRequest(homestayId, selected.id, reviewAction, reviewNote || undefined);
      }
      setReviewModal(false);
      setFeedback({
        type: 'success',
        msg: reviewAction === 'approve'
          ? `Change approved and applied to homestay profile.`
          : `Change request rejected.`,
      });
      setTimeout(() => setFeedback(null), 4000);
      await load();
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Failed to submit review.' });
    } finally { setSaving(false); }
  };

  const pending  = changes.filter(c => c.status === 'pending');
  const reviewed = changes.filter(c => c.status !== 'pending');

  if (loading) return <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />;

  return (
    <View style={{ gap: 14 }}>
      {/* Feedback */}
      {feedback && (
        <View style={[S.feedback, { backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight }]}>
          <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={14}
            color={feedback.type === 'success' ? Colors.green : Colors.red} />
          <Text style={[S.feedbackText, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>
            {feedback.msg}
          </Text>
          <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
            <Ionicons name="close" size={13} color={feedback.type === 'success' ? Colors.green : Colors.red} />
          </Pressable>
        </View>
      )}

      {/* Empty state */}
      {changes.length === 0 && (
        <View style={globalStyles.emptyState}>
          <Ionicons name="create-outline" size={44} color={Colors.grayLight} />
          <Text style={globalStyles.emptyTitle}>No change requests</Text>
          <Text style={globalStyles.emptyDesc}>The owner hasn't submitted any profile update requests yet.</Text>
        </View>
      )}

      {/* Pending changes */}
      {pending.length > 0 && (
        <View style={S.card}>
          <View style={S.cardHeader}>
            <View style={[S.badge, { backgroundColor: Colors.orangeLight }]}>
              <Ionicons name="hourglass-outline" size={12} color={Colors.orange} />
              <Text style={[S.badgeText, { color: Colors.orange }]}>Awaiting Review — {pending.length}</Text>
            </View>
          </View>

          {pending.map((c, idx) => (
            <View key={c.id} style={[S.changeRow, idx === pending.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1 }}>
                {/* Field + owner */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <Text style={S.fieldLabel}>{c.field_label ?? c.field_name}</Text>
                  <Text style={S.ownerChip}>
                    <Ionicons name="person-outline" size={10} color={Colors.gray} /> {c.owner_name}
                  </Text>
                  <Text style={S.dateChip}>{fmtDate(c.created_at)}</Text>
                </View>

                {/* Value diff */}
                <View style={S.diffBox}>
                  <View style={S.diffCurrent}>
                    <Text style={S.diffLabel}>CURRENT</Text>
                    <Text style={S.diffValue}>{c.current_value || '—'}</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={16} color={Colors.gray} />
                  <View style={S.diffNew}>
                    <Text style={[S.diffLabel, { color: Colors.teal }]}>REQUESTED</Text>
                    <Text style={[S.diffValue, { color: Colors.dark, fontWeight: '800' }]}>{c.requested_value}</Text>
                  </View>
                </View>
              </View>

              {/* Action buttons */}
              <View style={S.actionBtns}>
                <Pressable style={S.approveBtn} onPress={() => openReview(c, 'approve')}>
                  <Ionicons name="checkmark-circle-outline" size={14} color={Colors.green} />
                  <Text style={[S.actionBtnText, { color: Colors.green }]}>Approve</Text>
                </Pressable>
                <Pressable style={S.rejectBtn} onPress={() => openReview(c, 'reject')}>
                  <Ionicons name="close-circle-outline" size={14} color={Colors.red} />
                  <Text style={[S.actionBtnText, { color: Colors.red }]}>Reject</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Reviewed changes history */}
      {reviewed.length > 0 && (
        <View style={S.card}>
          <View style={S.cardHeader}>
            <Text style={S.cardTitle}>Review History ({reviewed.length})</Text>
          </View>
          {reviewed.map((c, idx) => {
            const sm = STATUS_META[c.status] ?? STATUS_META.pending;
            return (
              <View key={c.id} style={[S.changeRow, { opacity: 0.8 }, idx === reviewed.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={S.fieldLabel}>{c.field_label ?? c.field_name}</Text>
                    <View style={[S.badge, { backgroundColor: sm.bg }]}>
                      <Ionicons name={sm.icon as any} size={10} color={sm.fg} />
                      <Text style={[S.badgeText, { color: sm.fg }]}>{c.status.charAt(0).toUpperCase() + c.status.slice(1)}</Text>
                    </View>
                  </View>
                  <Text style={S.historyValue}>
                    "{c.current_value || '—'}" → "{c.requested_value}"
                  </Text>
                  <Text style={S.historyMeta}>
                    By {c.owner_name} · Reviewed by {c.reviewed_by ?? '—'} on {fmtDate(c.reviewed_at)}
                  </Text>
                  {c.review_note && (
                    <Text style={S.historyNote}>Note: {c.review_note}</Text>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Review Confirm Modal */}
      <Modal visible={reviewModal} transparent animationType="fade"
        statusBarTranslucent hardwareAccelerated onRequestClose={() => setReviewModal(false)}>
        <Pressable style={S.overlay} onPress={() => setReviewModal(false)}>
          <Pressable style={S.sheet} onPress={() => {}}>
            <View style={S.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={S.sheetTitle}>
                  {reviewAction === 'approve' ? '✅ Approve Change' : '❌ Reject Change'}
                </Text>
                {selected && (
                  <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 4 }}>
                    {selected.field_label ?? selected.field_name} · {selected.owner_name}
                  </Text>
                )}
              </View>
              <Pressable onPress={() => setReviewModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            <View style={{ padding: 20, gap: 14 }}>
              {/* Value preview */}
              {selected && (
                <View style={[S.diffBox, { padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={S.diffLabel}>CURRENT</Text>
                    <Text style={S.diffValue}>{selected.current_value || '—'}</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={16} color={Colors.gray} />
                  <View style={{ flex: 1 }}>
                    <Text style={[S.diffLabel, { color: reviewAction === 'approve' ? Colors.green : Colors.red }]}>
                      {reviewAction === 'approve' ? 'WILL BE SET TO' : 'REJECTED VALUE'}
                    </Text>
                    <Text style={[S.diffValue, { fontWeight: '800', color: reviewAction === 'approve' ? Colors.green : Colors.red }]}>
                      {selected.requested_value}
                    </Text>
                  </View>
                </View>
              )}

              {/* Note */}
              <View>
                <Text style={S.inputLabel}>
                  {reviewAction === 'approve' ? 'Approval Note (optional)' : 'Reason for Rejection (optional)'}
                </Text>
                <TextInput
                  style={[S.input, { minHeight: 70, textAlignVertical: 'top' }]}
                  value={reviewNote}
                  onChangeText={setReviewNote}
                  multiline
                  placeholder={reviewAction === 'approve'
                    ? 'Any notes about this approval…'
                    : 'Why is this change being rejected?'}
                  placeholderTextColor={Colors.grayLight}
                />
              </View>

              {reviewAction === 'approve' && (
                <View style={[S.warnBox, { backgroundColor: Colors.greenLight, borderColor: Colors.green + '40' }]}>
                  <Ionicons name="information-circle-outline" size={16} color={Colors.green} />
                  <Text style={{ fontSize: 12, color: Colors.green, flex: 1, lineHeight: 18 }}>
                    Approving will immediately update the homestay profile with this new value.
                  </Text>
                </View>
              )}
            </View>

            <View style={S.sheetFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                onPress={() => setReviewModal(false)} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, { flex: 1, borderRadius: 8, justifyContent: 'center',
                  backgroundColor: reviewAction === 'approve' ? Colors.green : Colors.red,
                }, saving && { opacity: 0.7 }]}
                onPress={handleSubmitReview} disabled={saving}>
                {saving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 14 }}>
                      {reviewAction === 'approve' ? 'Approve & Apply' : 'Reject'}
                    </Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const S = StyleSheet.create({
  feedback:     { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 12 },
  feedbackText: { flex: 1, fontSize: 13, fontWeight: '600' },

  card:       { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  cardTitle:  { fontSize: 13, fontWeight: '700', color: Colors.dark },

  badge:      { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  badgeText:  { fontSize: 11, fontWeight: '700' },

  changeRow:  { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: Colors.dark },
  ownerChip:  { fontSize: 11, color: Colors.gray },
  dateChip:   { fontSize: 11, color: Colors.gray },

  diffBox:    { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.bg, borderRadius: 8, padding: 10, marginTop: 4 },
  diffCurrent:{ flex: 1 },
  diffNew:    { flex: 1 },
  diffLabel:  { fontSize: 9, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  diffValue:  { fontSize: 13, color: Colors.gray },

  actionBtns: { gap: 6, alignItems: 'flex-end' },
  approveBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: Colors.green, backgroundColor: Colors.greenLight },
  rejectBtn:  { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: Colors.red, backgroundColor: Colors.redLight },
  actionBtnText: { fontSize: 11, fontWeight: '700' },

  historyValue: { fontSize: 12, color: Colors.gray },
  historyMeta:  { fontSize: 11, color: Colors.grayLight, marginTop: 2 },
  historyNote:  { fontSize: 11, color: Colors.orange, fontStyle: 'italic', marginTop: 2 },

  overlay:     { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet:       { backgroundColor: Colors.white, borderRadius: 16, width: '100%', maxWidth: 520, overflow: 'hidden' },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  sheetTitle:  { fontSize: 17, fontWeight: '800', color: Colors.dark },
  sheetFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border },
  inputLabel:  { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  input:       { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, fontSize: 13, color: Colors.dark, backgroundColor: Colors.bg },
  warnBox:     { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 8, padding: 12, borderWidth: 1 },
});