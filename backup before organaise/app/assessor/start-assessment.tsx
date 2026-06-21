import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  fetchAssessmentDraft,
  fetchAssessmentForm,
  fetchAssessorForms,
  saveAssessmentAnswers,
  saveAssessmentDraft,
  saveAssessmentGps,
  submitAssessmentFinal,
  uploadAssessmentMedia,
} from '../../src/api/service';
import { getDB } from '../../src/db';
import { getOfflineAnswers, getOfflineGps, saveOfflineGps, upsertOfflineAnswer } from '../../src/db/answers.repo';
import { getForm } from '../../src/db/cache.repo';
import { getMediaForAssessment, saveMediaOffline } from '../../src/db/media.repo';
import { useNetwork } from '../../src/hooks/useNetwork';
import { getUser } from '../../src/storage/secureStore';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
interface FormField {
  id: string;
  type: string;
  label: string;
  required: boolean;
  options?: string[];
  config?: any;
  // Field behaviour
  field_behaviour?: 'normal' | 'auto_generate' | 'auto_fill';
  prefill_key?: string;
  prefill_locked?: 0 | 1;
  // Scoring — used by backend scoring engine on submit
  scoring_weight?: number;
}
interface FormBlock   { id: string; title: string; fields: FormField[]; }
interface FormSection {
  id: string;
  title: string;
  description?: string;
  blocks: FormBlock[];
  // Scoring config — forwarded from form_sections table
  section_key?: string;
  weight?: number;
  scoring_enabled?: boolean;
  assessor_weight?: number;
  ai_weight?: number;
  admin_weight?: number;
}

type AnswerStore = Record<string, { value: string; score?: number }>;
type MediaStore  = Record<string, Array<{ url: string; name?: string; type?: string }>>;
interface GpsData { lat: number; lng: number; capturedAt: string; }

// ─────────────────────────────────────────────
// SELECT MODAL STATE TYPE
// ─────────────────────────────────────────────
interface SelectModalState { 
  visible:  boolean;
  fieldId:  string;
  label:    string;
  options:  string[];
  multi:    boolean;
}

