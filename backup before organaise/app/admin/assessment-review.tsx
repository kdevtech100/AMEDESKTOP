/**
 * app/admin/assessment-review.tsx
 *
 * Admin Assessment Review — loads the assessment form schema and renders
 * each section block-by-block, field-by-field exactly as start-assessment does,
 * with submitted answers pre-filled (read-only). Admin can:
 *  - Read every submitted answer in full form context
 *  - Edit any text answer inline
 *  - Upload missing media for any field
 *  - See AI section analysis after the form
 *  - Enter one admin score + note per section
 *  - Navigate to Final Verdict when all sections are scored
 */

import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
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
import { BASE_URL, apiRequest } from '../../src/api/client';
import { getToken } from '../../src/storage/secureStore';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// TYPES  (mirrors start-assessment FormField / FormBlock / FormSection)
// ─────────────────────────────────────────────
interface FormField {
  id: string;
  type: string;
  label: string;
  required: boolean;
  options?: string[];
  config?: any;
  field_behaviour?: 'normal' | 'auto_generate' | 'auto_fill';
  prefill_key?: string;
  prefill_locked?: 0 | 1;
  scoring_weight?: number;
}
interface FormBlock   { id: string; title: string; fields: FormField[]; }
interface FormSection {
  id: string;
  title: string;
  description?: string;
  blocks: FormBlock[];
  section_key?: string;
  weight?: number;
  scoring_enabled?: boolean;
  assessor_weight?: number;
  ai_weight?: number;
  admin_weight?: number;
}

// answers keyed by field_id (string), value is submitted string
type AnswerStore = Record<string, string>;
// media keyed by field_id (string), value is array of urls
type MediaStore  = Record<string, Array<{ id: number; url: string; gps_lat?: string }>>

interface SectionAIScore {
  section_title: string;
  weight: number;
  assessor_score: number | null;
  ai_score: number | null;
  admin_score: number | null;
  temp_score: number;
  ai_confidence: number | null;
  ai_positive: string[];
  ai_negative: string[];
  ai_local_note: string | null;
  ai_recommendation: string | null;
}

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
const scoreBandColor = (score: number) => {
  if (score >= 85) return Colors.green;
  if (score >= 70) return Colors.blue;
  if (score >= 55) return Colors.yellow;
  if (score >= 40) return Colors.orange;
  return Colors.red;
};

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

