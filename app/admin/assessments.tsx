import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  deleteAssessmentForm,
  fetchAssessmentForms,
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

interface Form {
  id: number;
  title: string;
  target: string;
  status: 'Draft' | 'Published';
  version: string;
  section_count: number;
  created_by_name?: string;
}

export default function AdminAssessments() {
  const router = useRouter();

  const [forms, setForms]               = useState<Form[]>([]);
  const [loading, setLoading]           = useState(true);
  const [refreshing, setRefreshing]     = useState(false);
  const [formToDelete, setFormToDelete] = useState<Form | null>(null);
  const [deleting, setDeleting]         = useState(false);

  const loadForms = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetchAssessmentForms();
      setForms(res.data);
    } catch {
      Alert.alert('Error', 'Failed to load assessment forms.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadForms(); }, []);

  const handleDelete = async () => {
    if (!formToDelete) return;
    setDeleting(true);
    try {
      await deleteAssessmentForm(formToDelete.id);
      setFormToDelete(null);
      loadForms();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to delete form.');
    } finally {
      setDeleting(false);
    }
  };

  const navigateToBuilder = (formId?: number) => {
    if (formId) {
      router.push({ pathname: '/admin/form-builder', params: { id: String(formId) } });
    } else {
      router.push('/admin/form-builder');
    }
  };

  const navigateToPreview = (formId: number) => {
    router.push({ pathname: '/admin/preview-assessment', params: { id: String(formId) } });
  };

  return (
    <AppShell currentRole="admin">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadForms(true)} />
        }
      >
        {/* ACTION STRIP */}
        <View style={{ marginBottom: 16, flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable
            style={[globalStyles.btn, globalStyles.btnPrimary]}
            onPress={() => navigateToBuilder()}
          >
            <Ionicons name="add" size={18} color={Colors.white} />
            <Text style={globalStyles.btnPrimaryText}>Create New Form</Text>
          </Pressable>
        </View>

        {/* KPI STRIP */}
        <View style={{ marginBottom: 20 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            <KpiCard label="Total Forms"  value={String(forms.length)} />
            <KpiCard label="Published"    value={String(forms.filter(f => f.status === 'Published').length)} color={Colors.green} />
            <KpiCard label="Drafts"       value={String(forms.filter(f => f.status === 'Draft').length)}     color={Colors.orange} />
          </ScrollView>
        </View>

        {/* TABLE */}
        {loading ? (
          <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />
        ) : forms.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="clipboard-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>No forms yet</Text>
            <Text style={globalStyles.emptyDesc}>Tap Create New Form to get started.</Text>
          </View>
        ) : (
          <View style={[globalStyles.card, { padding: 0 }]}>
            <View>

                {/* Header Row */}
                <View style={styles.tableHeaderRow}>
                  <Text style={[styles.tableHeaderCell, { flex: 3 }]}>Form Title</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 2 }]}>Target Audience</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Version</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 1 }]}>Status</Text>
                  <Text style={[styles.tableHeaderCell, { flex: 3 }]}>Actions</Text>
                </View>

                {forms.map((form, idx) => (
                  <View
                    key={form.id}
                    style={[
                      styles.tableRow,
                      idx === forms.length - 1 && { borderBottomWidth: 0 }
                    ]}
                  >
                    <View style={[styles.tableCell, { flex: 3 }]}>
                      <Text style={styles.cellTitle}>{form.title}</Text>
                      <Text style={styles.cellSub}>{form.section_count} Sections</Text>
                    </View>
                    <View style={[styles.tableCell, { flex: 2 }]}>
                      <Text style={styles.cellText}>{form.target ?? '—'}</Text>
                    </View>
                    <View style={[styles.tableCell, { flex: 1 }]}>
                      <Text style={styles.cellText}>{form.version}</Text>
                    </View>
                    <View style={[styles.tableCell, { flex: 1 }]}>
                      <Badge
                        label={form.status}
                        type={form.status === 'Published' ? 'operational' : 'pending'}
                      />
                    </View>
                    <View style={[styles.tableCell, { width: 240, flexDirection: 'row', gap: 6 }]}>
                      <Pressable style={styles.smBtn} onPress={() => navigateToPreview(form.id)}>
                        <Ionicons name="eye-outline" size={14} color={Colors.dark} />
                        <Text style={styles.smBtnText}>Preview</Text>
                      </Pressable>
                      <Pressable style={styles.smBtn} onPress={() => navigateToBuilder(form.id)}>
                        <Ionicons name="pencil" size={14} color={Colors.dark} />
                        <Text style={styles.smBtnText}>Edit</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.smBtn, { borderColor: Colors.redLight, backgroundColor: Colors.redLight }]}
                        onPress={() => setFormToDelete(form)}
                      >
                        <Ionicons name="trash-outline" size={14} color={Colors.red} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* DELETE MODAL */}
      <Modal visible={formToDelete !== null} transparent animationType="slide" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Delete Form</Text>
              <Pressable onPress={() => setFormToDelete(null)}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ padding: 20 }}>
              <Text style={{ fontSize: 14, color: Colors.dark, fontWeight: '600', marginBottom: 10 }}>
                Delete "{formToDelete?.title}"?
              </Text>
              <Text style={{ fontSize: 13, color: Colors.gray, lineHeight: 18 }}>
                This cannot be undone. All sections, blocks and fields inside will be removed.
              </Text>
            </View>
            <View style={styles.modalFooter}>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                onPress={() => setFormToDelete(null)}
                disabled={deleting}
              >
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, backgroundColor: Colors.red }, deleting && { opacity: 0.7 }]}
                onPress={handleDelete}
                disabled={deleting}
              >
                {deleting
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={globalStyles.btnPrimaryText}>Delete</Text>
                }
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

const KpiCard = ({ label, value, color = Colors.dark }: any) => (
  <View style={{ backgroundColor: Colors.white, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, minWidth: 140 }}>
    <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 4 }}>{label}</Text>
    <Text style={{ fontSize: 28, fontWeight: '800', color }}>{value}</Text>
  </View>
);

const Badge = ({ label, type }: { label: string; type: string }) => {
  let bg = Colors.grayLight; let color = Colors.gray;
  if (type === 'operational') { bg = Colors.greenLight; color = Colors.green; }
  if (type === 'pending')     { bg = Colors.yellowLight; color = Colors.yellowDark; }
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 }}>
      <Text style={{ fontSize: 10, fontWeight: '700', color }}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: Colors.bg },
  tableHeaderCell: { fontSize: 12, fontWeight: '700', color: Colors.gray, paddingRight: 10 },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 16, paddingHorizontal: 16, alignItems: 'center' },
  tableCell: { paddingRight: 10, justifyContent: 'center' },
  cellTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  cellText: { fontSize: 13, fontWeight: '500', color: Colors.dark },
  cellSub: { fontSize: 11, color: Colors.gray },
  smBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: Colors.border, borderRadius: 6 },
  smBtnText: { fontSize: 11, fontWeight: '700', color: Colors.dark },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center' },
  modalCard: { backgroundColor: Colors.white,
    width: '100%', maxWidth: 560, borderRadius: 16, overflow: 'hidden'},
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Colors.dark },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 20, borderTopWidth: 1, borderTopColor: Colors.border },
});