export default function StartAssessment() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    assessmentId:     string;
    assessmentNumber: string;
    formId:           string;
    homestayId:       string;
    clusterId:        string;
    homestayName:     string;
    clusterName:      string;
    isOffline?:       string;   // '1' = was created offline, use local storage
  }>();

  // params.assessmentId is the standard key.
  // params.id is a legacy shorthand used by the dashboard quick-navigate.
  const assessmentId     = params.assessmentId || (params as any).id || '';
  const formId           = Number(params.formId);
  const startedOffline   = params.isOffline === '1';

  const { isOnline } = useNetwork();

  // ── Display fields — seeded from params but overridden from
  //    DB/server data in loadForm so they survive param drops ──
  const [homestayName,     setHomestayName]     = useState(params.homestayName     || 'Loading...');
  const [clusterName,      setClusterName]      = useState(params.clusterName      || '');
  const [assessmentNumber, setAssessmentNumber] = useState(params.assessmentNumber || '');

  // ── Core state ──
  const [activeTab, setActiveTab]         = useState<'assessment' | 'preview'>('assessment');
  const [formStep, setFormStep]           = useState(0);
  const [sections, setSections]           = useState<FormSection[]>([]);
  const [loading, setLoading]             = useState(true);
  const [submitting, setSubmitting]       = useState(false);
  const [savingDraft, setSavingDraft]     = useState(false);
  const [draftSavedAt, setDraftSavedAt]   = useState<string | null>(null);
  const [assessorName, setAssessorName]   = useState('');

  // ── Answer / Media / GPS ──
  const [answers,   setAnswers]   = useState<AnswerStore>({});
  const [gpsData,   setGpsData]   = useState<GpsData | null>(null);
  const [mediaStore, setMediaStore] = useState<MediaStore>({});
  const [gpsCapturing, setGpsCapturing]     = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [fieldGpsCapturing, setFieldGpsCapturing] = useState<string | null>(null);

  // ── Modals ──
  const [selectModal, setSelectModal] = useState<SelectModalState>({
    visible: false, fieldId: '', label: '', options: [], multi: false,
  });

  const gpsRef        = useRef<GpsData | null>(null);
  const sectionNavRef = useRef<ScrollView>(null);
  const autoSaveTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // ─────────────────────────────────────────────
  // LOAD
  // ─────────────────────────────────────────────
  useEffect(() => {
    Promise.all([loadForm(), loadAssessorName()]);
    // Auto-save draft every 45 seconds
    autoSaveTimer.current = setInterval(() => { saveDraft(false); }, 45000);
    return () => {
      if (autoSaveTimer.current) clearInterval(autoSaveTimer.current);
    };
  }, []);

  const loadForm = async () => {
    setLoading(true);
    try {
      const isOff = startedOffline || isOnline === false;

      if (isOff) {
        // ── OFFLINE PATH: load form from cache ────────────────

        // Resolve display fields from local DB — don't trust params alone
        const db = await getDB();
        try {
          const offlineDraft = db.getFirstSync(
            'SELECT oa.*, ch.name as homestay_name, ch.cluster_name FROM offline_assessments oa LEFT JOIN cache_homestays ch ON ch.id = oa.homestay_id WHERE oa.local_id = ?',
            [assessmentId]
          ) as any;
          if (offlineDraft) {
            if (offlineDraft.homestay_name) setHomestayName(offlineDraft.homestay_name);
            if (!assessmentNumber) setAssessmentNumber(`OFFLINE-${assessmentId.slice(0, 8).toUpperCase()}`);
            if (offlineDraft.cluster_name) setClusterName(offlineDraft.cluster_name);
          }
        } catch { /* use params fallback */ }

        const cachedForm = await getForm(db, formId);
        if (!cachedForm) {
          Alert.alert('No Form', 'Form not cached. Log in online first to cache the assessment form.');
          setLoading(false);
          return;
        }

        const f = cachedForm;
        setSections(f.sections.map((s: any) => ({
          id: String(s.id), title: s.title, description: s.description ?? '',
          section_key:     s.section_key      ?? undefined,
          weight:          s.weight           != null ? Number(s.weight) : undefined,
          scoring_enabled: s.scoring_enabled  != null ? Boolean(s.scoring_enabled) : undefined,
          assessor_weight: s.assessor_weight  != null ? Number(s.assessor_weight) : undefined,
          ai_weight:       s.ai_weight        != null ? Number(s.ai_weight) : undefined,
          admin_weight:    s.admin_weight     != null ? Number(s.admin_weight) : undefined,
          blocks: s.blocks.map((b: any) => ({
            id: String(b.id), title: b.title,
            fields: b.fields.map((fi: any) => ({
              id: String(fi.id), type: fi.type, label: fi.label,
              required: fi.is_required, options: fi.options ?? [], config: fi.config ?? {},
              field_behaviour: fi.field_behaviour ?? 'normal',
              prefill_key: fi.prefill_key ?? undefined,
              prefill_locked: fi.prefill_locked ?? 0,
              scoring_weight: fi.scoring_weight != null ? Number(fi.scoring_weight) : 1.0,
            })),
          })),
        })));

        // Restore offline GPS if previously captured
        const offlineGps = await getOfflineGps(db, assessmentId);
        if (offlineGps) {
          const gps = { lat: offlineGps.lat, lng: offlineGps.lng, capturedAt: new Date(offlineGps.captured_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
          setGpsData(gps);
          gpsRef.current = gps;
        }

        // Restore offline answers
        const offlineAnswers = await getOfflineAnswers(db, assessmentId);
        if (offlineAnswers.length > 0) {
          const restored: AnswerStore = {};
          for (const a of offlineAnswers) {
            restored[String(a.field_id)] = { value: a.value ?? '', score: a.score ?? undefined };
          }
          setAnswers(restored);
        }

        // Restore offline media
        const offlineMedia = await getMediaForAssessment(db, assessmentId);
        if (offlineMedia.length > 0) {
          const restoredMedia: MediaStore = {};
          for (const m of offlineMedia) {
            const key = String(m.field_id);
            if (!restoredMedia[key]) restoredMedia[key] = [];
            // Use local_uri as url so the image renders from device storage
            restoredMedia[key].push({ url: m.remote_url ?? m.local_uri, type: m.field_type });
          }
          setMediaStore(restoredMedia);
        }

      } else {
        // ── ONLINE PATH ───────────────────────────────────────
        const draftRes = await fetchAssessmentDraft(Number(assessmentId)).catch(() => null);

        // Override display fields with authoritative server data
        if (draftRes?.data) {
          if (draftRes.data.homestay_name)     setHomestayName(draftRes.data.homestay_name);
          if (draftRes.data.cluster_name)      setClusterName(draftRes.data.cluster_name);
          if (draftRes.data.assessment_number) setAssessmentNumber(draftRes.data.assessment_number);
        }

        let resolvedFormId = formId || Number(draftRes?.data?.form_id ?? 0);
        if (!resolvedFormId) {
          const formsRes = await fetchAssessorForms().catch(() => null);
          const firstForm = formsRes?.data?.[0];
          if (!firstForm) {
            Alert.alert('No Form', 'No published assessment forms found. Ask your admin to publish one.');
            setLoading(false);
            return;
          }
          resolvedFormId = firstForm.id;
        }

        const [formRes] = await Promise.all([fetchAssessmentForm(resolvedFormId)]);
        const f = formRes.data;

        if (draftRes?.data?.gps_lat && draftRes?.data?.gps_lng) {
          const gps = {
            lat: parseFloat(draftRes.data.gps_lat),
            lng: parseFloat(draftRes.data.gps_lng),
            capturedAt: draftRes.data.gps_captured_at
              ? new Date(draftRes.data.gps_captured_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Previously captured',
          };
          setGpsData(gps);
          gpsRef.current = gps;
        }

        setSections(f.sections.map((s: any) => ({
          id: String(s.id), title: s.title, description: s.description ?? '',
          section_key:     s.section_key      ?? undefined,
          weight:          s.weight           != null ? Number(s.weight) : undefined,
          scoring_enabled: s.scoring_enabled  != null ? Boolean(s.scoring_enabled) : undefined,
          assessor_weight: s.assessor_weight  != null ? Number(s.assessor_weight) : undefined,
          ai_weight:       s.ai_weight        != null ? Number(s.ai_weight) : undefined,
          admin_weight:    s.admin_weight     != null ? Number(s.admin_weight) : undefined,
          blocks: s.blocks.map((b: any) => ({
            id: String(b.id), title: b.title,
            fields: b.fields.map((fi: any) => ({
              id: String(fi.id), type: fi.type, label: fi.label,
              required: fi.is_required, options: fi.options ?? [], config: fi.config ?? {},
              field_behaviour: fi.field_behaviour ?? 'normal',
              prefill_key: fi.prefill_key ?? undefined,
              prefill_locked: fi.prefill_locked ?? 0,
              scoring_weight: fi.scoring_weight != null ? Number(fi.scoring_weight) : 1.0,
            })),
          })),
        })));

        if (draftRes?.data?.answers?.length) {
          const restored: AnswerStore = {};
          for (const a of draftRes.data.answers) {
            if (!a.field_id) continue;
            restored[String(a.field_id)] = { value: a.value ?? '', score: a.score ?? undefined };
          }
          setAnswers(restored);
        }

        if (draftRes?.data?.media?.length) {
          const restoredMedia: MediaStore = {};
          for (const m of draftRes.data.media) {
            if (!m.field_id) continue;
            const key = String(m.field_id);
            if (!restoredMedia[key]) restoredMedia[key] = [];
            restoredMedia[key].push({ url: m.url, type: m.media_type });
          }
          setMediaStore(restoredMedia);
        }
      }
    } catch {
      Alert.alert('Error', 'Failed to load assessment form.');
    } finally {
      setLoading(false);
    }
  };

  const loadAssessorName = async () => {
    const user = await getUser();
    if (user?.name) setAssessorName(user.name);
  };

  // ─────────────────────────────────────────────
  // DRAFT SAVE / AUTO SAVE
  // ─────────────────────────────────────────────
  const saveDraft = useCallback(async (showIndicator = true) => {
    if (Object.keys(answers).length === 0) return;
    if (showIndicator) setSavingDraft(true);
    const db = await getDB();
    try {
      const isOff = startedOffline || isOnline === false;
      if (isOff) {
        // ── OFFLINE: write each answer to offline_answers ─────
        for (const [fieldId, ans] of Object.entries(answers)) {
          await upsertOfflineAnswer(db, assessmentId, Number(fieldId), ans.value, ans.score);
        }
        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setDraftSavedAt(now);
      } else {
        // ── ONLINE: push to server ────────────────────────────
        const payload = Object.entries(answers).map(([fieldId, ans]) => ({
          field_id: Number(fieldId), value: ans.value, score: ans.score,
        }));
        await saveAssessmentAnswers(Number(assessmentId), payload);
        await saveAssessmentDraft(Number(assessmentId));
        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setDraftSavedAt(now);
      }
    } catch {
      
    } finally {
      if (showIndicator) setSavingDraft(false);
    }
  }, [answers, assessmentId, startedOffline, isOnline]);

  // ─────────────────────────────────────────────
  // GPS
  // ─────────────────────────────────────────────
  const captureGps = async (forFieldId?: string) => {
    await new Promise(r => setTimeout(r, 0));

    if (forFieldId) setFieldGpsCapturing(forFieldId);
    else setGpsCapturing(true);

    try {
      if (!navigator?.geolocation) {
        throw { code: 2, message: 'GPS is not available on this device.' };
      }

      const isOff = startedOffline || isOnline === false;

      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout:    isOff ? 60000 : 15000,
          maximumAge: isOff ? 30000 : 0,
        });
      });

      const gps: GpsData = {
        lat:        position.coords.latitude,
        lng:        position.coords.longitude,
        capturedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      if (forFieldId) {
        updateAnswer(forFieldId, `${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)}`);
      } else {
        setGpsData(gps);
        gpsRef.current = gps;
        if (isOff) {
          const db = await getDB();
          saveOfflineGps(db, assessmentId, gps.lat, gps.lng);
        } else {
          await saveAssessmentGps(Number(assessmentId), gps.lat, gps.lng);
        }
      }
    } catch (e: any) {
      console.log('GPS error:', e?.code, e?.message, e);
      const code = e?.code;
      const msg =
        code === 1 ? 'Location permission denied.\n\nGo to Windows Settings → Privacy & Security → Location and enable it for desktop apps.' :
        code === 2 ? 'Location unavailable.\n\nPlease check:\n• Windows Settings → Privacy & Security → Location → ON\n• Allow desktop apps to access location\n• Location Services is enabled on your device' :
        code === 3 ? 'GPS timed out. Move to an open area and try again.' :
        e?.message ?? 'Could not get location. Please try again.';
      Alert.alert('GPS Error', msg);
    } finally {
      if (forFieldId) setFieldGpsCapturing(null);
      else setGpsCapturing(false);
    }
  };


  // ─────────────────────────────────────────────
  // PHOTO / MEDIA CAPTURE
  // ─────────────────────────────────────────────
  const capturePhoto = async (fieldId: string, fromGallery = false) => {
    try {
      let result: ImagePicker.ImagePickerResult;
      if (fromGallery) {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert('Permission denied', 'Photo library permission is required.'); return; }
        result = await ImagePicker.launchImageLibraryAsync({ quality: 0.75, allowsMultipleSelection: false });
      } else {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { Alert.alert('Permission denied', 'Camera permission is required.'); return; }
        result = await ImagePicker.launchCameraAsync({ quality: 0.75, allowsEditing: false });
      }
      if (!result.canceled && result.assets[0]) {
        setUploadingField(fieldId);
        try {
          const currentGps = gpsRef.current;
          const isOff = startedOffline || isOnline === false;

          if (isOff) {
            // ── OFFLINE: copy to DocumentDirectory, record in DB ─
            const field = sections.flatMap(s => s.blocks.flatMap(b => b.fields)).find(f => f.id === fieldId);
            const db = await getDB();
            const localUri = await saveMediaOffline(db, {
              assessmentId,
              fieldId: Number(fieldId),
              fieldType: field?.type ?? 'Live Photo',
              tempUri: result.assets[0].uri,
              gpsLat: currentGps?.lat,
              gpsLng: currentGps?.lng,
            });
            setMediaStore(prev => ({
              ...prev,
              [fieldId]: [...(prev[fieldId] ?? []), { url: localUri, type: 'photo' }],
            }));
          } else {
            // ── ONLINE: upload to server ──────────────────────────
            const res : any = await uploadAssessmentMedia(
              Number(assessmentId), result.assets[0].uri, Number(fieldId),
              currentGps?.lat, currentGps?.lng,
            );
            setMediaStore(prev => ({
              ...prev,
              [fieldId]: [...(prev[fieldId] ?? []), { url: res.data.url, type: 'photo' }],
            }));
          }
        } catch (e: any) {
          const msg: string = e?.message ?? '';
          const isStreamReset = msg.includes('stream was reset') || msg.includes('CANCEL') || msg.includes('REFUSED_STREAM');
          Alert.alert('Upload Failed', isStreamReset
            ? 'Connection interrupted. Check signal and retry.'
            : msg || 'Could not upload photo. Please try again.');
        } finally {
          setUploadingField(null);
        }
      }
    } catch {
      Alert.alert('Error', 'Could not open camera or gallery.');
    }
  };

  const pickFile = async (fieldId: string) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setUploadingField(fieldId);
        try {
          const isOff = startedOffline || isOnline === false;
          if (isOff) {
            const db = await getDB();
            const localUri = await saveMediaOffline(db, {
              assessmentId,
              fieldId: Number(fieldId),
              fieldType: 'File Upload',
              tempUri: asset.uri,
            });
            setMediaStore(prev => ({
              ...prev,
              [fieldId]: [...(prev[fieldId] ?? []), { url: localUri, name: asset.name, type: 'file' }],
            }));
          } else {
            const res: any = await uploadAssessmentMedia(Number(assessmentId), asset.uri, Number(fieldId));
            setMediaStore(prev => ({
              ...prev,
              [fieldId]: [...(prev[fieldId] ?? []), { url: res.data.url, name: asset.name, type: 'file' }],
            }));
          }
        } catch (e: any) {
          Alert.alert('Upload failed', e.message || 'Could not upload file.');
        } finally {
          setUploadingField(null);
        }
      }
    } catch {
      Alert.alert('Error', 'Could not open file picker.');
    }
  };

  // ─────────────────────────────────────────────
  // ANSWER MANAGEMENT
  // ─────────────────────────────────────────────
  const updateAnswer = (fieldId: string, value: string, score?: number) => {
    setAnswers(prev => ({ ...prev, [fieldId]: { value, score } }));
  };

  const toggleMultiAnswer = (fieldId: string, opt: string) => {
    const current = (answers[fieldId]?.value ?? '').split(',').map(s => s.trim()).filter(Boolean);
    const selected = current.includes(opt);
    const updated  = selected ? current.filter(s => s !== opt) : [...current, opt];
    updateAnswer(fieldId, updated.join(', '));
  };

  // ─────────────────────────────────────────────
  // SECTION NAVIGATION
  // ─────────────────────────────────────────────
  const handleNextStep = async () => {
    const current = sections[formStep];
    if (current) {
      for (const block of current.blocks) {
        for (const field of block.fields) {
          if (!field.required) continue;
          const isMedia = ['Live Photo','Photo Upload','Multi Photo','GPS Capture','GPS + Photo','Video Walkthrough','File Upload','Audio Note'].includes(field.type);
          if (isMedia) {
            if (!mediaStore[field.id]?.length && !answers[field.id]?.value) {
              Alert.alert('Required', `"${field.label}" requires a capture before continuing.`);
              return;
            }
          } else if (!['Section Heading','Instruction','Divider'].includes(field.type)) {
            if (!answers[field.id]?.value) {
              Alert.alert('Required', `"${field.label}" is required.`);
              return;
            }
          }
        }
      }
    }
    await saveDraft(false);
    if (formStep < sections.length - 1) {
      const next = formStep + 1;
      setFormStep(next);
      sectionNavRef.current?.scrollTo({ x: next * 130, animated: true });
    }
  };

  const handlePrevStep = async () => {
    await saveDraft(false);
    if (formStep > 0) {
      const prev = formStep - 1;
      setFormStep(prev);
      sectionNavRef.current?.scrollTo({ x: prev * 130, animated: true });
    }
  };

  const goToSection = async (idx: number) => {
    await saveDraft(false);
    setFormStep(idx);
    sectionNavRef.current?.scrollTo({ x: idx * 130, animated: true });
  };

  const handleGoToPreview = async () => {
    await saveDraft(true);
    setActiveTab('preview');
  };

  // ─────────────────────────────────────────────
  // SUBMIT
  // ─────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!gpsData) {
      Alert.alert('GPS Required', 'Capture GPS coordinates on Section 1 before submitting.');
      return;
    }
    const isOff = startedOffline || isOnline === false;

    Alert.alert(
      isOff ? 'Save & Queue Submission' : 'Submit Assessment',
      isOff
        ? `${assessmentNumber} will be saved and submitted automatically when you reconnect to the internet.`
        : `Submit ${assessmentNumber} for ${homestayName}?\n\nThis cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isOff ? 'Save & Queue' : 'Submit Now',
          style: 'destructive',
          onPress: async () => {
            setSubmitting(true);
            try {
              if (isOff) {
                // ── OFFLINE: save all answers locally, mark as submitted_offline ──
                const db = await getDB();
                for (const [fieldId, ans] of Object.entries(answers)) {
                  await upsertOfflineAnswer(db, assessmentId, Number(fieldId), ans.value, ans.score);
                }
                db.runSync(
                  "UPDATE offline_assessments SET status = 'submitted_offline' WHERE local_id = ?",
                  [assessmentId],
                );
                Alert.alert(
                  '✓ Queued for Submission',
                  'Assessment saved. It will be submitted automatically when you reconnect.',
                  [{ text: 'Done', onPress: () => router.replace('/assessor/assessments' as any) }],
                );
              } else {
                // ── ONLINE: original submit flow ──
                const payload = Object.entries(answers).map(([fieldId, ans]) => ({
                  field_id: Number(fieldId), value: ans.value, score: ans.score,
                }));
                await saveAssessmentAnswers(Number(assessmentId), payload);
                const res = await submitAssessmentFinal(Number(assessmentId), {
                  recommendation: answers['recommendation']?.value,
                  assessor_notes: answers['assessor_notes']?.value,
                });
                Alert.alert(
                  '✅ Submitted',
                  `Assessment ${assessmentNumber} submitted.\n\nScore: ${res.data.overall_score}%\nBand: ${res.data.score_band}`,
                  [{ text: 'Done', onPress: () => router.replace('/assessor/assessments' as any) }],
                );
              }
            } catch (e: any) {
              Alert.alert('Error', e.message || 'Submission failed. Please try again.');
            } finally {
              setSubmitting(false);
            }
          },
        },
      ],
    );
  };

  // ─────────────────────────────────────────────  };

  // ─────────────────────────────────────────────
  // COMPUTED
  // ─────────────────────────────────────────────
  const totalFields = useMemo(() =>
    sections.reduce((acc, s) => acc + s.blocks.reduce((a, b) => {
      const scorable = b.fields.filter(f => !['Section Heading','Instruction','Divider'].includes(f.type));
      return a + scorable.length;
    }, 0), 0),
  [sections]);

  const answeredCount = useMemo(() => {
    let count = 0;
    for (const [fid, ans] of Object.entries(answers)) {
      if (ans.value) count++;
    }
    for (const [fid, media] of Object.entries(mediaStore)) {
      if (media.length > 0) count++;
    }
    return count;
  }, [answers, mediaStore]);

  const progress = totalFields > 0 ? Math.min((answeredCount / totalFields) * 100, 100) : 0;

  // ─────────────────────────────────────────────
  // FIELD RENDERER
  // ─────────────────────────────────────────────
  const renderField = (field: FormField) => {
    const val       = answers[field.id]?.value ?? '';
    const media     = mediaStore[field.id] ?? [];
    const isUploading = uploadingField === field.id;
    const isCapturingGps = fieldGpsCapturing === field.id;

    // ── LOCKED / READ-ONLY (auto-filled or auto-generated, prefill_locked=1) ──
    const isLocked = field.prefill_locked === 1 && (field.field_behaviour === 'auto_fill' || field.field_behaviour === 'auto_generate');
    if (isLocked && !['Divider','Section Heading','Instruction'].includes(field.type)) {
      return (
        <View key={field.id} style={[styles.formField, { opacity: 1 }]}>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 6, alignItems: 'center' }}>
            <Text style={styles.formLabel}>{field.label}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: Colors.tealLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
              <Ionicons name="lock-closed" size={9} color={Colors.teal} />
              <Text style={{ fontSize: 9, fontWeight: '700', color: Colors.teal, textTransform: 'uppercase' }}>
                {field.field_behaviour === 'auto_generate' ? 'Auto-Generated' : 'Auto-Filled'}
              </Text>
            </View>
          </View>
          <View style={[styles.textInput, { backgroundColor: Colors.bg, borderColor: Colors.teal + '40', flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
            <Ionicons name={field.field_behaviour === 'auto_generate' ? 'barcode-outline' : 'flash-outline'} size={14} color={Colors.teal} />
            <Text style={{ fontSize: 14, color: val ? Colors.dark : Colors.grayLight, flex: 1 }}>
              {val || '—'}
            </Text>
          </View>
        </View>
      );
    }

    // ── LAYOUT / DISPLAY ──
    if (field.type === 'Divider') {
      return <View key={field.id} style={{ height: 1, backgroundColor: Colors.border, marginVertical: 8 }} />;
    }
    if (field.type === 'Section Heading') {
      return (
        <View key={field.id} style={styles.sectionHeadingField}>
          <Text style={styles.sectionHeadingText}>{field.label}</Text>
        </View>
      );
    }
    if (field.type === 'Instruction') {
      return (
        <View key={field.id} style={styles.instructionBox}>
          <Ionicons name="information-circle" size={18} color={Colors.blue} />
          <Text style={styles.instructionText}>{field.label}</Text>
        </View>
      );
    }

    return (
      <View key={field.id} style={styles.formField}>
        {/* Label */}
        <View style={{ flexDirection: 'row', gap: 4, marginBottom: 8, alignItems: 'flex-start' }}>
          <Text style={styles.formLabel}>{field.label}</Text>
          {field.required && <Text style={{ color: Colors.red, fontWeight: '700', marginTop: 1 }}>*</Text>}
        </View>

        {/* ── TEXT INPUTS ── */}
        {['Short Text'].includes(field.type) && (
          <TextInput style={styles.textInput} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            placeholder={`Enter ${field.label.toLowerCase()}...`}
            placeholderTextColor={Colors.grayLight} />
        )}
        {field.type === 'Long Text' && (
          <TextInput style={[styles.textInput, styles.textArea]} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            multiline numberOfLines={4} placeholder="Enter details..."
            placeholderTextColor={Colors.grayLight} />
        )}
        {field.type === 'Number' && (
          <TextInput style={styles.textInput} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            keyboardType="numeric" placeholder="0"
            placeholderTextColor={Colors.grayLight} />
        )}
        {field.type === 'Phone' && (
          <TextInput style={styles.textInput} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            keyboardType="phone-pad" placeholder="+91 XXXXX XXXXX"
            placeholderTextColor={Colors.grayLight} />
        )}
        {field.type === 'Email' && (
          <TextInput style={styles.textInput} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            keyboardType="email-address" autoCapitalize="none"
            placeholder="email@example.com" placeholderTextColor={Colors.grayLight} />
        )}

        {/* ── DATE / TIME ── */}
        {field.type === 'Date' && (
          <TextInput style={styles.textInput} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            placeholder="DD/MM/YYYY" placeholderTextColor={Colors.grayLight} />
        )}
        {field.type === 'Time' && (
          <TextInput style={styles.textInput} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            placeholder="HH:MM" keyboardType="numbers-and-punctuation"
            placeholderTextColor={Colors.grayLight} />
        )}
        {field.type === 'Date & Time' && (
          <TextInput style={styles.textInput} value={val}
            onChangeText={v => updateAnswer(field.id, v)}
            placeholder="DD/MM/YYYY HH:MM" placeholderTextColor={Colors.grayLight} />
        )}

        {/* ── SCORE INPUT (0–100) ── */}
        {field.type === 'Score Input' && (
          <View>
            <TextInput style={styles.textInput} value={val}
              onChangeText={v => {
                const n = Math.min(100, Math.max(0, parseInt(v) || 0));
                updateAnswer(field.id, v === '' ? '' : String(n), v === '' ? undefined : n);
              }}
              keyboardType="numeric" placeholder="0 – 100"
              placeholderTextColor={Colors.grayLight} />
            {val !== '' && (
              <View style={[styles.scoreBar, { marginTop: 8 }]}>
                <View style={[styles.scoreBarFill, {
                  width: `${Number(val)}%`,
                  backgroundColor: Number(val) >= 70 ? Colors.green : Number(val) >= 40 ? Colors.orange : Colors.red,
                }]} />
              </View>
            )}
          </View>
        )}

        {/* ── DROPDOWN / RADIO ── */}
        {['Dropdown', 'Radio Group'].includes(field.type) && (
          <Pressable style={styles.selectBtn}
            onPress={() => setSelectModal({ visible: true, fieldId: field.id, label: field.label, options: field.options ?? [], multi: false })}>
            <Text style={[styles.selectBtnText, !val && { color: Colors.grayLight }]}>
              {val || 'Select an option...'}
            </Text>
            <Ionicons name="chevron-down" size={16} color={Colors.gray} />
          </Pressable>
        )}

        {/* ── YES/NO ── */}
        {field.type === 'Yes/No' && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {['Yes', 'No'].map(opt => (
              <Pressable key={opt}
                style={[styles.yesNoBtn, val === opt && (opt === 'Yes' ? styles.yesActive : styles.noActive)]}
                onPress={() => updateAnswer(field.id, opt)}>
                <Ionicons
                  name={opt === 'Yes' ? 'checkmark-circle' : 'close-circle'}
                  size={18}
                  color={val === opt ? Colors.white : opt === 'Yes' ? Colors.green : Colors.red}
                />
                <Text style={[styles.yesNoText, val === opt && { color: Colors.white }]}>{opt}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* ── CHECKBOX / MULTI-SELECT ── */}
        {['Checkbox Group', 'Multi-Select'].includes(field.type) && (
          <View style={{ gap: 8 }}>
            {(field.options ?? []).map(opt => {
              const selected = val.split(',').map(s => s.trim()).includes(opt);
              return (
                <Pressable key={opt}
                  style={[styles.checkOption, selected && styles.checkOptionActive]}
                  onPress={() => toggleMultiAnswer(field.id, opt)}>
                  <View style={[styles.checkbox, selected && styles.checkboxActive]}>
                    {selected && <Ionicons name="checkmark" size={12} color={Colors.white} />}
                  </View>
                  <Text style={[styles.checkLabel, selected && { color: Colors.orange, fontWeight: '700' }]}>{opt}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {/* ── RANGE SLIDER (1-5) ── */}
        {field.type === 'Range Slider' && (
          <View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              {[1, 2, 3, 4, 5].map(n => {
                const sel   = Number(val) === n;
                const color = n <= 2 ? Colors.red : n === 3 ? Colors.orange : Colors.green;
                return (
                  <Pressable key={n}
                    style={[styles.scoreBtn, sel && { backgroundColor: color, borderColor: color }]}
                    onPress={() => updateAnswer(field.id, String(n), n * 20)}>
                    <Text style={[styles.scoreBtnText, sel && { color: Colors.white }]}>{n}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.scoreHint}>
              {val ? `${val}/5 — ${['','Very Poor','Poor','Average','Good','Excellent'][Number(val)] ?? ''}` : '1 = Very Poor · 5 = Excellent'}
            </Text>
          </View>
        )}

        {/* ── STAR RATING ── */}
        {field.type === 'Star Rating' && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <Pressable key={n} onPress={() => updateAnswer(field.id, String(n), n * 20)}>
                <Ionicons
                  name={n <= Number(val || 0) ? 'star' : 'star-outline'}
                  size={36}
                  color={n <= Number(val || 0) ? Colors.orange : Colors.grayLight}
                />
              </Pressable>
            ))}
          </View>
        )}

        {/* ── LIKERT SCALE ── */}
        {field.type === 'Likert Scale' && (() => {
          const opts = (field.options ?? []).length > 0
            ? field.options!
            : ['Strongly Agree', 'Agree', 'Neutral', 'Disagree', 'Strongly Disagree'];
          const scoreMap: Record<string, number> = {
            'Strongly Agree': 100, 'Agree': 75, 'Neutral': 50, 'Disagree': 25, 'Strongly Disagree': 0,
          };
          return (
            <View style={{ gap: 8 }}>
              {opts.map((opt, i) => {
                const sel = val === opt;
                const sc  = scoreMap[opt] ?? Math.round(((opts.length - 1 - i) / (opts.length - 1)) * 100);
                return (
                  <Pressable key={opt}
                    style={[styles.likertRow, sel && styles.likertRowActive]}
                    onPress={() => updateAnswer(field.id, opt, sc)}>
                    <View style={[styles.likertDot, sel && styles.likertDotActive]} />
                    <Text style={[styles.likertLabel, sel && { color: Colors.orange, fontWeight: '700' }]}>{opt}</Text>
                    {sel && <Ionicons name="checkmark-circle" size={18} color={Colors.orange} />}
                  </Pressable>
                );
              })}
            </View>
          );
        })()}

        {/* ── MATRIX / GRID ── */}
        {field.type === 'Matrix / Grid' && (() => {
          const rows    = (field.options ?? []).length > 0 ? field.options! : ['Item 1', 'Item 2', 'Item 3'];
          const cols    = [1, 2, 3, 4, 5];
          const parsed  = (() => {
            try { return val ? JSON.parse(val) : {}; } catch { return {}; }
          })();
          const updateMatrix = (row: string, score: number) => {
            const next: Record<string, number> = { ...parsed, [row]: score };
            const vals = Object.values(next) as number[];
            const avg  = vals.reduce((a, b) => a + b, 0) / vals.length;
            updateAnswer(field.id, JSON.stringify(next), Math.round(avg));
          };
          return (
            <View>
              {/* Column headers */}
              <View style={styles.matrixHeaderRow}>
                <Text style={[styles.matrixCell, styles.matrixRowLabel, { flex: 2 }]}> </Text>
                {cols.map(c => (
                  <Text key={c} style={[styles.matrixCell, styles.matrixColHeader]}>{c}</Text>
                ))}
              </View>
              {rows.map(row => (
                <View key={row} style={styles.matrixRow}>
                  <Text style={[styles.matrixCell, styles.matrixRowLabel, { flex: 2 }]} numberOfLines={2}>{row}</Text>
                  {cols.map(c => {
                    const sel = parsed[row] === c;
                    return (
                      <Pressable key={c} style={[styles.matrixCell, styles.matrixDot, sel && styles.matrixDotActive]}
                        onPress={() => updateMatrix(row, c)}>
                        {sel && <Ionicons name="checkmark" size={12} color={Colors.white} />}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              {val && (
                <Text style={styles.scoreHint}>
                  Avg: {answers[field.id]?.score ?? 0}/5
                </Text>
              )}
            </View>
          );
        })()}

        {/* ── INVENTORY TABLE ── */}
        {field.type === 'Inventory Table' && (() => {
          const items = (field.options ?? []).length > 0
            ? field.options!
            : ['Item 1', 'Item 2', 'Item 3'];
          const parsed: Record<string, any> = (() => {
            try { return val ? JSON.parse(val) : {}; } catch { return {}; }
          })();
          const updateItem = (item: string, key: string, v: string) => {
            const next = { ...parsed, [item]: { ...(parsed[item] ?? {}), [key]: v } };
            updateAnswer(field.id, JSON.stringify(next));
          };
          return (
            <View style={styles.inventoryTable}>
              {/* Header */}
              <View style={[styles.inventoryRow, styles.inventoryHeaderRow]}>
                {['Item', 'Qty', 'Condition', 'Notes'].map(h => (
                  <Text key={h} style={styles.inventoryHeaderCell}>{h}</Text>
                ))}
              </View>
              {items.map(item => (
                <View key={item} style={styles.inventoryRow}>
                  <Text style={styles.inventoryItemName} numberOfLines={2}>{item}</Text>
                  <TextInput style={styles.inventoryInput} value={parsed[item]?.qty ?? ''}
                    onChangeText={v => updateItem(item, 'qty', v)}
                    keyboardType="numeric" placeholder="0" />
                  <Pressable style={styles.inventoryConditionBtn}
                    onPress={() => setSelectModal({
                      visible: true, fieldId: `__inv_${field.id}_${item}`, label: `${item} condition`,
                      options: ['Good', 'Fair', 'Poor', 'Damaged', 'Missing'], multi: false,
                    })}>
                    <Text style={{ fontSize: 11, color: parsed[item]?.condition ? Colors.dark : Colors.grayLight }}>
                      {parsed[item]?.condition || 'Select'}
                    </Text>
                    <Ionicons name="chevron-down" size={10} color={Colors.gray} />
                  </Pressable>
                  <TextInput style={styles.inventoryInput} value={parsed[item]?.notes ?? ''}
                    onChangeText={v => updateItem(item, 'notes', v)} placeholder="..." />
                </View>
              ))}
            </View>
          );
        })()}

        {/* ── REPEATING GROUP ── */}
        {field.type === 'Repeating Group' && (() => {
          const minCount = field.config?.count ?? 2;
          const parsed: Array<Record<string, string>> = (() => {
            try { return val ? JSON.parse(val) : []; } catch { return []; }
          })();
          const addEntry = () => {
            const next = [...parsed, {}];
            updateAnswer(field.id, JSON.stringify(next));
          };
          const updateEntry = (idx: number, key: string, v: string) => {
            const next = [...parsed];
            next[idx] = { ...(next[idx] ?? {}), [key]: v };
            updateAnswer(field.id, JSON.stringify(next));
          };
          const removeEntry = (idx: number) => {
            const next = parsed.filter((_, i) => i !== idx);
            updateAnswer(field.id, JSON.stringify(next));
          };
          return (
            <View>
              {parsed.map((entry, idx) => (
                <View key={idx} style={styles.repeatEntry}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.gray }}>Entry {idx + 1}</Text>
                    <Pressable onPress={() => removeEntry(idx)}>
                      <Ionicons name="close-circle" size={18} color={Colors.red} />
                    </Pressable>
                  </View>
                  <TextInput style={styles.textInput} value={entry.name ?? ''}
                    onChangeText={v => updateEntry(idx, 'name', v)} placeholder="Name / Identifier"
                    placeholderTextColor={Colors.grayLight} />
                  <TextInput style={[styles.textInput, { marginTop: 8 }]} value={entry.value ?? ''}
                    onChangeText={v => updateEntry(idx, 'value', v)} placeholder="Value / Details"
                    placeholderTextColor={Colors.grayLight} />
                </View>
              ))}
              <Pressable style={styles.addRepeatBtn} onPress={addEntry}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.blue} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.blue }}>
                  Add Entry {parsed.length < minCount ? `(${minCount - parsed.length} more needed)` : ''}
                </Text>
              </Pressable>
            </View>
          );
        })()}

        {/* ── GPS CAPTURE (field-level) ── */}
        {['GPS Capture', 'GPS + Photo'].includes(field.type) && (
          <View style={{ gap: 10 }}>
            <Pressable
              style={[styles.captureBtn, val && styles.captureBtnDone]}
              onPress={() => captureGps(field.id)}
              disabled={isCapturingGps}>
              {isCapturingGps
                ? <ActivityIndicator size="small" color={Colors.white} />
                : <Ionicons name="location" size={20} color={val ? Colors.white : Colors.red} />
              }
              <Text style={[styles.captureBtnText, val && { color: Colors.white }]}>
                {val ? `📍 ${val}` : isCapturingGps ? 'Capturing...' : 'Capture GPS'}
              </Text>
            </Pressable>
            {field.type === 'GPS + Photo' && (
              <Pressable
                style={[styles.captureBtn, media.length > 0 && styles.captureBtnDone]}
                onPress={() => capturePhoto(field.id)}
                disabled={isUploading}>
                {isUploading
                  ? <ActivityIndicator size="small" color={Colors.white} />
                  : <Ionicons name="camera" size={20} color={media.length > 0 ? Colors.white : Colors.orange} />
                }
                <Text style={[styles.captureBtnText, media.length > 0 && { color: Colors.white }]}>
                  {media.length > 0 ? '✓ Geotagged photo captured' : 'Take Geotagged Photo'}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {/* ── LIVE PHOTO ── */}
        {field.type === 'Live Photo' && (
          <View style={{ gap: 8 }}>
            <Pressable
              style={[styles.captureBtn, media.length > 0 && styles.captureBtnDone]}
              onPress={() => capturePhoto(field.id)} disabled={isUploading}>
              {isUploading
                ? <ActivityIndicator size="small" color={Colors.white} />
                : <Ionicons name="camera" size={20} color={media.length > 0 ? Colors.white : Colors.orange} />
              }
              <Text style={[styles.captureBtnText, media.length > 0 && { color: Colors.white }]}>
                {media.length > 0 ? `✓ ${media.length} photo(s) captured — Tap to retake` : 'Open Camera'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* ── PHOTO UPLOAD ── */}
        {field.type === 'Photo Upload' && (
          <Pressable
            style={[styles.captureBtn, media.length > 0 && styles.captureBtnDone]}
            onPress={() => capturePhoto(field.id, true)} disabled={isUploading}>
            {isUploading
              ? <ActivityIndicator size="small" color={Colors.white} />
              : <Ionicons name="image" size={20} color={media.length > 0 ? Colors.white : Colors.orange} />
            }
            <Text style={[styles.captureBtnText, media.length > 0 && { color: Colors.white }]}>
              {media.length > 0 ? '✓ Photo uploaded — Tap to change' : 'Upload from Gallery'}
            </Text>
          </Pressable>
        )}

        {/* ── MULTI PHOTO ── */}
        {field.type === 'Multi Photo' && (
          <View style={{ gap: 8 }}>
            <Pressable style={styles.captureBtn} onPress={() => capturePhoto(field.id)} disabled={isUploading}>
              {isUploading
                ? <ActivityIndicator size="small" color={Colors.orange} />
                : <Ionicons name="camera-outline" size={20} color={Colors.orange} />
              }
              <Text style={styles.captureBtnText}>
                {media.length > 0 ? `${media.length} photo(s) — Add more` : 'Capture Photos'}
              </Text>
            </Pressable>
            {media.length > 0 && (
              <Text style={{ fontSize: 11, color: Colors.green, fontWeight: '600' }}>
                ✓ {media.length} photo(s) attached
              </Text>
            )}
          </View>
        )}

        {/* ── VIDEO WALKTHROUGH ── */}
        {field.type === 'Video Walkthrough' && (
          <Pressable
            style={[styles.captureBtn, { borderColor: Colors.purple, backgroundColor: '#F5F0FF' }, media.length > 0 && styles.captureBtnDone]}
            onPress={() => capturePhoto(field.id)} disabled={isUploading}>
            {isUploading
              ? <ActivityIndicator size="small" color={Colors.purple} />
              : <Ionicons name="videocam" size={20} color={media.length > 0 ? Colors.white : Colors.purple} />
            }
            <Text style={[styles.captureBtnText, { color: Colors.purple }, media.length > 0 && { color: Colors.white }]}>
              {media.length > 0 ? '✓ Video uploaded' : 'Record Video Walkthrough'}
            </Text>
          </Pressable>
        )}

        {/* ── AUDIO NOTE ── */}
        {field.type === 'Audio Note' && (
          <Pressable
            style={[styles.captureBtn, { borderColor: Colors.purple, backgroundColor: '#F5F0FF' }, media.length > 0 && styles.captureBtnDone]}
            onPress={() => capturePhoto(field.id)} disabled={isUploading}>
            {isUploading
              ? <ActivityIndicator size="small" color={Colors.purple} />
              : <Ionicons name="mic" size={20} color={media.length > 0 ? Colors.white : Colors.purple} />
            }
            <Text style={[styles.captureBtnText, { color: Colors.purple }, media.length > 0 && { color: Colors.white }]}>
              {media.length > 0 ? '✓ Audio note recorded' : 'Record Audio Note'}
            </Text>
          </Pressable>
        )}

        {/* ── FILE UPLOAD ── */}
        {field.type === 'File Upload' && (
          <View style={{ gap: 8 }}>
            <Pressable
              style={[styles.captureBtn, { borderColor: Colors.teal, backgroundColor: Colors.bg }, media.length > 0 && styles.captureBtnDone]}
              onPress={() => pickFile(field.id)} disabled={isUploading}>
              {isUploading
                ? <ActivityIndicator size="small" color={Colors.teal} />
                : <Ionicons name="document-attach" size={20} color={media.length > 0 ? Colors.white : Colors.teal} />
              }
              <Text style={[styles.captureBtnText, { color: Colors.teal }, media.length > 0 && { color: Colors.white }]}>
                {media.length > 0 ? `✓ ${media[0].name ?? 'File'} uploaded` : 'Attach File'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* ── BARCODE / QR ── */}
        {field.type === 'Barcode / QR' && (
          <View>
            <Pressable style={[styles.captureBtn, val && styles.captureBtnDone]}
              onPress={() => Alert.alert('Barcode Scanner', 'Point the camera at a barcode or QR code.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Simulate', onPress: () => updateAnswer(field.id, `QR-${Date.now()}`) },
              ])}>
              <Ionicons name="qr-code" size={20} color={val ? Colors.white : Colors.dark} />
              <Text style={[styles.captureBtnText, { color: Colors.dark }, val && { color: Colors.white }]}>
                {val ? `✓ ${val}` : 'Scan Barcode / QR Code'}
              </Text>
            </Pressable>
            {val && (
              <TextInput style={[styles.textInput, { marginTop: 8 }]} value={val}
                onChangeText={v => updateAnswer(field.id, v)} placeholder="Scanned value" />
            )}
          </View>
        )}

        {/* ── SIGNATURE ── */}
        {field.type === 'Signature' && (
          <Pressable
            style={[styles.captureBtn, { height: 80, justifyContent: 'center', borderColor: Colors.teal }, val && styles.captureBtnDone]}
            onPress={() => Alert.alert('Signature', 'Signature canvas will open here.', [
              { text: 'Skip', style: 'cancel' },
              { text: 'Mark as Signed', onPress: () => updateAnswer(field.id, 'signed') },
            ])}>
            <Ionicons name="pencil" size={24} color={val ? Colors.white : Colors.teal} />
            <Text style={[styles.captureBtnText, { color: Colors.teal }, val && { color: Colors.white }]}>
              {val ? '✓ Signature captured' : 'Tap to draw signature'}
            </Text>
          </Pressable>
        )}
      </View>
    );
  };

  // ─────────────────────────────────────────────
  // SELECT MODAL HANDLER (handles both regular + inventory condition)
  // ─────────────────────────────────────────────
  const handleSelectOption = (opt: string) => {
    const { fieldId, multi } = selectModal;

    // Inventory sub-field pattern: __inv_{fieldId}_{itemName}
    if (fieldId.startsWith('__inv_')) {
      const parts    = fieldId.replace('__inv_', '').split('_');
      const parentId = parts[0];
      const itemName = parts.slice(1).join('_');
      const parsed: Record<string, any> = (() => {
        try { return answers[parentId]?.value ? JSON.parse(answers[parentId].value) : {}; }
        catch { return {}; }
      })();
      const next = { ...parsed, [itemName]: { ...(parsed[itemName] ?? {}), condition: opt } };
      updateAnswer(parentId, JSON.stringify(next));
    } else if (multi) {
      toggleMultiAnswer(fieldId, opt);
    } else {
      updateAnswer(fieldId, opt);
      setSelectModal(s => ({ ...s, visible: false }));
    }
  };

  // ─────────────────────────────────────────────
  // LOADING SCREEN
  // ─────────────────────────────────────────────
  if (loading) {
    return (
      <AppShell currentRole="assessor">
        <ActivityIndicator color={Colors.orange} size="large" style={{ marginTop: 100 }} />
        <Text style={{ textAlign: 'center', color: Colors.gray, marginTop: 16 }}>Loading assessment form...</Text>
      </AppShell>
    );
  }

  const currentSection = sections[formStep];
  const isLastSection  = formStep === sections.length - 1;

  return (
    <AppShell currentRole="assessor">

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

        {/* ── STATUS STRIP ── */}
        <View style={styles.statusStrip}>
          {(startedOffline || isOnline === false) ? (
            <View style={[styles.syncPill, { backgroundColor: Colors.orangeLight }]}>
              <View style={[styles.syncDot, { backgroundColor: Colors.orange }]} />
              <Text style={[styles.syncText, { color: Colors.orange }]}>Offline — saves locally</Text>
            </View>
          ) : (
            <View style={[styles.syncPill, { backgroundColor: Colors.greenLight }]}>
              <View style={[styles.syncDot, { backgroundColor: Colors.green }]} />
              <Text style={[styles.syncText, { color: Colors.green }]}>Online</Text>
            </View>
          )}
          {assessorName ? (
            <View style={styles.statusChip}>
              <Ionicons name="person" size={10} color={Colors.gray} />
              <Text style={styles.statusChipText}>{assessorName}</Text>
            </View>
          ) : null}
          <View style={[styles.statusChip, { backgroundColor: Colors.orangeLight, borderColor: Colors.orange }]}>
            <Text style={[styles.statusChipText, { color: Colors.orange }]}>{clusterName}</Text>
          </View>
          {gpsData && (
            <View style={[styles.statusChip, { backgroundColor: Colors.greenLight, borderColor: Colors.green }]}>
              <Ionicons name="location" size={10} color={Colors.green} />
              <Text style={[styles.statusChipText, { color: Colors.green }]}>GPS ✓</Text>
            </View>
          )}
          {draftSavedAt && (
            <View style={[styles.statusChip, { backgroundColor: Colors.blueLight, borderColor: Colors.blue }]}>
              <Ionicons name="checkmark-circle" size={10} color={Colors.blue} />
              <Text style={[styles.statusChipText, { color: Colors.blue }]}>Saved {draftSavedAt}</Text>
            </View>
          )}
        </View>

        {/* ── TABS ── */}
        <View style={globalStyles.tabNav}>
          <Pressable
            style={[globalStyles.tabItem, activeTab === 'assessment' && globalStyles.tabItemActive]}
            onPress={() => setActiveTab('assessment')}>
            <Text style={[styles.tabText, activeTab === 'assessment' && styles.tabTextActive]}>1. Assessment</Text>
          </Pressable>
          <Pressable
            style={[globalStyles.tabItem, activeTab === 'preview' && globalStyles.tabItemActive]}
            onPress={() => setActiveTab('preview')}>
            <Text style={[styles.tabText, activeTab === 'preview' && styles.tabTextActive]}>2. Review & Submit</Text>
          </Pressable>
        </View>

        {/* ══════════════════════════════════════════
            TAB 1: ASSESSMENT
        ══════════════════════════════════════════ */}
        {activeTab === 'assessment' && (
          <View style={styles.card}>

            {/* Section nav pills */}
            <View style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={styles.stepLabel}>
                  Section {formStep + 1} of {sections.length}
                  {savingDraft ? <Text style={{ color: Colors.teal }}> · Saving…</Text> : null}
                </Text>
                <Pressable style={styles.saveDraftBtn} onPress={() => saveDraft(true)} disabled={savingDraft}>
                  {savingDraft
                    ? <ActivityIndicator size="small" color={Colors.blue} />
                    : <><Ionicons name="save-outline" size={13} color={Colors.blue} /><Text style={styles.saveDraftText}>Save Draft</Text></>
                  }
                </Pressable>
              </View>

              <ScrollView ref={sectionNavRef} horizontal showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
                {sections.map((sec, idx) => {
                  const secAnswered = sec.blocks.flatMap(b => b.fields).filter(f =>
                    !['Section Heading','Instruction','Divider'].includes(f.type) &&
                    (answers[f.id]?.value || mediaStore[f.id]?.length)
                  ).length;
                  const secTotal = sec.blocks.flatMap(b => b.fields).filter(f =>
                    !['Section Heading','Instruction','Divider'].includes(f.type)
                  ).length;
                  const done = secTotal > 0 && secAnswered === secTotal;
                  return (
                    <Pressable key={sec.id}
                      style={[styles.sectionPill, formStep === idx && styles.sectionPillActive, done && styles.sectionPillDone]}
                      onPress={() => goToSection(idx)}>
                      {done && <Ionicons name="checkmark-circle" size={12} color={formStep === idx ? Colors.white : Colors.green} style={{ marginRight: 4 }} />}
                      <Text style={[styles.sectionPillText, formStep === idx && styles.sectionPillTextActive, done && { color: formStep === idx ? Colors.white : Colors.green }]}>
                        {idx + 1}. {sec.title.length > 14 ? sec.title.slice(0, 14) + '…' : sec.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Progress bar */}
            <View style={{ marginBottom: 16 }}>
              <View style={globalStyles.progressBarWrap}>
                <View style={[globalStyles.progressFillOrange, { width: `${progress}%` }]} />
              </View>
              <Text style={{ fontSize: 10, color: Colors.gray, marginTop: 4 }}>
                {Math.round(progress)}% complete — {answeredCount}/{totalFields} fields answered
              </Text>
            </View>

            {/* GPS Gateway (Section 0 only) */}
            {formStep === 0 && (
              <View style={{ marginBottom: 20 }}>
                <View style={styles.infoBanner}>
                  <Ionicons name="information-circle" size={16} color={Colors.blue} />
                  <Text style={styles.infoBannerText}>
                    Capture GPS first to verify physical presence at the homestay.
                  </Text>
                </View>
                <View style={styles.kpiRow}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>GPS</Text>
                    <Text style={[styles.kpiValue, { color: gpsData ? Colors.green : Colors.red }]}>
                      {gpsData ? 'Captured' : 'Pending'}
                    </Text>
                    <Text style={styles.kpiSub}>{gpsData ? gpsData.capturedAt : 'Tap below'}</Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Progress</Text>
                    <Text style={styles.kpiValue}>{Math.round(progress)}%</Text>
                    <Text style={styles.kpiSub}>{answeredCount}/{totalFields}</Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Date</Text>
                    <Text style={styles.kpiValue}>{new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</Text>
                    <Text style={styles.kpiSub}>{new Date().getFullYear()}</Text>
                  </View>
                </View>
                <Pressable
                  style={[styles.gpsCaptureBtn, gpsData && styles.gpsCaptureSuccess]}
                  onPress={() => captureGps()} disabled={gpsCapturing}>
                  {gpsCapturing
                    ? <ActivityIndicator color={Colors.white} />
                    : <Ionicons name={gpsData ? 'checkmark-circle' : 'location'} size={24} color={Colors.white} />
                  }
                  <Text style={styles.gpsCaptureText}>
                    {gpsData
                      ? `✓ GPS: ${gpsData.lat.toFixed(4)}, ${gpsData.lng.toFixed(4)} · ${gpsData.capturedAt}`
                      : gpsCapturing ? 'Getting location…' : 'Capture GPS Coordinates'}
                  </Text>
                </Pressable>
              </View>
            )}

            {/* Section header */}
            {currentSection && (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{currentSection.title}</Text>
                {currentSection.description ? (
                  <Text style={styles.sectionDesc}>{currentSection.description}</Text>
                ) : null}
              </View>
            )}

            {/* Blocks + Fields */}
            {currentSection && (
              <View style={{ gap: 16 }}>
                {currentSection.blocks.map(block => (
                  <View key={block.id} style={styles.blockCard}>
                    <View style={styles.blockHeader}>
                      <Text style={styles.blockTitle}>{block.title}</Text>
                    </View>
                    <View style={styles.blockBody}>
                      {block.fields.map(field => renderField(field))}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Navigation buttons */}
            <View style={styles.navRow}>
              <Pressable
                style={[styles.navBtnOutline, formStep === 0 && { opacity: 0.4 }]}
                onPress={handlePrevStep} disabled={formStep === 0}>
                <Text style={styles.navBtnOutlineText}>← Prev</Text>
              </Pressable>

              {!isLastSection ? (
                <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]} onPress={handleNextStep}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.white }}>Next Section →</Text>
                </Pressable>
              ) : (
                <Pressable style={[globalStyles.btn, { backgroundColor: Colors.teal, flex: 1 }]} onPress={handleGoToPreview}>
                  <Ionicons name="checkmark-done" size={16} color={Colors.white} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.white, marginLeft: 6 }}>Review & Submit</Text>
                </Pressable>
              )}
            </View>

          </View>
        )}

        {/* ══════════════════════════════════════════
            TAB 2: REVIEW & SUBMIT
        ══════════════════════════════════════════ */}
        {activeTab === 'preview' && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Assessment Summary</Text>
              <Text style={{ fontSize: 13, color: Colors.gray, marginTop: 4 }}>
                Review carefully. Once submitted it cannot be edited.
              </Text>
            </View>

            <View style={{ marginTop: 16 }}>
              {[
                { label: 'Assessment No.', value: assessmentNumber },
                { label: 'Homestay', value: homestayName },
                { label: 'Cluster', value: clusterName },
                { label: 'Assessor', value: assessorName || '—' },
                { label: 'GPS Coordinates', value: gpsData ? `${gpsData.lat.toFixed(5)}, ${gpsData.lng.toFixed(5)}` : 'Not captured ⚠️', color: gpsData ? Colors.green : Colors.red },
                { label: 'Fields answered', value: `${answeredCount} / ${totalFields}`, color: answeredCount >= totalFields * 0.8 ? Colors.green : Colors.orange },
                { label: 'Media uploaded', value: `${Object.values(mediaStore).flat().length} file(s)` },
                { label: 'Sections completed', value: `${sections.filter(s => {
                    const fields = s.blocks.flatMap(b => b.fields).filter(f => !['Section Heading','Instruction','Divider'].includes(f.type));
                    return fields.length > 0 && fields.every(f => answers[f.id]?.value || mediaStore[f.id]?.length);
                  }).length} / ${sections.length}` },
              ].map(row => (
                <View key={row.label} style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>{row.label}</Text>
                  <Text style={[styles.summaryValue, row.color ? { color: row.color } : {}]}>{row.value}</Text>
                </View>
              ))}
            </View>

            {/* Final notes */}
            <View style={{ marginTop: 20 }}>
              <Text style={styles.formLabel}>Final Assessor Notes / Recommendation</Text>
              <TextInput
                style={[styles.textInput, styles.textArea]}
                value={answers['assessor_notes']?.value ?? ''}
                onChangeText={v => updateAnswer('assessor_notes', v)}
                multiline numberOfLines={4}
                placeholder="Provide overall observations and recommendation..."
                placeholderTextColor={Colors.grayLight}
              />
            </View>

            {!gpsData && (
              <View style={[styles.infoBanner, { backgroundColor: Colors.redLight, marginTop: 16 }]}>
                <Ionicons name="warning" size={16} color={Colors.red} />
                <Text style={[styles.infoBannerText, { color: Colors.red }]}>
                  GPS not captured. Go back to Section 1 and capture GPS before submitting.
                </Text>
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 24 }}>
              <Pressable style={[styles.navBtnOutline, { flex: 1, paddingVertical: 14 }]} onPress={() => setActiveTab('assessment')}>
                <Text style={styles.navBtnOutlineText}>← Edit</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 2, paddingVertical: 14 }, (!gpsData || submitting) && { opacity: 0.5 }]}
                onPress={handleSubmit} disabled={!gpsData || submitting}>
                {submitting
                  ? <ActivityIndicator color="#fff" />
                  : <><Ionicons name="cloud-upload-outline" size={16} color={Colors.white} /><Text style={{ fontSize: 14, fontWeight: '700', color: Colors.white, marginLeft: 6 }}>Submit Assessment</Text></>
                }
              </Pressable>
            </View>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ═══════════════════════════════
          SELECT / MULTI-SELECT MODAL
      ═══════════════════════════════ */}
      <Modal
        visible={selectModal.visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>{selectModal.label}</Text>
              <Pressable onPress={() => setSelectModal(s => ({ ...s, visible: false }))} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.dark} />
              </Pressable>
            </View>
            {selectModal.multi && (
              <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
                <Pressable style={styles.applyMultiBtn}
                  onPress={() => setSelectModal(s => ({ ...s, visible: false }))}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.white }}>Done</Text>
                </Pressable>
              </View>
            )}
            <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {selectModal.options.map(opt => {
                const currentVal = answers[selectModal.fieldId]?.value ?? '';
                const isSelected = selectModal.multi
                  ? currentVal.split(',').map(s => s.trim()).includes(opt)
                  : currentVal === opt;
                // Handle inventory condition pattern
                const isInvSelected = (() => {
                  if (!selectModal.fieldId.startsWith('__inv_')) return false;
                  const parts = selectModal.fieldId.replace('__inv_', '').split('_');
                  const parentId = parts[0];
                  const itemName = parts.slice(1).join('_');
                  try {
                    const parsed = answers[parentId]?.value ? JSON.parse(answers[parentId].value) : {};
                    return parsed[itemName]?.condition === opt;
                  } catch { return false; }
                })();
                const sel = isSelected || isInvSelected;
                return (
                  <Pressable key={opt} style={styles.listOption} onPress={() => handleSelectOption(opt)}>
                    <Text style={[styles.listOptionText, sel && { color: Colors.orange, fontWeight: '700' }]}>{opt}</Text>
                    {sel && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                  </Pressable>
                );
              })}
              <View style={{ height: 20 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const styles = StyleSheet.create({
  statusStrip:    { flexDirection: 'row', flexWrap: 'wrap', gap: 8, backgroundColor: Colors.white, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 16 },
  syncPill:       { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  syncDot:        { width: 6, height: 6, borderRadius: 3, marginRight: 5 },
  syncText:       { fontSize: 10, fontWeight: '700' },
  statusChip:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Colors.border },
  statusChipText: { fontSize: 10, fontWeight: '600', color: Colors.gray },

  tabText:       { fontSize: 13, fontWeight: '600', color: Colors.gray },
  tabTextActive: { color: Colors.dark, fontWeight: '700' },

  card:       { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, padding: 16, marginBottom: 16 },
  cardHeader: { marginBottom: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  cardTitle:  { fontSize: 16, fontWeight: '700', color: Colors.dark },

  stepLabel:     { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5 },
  saveDraftBtn:  { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: Colors.blue, backgroundColor: Colors.blueLight },
  saveDraftText: { fontSize: 11, fontWeight: '700', color: Colors.blue },

  sectionPill:          { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border },
  sectionPillActive:    { backgroundColor: Colors.dark, borderColor: Colors.dark },
  sectionPillDone:      { borderColor: Colors.green },
  sectionPillText:      { fontSize: 11, fontWeight: '700', color: Colors.gray },
  sectionPillTextActive:{ color: Colors.white },

  sectionHeader: { marginBottom: 16, backgroundColor: Colors.bg, padding: 14, borderRadius: 10, borderLeftWidth: 4, borderLeftColor: Colors.primary },
  sectionTitle:  { fontSize: 15, fontWeight: '800', color: Colors.dark, marginBottom: 2 },
  sectionDesc:   { fontSize: 12, color: Colors.gray, lineHeight: 18 },

  blockCard:   { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 12, overflow: 'hidden' },
  blockHeader: { padding: 12, paddingHorizontal: 16, backgroundColor: Colors.bg, borderBottomWidth: 1, borderBottomColor: Colors.border },
  blockTitle:  { fontSize: 11, fontWeight: '800', color: Colors.primary, textTransform: 'uppercase', letterSpacing: 0.5 },
  blockBody:   { padding: 16 },

  formField:    { marginBottom: 18 },
  formLabel:    { fontSize: 12, fontWeight: '700', color: Colors.dark },
  textInput:    { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, fontSize: 14, color: Colors.dark, backgroundColor: Colors.bg },
  textArea:     { minHeight: 100, textAlignVertical: 'top' },

  selectBtn:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 14, backgroundColor: Colors.bg },
  selectBtnText: { fontSize: 14, color: Colors.dark, flex: 1 },

  yesNoBtn:   { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg },
  yesNoText:  { fontSize: 14, fontWeight: '700', color: Colors.dark },
  yesActive:  { backgroundColor: Colors.green, borderColor: Colors.green },
  noActive:   { backgroundColor: Colors.red, borderColor: Colors.red },

  checkOption:       { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  checkOptionActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  checkbox:          { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  checkboxActive:    { backgroundColor: Colors.orange, borderColor: Colors.orange },
  checkLabel:        { fontSize: 14, color: Colors.dark, flex: 1 },

  scoreBtn:     { flex: 1, paddingVertical: 12, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg, alignItems: 'center' },
  scoreBtnText: { fontSize: 16, fontWeight: '800', color: Colors.dark },
  scoreHint:    { fontSize: 11, color: Colors.gray, marginTop: 6 },
  scoreBar:     { height: 6, backgroundColor: Colors.border, borderRadius: 3, overflow: 'hidden' },
  scoreBarFill: { height: 6, borderRadius: 3 },

  likertRow:       { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  likertRowActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  likertDot:       { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.white },
  likertDotActive: { borderColor: Colors.orange, backgroundColor: Colors.orange },
  likertLabel:     { flex: 1, fontSize: 14, color: Colors.dark, fontWeight: '500' },

  matrixHeaderRow: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  matrixRow:       { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.bg, alignItems: 'center' },
  matrixCell:      { flex: 1, alignItems: 'center', justifyContent: 'center' },
  matrixRowLabel:  { fontSize: 12, color: Colors.dark, fontWeight: '500' },
  matrixColHeader: { fontSize: 12, fontWeight: '800', color: Colors.gray, textAlign: 'center' },
  matrixDot:       { height: 28, width: 28, borderRadius: 14, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' },
  matrixDotActive: { backgroundColor: Colors.orange, borderColor: Colors.orange },

  inventoryTable:      { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, overflow: 'hidden' },
  inventoryRow:        { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  inventoryHeaderRow:  { backgroundColor: Colors.bg },
  inventoryHeaderCell: { flex: 1, fontSize: 11, fontWeight: '700', color: Colors.gray, padding: 8, textTransform: 'uppercase' },
  inventoryItemName:   { flex: 1.5, fontSize: 12, fontWeight: '600', color: Colors.dark, padding: 8 },
  inventoryInput:      { flex: 1, padding: 8, fontSize: 12, color: Colors.dark, borderLeftWidth: 1, borderLeftColor: Colors.border },
  inventoryConditionBtn: { flex: 1.2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 8, borderLeftWidth: 1, borderLeftColor: Colors.border },

  repeatEntry:   { backgroundColor: Colors.bg, borderRadius: 8, padding: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 10 },
  addRepeatBtn:  { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 12, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.blue, backgroundColor: Colors.blueLight },

  captureBtn:     { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.orange, backgroundColor: Colors.orangeLight },
  captureBtnDone: { borderStyle: 'solid', borderColor: Colors.green, backgroundColor: Colors.greenLight },
  captureBtnText: { fontSize: 14, fontWeight: '600', color: Colors.orange, flex: 1 },

  gpsCaptureBtn:     { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, borderRadius: 12, backgroundColor: Colors.red, justifyContent: 'center' },
  gpsCaptureSuccess: { backgroundColor: Colors.green },
  gpsCaptureText:    { fontSize: 14, fontWeight: '700', color: Colors.white, flex: 1 },

  infoBanner:     { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.blueLight, padding: 12, borderRadius: 8, marginBottom: 14 },
  infoBannerText: { fontSize: 12, color: Colors.blue, flex: 1, lineHeight: 18 },

  kpiRow:    { flexDirection: 'row', gap: 8, marginBottom: 14 },
  kpiCard:   { flex: 1, backgroundColor: Colors.bg, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border },
  kpiLabel:  { fontSize: 10, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginBottom: 4 },
  kpiValue:  { fontSize: 14, fontWeight: '800', color: Colors.dark, marginBottom: 2 },
  kpiSub:    { fontSize: 11, color: Colors.grayLight },

  navRow:          { flexDirection: 'row', gap: 12, marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: Colors.border },
  navBtnOutline:   { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: 'center', justifyContent: 'center' },
  navBtnOutlineText: { fontSize: 13, fontWeight: '600', color: Colors.dark },

  sectionHeadingField: { marginBottom: 6 },
  sectionHeadingText:  { fontSize: 16, fontWeight: '800', color: Colors.dark },
  instructionBox:      { flexDirection: 'row', gap: 10, backgroundColor: Colors.blueLight, padding: 12, borderRadius: 8, alignItems: 'flex-start' },
  instructionText:     { fontSize: 13, color: Colors.blue, flex: 1, lineHeight: 18 },

  summaryRow:   { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  summaryLabel: { fontSize: 13, color: Colors.gray, fontWeight: '500' },
  summaryValue: { fontSize: 13, color: Colors.dark, fontWeight: '700', textAlign: 'right', flex: 1, marginLeft: 20 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet:   { backgroundColor: Colors.white, width: '100%', maxWidth: 600, borderRadius: 16, maxHeight: 560 },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:   { fontSize: 16, fontWeight: '800', color: Colors.dark, flex: 1, marginRight: 12 },
  listOption:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  listOptionText: { fontSize: 15, color: Colors.dark, fontWeight: '500', flex: 1 },
  applyMultiBtn:  { backgroundColor: Colors.orange, paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginBottom: 4 },
});