// ─────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────
export default function AdminAssessmentReview() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const assessmentId = Number(id);

  // ── Core data ──────────────────────────────
  const [assessment,    setAssessment]    = useState<any>(null);
  const [formSections,  setFormSections]  = useState<FormSection[]>([]);
  const [answers,       setAnswers]       = useState<AnswerStore>({});
  const [mediaStore,    setMediaStore]    = useState<MediaStore>({});
  const [aiReview,      setAiReview]      = useState<any>(null);

  // ── UI state ───────────────────────────────
  const [loading,       setLoading]       = useState(true);
  const [refreshing,    setRefreshing]    = useState(false);
  const [saving,        setSaving]        = useState(false);
  const [formStep,      setFormStep]      = useState(0);
  const [uploadingField,setUploadingField]= useState<string | null>(null);
  const [activePhotoModal, setActivePhotoModal] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Select modal (for Dropdown / Radio fields)
  const [selectModal, setSelectModal] = useState<{
    visible: boolean; fieldId: string; label: string; options: string[]; multi: boolean;
  }>({ visible: false, fieldId: '', label: '', options: [], multi: false });

  // Inline answer editing
  const [editingField,  setEditingField]  = useState<string | null>(null);
  const [editDraft,     setEditDraft]     = useState('');

  // Admin section scores & notes (keyed by section id)
  const [adminScores, setAdminScores] = useState<Record<string, string>>({});
  const [adminNotes,  setAdminNotes]  = useState<Record<string, string>>({});

  const sectionNavRef = useRef<ScrollView>(null);

  // ── Load ──────────────────────────────────
  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const [asmRes, aiRes] = await Promise.all([
        apiRequest(`/api/admin/assessments/${assessmentId}`),
        apiRequest(`/api/admin/ai-review/${assessmentId}`).catch(() => ({ data: null })),
      ]);

      const asm = asmRes.data;
      setAssessment(asm);
      setAiReview(aiRes.data);

      // ── Build form sections from the assessment's answers schema ──
      // The assessment show endpoint returns sections → blocks → fields with submitted values.
      // We use that as both the form schema AND the answer source.
      const sections: FormSection[] = (asm.sections ?? []).map((s: any) => ({
        id:              String(s.id),
        title:           s.title,
        description:     s.description ?? undefined,
        section_key:     s.section_key  ?? undefined,
        weight:          s.weight       != null ? Number(s.weight)  : undefined,
        scoring_enabled: s.scoring_enabled != null ? Boolean(s.scoring_enabled) : false,
        assessor_weight: s.assessor_weight != null ? Number(s.assessor_weight) : 0.30,
        ai_weight:       s.ai_weight    != null ? Number(s.ai_weight)  : 0.20,
        admin_weight:    s.admin_weight != null ? Number(s.admin_weight) : 0.50,
        blocks: (s.blocks ?? []).map((b: any) => ({
          id:     String(b.id),
          title:  b.title,
          fields: (b.fields ?? []).map((f: any) => ({
            id:              String(f.id),
            type:            f.type,
            label:           f.label,
            required:        Boolean(f.is_required ?? f.required),
            options:         f.options ?? [],
            config:          f.config  ?? {},
            field_behaviour: f.field_behaviour ?? 'normal',
            prefill_key:     f.prefill_key     ?? undefined,
            prefill_locked:  f.prefill_locked  ?? 0,
            scoring_weight:  f.scoring_weight  != null ? Number(f.scoring_weight) : 1.0,
          })),
        })),
      }));
      setFormSections(sections);

      // ── Populate answers from submitted field values ──
      const ans: AnswerStore = {};
      for (const s of asm.sections ?? []) {
        for (const b of s.blocks ?? []) {
          for (const f of b.fields ?? []) {
            if (f.value != null) ans[String(f.id)] = String(f.value);
          }
        }
      }
      setAnswers(ans);

      // ── Populate media store — keyed by field_id ──
      const med: MediaStore = {};
      for (const m of asm.media ?? []) {
        if (!m.field_id) continue;
        const key = String(m.field_id);
        if (!med[key]) med[key] = [];
        med[key].push({ id: m.id, url: m.url, gps_lat: m.gps_lat });
      }
      setMediaStore(med);

      // ── Restore admin scores already saved ──
      if (aiRes.data?.section_scores) {
        const savedScores: Record<string, string> = {};
        const savedNotes:  Record<string, string> = {};
        for (const sec of sections) {
          const key = sec.section_key ?? '';
          const ss  = aiRes.data.section_scores?.[key];
          if (ss?.admin_score != null) savedScores[sec.id] = String(ss.admin_score);
          if (ss?.admin_note)          savedNotes[sec.id]  = ss.admin_note;
        }
        if (Object.keys(savedScores).length) setAdminScores(savedScores);
        if (Object.keys(savedNotes).length)  setAdminNotes(savedNotes);
      }

    } catch {
      setFeedback({ type: 'error', msg: 'Failed to load assessment.' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [assessmentId]);

  useEffect(() => { load(); }, [load]);

  // ── Save admin section score ──────────────
  const saveAdminScore = async (section: FormSection) => {
    const score = parseFloat(adminScores[section.id] ?? '');
    if (isNaN(score) || score < 0 || score > 100) {
      setFeedback({ type: 'error', msg: 'Score must be 0–100.' });
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/admin/assessments/${assessmentId}/section-score`, {
        method: 'POST',
        body: JSON.stringify({
          section_id:  Number(section.id),
          section_key: section.section_key ?? '',
          admin_score: score,
          admin_note:  adminNotes[section.id] ?? '',
        }),
      });
      setFeedback({ type: 'success', msg: `Score saved for "${section.title}".` });
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Failed to save score.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Save inline answer edit ───────────────
  const saveAnswerEdit = async (fieldId: string) => {
    setSaving(true);
    try {
      await apiRequest(`/api/admin/assessments/${assessmentId}/answers/${fieldId}`, {
        method: 'PUT',
        body: JSON.stringify({ value: editDraft }),
      });
      setAnswers(prev => ({ ...prev, [fieldId]: editDraft }));
      setEditingField(null);
      setFeedback({ type: 'success', msg: 'Answer updated.' });
    } catch (e: any) {
      setFeedback({ type: 'error', msg: e.message || 'Failed to update answer.' });
    } finally {
      setSaving(false);
    }
  };

  // ── Upload media for a field ──────────────
  const uploadMedia = async (fieldId: string, fromGallery = false) => {
    try {
      let result: ImagePicker.ImagePickerResult;
      if (fromGallery) {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert('Permission denied', 'Photo library access needed.'); return; }
        result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });
      } else {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { Alert.alert('Permission denied', 'Camera access needed.'); return; }
        result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
      }
      if (!result.canceled && result.assets[0]) {
        setUploadingField(fieldId);
        try {
          const token = await getToken();
          const formData = new FormData();
          formData.append('field_id', fieldId);
          formData.append('uploaded_by', 'admin');
          formData.append('file', {
            uri:  result.assets[0].uri,
            type: 'image/jpeg',
            name: `admin_${fieldId}_${Date.now()}.jpg`,
          } as any);
          const res = await fetch(`${BASE_URL}/api/admin/assessments/${assessmentId}/evidence`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: formData,
          });
          const json = await res.json();
          if (!json.status) throw new Error(json.message ?? 'Upload failed');
          setMediaStore(prev => ({
            ...prev,
            [fieldId]: [...(prev[fieldId] ?? []), { id: json.data?.id ?? Date.now(), url: json.data?.url ?? '' }],
          }));
          setFeedback({ type: 'success', msg: 'Photo uploaded.' });
        } catch (e: any) {
          setFeedback({ type: 'error', msg: e.message || 'Upload failed.' });
        } finally {
          setUploadingField(null);
        }
      }
    } catch {
      Alert.alert('Error', 'Could not open camera or gallery.');
    }
  };

  // ── Section navigation ────────────────────
  const goToSection = (idx: number) => {
    setFormStep(idx);
    sectionNavRef.current?.scrollTo({ x: idx * 140, animated: true });
    setEditingField(null);
  };

  // ── Download PDF ─────────────────────────
  const handleDownloadPdf = async () => {
    const token = await getToken();
    if (!token) return;
    await Linking.openURL(`${BASE_URL}/api/admin/assessments/${assessmentId}/pdf?token=${encodeURIComponent(token)}`);
  };

  // ── Score totals ─────────────────────────
  const sectionScores: Record<string, SectionAIScore> = aiReview?.section_scores ?? {};
  const scoredCount   = formSections.filter(s => s.scoring_enabled && adminScores[s.id] !== undefined && adminScores[s.id] !== '').length;
  const scorableCount = formSections.filter(s => s.scoring_enabled).length;
  const allScored     = scoredCount >= scorableCount && scorableCount > 0;

  // ─────────────────────────────────────────
  // FIELD RENDERER — mirrors start-assessment renderField
  // Fields are read-only by default; editable text fields get an edit pencil.
  // Media fields show existing uploads and an "Add" button.
  // ─────────────────────────────────────────
  const renderField = (field: FormField) => {
    const val      = answers[field.id] ?? '';
    const media    = mediaStore[field.id] ?? [];
    const isEditing = editingField === field.id;
    const isUploading = uploadingField === field.id;

    const isLayoutType = ['Section Heading', 'Instruction', 'Divider'].includes(field.type);
    const isMediaType  = ['Live Photo', 'Photo Upload', 'Multi Photo', 'GPS Capture',
      'GPS + Photo', 'Video Walkthrough', 'Audio Note', 'File Upload', 'Signature'].includes(field.type);
    const isEditableText = !isLayoutType && !isMediaType &&
      !['Range Slider', 'Star Rating', 'Score Input', 'Yes/No', 'Dropdown', 'Radio Group',
        'Checkbox Group', 'Multi-Select', 'Likert Scale', 'Matrix / Grid',
        'Inventory Table', 'Repeating Group', 'Barcode / QR'].includes(field.type);

    // ── Layout types ──────────────────────
    if (field.type === 'Divider') {
      return <View key={field.id} style={S.divider} />;
    }
    if (field.type === 'Section Heading') {
      return (
        <View key={field.id} style={S.sectionHeadingField}>
          <Text style={S.sectionHeadingText}>{field.label}</Text>
        </View>
      );
    }
    if (field.type === 'Instruction') {
      return (
        <View key={field.id} style={S.instructionBox}>
          <Ionicons name="information-circle" size={16} color={Colors.blue} />
          <Text style={S.instructionText}>{field.label}</Text>
        </View>
      );
    }

    return (
      <View key={field.id} style={S.formField}>
        {/* Label row */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
          <Text style={S.formLabel}>{field.label}</Text>
          {field.required && <Text style={{ color: Colors.red, fontSize: 12, fontWeight: '700' }}>*</Text>}
          {field.type === 'Range Slider' && field.scoring_weight && field.scoring_weight !== 1 && (
            <View style={S.weightPill}>
              <Text style={S.weightPillText}>×{field.scoring_weight}</Text>
            </View>
          )}
        </View>

        {/* ── RANGE SLIDER — show 1–5 value + score ── */}
        {field.type === 'Range Slider' && (
          <View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[1, 2, 3, 4, 5].map(n => {
                const sel   = Number(val) === n;
                const color = n <= 2 ? Colors.red : n === 3 ? Colors.orange : Colors.green;
                return (
                  <View key={n} style={[S.scoreBtn, sel && { backgroundColor: color, borderColor: color }]}>
                    <Text style={[S.scoreBtnText, sel && { color: Colors.white }]}>{n}</Text>
                  </View>
                );
              })}
            </View>
            {val !== '' && (
              <Text style={S.scoreHint}>
                {val}/5 — {['', 'Very Poor', 'Poor', 'Average', 'Good', 'Excellent'][Number(val)] ?? ''}
              </Text>
            )}
            {!val && <Text style={S.scoreHint}>Not scored</Text>}
          </View>
        )}

        {/* ── STAR RATING ── */}
        {field.type === 'Star Rating' && (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <Ionicons key={n}
                name={n <= Number(val || 0) ? 'star' : 'star-outline'}
                size={28} color={n <= Number(val || 0) ? Colors.orange : Colors.grayLight} />
            ))}
            {!val && <Text style={S.emptyVal}>Not rated</Text>}
          </View>
        )}

        {/* ── SCORE INPUT ── */}
        {field.type === 'Score Input' && (
          <View style={S.readOnlyBox}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: val ? scoreBandColor(Number(val)) : Colors.grayLight }}>
              {val || '—'}
            </Text>
            {val && <Text style={{ fontSize: 11, color: Colors.gray }}> / 100</Text>}
          </View>
        )}

        {/* ── YES / NO ── */}
        {field.type === 'Yes/No' && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {['Yes', 'No'].map(opt => (
              <View key={opt}
                style={[S.yesNoChip,
                  val === opt && (opt === 'Yes' ? S.yesChipActive : S.noChipActive)
                ]}>
                <Ionicons
                  name={opt === 'Yes' ? 'checkmark-circle' : 'close-circle'}
                  size={16}
                  color={val === opt ? Colors.white : opt === 'Yes' ? Colors.green : Colors.red}
                />
                <Text style={[{ fontSize: 13, fontWeight: '700', color: val === opt ? Colors.white : Colors.gray }]}>
                  {opt}
                </Text>
              </View>
            ))}
            {!val && <Text style={S.emptyVal}>Not answered</Text>}
          </View>
        )}

        {/* ── DROPDOWN / RADIO ── */}
        {['Dropdown', 'Radio Group'].includes(field.type) && (
          <View style={S.readOnlyBox}>
            <Text style={{ fontSize: 14, color: val ? Colors.dark : Colors.grayLight }}>
              {val || 'Not selected'}
            </Text>
          </View>
        )}

        {/* ── CHECKBOX / MULTI-SELECT ── */}
        {['Checkbox Group', 'Multi-Select'].includes(field.type) && (() => {
          const selected = val ? val.split(',').map(s => s.trim()).filter(Boolean) : [];
          return (
            <View style={{ gap: 6 }}>
              {(field.options ?? []).map(opt => {
                const sel = selected.includes(opt);
                return (
                  <View key={opt} style={[S.checkChip, sel && S.checkChipActive]}>
                    <View style={[S.checkbox, sel && S.checkboxActive]}>
                      {sel && <Ionicons name="checkmark" size={10} color={Colors.white} />}
                    </View>
                    <Text style={[{ fontSize: 13, color: sel ? Colors.orange : Colors.gray, fontWeight: sel ? '700' : '500' }]}>
                      {opt}
                    </Text>
                  </View>
                );
              })}
              {selected.length === 0 && <Text style={S.emptyVal}>None selected</Text>}
            </View>
          );
        })()}

        {/* ── LIKERT SCALE ── */}
        {field.type === 'Likert Scale' && (() => {
          const opts = (field.options ?? []).length > 0
            ? field.options!
            : ['Strongly Agree', 'Agree', 'Neutral', 'Disagree', 'Strongly Disagree'];
          return (
            <View style={{ gap: 6 }}>
              {opts.map(opt => (
                <View key={opt} style={[S.likertChip, val === opt && S.likertChipActive]}>
                  <View style={[S.likertDot, val === opt && S.likertDotActive]} />
                  <Text style={[{ fontSize: 13, color: val === opt ? Colors.orange : Colors.gray, fontWeight: val === opt ? '700' : '400' }]}>
                    {opt}
                  </Text>
                  {val === opt && <Ionicons name="checkmark-circle" size={16} color={Colors.orange} />}
                </View>
              ))}
              {!val && <Text style={S.emptyVal}>Not answered</Text>}
            </View>
          );
        })()}

        {/* ── MATRIX / GRID ── */}
        {field.type === 'Matrix / Grid' && (() => {
          const rows   = (field.options ?? []).length > 0 ? field.options! : [];
          const parsed: Record<string, number> = (() => { try { return val ? JSON.parse(val) : {}; } catch { return {}; } })();
          if (rows.length === 0) return <Text style={S.emptyVal}>No grid items</Text>;
          return (
            <View>
              {rows.map(row => (
                <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.bg }}>
                  <Text style={{ flex: 2, fontSize: 13, color: Colors.dark }} numberOfLines={2}>{row}</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[1, 2, 3, 4, 5].map(c => {
                      const sel = parsed[row] === c;
                      return (
                        <View key={c} style={[S.matrixDot, sel && S.matrixDotActive]}>
                          {sel && <Ionicons name="checkmark" size={10} color={Colors.white} />}
                          {!sel && <Text style={{ fontSize: 11, color: Colors.gray }}>{c}</Text>}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          );
        })()}

        {/* ── INVENTORY TABLE ── */}
        {field.type === 'Inventory Table' && (() => {
          const items  = (field.options ?? []).length > 0 ? field.options! : [];
          const parsed: Record<string, any> = (() => { try { return val ? JSON.parse(val) : {}; } catch { return {}; } })();
          return (
            <View style={S.inventoryTable}>
              <View style={[S.invRow, { backgroundColor: Colors.bg }]}>
                {['Item', 'Qty', 'Condition', 'Notes'].map(h => (
                  <Text key={h} style={S.invHeader}>{h}</Text>
                ))}
              </View>
              {items.map(item => (
                <View key={item} style={S.invRow}>
                  <Text style={[S.invCell, { flex: 2 }]} numberOfLines={2}>{item}</Text>
                  <Text style={S.invCell}>{parsed[item]?.qty ?? '—'}</Text>
                  <Text style={S.invCell}>{parsed[item]?.condition ?? '—'}</Text>
                  <Text style={[S.invCell, { flex: 2 }]} numberOfLines={2}>{parsed[item]?.notes ?? '—'}</Text>
                </View>
              ))}
              {items.length === 0 && <Text style={S.emptyVal}>No items</Text>}
            </View>
          );
        })()}

        {/* ── EDITABLE TEXT FIELDS (Short Text, Long Text, Number, Phone, Email, Date, etc.) ── */}
        {isEditableText && (
          isEditing ? (
            <View>
              <TextInput
                style={[S.textInput, { borderColor: Colors.orange }]}
                value={editDraft}
                onChangeText={setEditDraft}
                multiline={['Long Text'].includes(field.type)}
                numberOfLines={['Long Text'].includes(field.type) ? 4 : 1}
                autoFocus
              />
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, justifyContent: 'flex-end' }}>
                <Pressable style={S.editCancelBtn} onPress={() => setEditingField(null)}>
                  <Text style={{ fontSize: 12, color: Colors.gray }}>Cancel</Text>
                </Pressable>
                <Pressable style={S.editSaveBtn} onPress={() => saveAnswerEdit(field.id)} disabled={saving}>
                  {saving
                    ? <ActivityIndicator size="small" color={Colors.white} />
                    : <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.white }}>Save</Text>}
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              style={S.readOnlyEditBox}
              onPress={() => { setEditingField(field.id); setEditDraft(val); }}
            >
              <Text style={{ flex: 1, fontSize: 14, color: val ? Colors.dark : Colors.grayLight, lineHeight: 20 }}>
                {val || 'Not answered'}
              </Text>
              <Ionicons name="pencil-outline" size={13} color={Colors.grayLight} />
            </Pressable>
          )
        )}

        {/* ── REPEATING GROUP ── */}
        {field.type === 'Repeating Group' && (() => {
          const parsed: any[] = (() => { try { return val ? JSON.parse(val) : []; } catch { return []; } })();
          if (parsed.length === 0) return <Text style={S.emptyVal}>No entries</Text>;
          return (
            <View style={{ gap: 8 }}>
              {parsed.map((entry: any, idx: number) => (
                <View key={idx} style={S.readOnlyBox}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.gray, marginBottom: 4 }}>Entry {idx + 1}</Text>
                  {Object.entries(entry).map(([k, v]) => (
                    <Text key={k} style={{ fontSize: 13, color: Colors.dark }}>{k}: {String(v)}</Text>
                  ))}
                </View>
              ))}
            </View>
          );
        })()}

        {/* ── BARCODE / QR ── */}
        {field.type === 'Barcode / QR' && (
          <View style={[S.readOnlyBox, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
            <Ionicons name="qr-code" size={18} color={val ? Colors.dark : Colors.grayLight} />
            <Text style={{ fontSize: 14, color: val ? Colors.dark : Colors.grayLight }}>
              {val || 'Not scanned'}
            </Text>
          </View>
        )}

        {/* ── GPS FIELDS ── */}
        {['GPS Capture', 'GPS + Photo'].includes(field.type) && (
          <View style={[S.readOnlyBox, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
            <Ionicons name="location" size={16} color={val ? Colors.green : Colors.grayLight} />
            <Text style={{ fontSize: 13, color: val ? Colors.green : Colors.grayLight, fontWeight: '600' }}>
              {val || 'GPS not captured'}
            </Text>
          </View>
        )}

        {/* ── MEDIA FIELDS — show existing + upload button ── */}
        {isMediaType && (
          <View style={{ gap: 8 }}>
            {/* Existing media */}
            {media.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {media.map((m, mi) => (
                  <Pressable key={m.id ?? mi} onPress={() => setActivePhotoModal(m.url)} style={S.photoThumb}>
                    <Image source={{ uri: m.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    {m.gps_lat && (
                      <View style={S.gpsChip}><Ionicons name="location" size={8} color={Colors.white} /></View>
                    )}
                  </Pressable>
                ))}
              </View>
            )}
            {/* Upload buttons */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable style={S.uploadBtn} onPress={() => uploadMedia(field.id, false)} disabled={isUploading}>
                {isUploading && uploadingField === field.id
                  ? <ActivityIndicator size="small" color={Colors.teal} />
                  : <><Ionicons name="camera-outline" size={13} color={Colors.teal} />
                      <Text style={S.uploadBtnTxt}>{media.length > 0 ? 'Add photo' : 'Camera'}</Text></>
                }
              </Pressable>
              <Pressable style={S.uploadBtn} onPress={() => uploadMedia(field.id, true)} disabled={isUploading}>
                <Ionicons name="image-outline" size={13} color={Colors.teal} />
                <Text style={S.uploadBtnTxt}>Upload</Text>
              </Pressable>
            </View>
            {media.length === 0 && (
              <Text style={S.emptyVal}>No media submitted</Text>
            )}
          </View>
        )}
      </View>
    );
  };

  // ─────────────────────────────────────────
  // LOADING / ERROR
  // ─────────────────────────────────────────
  if (loading) {
    return (
      <AppShell currentRole="admin">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={Colors.orange} size="large" />
          <Text style={[globalStyles.textLight, { marginTop: 10 }]}>Loading assessment…</Text>
        </View>
      </AppShell>
    );
  }

  if (!assessment) {
    return (
      <AppShell currentRole="admin">
        <View style={globalStyles.emptyState}>
          <Ionicons name="warning-outline" size={48} color={Colors.red} />
          <Text style={globalStyles.emptyTitle}>Assessment not found</Text>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: Colors.orange, fontWeight: '700', marginTop: 12 }}>← Go Back</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const currentSection = formSections[formStep];
  const aiSec: SectionAIScore | undefined = currentSection
    ? sectionScores[currentSection.section_key ?? '']
    : undefined;

  return (
    <AppShell currentRole="admin">
      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
        keyboardShouldPersistTaps="handled"
      >

        {/* ── TOP ROW ── */}
        <View style={S.topRow}>
          <Pressable style={S.backBtn} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={15} color={Colors.dark} />
            <Text style={S.backBtnTxt}>Queue</Text>
          </Pressable>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={S.heroNumber}>{assessment.assessment_number}</Text>
            <Text style={S.heroName}>{assessment.homestay_name}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable style={S.headerBtn} onPress={handleDownloadPdf}>
              <Ionicons name="download-outline" size={14} color={Colors.blue} />
              <Text style={[S.headerBtnTxt, { color: Colors.blue }]}>PDF</Text>
            </Pressable>
            <Pressable
              style={[S.headerBtn, allScored && { backgroundColor: Colors.orange, borderColor: Colors.orange }]}
              onPress={() => router.push({ pathname: '/admin/assessment-verdict' as any, params: { id: String(assessmentId) } })}
            >
              <Ionicons name="checkmark-done-outline" size={14} color={allScored ? Colors.white : Colors.dark} />
              <Text style={[S.headerBtnTxt, allScored && { color: Colors.white }]}>Final Verdict</Text>
            </Pressable>
          </View>
        </View>

        {/* ── FEEDBACK BANNER ── */}
        {feedback && (
          <View style={[S.feedbackBanner, {
            backgroundColor: feedback.type === 'success' ? Colors.greenLight : Colors.redLight,
            borderColor: feedback.type === 'success' ? Colors.green + '40' : Colors.red + '40',
          }]}>
            <Ionicons name={feedback.type === 'success' ? 'checkmark-circle' : 'alert-circle'} size={16}
              color={feedback.type === 'success' ? Colors.green : Colors.red} />
            <Text style={[S.feedbackTxt, { color: feedback.type === 'success' ? Colors.green : Colors.red }]}>
              {feedback.msg}
            </Text>
            <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
              <Ionicons name="close" size={14} color={Colors.gray} />
            </Pressable>
          </View>
        )}

        {/* ── META ── */}
        <View style={S.metaStrip}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="person-outline" size={12} color={Colors.gray} />
            <Text style={{ fontSize: 12, color: Colors.gray }}>{assessment.assessor_name}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="location-outline" size={12} color={Colors.gray} />
            <Text style={{ fontSize: 12, color: Colors.gray }}>{assessment.cluster_name}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="calendar-outline" size={12} color={Colors.gray} />
            <Text style={{ fontSize: 12, color: Colors.gray }}>{fmtDate(assessment.submitted_at)}</Text>
          </View>
          {assessment.gps_lat && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name="navigate-outline" size={12} color={Colors.green} />
              <Text style={{ fontSize: 12, color: Colors.green, fontWeight: '600' }}>GPS ✓</Text>
            </View>
          )}
        </View>

        {/* ── SCORING PROGRESS ── */}
        {scorableCount > 0 && (
          <View style={S.progressCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>Scoring Progress</Text>
              <Text style={{ fontSize: 13, fontWeight: '800', color: allScored ? Colors.green : Colors.orange }}>
                {scoredCount} / {scorableCount}
              </Text>
            </View>
            <View style={{ height: 6, backgroundColor: Colors.border, borderRadius: 3, overflow: 'hidden' }}>
              <View style={{
                height: 6, borderRadius: 3,
                width: `${Math.round((scoredCount / scorableCount) * 100)}%` as any,
                backgroundColor: allScored ? Colors.green : Colors.orange,
              }} />
            </View>
            {allScored && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                <Ionicons name="checkmark-circle" size={13} color={Colors.green} />
                <Text style={{ fontSize: 12, color: Colors.green, fontWeight: '600' }}>
                  All sections scored — ready for Final Verdict
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ── SECTION NAVIGATION PILLS ── */}
        <View style={{ marginBottom: 12 }}>
          <ScrollView
            ref={sectionNavRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
          >
            {formSections.map((sec, idx) => {
              const hasScore = adminScores[sec.id] !== undefined && adminScores[sec.id] !== '';
              const isActive = formStep === idx;
              return (
                <Pressable
                  key={sec.id}
                  style={[
                    S.sectionPill,
                    isActive && S.sectionPillActive,
                    !isActive && hasScore && S.sectionPillScored,
                  ]}
                  onPress={() => goToSection(idx)}
                >
                  {hasScore && !isActive && (
                    <Ionicons name="checkmark-circle" size={11} color={Colors.green} style={{ marginRight: 3 }} />
                  )}
                  <Text style={[
                    S.sectionPillText,
                    isActive && S.sectionPillTextActive,
                    !isActive && hasScore && { color: Colors.green },
                  ]} numberOfLines={1}>
                    {idx + 1}. {sec.title.length > 16 ? sec.title.slice(0, 16) + '…' : sec.title}
                  </Text>
                  {sec.scoring_enabled && sec.weight ? (
                    <Text style={[
                      S.sectionPillWeight,
                      isActive && { color: 'rgba(255,255,255,0.7)' },
                    ]}>{sec.weight}%</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* ═══════════════════════════════════════
            CURRENT SECTION — blocks + fields
        ═══════════════════════════════════════ */}
        {currentSection && (
          <View>

            {/* Section heading */}
            <View style={S.sectionHeader}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={S.sectionTitle}>{currentSection.title}</Text>
                  {currentSection.scoring_enabled && currentSection.weight && (
                    <View style={S.weightBadge}>
                      <Text style={S.weightBadgeTxt}>{currentSection.weight}% weight</Text>
                    </View>
                  )}
                </View>
                {currentSection.description ? (
                  <Text style={S.sectionDesc}>{currentSection.description}</Text>
                ) : null}
              </View>
            </View>

            {/* Blocks */}
            <View style={{ gap: 12 }}>
              {currentSection.blocks.map(block => (
                <View key={block.id} style={S.blockCard}>
                  <View style={S.blockHeader}>
                    <Text style={S.blockTitle}>{block.title}</Text>
                  </View>
                  <View style={S.blockBody}>
                    {block.fields.map(field => renderField(field))}
                  </View>
                </View>
              ))}
            </View>

            {/* ── AI SECTION ANALYSIS ── */}
            {aiSec && (
              <View style={S.aiCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <View style={S.aiIconBg}>
                    <Ionicons name="sparkles" size={13} color={Colors.white} />
                  </View>
                  <Text style={S.aiCardTitle}>AI Section Analysis</Text>
                  <View style={{ flex: 1 }} />
                  {aiSec.ai_score != null && (
                    <Text style={{ fontSize: 14, fontWeight: '800', color: scoreBandColor(aiSec.ai_score) }}>
                      AI: {Math.round(aiSec.ai_score)}/100
                    </Text>
                  )}
                  {aiSec.ai_confidence != null && (
                    <Text style={{ fontSize: 11, color: Colors.gray }}>
                      ({aiSec.ai_confidence}% conf)
                    </Text>
                  )}
                </View>

                {/* Score pills */}
                {(() => {
                  const savedAdmin = adminScores[currentSection.id];
                  const adminVal   = savedAdmin !== undefined && savedAdmin !== '' ? parseFloat(savedAdmin) : null;
                  const thirdPill  = adminVal != null
                    ? { label: 'Admin', score: adminVal,        color: Colors.orange }
                    : { label: 'Temp',  score: aiSec.temp_score, color: Colors.gray };
                  return (
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                      {[
                        { label: 'Assessor', score: aiSec.assessor_score, color: Colors.teal },
                        { label: 'AI',       score: aiSec.ai_score,       color: '#7C3AED' },
                        thirdPill,
                      ].map(({ label, score, color }) => (
                        <View key={label} style={[S.scorePillBox, label === 'Admin' && { borderColor: Colors.orange }]}>
                          <Text style={{ fontSize: 16, fontWeight: '800', color: score != null ? scoreBandColor(score) : Colors.grayLight }}>
                            {score != null ? Math.round(score) : '—'}
                          </Text>
                          <Text style={{ fontSize: 10, color: label === 'Admin' ? Colors.orange : Colors.gray, marginTop: 2, fontWeight: label === 'Admin' ? '700' : '400' }}>
                            {label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  );
                })()}

                {(aiSec.ai_positive ?? []).length > 0 && (
                  <View style={S.aiObsBlock}>
                    <Text style={[S.aiObsLabel, { color: Colors.green }]}>✓ Positive</Text>
                    {(aiSec.ai_positive ?? []).map((p, i) => (
                      <Text key={i} style={S.aiObsItem}>• {p}</Text>
                    ))}
                  </View>
                )}
                {(aiSec.ai_negative ?? []).length > 0 && (
                  <View style={[S.aiObsBlock, { marginTop: 8 }]}>
                    <Text style={[S.aiObsLabel, { color: Colors.red }]}>✗ Issues</Text>
                    {(aiSec.ai_negative ?? []).map((n, i) => (
                      <Text key={i} style={S.aiObsItem}>• {n}</Text>
                    ))}
                  </View>
                )}
                {aiSec.ai_local_note && (
                  <View style={S.aiNote}>
                    <Ionicons name="information-circle-outline" size={13} color={Colors.blue} />
                    <Text style={[S.aiNoteTxt, { color: Colors.blue }]}>{aiSec.ai_local_note}</Text>
                  </View>
                )}
                {aiSec.ai_recommendation && (
                  <View style={[S.aiNote, { backgroundColor: Colors.yellowLight, marginTop: 6 }]}>
                    <Ionicons name="bulb-outline" size={13} color={Colors.yellowDark} />
                    <Text style={[S.aiNoteTxt, { color: Colors.yellowDark }]}>{aiSec.ai_recommendation}</Text>
                  </View>
                )}
              </View>
            )}

            {/* ── ADMIN SECTION SCORING & REVIEW ── */}
            {/* Show on every section — scoring_enabled controls whether it feeds into score */}
            <View style={S.adminScoreCard}>
              <Text style={S.adminScoreTitle}>Admin Section Scoring & Review</Text>
              <Text style={S.adminScoreDesc}>
                {currentSection.scoring_enabled
                  ? `Review responses and AI analysis above, then enter your final score. Admin score contributes ${Math.round((currentSection.admin_weight ?? 0.50) * 100)}% to the final section result.`
                  : 'This section does not contribute to the numeric score but you can still leave a review note.'
                }
              </Text>
              <View style={{ flexDirection: 'row', gap: 14, marginTop: 14, alignItems: 'flex-start' }}>

                {/* Score input — only if scoring_enabled */}
                {currentSection.scoring_enabled && (
                  <View style={{ width: 130 }}>
                    <Text style={S.adminScoreLabel}>Admin Final Score / 100</Text>
                    {/* Spinner-style input with +/- buttons */}
                    <View style={S.spinnerRow}>
                      <Pressable
                        style={S.spinnerBtn}
                        onPress={() => {
                          const cur = parseInt(adminScores[currentSection.id] ?? '0') || 0;
                          if (cur > 0) setAdminScores(prev => ({ ...prev, [currentSection.id]: String(cur - 1) }));
                        }}
                      >
                        <Text style={S.spinnerBtnTxt}>−</Text>
                      </Pressable>
                      <TextInput
                        style={S.spinnerInput}
                        value={adminScores[currentSection.id] ?? ''}
                        onChangeText={v => {
                          const n = v.replace(/[^0-9]/g, '');
                          if (n === '' || (parseInt(n) >= 0 && parseInt(n) <= 100)) {
                            setAdminScores(prev => ({ ...prev, [currentSection.id]: n }));
                          }
                        }}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor={Colors.grayLight}
                        maxLength={3}
                        textAlign="center"
                      />
                      <Pressable
                        style={S.spinnerBtn}
                        onPress={() => {
                          const cur = parseInt(adminScores[currentSection.id] ?? '0') || 0;
                          if (cur < 100) setAdminScores(prev => ({ ...prev, [currentSection.id]: String(cur + 1) }));
                        }}
                      >
                        <Text style={S.spinnerBtnTxt}>+</Text>
                      </Pressable>
                    </View>
                    {/* Live band indicator */}
                    {adminScores[currentSection.id] !== undefined && adminScores[currentSection.id] !== '' && (() => {
                      const s = parseInt(adminScores[currentSection.id]);
                      const [label, color] = s >= 85 ? ['Excellent', Colors.green]
                        : s >= 70 ? ['Good', Colors.blue]
                        : s >= 55 ? ['Moderate', Colors.yellow]
                        : s >= 40 ? ['Weak', Colors.orange]
                        : ['Not Ready', Colors.red];
                      return (
                        <View style={[S.bandIndicator, { borderColor: color as string }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: color as string }}>{label}</Text>
                        </View>
                      );
                    })()}
                  </View>
                )}

                {/* Review note */}
                <View style={{ flex: 1 }}>
                  <Text style={S.adminScoreLabel}>Admin Section Review</Text>
                  <TextInput
                    style={[S.reviewTextarea, !currentSection.scoring_enabled && { flex: undefined, height: 80 }]}
                    multiline
                    value={adminNotes[currentSection.id] ?? ''}
                    onChangeText={v => setAdminNotes(prev => ({ ...prev, [currentSection.id]: v }))}
                    placeholder={currentSection.scoring_enabled
                      ? 'e.g. Traditional toilet is clean and well-maintained — no penalty applied.'
                      : 'Optional review note for this section…'}
                    placeholderTextColor={Colors.grayLight}
                    textAlignVertical="top"
                  />
                </View>
              </View>

              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 12, alignSelf: 'flex-end' }, saving && { opacity: 0.6 }]}
                onPress={() => saveAdminScore(currentSection)}
                disabled={saving}
              >
                {saving
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <><Ionicons name="save-outline" size={14} color={Colors.white} />
                     <Text style={globalStyles.btnPrimaryText}>Save Section Score</Text></>
                }
              </Pressable>
            </View>

            {/* ── SECTION NAVIGATION BUTTONS ── */}
            <View style={S.navRow}>
              <Pressable
                style={[S.navBtnOutline, formStep === 0 && { opacity: 0.4 }]}
                onPress={() => goToSection(formStep - 1)}
                disabled={formStep === 0}
              >
                <Text style={S.navBtnOutlineTxt}>← Prev</Text>
              </Pressable>
              {formStep < formSections.length - 1 ? (
                <Pressable
                  style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]}
                  onPress={() => goToSection(formStep + 1)}
                >
                  <Text style={globalStyles.btnPrimaryText}>Next Section →</Text>
                </Pressable>
              ) : (
                <Pressable
                  style={[globalStyles.btn, { flex: 1, backgroundColor: allScored ? Colors.orange : Colors.gray }]}
                  onPress={() => router.push({ pathname: '/admin/assessment-verdict' as any, params: { id: String(assessmentId) } })}
                >
                  <Ionicons name="checkmark-done" size={16} color={Colors.white} />
                  <Text style={globalStyles.btnPrimaryText}>
                    {allScored ? 'Go to Final Verdict' : 'Final Verdict (incomplete)'}
                  </Text>
                </Pressable>
              )}
            </View>

          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ── PHOTO FULLSCREEN MODAL ── */}
      <Modal visible={activePhotoModal !== null} transparent animationType="fade"
        onRequestClose={() => setActivePhotoModal(null)}>
        <Pressable style={S.photoModalBg} onPress={() => setActivePhotoModal(null)}>
          {activePhotoModal && (
            <Image source={{ uri: activePhotoModal }} style={S.photoModalImg} resizeMode="contain" />
          )}
          <Pressable style={S.photoModalClose} onPress={() => setActivePhotoModal(null)}>
            <Ionicons name="close" size={22} color={Colors.white} />
          </Pressable>
        </Pressable>
      </Modal>

      {/* ── SELECT OPTIONS MODAL ── */}
      <Modal visible={selectModal.visible} transparent animationType="fade"
        onRequestClose={() => setSelectModal(s => ({ ...s, visible: false }))}>
        <Pressable style={S.photoModalBg} onPress={() => setSelectModal(s => ({ ...s, visible: false }))}>
          <View style={{ backgroundColor: Colors.white, borderRadius: 16, width: '80%', maxHeight: '70%', overflow: 'hidden' }}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: Colors.dark }}>{selectModal.label}</Text>
            </View>
            <ScrollView>
              {selectModal.options.map(opt => (
                <Pressable key={opt}
                  style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.bg,
                    backgroundColor: answers[selectModal.fieldId] === opt ? Colors.orangeLight : 'transparent' }}
                  onPress={() => setSelectModal(s => ({ ...s, visible: false }))}>
                  <Text style={{ fontSize: 14, color: Colors.dark }}>{opt}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const S = StyleSheet.create({
  topRow:           { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  backBtn:          { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, backgroundColor: Colors.white },
  backBtnTxt:       { fontSize: 13, fontWeight: '600', color: Colors.dark },
  heroNumber:       { fontSize: 11, color: Colors.gray, fontWeight: '600' },
  heroName:         { fontSize: 17, fontWeight: '800', color: Colors.dark },
  headerBtn:        { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, backgroundColor: Colors.white },
  headerBtnTxt:     { fontSize: 12, fontWeight: '700', color: Colors.dark },
  feedbackBanner:   { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 12 },
  feedbackTxt:      { flex: 1, fontSize: 13, fontWeight: '500' },
  metaStrip:        { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 14, backgroundColor: Colors.white, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  progressCard:     { backgroundColor: Colors.white, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, marginBottom: 14 },

  // Section pills nav
  sectionPill:        { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 12, borderRadius: 20, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, maxWidth: 200 },
  sectionPillActive:  { backgroundColor: Colors.dark, borderColor: Colors.dark },
  sectionPillScored:  { borderColor: Colors.green, backgroundColor: Colors.greenLight },
  sectionPillText:    { fontSize: 12, fontWeight: '600', color: Colors.dark, flexShrink: 1 },
  sectionPillTextActive: { color: Colors.white },
  sectionPillWeight:  { fontSize: 9, fontWeight: '700', color: Colors.gray, marginLeft: 4 },

  // Section
  sectionHeader:    { backgroundColor: Colors.white, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 12 },
  sectionTitle:     { fontSize: 17, fontWeight: '800', color: Colors.dark },
  sectionDesc:      { fontSize: 13, color: Colors.gray, marginTop: 4, lineHeight: 18 },
  weightBadge:      { backgroundColor: Colors.greenLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  weightBadgeTxt:   { fontSize: 10, fontWeight: '700', color: Colors.green },

  // Blocks (same as start-assessment)
  blockCard:   { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, overflow: 'hidden', marginBottom: 0 },
  blockHeader: { padding: 12, paddingHorizontal: 16, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  blockTitle:  { fontSize: 11, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase', letterSpacing: 0.5 },
  blockBody:   { padding: 16 },

  // Fields (same as start-assessment)
  formField:   { marginBottom: 18 },
  formLabel:   { fontSize: 12, fontWeight: '700', color: Colors.dark },
  textInput:   { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, fontSize: 14, color: Colors.dark, backgroundColor: Colors.bg },
  divider:     { height: 1, backgroundColor: Colors.border, marginVertical: 8 },
  sectionHeadingField: { paddingVertical: 10, marginBottom: 4 },
  sectionHeadingText:  { fontSize: 15, fontWeight: '800', color: Colors.dark },
  instructionBox:      { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: Colors.blueLight, padding: 12, borderRadius: 8, marginBottom: 4 },
  instructionText:     { flex: 1, fontSize: 13, color: Colors.blue, lineHeight: 18 },
  emptyVal:    { fontSize: 13, color: Colors.grayLight, fontStyle: 'italic' },
  readOnlyBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, backgroundColor: Colors.bg, flexWrap: 'wrap', gap: 4 },
  readOnlyEditBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, backgroundColor: Colors.bg },
  editCancelBtn: { paddingVertical: 6, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: 6 },
  editSaveBtn:   { paddingVertical: 6, paddingHorizontal: 14, backgroundColor: Colors.orange, borderRadius: 6 },
  scoreBtn:      { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg, alignItems: 'center' },
  scoreBtnText:  { fontSize: 16, fontWeight: '800', color: Colors.dark },
  scoreHint:     { fontSize: 11, color: Colors.gray, marginTop: 6 },
  yesNoChip:     { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg },
  yesChipActive: { borderColor: Colors.green, backgroundColor: Colors.green },
  noChipActive:  { borderColor: Colors.red,   backgroundColor: Colors.red },
  checkChip:       { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  checkChipActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  checkbox:        { width: 18, height: 18, borderRadius: 4, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxActive:  { backgroundColor: Colors.orange, borderColor: Colors.orange },
  likertChip:       { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  likertChipActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  likertDot:        { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: Colors.border },
  likertDotActive:  { backgroundColor: Colors.orange, borderColor: Colors.orange },
  matrixDot:        { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' },
  matrixDotActive:  { backgroundColor: Colors.orange, borderColor: Colors.orange },
  inventoryTable:   { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, overflow: 'hidden' },
  invRow:           { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  invHeader:        { flex: 1, fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase' },
  invCell:          { flex: 1, fontSize: 12, color: Colors.dark },
  weightPill:       { backgroundColor: Colors.greenLight, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  weightPillText:   { fontSize: 9, fontWeight: '700', color: Colors.green },

  // Media
  photoThumb:    { width: 88, height: 88, borderRadius: 8, overflow: 'hidden', position: 'relative' },
  gpsChip:       { position: 'absolute', bottom: 4, left: 4, backgroundColor: Colors.teal, borderRadius: 4, padding: 3 },
  uploadBtn:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 7, paddingHorizontal: 10, borderWidth: 1, borderColor: Colors.teal + '80', borderRadius: 7, backgroundColor: Colors.tealLight },
  uploadBtnTxt:  { fontSize: 11, fontWeight: '700', color: Colors.teal },

  // AI card
  aiCard:        { backgroundColor: '#F5F3FF', borderWidth: 1, borderColor: '#C4B5FD', borderRadius: 12, padding: 14, marginTop: 12, marginBottom: 12 },
  aiCardTitle:   { fontSize: 13, fontWeight: '800', color: Colors.dark },
  aiIconBg:      { width: 24, height: 24, borderRadius: 12, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center' },
  aiObsBlock:    { backgroundColor: Colors.white, borderRadius: 8, padding: 10, borderWidth: 1, borderColor: Colors.border },
  aiObsLabel:    { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  aiObsItem:     { fontSize: 12, color: Colors.dark, lineHeight: 18, marginBottom: 2 },
  aiNote:        { flexDirection: 'row', alignItems: 'flex-start', gap: 6, backgroundColor: Colors.blueLight, borderRadius: 8, padding: 10, marginTop: 8 },
  aiNoteTxt:     { flex: 1, fontSize: 12, lineHeight: 17 },
  scorePillBox:  { flex: 1, alignItems: 'center', paddingVertical: 8, backgroundColor: Colors.white, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },

  // Admin scoring card
  adminScoreCard:  { backgroundColor: '#FFFBEB', borderWidth: 1.5, borderColor: '#FDE68A', borderRadius: 12, padding: 16, marginTop: 0, marginBottom: 12 },
  adminScoreTitle: { fontSize: 14, fontWeight: '800', color: Colors.dark, marginBottom: 4 },
  adminScoreLabel: { fontSize: 12, fontWeight: '700', color: Colors.dark, marginBottom: 8 },
  adminScoreDesc:  { fontSize: 12, color: Colors.gray, lineHeight: 17, marginBottom: 0 },
  spinnerRow:      { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: 8, overflow: 'hidden', backgroundColor: Colors.white },
  spinnerBtn:      { width: 36, height: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bg, borderRightWidth: 1, borderLeftWidth: 1, borderColor: Colors.border },
  spinnerBtnTxt:   { fontSize: 20, fontWeight: '700', color: Colors.dark },
  spinnerInput:    { flex: 1, fontSize: 22, fontWeight: '800', color: Colors.dark, paddingVertical: 10, textAlign: 'center' },
  bandIndicator:   { marginTop: 8, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1.5, alignItems: 'center' },
  reviewTextarea:  { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, fontSize: 13, color: Colors.dark, backgroundColor: Colors.white, height: 100, textAlignVertical: 'top' },

  // Nav
  navRow:         { flexDirection: 'row', gap: 10, marginTop: 16, marginBottom: 8 },
  navBtnOutline:  { paddingVertical: 10, paddingHorizontal: 18, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, backgroundColor: Colors.white },
  navBtnOutlineTxt: { fontSize: 13, fontWeight: '600', color: Colors.dark },

  // Modals
  photoModalBg:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  photoModalImg:   { width: '90%', height: '80%' },
  photoModalClose: { position: 'absolute', top: 20, right: 20, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
});