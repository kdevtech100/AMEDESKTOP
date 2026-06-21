import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import {
  createKnowledgeResource,
  deleteKnowledgeResource,
  fetchKnowledgeResources,
  updateKnowledgeResource
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────
// TYPES & CONSTANTS
// ─────────────────────────────────────────
type ModalType = 'none' | 'upload_resource' | 'edit_resource' | 'preview_resource' | 'delete_resource';

interface Resource {
  id: string | number;
  title: string;
  type: string;
  audience: string;
  status: 'Published' | 'Draft';
  updated: string;
  desc: string;
  file_url?: string;
}

const TABS = ['All', 'Guide', 'Video', 'Checklist', 'Document', 'Link'];
const ITEMS_PER_PAGE = 6;

export default function AdminKnowledgebase() {
  const router = useRouter();

  // App State
  const [activeModal, setActiveModal] = useState<ModalType>('none');
  const [resourceList, setResourceList] = useState<Resource[]>([]);
  const [selectedItem, setSelectedItem] = useState<Resource | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Pagination & Tabs State
  const [activeTab, setActiveTab] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);

  // Form State
  const [title, setTitle] = useState('');
  const [type, setType] = useState('Guide');
  const [audience, setAudience] = useState('Owner');
  const [status, setStatus] = useState<'Published' | 'Draft'>('Draft');
  const [desc, setDesc] = useState('');

  // File State
  const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);

  // ─────────────────────────────────────────
  // DATA FETCHING
  // ─────────────────────────────────────────
  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchKnowledgeResources();
      setResourceList(Array.isArray(res) ? res : (res?.data || []));
    } catch (e) {
      Alert.alert('Error', 'Failed to load resources.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  // ─────────────────────────────────────────
  // FILTERING & PAGINATION LOGIC
  // ─────────────────────────────────────────

  // Reset to page 1 whenever the tab changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab]);

  const filteredResources = useMemo(() => {
    if (activeTab === 'All') return resourceList;
    return resourceList.filter(r => r.type === activeTab);
  }, [resourceList, activeTab]);

  const totalPages = Math.max(1, Math.ceil(filteredResources.length / ITEMS_PER_PAGE));

  const paginatedResources = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredResources.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredResources, currentPage]);

  // Safety catch: If you delete the last item on a page, go back one page
  useEffect(() => {
    if (paginatedResources.length === 0 && currentPage > 1) {
      setCurrentPage(prev => prev - 1);
    }
  }, [paginatedResources.length, currentPage]);

  // ─────────────────────────────────────────
  // DOCUMENT PICKER
  // ─────────────────────────────────────────
  const handlePickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets.length > 0) {
        setSelectedFile(result.assets[0]);
      }
    } catch (err) {
      console.log('Error picking document', err);
    }
  };

  // ─────────────────────────────────────────
  // MULTIPART/FORM-DATA UPLOAD
  // ─────────────────────────────────────────
  const handleSave = async () => {
    if (!title.trim()) return Alert.alert('Error', 'Title is required');
    setIsSubmitting(true);

    try {
      const fields: Record<string, string> = {
        title: title,
        type: type,
        audience: audience,
        status: status,
        desc: desc,
      };

      const fileField = selectedFile ? {
        fieldName: 'file',
        uri: selectedFile.uri
      } : undefined;

      const isEditing = activeModal === 'edit_resource' && selectedItem;

      if (isEditing) {
        await updateKnowledgeResource(selectedItem.id, fields, fileField);
        Alert.alert('Success', 'Resource updated successfully!');
      } else {
        await createKnowledgeResource(fields, fileField);
        Alert.alert('Success', 'Resource created successfully!');
      }

      closeModals();
      loadData();

    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to save resource.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ─────────────────────────────────────────
  // ACTIONS
  // ─────────────────────────────────────────
  const handleDeleteConfirm = async () => {
    if (!selectedItem) return;
    setIsSubmitting(true);
    try {
      await deleteKnowledgeResource(selectedItem.id);
      Alert.alert('Success', 'Resource deleted.');
      closeModals();
      loadData();
    } catch (e) {
      Alert.alert('Error', 'Failed to delete resource.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenLink = () => {
    if (selectedItem?.file_url) {
      Linking.openURL(selectedItem.file_url).catch(() => {
        Alert.alert('Error', 'Could not open the file link.');
      });
    } else {
      Alert.alert('Unavailable', 'No file attached to this resource.');
    }
  };

  const closeModals = () => {
    setActiveModal('none');
    setSelectedItem(null);
    setSelectedFile(null);
  };

  const openNewResource = () => {
    setSelectedItem(null);
    setTitle(''); setType('Guide'); setAudience('Owner'); setStatus('Draft'); setDesc(''); setSelectedFile(null);
    setActiveModal('upload_resource');
  };

  const openPreview = (item: Resource) => { setSelectedItem(item); setActiveModal('preview_resource'); };
  const openDelete = (item: Resource) => { setSelectedItem(item); setActiveModal('delete_resource'); };

  const openEdit = (item: Resource) => {
    setSelectedItem(item);
    setTitle(item.title);
    setType(item.type);
    setAudience(item.audience);
    setStatus(item.status);
    setDesc(item.desc || '');
    setSelectedFile(null);
    setActiveModal('edit_resource');
  };

  return (
    <AppShell currentRole="admin">

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator size="large" color={Colors.primary} /></View>
      ) : (
        <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}>

          {/* HEADER ACTIONS */}
          <View style={{ marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text style={globalStyles.h2}>Knowledgebase</Text>
              <Text style={globalStyles.textLight}>Training resources and guides for owners and assessors</Text>
            </View>
            <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={openNewResource}>
              <Ionicons name="cloud-upload-outline" size={16} color={Colors.white} />
              <Text style={globalStyles.btnPrimaryText}>Upload Resource</Text>
            </Pressable>
          </View>

          {/* ───────────────────────────────────────── */}
          {/* CATEGORY TABS                             */}
          {/* ───────────────────────────────────────── */}
          <View style={{ marginBottom: 16 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {TABS.map(tab => {
                const isActive = activeTab === tab;
                return (
                  <Pressable
                    key={tab}
                    style={[styles.tabButton, isActive && styles.tabButtonActive]}
                    onPress={() => setActiveTab(tab)}
                  >
                    <Text style={[styles.tabText, isActive && styles.tabTextActive]}>{tab}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* MAIN DATA TABLE WITH PAGINATION */}
          <View style={[globalStyles.card, { padding: 0, marginBottom: 40 }]}>

            <ScrollView horizontal showsHorizontalScrollIndicator={true} contentContainerStyle={{ flexGrow: 1 }}>
              <View style={{ minWidth: 900, flex: 1 }}>
                <View style={styles.tableHeaderRow}>
                  {/* Change width: 260 to flex: 1 and minWidth: 260 */}
                  <Text style={[styles.tableHeaderCell, { flex: 1, minWidth: 260 }]}>Resource</Text>
                  <Text style={[styles.tableHeaderCell, { width: 100 }]}>Type</Text>
                  <Text style={[styles.tableHeaderCell, { width: 140 }]}>Audience</Text>
                  <Text style={[styles.tableHeaderCell, { width: 100 }]}>Status</Text>
                  <Text style={[styles.tableHeaderCell, { width: 100 }]}>Updated</Text>
                  <Text style={[styles.tableHeaderCell, { width: 200 }]}>Actions</Text>
                </View>

                {paginatedResources.map((resource, index) => (
                  <TableRow
                    key={resource.id}
                    resource={resource.title}
                    type={resource.type}
                    audience={resource.audience}
                    status={resource.status}
                    updated={resource.updated}
                    onPreview={() => openPreview(resource)}
                    onEdit={() => openEdit(resource)}
                    onDelete={() => openDelete(resource)}
                    isLast={index === paginatedResources.length - 1}
                  />
                ))}

                {paginatedResources.length === 0 && (
                  <View style={{ padding: 40, alignItems: 'center' }}>
                    <Text style={{ color: Colors.gray, fontWeight: '600' }}>No {activeTab === 'All' ? '' : activeTab.toLowerCase()} resources found.</Text>
                  </View>
                )}
              </View>
            </ScrollView>

            {/* ───────────────────────────────────────── */}
            {/* PAGINATION FOOTER                         */}
            {/* ───────────────────────────────────────── */}
            {filteredResources.length > ITEMS_PER_PAGE && (
              <View style={styles.paginationFooter}>
                <Pressable
                  style={[styles.pageBtn, currentPage === 1 && styles.pageBtnDisabled]}
                  disabled={currentPage === 1}
                  onPress={() => setCurrentPage(prev => prev - 1)}
                >
                  <Ionicons name="chevron-back" size={16} color={currentPage === 1 ? Colors.gray : Colors.dark} />
                  <Text style={[styles.pageBtnText, currentPage === 1 && { color: Colors.gray }]}>Prev</Text>
                </Pressable>

                <Text style={styles.pageInfoText}>Page {currentPage} of {totalPages}</Text>

                <Pressable
                  style={[styles.pageBtn, currentPage === totalPages && styles.pageBtnDisabled]}
                  disabled={currentPage === totalPages}
                  onPress={() => setCurrentPage(prev => prev + 1)}
                >
                  <Text style={[styles.pageBtnText, currentPage === totalPages && { color: Colors.gray }]}>Next</Text>
                  <Ionicons name="chevron-forward" size={16} color={currentPage === totalPages ? Colors.gray : Colors.dark} />
                </Pressable>
              </View>
            )}

          </View>

        </ScrollView>
      )}

      {/* ========================================= */}
      {/* MODALS ENGINE                             */}
      {/* ========================================= */}

      {/* 1. UPLOAD / EDIT MODAL */}
      <Modal visible={activeModal === 'upload_resource' || activeModal === 'edit_resource'} transparent={true} animationType="fade">
        <KeyboardAvoidingView behavior='padding' style={styles.modalOverlay}>
          <View style={styles.modalCard}>

            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {activeModal === 'upload_resource' ? 'Upload Knowledgebase Resource' : 'Edit Resource'}
              </Text>
              <Pressable onPress={closeModals} style={{ padding: 4 }}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20, maxHeight: 500 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Title</Text>
                <TextInput
                  style={globalStyles.input}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Guest room readiness checklist"
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <DropdownSelect
                    label="Type"
                    value={type}
                    options={['Guide', 'Video', 'Checklist', 'Document', 'Link']}
                    onSelect={setType}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <DropdownSelect
                    label="Audience"
                    value={audience}
                    options={['Owner', 'Assessor', 'Owner + Assessor', 'Mentor', 'Mentor + Admin', 'All']}
                    onSelect={setAudience}
                  />
                </View>
              </View>

              <DropdownSelect
                label="Status"
                value={status}
                options={['Published', 'Draft']}
                onSelect={(val: any) => setStatus(val)}
              />

              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Description</Text>
                <TextInput
                  style={[globalStyles.input, { height: 80, textAlignVertical: 'top' }]}
                  multiline
                  value={desc}
                  onChangeText={setDesc}
                  placeholder="Brief summary of the resource..."
                />
              </View>

              {/* FILE PICKER UI */}
              <Pressable
                style={[globalStyles.btn, globalStyles.btnOutline, { borderStyle: 'dashed', marginTop: 10, backgroundColor: selectedFile ? Colors.greenLight : 'transparent' }]}
                onPress={handlePickDocument}
              >
                <Ionicons name={selectedFile ? "checkmark-circle" : "cloud-upload-outline"} size={20} color={selectedFile ? Colors.green : Colors.dark} />
                <Text style={[globalStyles.btnOutlineText, { color: selectedFile ? Colors.green : Colors.dark }]} numberOfLines={1}>
                  {selectedFile
                    ? selectedFile.name
                    : activeModal === 'edit_resource' ? 'Replace File / Document' : 'Attach File / Document'}
                </Text>
              </Pressable>

              {activeModal === 'edit_resource' && selectedItem?.file_url && !selectedFile && (
                <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 6, textAlign: 'center' }}>
                  A file is already attached. Uploading a new one will replace it.
                </Text>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModals}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, opacity: isSubmitting ? 0.7 : 1 }]} disabled={isSubmitting} onPress={handleSave}>
                {isSubmitting ? <ActivityIndicator color={Colors.white} /> : (
                  <Text style={globalStyles.btnPrimaryText}>
                    {activeModal === 'upload_resource' ? 'Upload' : 'Save Changes'}
                  </Text>
                )}
              </Pressable>
            </View>

          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 2. PREVIEW MODAL */}
      <Modal visible={activeModal === 'preview_resource'} transparent={true} animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 500 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Preview Resource</Text>
              <Pressable onPress={closeModals} style={{ padding: 4 }}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <View style={{ padding: 20 }}>
              <View style={styles.previewBox}>
                <Ionicons
                  name={selectedItem?.type === 'Video' ? 'play-circle' : selectedItem?.type === 'Checklist' ? 'list-circle' : 'document-text'}
                  size={48}
                  color={Colors.primary}
                  style={{ marginBottom: 12 }}
                />
                <Text style={{ fontSize: 18, fontWeight: '800', color: Colors.dark, textAlign: 'center', marginBottom: 8 }}>
                  {selectedItem?.title}
                </Text>
                <Text style={{ fontSize: 13, color: Colors.gray, textAlign: 'center', marginBottom: 20 }}>
                  {selectedItem?.desc}
                </Text>

                <View style={{ flexDirection: 'row', gap: 12, marginBottom: 20 }}>
                  <Badge label={selectedItem?.type || ''} type="operational" />
                  <Badge label={`Audience: ${selectedItem?.audience}`} type="pending" />
                </View>

                {/* OPENS LINK NATIVELY IN PHONE BROWSER */}
                <Pressable
                  style={[globalStyles.btn, globalStyles.btnPrimary, { width: '100%', opacity: selectedItem?.file_url ? 1 : 0.5 }]}
                  disabled={!selectedItem?.file_url}
                  onPress={handleOpenLink}
                >
                  <Ionicons name="open-outline" size={18} color={Colors.white} style={{ marginRight: 8 }} />
                  <Text style={globalStyles.btnPrimaryText}>
                    {selectedItem?.file_url ? 'Open / Download File' : 'No File Attached'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* 3. DELETE CONFIRMATION MODAL */}
      <Modal visible={activeModal === 'delete_resource'} transparent={true} animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxWidth: 400 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Delete Resource</Text>
              <Pressable onPress={closeModals} style={{ padding: 4 }}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ padding: 20 }}>
              <Text style={{ fontSize: 14, color: Colors.dark, fontWeight: '600', marginBottom: 10 }}>
                Are you sure you want to delete "{selectedItem?.title}"?
              </Text>
              <Text style={{ fontSize: 13, color: Colors.gray, lineHeight: 18 }}>
                This action cannot be undone. Users will no longer be able to access this material from their library.
              </Text>
            </View>
            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModals}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, backgroundColor: Colors.red, borderColor: Colors.red }]} disabled={isSubmitting} onPress={handleDeleteConfirm}>
                {isSubmitting ? <ActivityIndicator color={Colors.white} /> : <Text style={globalStyles.btnPrimaryText}>Delete</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────
// UI HELPERS
// ─────────────────────────────────────────

const DropdownSelect = ({ label, value, options, onSelect }: { label: string, value: string, options: string[], onSelect: (val: string) => void }) => {
  const [open, setOpen] = useState(false);
  return (
    <View style={globalStyles.formGroup}>
      <Text style={globalStyles.label}>{label}</Text>
      <Pressable style={[globalStyles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]} onPress={() => setOpen(!open)}>
        <Text style={{ color: Colors.dark, textTransform: 'capitalize' }}>{value}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={Colors.gray} />
      </Pressable>
      {open && (
        <View style={{ backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, marginTop: 4 }}>
          {options.map((opt, i) => (
            <Pressable key={i} style={{ padding: 12, borderBottomWidth: i === options.length - 1 ? 0 : 1, borderBottomColor: Colors.border }} onPress={() => { onSelect(opt); setOpen(false); }}>
              <Text style={{ fontSize: 13, color: Colors.dark }}>{opt}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
};

const TableRow = ({ resource, type, audience, status, updated, onPreview, onEdit, onDelete, isLast }: any) => {
  let badgeType = status === 'Published' ? 'operational' : 'pending';

  return (
    <View style={[styles.tableRow, isLast && { borderBottomWidth: 0 }]}>
      {/* Change width: 260 to flex: 1 and minWidth: 260 */}
      <View style={[styles.tableCell, { flex: 1, minWidth: 260 }]}>
        <Text style={styles.cellTitle}>{resource}</Text>
      </View>
      <View style={[styles.tableCell, { width: 100 }]}><Text style={styles.cellText}>{type}</Text></View>
      <View style={[styles.tableCell, { width: 140 }]}><Text style={styles.cellText}>{audience}</Text></View>
      <View style={[styles.tableCell, { width: 100 }]}><Badge label={status} type={badgeType} /></View>
      <View style={[styles.tableCell, { width: 100 }]}><Text style={styles.cellText}>{updated}</Text></View>
      <View style={[styles.tableCell, { width: 200, flexDirection: 'row', gap: 6 }]}>
        <Pressable style={styles.smOutlineBtn} onPress={onPreview}>
          <Ionicons name="eye-outline" size={14} color={Colors.dark} style={{ marginRight: 4 }} />
          <Text style={styles.smOutlineBtnText}>Preview</Text>
        </Pressable>
        <Pressable style={styles.smOutlineBtn} onPress={onEdit}>
          <Ionicons name="pencil" size={14} color={Colors.dark} style={{ marginRight: 4 }} />
          <Text style={styles.smOutlineBtnText}>Edit</Text>
        </Pressable>
        <Pressable style={[styles.smOutlineBtn, { borderColor: Colors.redLight, backgroundColor: Colors.redLight, paddingHorizontal: 10 }]} onPress={onDelete}>
          <Ionicons name="trash-outline" size={14} color={Colors.red} />
        </Pressable>
      </View>
    </View>
  );
};

const Badge = ({ label, type }: { label: string, type: string }) => {
  let bg = Colors.grayLight; let color = Colors.gray;
  if (type === 'operational') { bg = Colors.greenLight; color = Colors.green; }
  if (type === 'pending') { bg = Colors.yellowLight; color = Colors.yellowDark; }
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}>
      <Text style={{ fontSize: 10, fontWeight: '700', color: color }}>{label}</Text>
    </View>
  );
};

// ─────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────
const styles = StyleSheet.create({
  // Tabs
  tabButton: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 99, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  tabButtonActive: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  tabText: { fontSize: 13, fontWeight: '600', color: Colors.gray },
  tabTextActive: { color: Colors.white },

  // Table
  tableHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: Colors.bg },
  tableHeaderCell: { fontSize: 12, fontWeight: '700', color: Colors.gray, paddingRight: 10 },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, paddingVertical: 16, paddingHorizontal: 16, alignItems: 'center' },
  tableCell: { paddingRight: 10, justifyContent: 'center' },

  cellTitle: { fontSize: 13, fontWeight: '700', color: Colors.dark, lineHeight: 18 },
  cellText: { fontSize: 13, fontWeight: '500', color: Colors.dark },

  // Pagination Footer
  paginationFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },
  pageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  pageBtnDisabled: { backgroundColor: Colors.bg, borderColor: Colors.bg },
  pageBtnText: { fontSize: 13, fontWeight: '600', color: Colors.dark },
  pageInfoText: { fontSize: 13, fontWeight: '600', color: Colors.gray },

  // Buttons & Modals
  smOutlineBtn: { flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: Colors.border, borderRadius: 6, backgroundColor: Colors.white, justifyContent: 'center', alignItems: 'center' },
  smOutlineBtnText: { fontSize: 11, fontWeight: '700', color: Colors.dark },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: {
    width: '100%', maxWidth: 600, backgroundColor: Colors.white,
    borderRadius: 16, overflow: 'hidden'
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle: { fontSize: 16, fontWeight: '700', color: Colors.dark },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 20, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },

  previewBox: { alignItems: 'center', backgroundColor: Colors.bg, padding: 30, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, borderStyle: 'dashed' }
});