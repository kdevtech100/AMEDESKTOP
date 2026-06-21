import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import {
  createAssessmentForm,
  createFormBlock,
  createFormField,
  createFormSection,
  deleteFormBlock,
  deleteFormField,
  deleteFormSection,
  fetchAssessmentForm,
  publishAssessmentForm,
  updateAssessmentForm,
  updateFormBlock,
  updateFormField,
  updateFormSection,
} from '../../src/api/services';
import { globalStyles } from '../../styles/globalStyles';

// ── TYPES ──
type ModalType =
  | 'none'
  | 'initial_setup'
  | 'create_section'
  | 'edit_section'
  | 'create_block'
  | 'edit_block'
  | 'add_field'
  | 'edit_field'
  | 'delete_section_confirm'
  | 'delete_block_confirm'
  | 'publish'
  | 'form_settings';

type AddFieldStep = 'select_type' | 'configure';

interface Field   {
  id: string;
  type: string;
  label: string;
  required: boolean;
  options?: string[];
  config?: any;
  scoring_weight?: number;
}
interface Block   { id: string; title: string; fields: Field[]; }
interface Section {
  id: string;
  title: string;
  desc: string;
  blocks: Block[];
  // ── scoring ──
  section_key: string;
  weight: number;
  scoring_enabled: boolean;
  assessor_weight: number;
  ai_weight: number;
  admin_weight: number;
}
interface Form    { id: string; title: string; target: string; status: 'Draft' | 'Published'; version: string; sections: Section[]; }

// ── ALL FIELD TYPE DEFINITIONS ──
const FIELD_CATEGORIES = [
  {
    title: 'Text & Numbers',
    fields: [
      { type: 'Short Text',    icon: 'text-outline',            desc: 'Single line text input' },
      { type: 'Long Text',     icon: 'document-text-outline',   desc: 'Multi-line paragraph' },
      { type: 'Number',        icon: 'calculator-outline',      desc: 'Numeric value only' },
      { type: 'Phone',         icon: 'call-outline',            desc: 'Phone number input' },
      { type: 'Email',         icon: 'mail-outline',            desc: 'Email address' },
    ],
  },
  {
    title: 'Date & Time',
    fields: [
      { type: 'Date',          icon: 'calendar-outline',        desc: 'Date picker' },
      { type: 'Time',          icon: 'time-outline',            desc: 'Time picker' },
      { type: 'Date & Time',   icon: 'calendar-number-outline', desc: 'Combined date and time' },
    ],
  },
  {
    title: 'Selection & Choices',
    fields: [
      { type: 'Dropdown',       icon: 'chevron-down-circle-outline', desc: 'Single choice from list' },
      { type: 'Radio Group',    icon: 'radio-button-on-outline',     desc: 'Single choice, all visible' },
      { type: 'Checkbox Group', icon: 'checkbox-outline',            desc: 'Multiple choices' },
      { type: 'Multi-Select',   icon: 'list-outline',               desc: 'Multiple from dropdown' },
      { type: 'Yes/No',         icon: 'help-circle-outline',         desc: 'Simple yes or no toggle' },
    ],
  },
  {
    title: 'Scale & Rating',
    fields: [
      { type: 'Range Slider',  icon: 'options-outline',          desc: 'Slider scale 1–5 · scored' },
      { type: 'Star Rating',   icon: 'star-outline',             desc: '1–5 star rating' },
      { type: 'Score Input',   icon: 'podium-outline',           desc: 'Manual score entry (0–100)' },
      { type: 'Likert Scale',  icon: 'stats-chart-outline',      desc: 'Strongly agree → disagree' },
    ],
  },
  {
    title: 'Media & Capture',
    fields: [
      { type: 'Live Photo',        icon: 'camera-outline',           desc: 'Opens camera directly' },
      { type: 'Photo Upload',      icon: 'image-outline',            desc: 'Upload from gallery' },
      { type: 'Multi Photo',       icon: 'images-outline',           desc: 'Multiple photo slots' },
      { type: 'Audio Note',        icon: 'mic-outline',              desc: 'Voice recording' },
      { type: 'Video Walkthrough', icon: 'videocam-outline',         desc: 'Short video capture' },
      { type: 'File Upload',       icon: 'document-attach-outline',  desc: 'Upload any file' },
      { type: 'Signature',         icon: 'pencil-outline',           desc: 'Drawn signature' },
    ],
  },
  {
    title: 'Location & Identity',
    fields: [
      { type: 'GPS Capture',  icon: 'location-outline',  desc: 'Records lat/lng coordinates' },
      { type: 'GPS + Photo',  icon: 'map-outline',        desc: 'GPS plus geotagged photo' },
      { type: 'Barcode / QR', icon: 'qr-code-outline',   desc: 'Scan barcode or QR code' },
    ],
  },
  {
    title: 'Structured Data',
    fields: [
      { type: 'Inventory Table', icon: 'grid-outline',    desc: 'Row/column inventory grid' },
      { type: 'Repeating Group', icon: 'refresh-outline', desc: 'Repeat a set of fields' },
      { type: 'Matrix / Grid',   icon: 'apps-outline',    desc: 'Rate multiple items' },
    ],
  },
  {
    title: 'Layout & Display',
    fields: [
      { type: 'Section Heading', icon: 'text-outline',                desc: 'Bold heading divider' },
      { type: 'Instruction',     icon: 'information-circle-outline',  desc: 'Static guidance text' },
      { type: 'Divider',         icon: 'remove-outline',              desc: 'Horizontal separator line' },
    ],
  },
];

const SELECTION_TYPES = ['Dropdown', 'Radio Group', 'Checkbox Group', 'Multi-Select', 'Likert Scale', 'Matrix / Grid'];
const COUNT_TYPES     = ['Multi Photo', 'Repeating Group'];
const LAYOUT_TYPES    = ['Section Heading', 'Instruction', 'Divider', 'GPS Capture', 'GPS + Photo',
                         'Live Photo', 'Signature', 'Audio Note', 'Video Walkthrough', 'Barcode / QR',
                         'Star Rating', 'Range Slider', 'Score Input', 'Yes/No', 'Date', 'Time', 'Date & Time'];

// Suggested section_key presets so admin doesn't need to type them
const SECTION_KEY_PRESETS = [
  { key: 'identity',        label: 'A. Identity & Contact',          weight: 5  },
  { key: 'infrastructure',  label: 'B. Physical Infrastructure',      weight: 8  },
  { key: 'bedding_room',    label: 'C. Bedding, Linen & Room',        weight: 14 },
  { key: 'washroom',        label: 'D. Washroom & Water',             weight: 12 },
  { key: 'kitchen_food',    label: 'E. Kitchen & Food',               weight: 12 },
  { key: 'dept_items',      label: 'F. Non-Fiscal Benefits',          weight: 6  },
  { key: 'cleanliness',     label: 'G. Cleanliness & Hygiene',        weight: 14 },
  { key: 'guest_readiness', label: 'H. Guest Readiness',              weight: 8  },
  { key: 'services',        label: 'I. Services & Experiences',       weight: 6  },
  { key: 'market_digital',  label: 'J. Market & Digital Visibility',  weight: 5  },
  { key: 'training',        label: 'K. Training & Capacity',          weight: 4  },
  { key: 'media_evidence',  label: 'L. Media Evidence & AI',          weight: 4  },
  { key: 'assessor_notes',  label: 'M. Assessor Notes & Submission',  weight: 2  },
];

const DEFAULT_SECTION: Omit<Section, 'id' | 'title' | 'desc' | 'blocks'> = {
  section_key: '',
  weight: 0,
  scoring_enabled: false,
  assessor_weight: 0.30,
  ai_weight: 0.20,
  admin_weight: 0.50,
};

export default function AdminFormBuilder() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();

  const [activeModal, setActiveModal]     = useState<ModalType>('none');
  const [addFieldStep, setAddFieldStep]   = useState<AddFieldStep>('select_type');

  const [form, setForm] = useState<Form>({
    id: `f_${Date.now()}`, title: '', target: '', status: 'Draft', version: 'v1.0', sections: [],
  });

  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [activeBlockId, setActiveBlockId]     = useState<string | null>(null);
  const [activeFieldId, setActiveFieldId]     = useState<string | null>(null);

  // ── Form-level fields ──
  const [newFormTitle,  setNewFormTitle]  = useState('');
  const [newFormTarget, setNewFormTarget] = useState('');

  // ── Section fields ──
  const [sectionTitle,      setSectionTitle]      = useState('');
  const [sectionDesc,       setSectionDesc]        = useState('');
  const [sectionKey,        setSectionKey]         = useState('');
  const [sectionWeight,     setSectionWeight]      = useState('0');
  const [sectionScoring,    setSectionScoring]     = useState(false);
  const [sectionAssessorW,  setSectionAssessorW]   = useState('30');
  const [sectionAiW,        setSectionAiW]         = useState('20');
  const [sectionAdminW,     setSectionAdminW]      = useState('50');
  const [showKeyPresets,    setShowKeyPresets]     = useState(false);

  // ── Block fields ──
  const [blockTitle, setBlockTitle] = useState('');

  // ── Field fields ──
  const [fieldLabel,    setFieldLabel]    = useState('');
  const [fieldType,     setFieldType]     = useState('Short Text');
  const [fieldRequired, setFieldRequired] = useState(true);
  const [fieldOptions,  setFieldOptions]  = useState('');
  const [fieldCount,    setFieldCount]    = useState('3');
  const [fieldScoringWeight, setFieldScoringWeight] = useState('1.0');
  // Field behaviour state
  const [fieldBehaviour,    setFieldBehaviour]    = useState<'normal'|'auto_generate'|'auto_fill'>('normal');
  const [fieldGenFormat,    setFieldGenFormat]    = useState('ASM-{YEAR}-{SEQ:4}');
  const [fieldGenScope,     setFieldGenScope]     = useState<'global'|'per_homestay'|'per_assessor'>('global');
  const [fieldPrefillKey,   setFieldPrefillKey]   = useState('');
  const [fieldPrefillLocked, setFieldPrefillLocked] = useState(false);
  const [showPrefillPicker, setShowPrefillPicker] = useState(false);

  const [saving,  setSaving]  = useState(false);
  const [loading, setLoading] = useState(false);
  const [formId,  setFormId]  = useState<number | null>(null);

  // ── Load form if editing ──
  useEffect(() => {
    if (id) {
      setLoading(true);
      fetchAssessmentForm(Number(id))
        .then(res => {
          const f = res.data;
          setFormId(f.id);
          setNewFormTitle(f.title);
          setNewFormTarget(f.target ?? '');
          setForm({
            id: String(f.id), title: f.title, target: f.target ?? '',
            status: f.status, version: f.version,
            sections: f.sections.map((s: any) => ({
              id: String(s.id), title: s.title, desc: s.description ?? '',
              section_key:      s.section_key     ?? '',
              weight:           Number(s.weight)  ?? 0,
              scoring_enabled:  Boolean(s.scoring_enabled),
              assessor_weight:  Number(s.assessor_weight ?? 0.30),
              ai_weight:        Number(s.ai_weight       ?? 0.20),
              admin_weight:     Number(s.admin_weight    ?? 0.50),
              blocks: s.blocks.map((b: any) => ({
                id: String(b.id), title: b.title,
                fields: b.fields.map((fi: any) => ({
                  id: String(fi.id), type: fi.type, label: fi.label,
                  required: fi.is_required, options: fi.options ?? [],
                  config: fi.config ?? {},
                  scoring_weight: Number(fi.scoring_weight ?? 1.0),
                })),
              })),
            })),
          });
          if (f.sections.length > 0) setActiveSectionId(String(f.sections[0].id));
        })
        .catch(() => Alert.alert('Error', 'Failed to load form.'))
        .finally(() => setLoading(false));
    } else {
      setActiveModal('initial_setup');
    }
  }, [id]);

  const activeSection = form.sections.find(s => s.id === activeSectionId);
  const activeBlock   = activeSection?.blocks.find(b => b.id === activeBlockId);
  const activeField   = activeBlock?.fields.find(f => f.id === activeFieldId)
    ?? activeSection?.blocks.flatMap(b => b.fields).find(f => f.id === activeFieldId);

  // ── Weight totals for the weight indicator ──
  const totalScoringWeight = form.sections
    .filter(s => s.scoring_enabled)
    .reduce((sum, s) => sum + s.weight, 0);

  // ─────────────────────────────────────────
  // HELPERS
  // ─────────────────────────────────────────

  const openEditSection = (section: Section) => {
    setActiveSectionId(section.id);
    setSectionTitle(section.title);
    setSectionDesc(section.desc);
    setSectionKey(section.section_key ?? '');
    setSectionWeight(String(section.weight ?? 0));
    setSectionScoring(section.scoring_enabled ?? false);
    setSectionAssessorW(String(Math.round((section.assessor_weight ?? 0.30) * 100)));
    setSectionAiW(String(Math.round((section.ai_weight ?? 0.20) * 100)));
    setSectionAdminW(String(Math.round((section.admin_weight ?? 0.50) * 100)));
    setShowKeyPresets(false);
    setActiveModal('edit_section');
  };

  const openDeleteSection = (section: Section) => {
    setActiveSectionId(section.id);
    setActiveModal('delete_section_confirm');
  };

  const openEditBlock = (block: Block) => {
    setActiveBlockId(block.id);
    setBlockTitle(block.title);
    setActiveModal('edit_block');
  };

  const openDeleteBlock = (block: Block) => {
    setActiveBlockId(block.id);
    setActiveModal('delete_block_confirm');
  };

  const openAddField = (blockId: string) => {
    setActiveBlockId(blockId);
    setAddFieldStep('select_type');
    setFieldLabel('');
    setFieldOptions('');
    setFieldRequired(true);
    setFieldCount('3');
    setFieldType('Short Text');
    setFieldScoringWeight('1.0');
    setActiveModal('add_field');
  };

  const openEditField = (field: Field, blockId: string) => {
    setActiveBlockId(blockId);
    setActiveFieldId(field.id);
    setFieldType(field.type);
    setFieldLabel(field.label);
    setFieldRequired(field.required);
    setFieldOptions(field.options?.join(', ') ?? '');
    setFieldBehaviour((field as any).field_behaviour ?? 'normal');
    setFieldGenFormat((field as any).config?.generate_format ?? 'ASM-{YEAR}-{SEQ:4}');
    setFieldGenScope((field as any).config?.generate_scope   ?? 'global');
    setFieldPrefillKey((field as any).prefill_key            ?? '');
    setFieldPrefillLocked(Boolean((field as any).prefill_locked));
    setFieldScoringWeight(String(field.scoring_weight ?? 1.0));
    setShowPrefillPicker(false);
    setFieldCount(field.config?.count ? String(field.config.count) : '3');
    setAddFieldStep('configure');
    setActiveModal('edit_field');
  };

  const closeModal = () => {
    setActiveModal('none');
    setActiveBlockId(null);
    setActiveFieldId(null);
    setShowKeyPresets(false);
  };

  // Helper: build section payload
  const buildSectionPayload = () => {
    const aW = parseFloat(sectionAssessorW) / 100;
    const iW = parseFloat(sectionAiW) / 100;
    const dW = parseFloat(sectionAdminW) / 100;
    return {
      title:           sectionTitle.trim(),
      desc:            sectionDesc.trim() || undefined,
      section_key:     sectionKey.trim() || undefined,
      weight:          parseFloat(sectionWeight) || 0,
      scoring_enabled: sectionScoring,
      assessor_weight: aW,
      ai_weight:       iW,
      admin_weight:    dW,
    };
  };

  const validateLayerWeights = () => {
    const sum = (parseFloat(sectionAssessorW) || 0)
              + (parseFloat(sectionAiW) || 0)
              + (parseFloat(sectionAdminW) || 0);
    if (Math.abs(sum - 100) > 1) {
      Alert.alert('Layer Weights', `Assessor + AI + Admin must total 100%. Currently: ${sum}%.`);
      return false;
    }
    return true;
  };

  // ─────────────────────────────────────────
  // SAVE HANDLERS
  // ─────────────────────────────────────────

  const handleInitialSetup = async () => {
    if (!newFormTitle.trim()) { Alert.alert('Required', 'Form title is required.'); return; }
    setSaving(true);
    try {
      const res = await createAssessmentForm({ title: newFormTitle.trim(), target: newFormTarget.trim() || undefined });
      setFormId(res.data.id);
      setForm(f => ({ ...f, title: newFormTitle, target: newFormTarget }));
      setActiveModal('none');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleUpdateFormSettings = async () => {
    if (!formId) return;
    setSaving(true);
    try {
      await updateAssessmentForm(formId, { title: newFormTitle.trim(), target: newFormTarget.trim() });
      setForm(f => ({ ...f, title: newFormTitle, target: newFormTarget }));
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  // ── SECTION ──

  const handleCreateSection = async () => {
    if (!formId || !sectionTitle.trim()) { Alert.alert('Required', 'Section title is required.'); return; }
    if (sectionScoring && !validateLayerWeights()) return;
    setSaving(true);
    try {
      const payload = buildSectionPayload();
      const res = await createFormSection(formId, payload);
      const newSection: Section = {
        id: String(res.data.id),
        title: sectionTitle.trim(),
        desc: sectionDesc.trim(),
        section_key: sectionKey.trim(),
        weight: parseFloat(sectionWeight) || 0,
        scoring_enabled: sectionScoring,
        assessor_weight: parseFloat(sectionAssessorW) / 100,
        ai_weight:       parseFloat(sectionAiW)       / 100,
        admin_weight:    parseFloat(sectionAdminW)    / 100,
        blocks: [],
      };
      setForm(f => ({ ...f, sections: [...f.sections, newSection] }));
      setActiveSectionId(newSection.id);
      setSectionTitle(''); setSectionDesc('');
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleUpdateSection = async () => {
    if (!activeSectionId || !sectionTitle.trim()) { Alert.alert('Required', 'Section title is required.'); return; }
    if (sectionScoring && !validateLayerWeights()) return;
    setSaving(true);
    try {
      const payload = buildSectionPayload();
      await updateFormSection(Number(activeSectionId), payload);
      setForm(f => ({
        ...f,
        sections: f.sections.map(s =>
          s.id === activeSectionId ? {
            ...s,
            title:           sectionTitle.trim(),
            desc:            sectionDesc.trim(),
            section_key:     sectionKey.trim(),
            weight:          parseFloat(sectionWeight) || 0,
            scoring_enabled: sectionScoring,
            assessor_weight: parseFloat(sectionAssessorW) / 100,
            ai_weight:       parseFloat(sectionAiW)       / 100,
            admin_weight:    parseFloat(sectionAdminW)    / 100,
          } : s
        ),
      }));
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleDeleteSection = async () => {
    if (!activeSectionId) return;
    setSaving(true);
    try {
      await deleteFormSection(Number(activeSectionId));
      const remaining = form.sections.filter(s => s.id !== activeSectionId);
      setForm(f => ({ ...f, sections: remaining }));
      setActiveSectionId(remaining.length > 0 ? remaining[0].id : null);
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  // ── BLOCK ──

  const handleCreateBlock = async () => {
    if (!activeSectionId || !blockTitle.trim()) { Alert.alert('Required', 'Block title is required.'); return; }
    setSaving(true);
    try {
      const res = await createFormBlock(Number(activeSectionId), { title: blockTitle.trim() });
      const newBlock: Block = { id: String(res.data.id), title: blockTitle.trim(), fields: [] };
      setForm(f => ({
        ...f,
        sections: f.sections.map(s =>
          s.id === activeSectionId ? { ...s, blocks: [...s.blocks, newBlock] } : s
        ),
      }));
      setBlockTitle('');
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleUpdateBlock = async () => {
    if (!activeBlockId || !blockTitle.trim()) { Alert.alert('Required', 'Block title is required.'); return; }
    setSaving(true);
    try {
      await updateFormBlock(Number(activeBlockId), { title: blockTitle.trim() });
      setForm(f => ({
        ...f,
        sections: f.sections.map(s => ({
          ...s,
          blocks: s.blocks.map(b =>
            b.id === activeBlockId ? { ...b, title: blockTitle.trim() } : b
          ),
        })),
      }));
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleDeleteBlock = async () => {
    if (!activeBlockId) return;
    setSaving(true);
    try {
      await deleteFormBlock(Number(activeBlockId));
      setForm(f => ({
        ...f,
        sections: f.sections.map(s => ({
          ...s,
          blocks: s.blocks.filter(b => b.id !== activeBlockId),
        })),
      }));
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  // ── FIELD ──

  const buildFieldPayload = () => {
    const isSelection = SELECTION_TYPES.includes(fieldType);
    const parsedOptions = isSelection
      ? fieldOptions.split(',').map(o => o.trim()).filter(Boolean)
      : [];
    const config: any = {};
    if (COUNT_TYPES.includes(fieldType)) config.count = parseInt(fieldCount) || 3;
    return { parsedOptions, config };
  };

  const handleAddField = async () => {
    if (!activeSectionId || !activeBlockId) return;
    const isLayout = ['Section Heading', 'Instruction', 'Divider'].includes(fieldType);
    if (!isLayout && !fieldLabel.trim()) { Alert.alert('Required', 'Field label is required.'); return; }

    const { parsedOptions, config } = buildFieldPayload();
    const swVal = parseFloat(fieldScoringWeight) || 1.0;

    setSaving(true);
    try {
      const res = await createFormField(Number(activeBlockId), {
        type:            fieldType,
        label:           fieldLabel.trim() || fieldType,
        required:        fieldRequired,
        options:         parsedOptions.length > 0 ? parsedOptions : undefined,
        field_behaviour: fieldBehaviour,
        generate_format: fieldBehaviour === 'auto_generate' ? fieldGenFormat : undefined,
        generate_scope:  fieldBehaviour === 'auto_generate' ? fieldGenScope  : undefined,
        prefill_key:     fieldBehaviour === 'auto_fill'     ? fieldPrefillKey || undefined : undefined,
        prefill_locked:  fieldPrefillLocked ? 1 : 0,
        scoring_weight:  fieldType === 'Range Slider' ? swVal : 1.0,
      });

      const newField: Field = {
        id: String(res.data.id), type: fieldType,
        label: fieldLabel.trim() || fieldType,
        required: fieldRequired,
        options: parsedOptions.length > 0 ? parsedOptions : undefined,
        config,
        scoring_weight: fieldType === 'Range Slider' ? swVal : 1.0,
      };

      setForm(f => ({
        ...f,
        sections: f.sections.map(s => {
          if (s.id !== activeSectionId) return s;
          return {
            ...s,
            blocks: s.blocks.map(b =>
              b.id === activeBlockId ? { ...b, fields: [...b.fields, newField] } : b
            ),
          };
        }),
      }));
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleUpdateField = async () => {
    if (!activeFieldId) return;
    const isLayout = ['Section Heading', 'Instruction', 'Divider'].includes(fieldType);
    if (!isLayout && !fieldLabel.trim()) { Alert.alert('Required', 'Field label is required.'); return; }

    const { parsedOptions, config } = buildFieldPayload();
    const swVal = parseFloat(fieldScoringWeight) || 1.0;

    setSaving(true);
    try {
      await updateFormField(Number(activeFieldId), {
        label:           fieldLabel.trim() || fieldType,
        required:        fieldRequired,
        options:         parsedOptions.length > 0 ? parsedOptions : undefined,
        field_behaviour: fieldBehaviour,
        generate_format: fieldBehaviour === 'auto_generate' ? fieldGenFormat : undefined,
        generate_scope:  fieldBehaviour === 'auto_generate' ? fieldGenScope  : undefined,
        prefill_key:     fieldBehaviour === 'auto_fill'     ? fieldPrefillKey || undefined : undefined,
        prefill_locked:  fieldPrefillLocked ? 1 : 0,
        scoring_weight:  fieldType === 'Range Slider' ? swVal : 1.0,
      });

      setForm(f => ({
        ...f,
        sections: f.sections.map(s => ({
          ...s,
          blocks: s.blocks.map(b => ({
            ...b,
            fields: b.fields.map(fi =>
              fi.id === activeFieldId
                ? { ...fi, label: fieldLabel.trim() || fieldType, required: fieldRequired,
                    options: parsedOptions.length > 0 ? parsedOptions : fi.options,
                    config, scoring_weight: fieldType === 'Range Slider' ? swVal : fi.scoring_weight }
                : fi
            ),
          })),
        })),
      }));
      closeModal();
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  const handleDeleteField = (fieldId: string) => {
    Alert.alert('Delete Field', 'Remove this field? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await deleteFormField(Number(fieldId));
            setForm(f => ({
              ...f,
              sections: f.sections.map(s => ({
                ...s,
                blocks: s.blocks.map(b => ({ ...b, fields: b.fields.filter(fi => fi.id !== fieldId) })),
              })),
            }));
          } catch (e: any) { Alert.alert('Error', e.message); }
        },
      },
    ]);
  };

  const handlePublish = async () => {
    if (!formId) return;
    setSaving(true);
    try {
      const res = await publishAssessmentForm(formId);
      if (res.warning) Alert.alert('Published with Warning', res.warning);
      setForm(f => ({ ...f, status: 'Published' }));
      closeModal();
      router.push('/admin/assessments');
    } catch (e: any) { Alert.alert('Error', e.message); }
    finally { setSaving(false); }
  };

  // ─────────────────────────────────────────
  // SECTION SCORING CONFIGURE BODY
  // ─────────────────────────────────────────

  const renderSectionScoringBody = () => (
    <View style={{ gap: 0 }}>
      {/* Scoring Toggle */}
      <View style={styles.scoringToggleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.scoringToggleLabel}>⚖️  This section contributes to score</Text>
          <Text style={styles.scoringToggleDesc}>
            Enable if this section has Range Slider fields that are assessed on 1–5 and count toward the overall homestay score.
          </Text>
        </View>
        <Switch
          value={sectionScoring}
          onValueChange={setSectionScoring}
          trackColor={{ true: Colors.green, false: Colors.border }}
          thumbColor={Colors.white}
        />
      </View>

      {sectionScoring && (
        <View style={{ gap: 14, paddingTop: 14 }}>

          {/* Section Key */}
          <View style={globalStyles.formGroup}>
            <Text style={globalStyles.label}>Section Key  <Text style={{ color: Colors.red }}>*</Text></Text>
            <Text style={[globalStyles.label, { fontWeight: '400', fontSize: 11, color: Colors.gray, marginBottom: 6 }]}>
              Machine identifier used by the scoring engine. Pick a preset or type a custom key.
            </Text>
            <Pressable
              style={[globalStyles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
              onPress={() => setShowKeyPresets(v => !v)}
            >
              <Text style={{ fontSize: 13, color: sectionKey ? Colors.dark : Colors.gray }}>
                {sectionKey || 'Select or type section key…'}
              </Text>
              <Ionicons name={showKeyPresets ? 'chevron-up' : 'chevron-down'} size={14} color={Colors.gray} />
            </Pressable>
            {showKeyPresets && (
              <View style={{ borderWidth: 1, borderColor: Colors.border, borderRadius: 8, marginTop: 4, overflow: 'hidden' }}>
                <ScrollView nestedScrollEnabled style={{ maxHeight: 200 }}>
                  {SECTION_KEY_PRESETS.map(p => (
                    <Pressable key={p.key}
                      style={{ paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.bg,
                        backgroundColor: sectionKey === p.key ? Colors.greenLight : 'transparent' }}
                      onPress={() => {
                        setSectionKey(p.key);
                        if (!sectionWeight || sectionWeight === '0') setSectionWeight(String(p.weight));
                        setShowKeyPresets(false);
                      }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: sectionKey === p.key ? Colors.green : Colors.dark }}>
                        {p.label}
                      </Text>
                      <Text style={{ fontSize: 10, color: Colors.gray, marginTop: 1 }}>
                        {p.key} · suggested weight: {p.weight}%
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}
            <TextInput
              style={[globalStyles.input, { marginTop: 8 }]}
              placeholder="e.g. washroom or kitchen_food"
              value={sectionKey}
              onChangeText={setSectionKey}
              autoCapitalize="none"
            />
          </View>

          {/* Section Weight */}
          <View style={globalStyles.formGroup}>
            <Text style={globalStyles.label}>Section Weight (out of 100)</Text>
            <Text style={[globalStyles.label, { fontWeight: '400', fontSize: 11, color: Colors.gray, marginBottom: 6 }]}>
              All scoring sections in the form should sum to 100.
              {totalScoringWeight > 0 && ` Current total: ${totalScoringWeight + (activeModal === 'create_section' ? parseFloat(sectionWeight) || 0 : 0)}%`}
            </Text>
            <TextInput
              style={globalStyles.input}
              placeholder="e.g. 12"
              keyboardType="numeric"
              value={sectionWeight}
              onChangeText={setSectionWeight}
            />
          </View>

          {/* Layer Weights */}
          <View style={styles.configCard}>
            <Text style={styles.configCardTitle}>Layer Weights (must total 100%)</Text>
            <Text style={styles.configCardDesc}>
              How much each reviewer layer contributes to the final section score.
              Default: Assessor 30% · AI 20% · Admin 50%.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.layerLabel}>Assessor %</Text>
                <TextInput style={styles.layerInput} keyboardType="numeric"
                  value={sectionAssessorW} onChangeText={setSectionAssessorW} placeholder="30" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.layerLabel}>AI %</Text>
                <TextInput style={styles.layerInput} keyboardType="numeric"
                  value={sectionAiW} onChangeText={setSectionAiW} placeholder="20" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.layerLabel}>Admin %</Text>
                <TextInput style={styles.layerInput} keyboardType="numeric"
                  value={sectionAdminW} onChangeText={setSectionAdminW} placeholder="50" />
              </View>
            </View>
            {/* Live sum indicator */}
            {(() => {
              const s = (parseFloat(sectionAssessorW)||0) + (parseFloat(sectionAiW)||0) + (parseFloat(sectionAdminW)||0);
              const ok = Math.abs(s - 100) <= 1;
              return (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  <Ionicons name={ok ? 'checkmark-circle' : 'alert-circle'} size={14}
                    color={ok ? Colors.green : Colors.red} />
                  <Text style={{ fontSize: 12, color: ok ? Colors.green : Colors.red, fontWeight: '600' }}>
                    Total: {s}%{ok ? ' ✓' : ' — must be 100%'}
                  </Text>
                </View>
              );
            })()}
          </View>
        </View>
      )}
    </View>
  );

  // ─────────────────────────────────────────
  // FIELD CONFIGURE STEP SHARED BODY
  // ─────────────────────────────────────────

  const renderFieldConfigureBody = () => (
    <ScrollView style={{ flex: 1, padding: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {/* Type badge */}
      <View style={styles.typeBadge}>
        <Ionicons name="construct-outline" size={14} color={Colors.blue} />
        <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.blue }}>{fieldType}</Text>
      </View>

      {/* Label */}
      {!['Divider'].includes(fieldType) && (
        <View style={globalStyles.formGroup}>
          <Text style={globalStyles.label}>
            {['Section Heading', 'Instruction'].includes(fieldType) ? 'Text Content' : 'Question / Label'}
          </Text>
          <TextInput
            style={[globalStyles.input, ['Section Heading', 'Instruction'].includes(fieldType) && { height: 80, textAlignVertical: 'top' }]}
            placeholder={
              fieldType === 'Section Heading' ? 'e.g. Room Readiness Check'
              : fieldType === 'Instruction'   ? 'e.g. Photograph all rooms before scoring'
              : 'e.g. How many guest rooms?'
            }
            value={fieldLabel}
            onChangeText={setFieldLabel}
            multiline={['Section Heading', 'Instruction'].includes(fieldType)}
            autoFocus
          />
        </View>
      )}

      {/* Required toggle */}
      {!['Section Heading', 'Instruction', 'Divider'].includes(fieldType) && (
        <View style={styles.toggleRow}>
          <View>
            <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.dark }}>Required Field</Text>
            <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>Assessor cannot skip this.</Text>
          </View>
          <Switch
            value={fieldRequired}
            onValueChange={setFieldRequired}
            trackColor={{ true: Colors.green, false: Colors.border }}
            thumbColor={Colors.white}
          />
        </View>
      )}

      {/* Options */}
      {SELECTION_TYPES.includes(fieldType) && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>Options / Choices</Text>
          <Text style={styles.configCardDesc}>
            {fieldType === 'Likert Scale'
              ? 'Default: Strongly Agree, Agree, Neutral, Disagree, Strongly Disagree'
              : fieldType === 'Matrix / Grid'
              ? 'Row items to evaluate (comma-separated)'
              : 'Separate each option with a comma'}
          </Text>
          <TextInput
            style={[globalStyles.input, { height: 90, textAlignVertical: 'top', marginTop: 8 }]}
            placeholder={
              fieldType === 'Likert Scale'    ? 'Strongly Agree, Agree, Neutral, Disagree, Strongly Disagree'
              : fieldType === 'Matrix / Grid' ? 'Cleanliness, Hospitality, Room Quality, Food'
              : 'Option 1, Option 2, Option 3'
            }
            multiline
            value={fieldOptions}
            onChangeText={setFieldOptions}
          />
        </View>
      )}

      {/* Count */}
      {COUNT_TYPES.includes(fieldType) && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>
            {fieldType === 'Multi Photo' ? 'Number of Photo Slots' : 'Minimum Repetitions'}
          </Text>
          <TextInput
            style={[globalStyles.input, { marginTop: 8 }]}
            placeholder="e.g. 3"
            keyboardType="numeric"
            value={fieldCount}
            onChangeText={setFieldCount}
          />
        </View>
      )}

      {/* Range Slider — scoring weight */}
      {fieldType === 'Range Slider' && (
        <View style={styles.configCard}>
          <View style={styles.scoringBadge}>
            <Ionicons name="analytics-outline" size={13} color={Colors.green} />
            <Text style={{ fontSize: 11, fontWeight: '700', color: Colors.green }}>SCORED PARAMETER</Text>
          </View>
          <Text style={[styles.configCardTitle, { marginTop: 8 }]}>Scale: 1 – 5</Text>
          <Text style={styles.configCardDesc}>
            1 = Very Poor · 2 = Poor · 3 = Average · 4 = Good · 5 = Excellent{'\n'}
            The assessor's 1–5 input is converted to a 0–100 section score using the parameter weight below.
          </Text>
          <Text style={[globalStyles.label, { marginTop: 14, marginBottom: 6 }]}>Parameter Weight</Text>
          <Text style={styles.configCardDesc}>
            Relative importance within the section. Default = 1.0. Use 1.5 or 2.0 for hygiene/safety critical fields.
            All weights are normalised so total doesn't need to equal any fixed number.
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
            <TextInput
              style={[globalStyles.input, { flex: 1 }]}
              placeholder="1.0"
              keyboardType="numeric"
              value={fieldScoringWeight}
              onChangeText={setFieldScoringWeight}
            />
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {['1.0', '1.5', '2.0'].map(w => (
                <Pressable key={w}
                  style={[styles.weightPreset, fieldScoringWeight === w && styles.weightPresetActive]}
                  onPress={() => setFieldScoringWeight(w)}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: fieldScoringWeight === w ? Colors.green : Colors.gray }}>
                    ×{w}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      )}

      {fieldType === 'Score Input' && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>Score Range: 0 – 100</Text>
          <Text style={styles.configCardDesc}>Assessor enters a numeric score between 0 and 100.</Text>
        </View>
      )}
      {['GPS Capture', 'GPS + Photo'].includes(fieldType) && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>📍 GPS Auto-Capture</Text>
          <Text style={styles.configCardDesc}>
            Latitude and longitude captured automatically from the device.
            {fieldType === 'GPS + Photo' ? ' A geotagged photo will also be taken.' : ''}
          </Text>
        </View>
      )}
      {fieldType === 'Signature' && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>✍️ Drawn Signature</Text>
          <Text style={styles.configCardDesc}>A drawing canvas opens for the assessor or owner to sign with their finger.</Text>
        </View>
      )}
      {['Audio Note', 'Video Walkthrough'].includes(fieldType) && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>{fieldType === 'Audio Note' ? '🎙️ Voice Recording' : '🎬 Video Walkthrough'}</Text>
          <Text style={styles.configCardDesc}>
            {fieldType === 'Audio Note'
              ? 'Assessor records an audio observation note directly.'
              : 'Assessor records a short video walkthrough of the property.'}
          </Text>
        </View>
      )}
      {fieldType === 'Inventory Table' && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>📋 Inventory Table</Text>
          <Text style={styles.configCardDesc}>Columns: Item, Received, In Use, Condition, Photo.</Text>
        </View>
      )}
      {fieldType === 'Barcode / QR' && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>📷 Barcode / QR Scanner</Text>
          <Text style={styles.configCardDesc}>Opens the camera in scan mode to read barcodes or QR codes.</Text>
        </View>
      )}
      {/* ── FIELD BEHAVIOUR ── */}
      {!['Section Heading', 'Instruction', 'Divider'].includes(fieldType) && (
        <View style={styles.configCard}>
          <Text style={styles.configCardTitle}>⚡ Field Behaviour</Text>
          <Text style={styles.configCardDesc}>
            Control whether this field is filled by the assessor manually, auto-generated by the system, or pre-filled from homestay data.
          </Text>

          <View style={{ gap: 8, marginTop: 12 }}>
            {([
              ['normal',        '✏️  Manual',        'Assessor fills this field themselves'],
              ['auto_fill',     '🔗  Auto-Fill',      'Pre-filled from homestay / assessor data'],
              ['auto_generate', '🔢  Auto-Generate',  'System generates a unique reference'],
            ] as const).map(([val, label, desc]) => (
              <Pressable key={val}
                style={[styles.behaviourOption, fieldBehaviour === val && styles.behaviourOptionActive]}
                onPress={() => { setFieldBehaviour(val); }}>
                <View style={[styles.behaviourRadio, fieldBehaviour === val && styles.behaviourRadioActive]}>
                  {fieldBehaviour === val && <View style={styles.behaviourRadioDot} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.behaviourLabel, fieldBehaviour === val && { color: Colors.orange }]}>{label}</Text>
                  <Text style={styles.behaviourDesc}>{desc}</Text>
                </View>
              </Pressable>
            ))}
          </View>

          {/* Auto-Fill: prefill key picker */}
          {fieldBehaviour === 'auto_fill' && (
            <View style={{ marginTop: 14 }}>
              <Text style={[globalStyles.label, { marginBottom: 6 }]}>Data Source</Text>
              <Pressable style={[globalStyles.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}
                onPress={() => setShowPrefillPicker(v => !v)}>
                <Text style={{ fontSize: 13, color: fieldPrefillKey ? Colors.dark : Colors.gray }}>
                  {fieldPrefillKey
                    ? ({'owner_name': 'Owner Name', 'owner_mobile': 'Owner Mobile', 'registration_number': 'Registration / Homestay ID', 'homestay_name': 'Homestay Name', 'cluster_name': 'Programme Cluster', 'district': 'District', 'village_name': 'Village / Ward', 'road_access': 'Road Access Type', 'altitude': 'Altitude', 'google_maps_url': 'Google Maps URL', 'nearest_landmark': 'Nearest Landmark', 'room_count': 'Total Guest Rooms', 'assessor_name': 'Assessor Name', 'assessor_mobile': 'Assessor Mobile', 'assessment_type': 'Assessment Type', 'visit_mode': 'Visit Mode', 'assessment_date': 'Assessment Date'} as Record<string,string>)[fieldPrefillKey] ?? fieldPrefillKey
                    : 'Select data source…'}
                </Text>
                <Ionicons name={showPrefillPicker ? 'chevron-up' : 'chevron-down'} size={14} color={Colors.gray} />
              </Pressable>
              {showPrefillPicker && (
                <View style={{ borderWidth: 1, borderColor: Colors.border, borderRadius: 8, marginTop: 4, maxHeight: 220, overflow: 'hidden' }}>
                  <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 200 }}>
                    {[
                      ['owner_name', 'Owner Name'], ['owner_mobile', 'Owner Mobile'],
                      ['registration_number', 'Registration / Homestay ID'], ['homestay_name', 'Homestay Name'],
                      ['cluster_name', 'Programme Cluster'], ['district', 'District'],
                      ['village_name', 'Village / Ward'], ['road_access', 'Road Access Type'],
                      ['altitude', 'Altitude'], ['google_maps_url', 'Google Maps URL'],
                      ['nearest_landmark', 'Nearest Landmark'], ['room_count', 'Total Guest Rooms'],
                      ['assessor_name', 'Assessor Name'], ['assessor_mobile', 'Assessor Mobile'],
                      ['assessment_type', 'Assessment Type'], ['visit_mode', 'Visit Mode'],
                      ['assessment_date', 'Assessment Date'],
                    ].map(([key, label]) => (
                      <Pressable key={key}
                        style={{ paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.bg,
                          backgroundColor: fieldPrefillKey === key ? Colors.orangeLight : 'transparent' }}
                        onPress={() => { setFieldPrefillKey(key); setShowPrefillPicker(false); }}>
                        <Text style={{ fontSize: 13, color: fieldPrefillKey === key ? Colors.orange : Colors.dark, fontWeight: fieldPrefillKey === key ? '700' : '500' }}>{label}</Text>
                        <Text style={{ fontSize: 10, color: Colors.gray, marginTop: 1 }}>{key}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}
            </View>
          )}

          {/* Auto-Generate: format + scope */}
          {fieldBehaviour === 'auto_generate' && (
            <View style={{ marginTop: 14, gap: 12 }}>
              <View>
                <Text style={[globalStyles.label, { marginBottom: 6 }]}>Format Template</Text>
                <TextInput style={globalStyles.input} value={fieldGenFormat} onChangeText={setFieldGenFormat}
                  placeholder="ASM-{YEAR}-{SEQ:4}" placeholderTextColor={Colors.gray} />
                <Text style={styles.configCardDesc}>
                  Tokens: {'{YEAR}'} = current year, {'{SEQ:4}'} = 4-digit padded sequence
                </Text>
              </View>
              <View>
                <Text style={[globalStyles.label, { marginBottom: 6 }]}>Uniqueness Scope</Text>
                {([
                  ['global',       'Global — unique across all assessments'],
                  ['per_homestay', 'Per Homestay — resets per property'],
                  ['per_assessor', 'Per Assessor — resets per assessor'],
                ] as const).map(([v, desc]) => (
                  <Pressable key={v} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}
                    onPress={() => setFieldGenScope(v)}>
                    <View style={[styles.behaviourRadio, fieldGenScope === v && styles.behaviourRadioActive]}>
                      {fieldGenScope === v && <View style={styles.behaviourRadioDot} />}
                    </View>
                    <Text style={{ fontSize: 13, color: Colors.dark }}>{desc}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* Editable toggle */}
          {fieldBehaviour !== 'normal' && (
            <View style={[styles.toggleRow, { marginTop: 14 }]}>
              <View>
                <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>Lock field after fill</Text>
                <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 2 }}>Assessor cannot edit the pre-filled value.</Text>
              </View>
              <Switch value={fieldPrefillLocked} onValueChange={setFieldPrefillLocked}
                trackColor={{ true: Colors.orange, false: Colors.border }}
                thumbColor={Colors.white} />
            </View>
          )}
        </View>
      )}

      <View style={{ height: 20 }} />
    </ScrollView>
  );

  if (loading) {
    return (
      <AppShell currentRole="admin">
        <ActivityIndicator color={Colors.orange} style={{ marginTop: 100 }} />
      </AppShell>
    );
  }

  return (
<AppShell currentRole="admin">

      {/* BUILDER HEADER */}
      <View style={styles.builderHeader}>
        <Pressable onPress={() => router.push('/admin/assessments')} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color={Colors.dark} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>{form.title || 'Untitled Form'}</Text>
            <Pressable onPress={() => {
              setNewFormTitle(form.title);
              setNewFormTarget(form.target);
              setActiveModal('form_settings');
            }}>
              <Ionicons name="pencil" size={14} color={Colors.gray} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <StatusBadge status={form.status} />
            <Text style={{ fontSize: 11, color: Colors.gray }}>Target: {form.target || 'N/A'}</Text>
            {totalScoringWeight > 0 && (
              <View style={[styles.weightPill, { backgroundColor: Math.abs(totalScoringWeight - 100) <= 1 ? Colors.greenLight : Colors.yellowLight }]}>
                <Ionicons name="scale-outline" size={10} color={Math.abs(totalScoringWeight - 100) <= 1 ? Colors.green : Colors.yellowDark} />
                <Text style={{ fontSize: 10, fontWeight: '700', color: Math.abs(totalScoringWeight - 100) <= 1 ? Colors.green : Colors.yellowDark }}>
                  {totalScoringWeight}% scored
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>

      <View style={styles.builderLayout}>

        {/* SECTION NAV */}
        <View style={styles.sectionNav}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 12, gap: 8 }}>
            {form.sections.map((sec, idx) => (
              <Pressable
                key={sec.id}
                style={[styles.sectionTab, activeSectionId === sec.id && styles.sectionTabActive]}
                onPress={() => setActiveSectionId(sec.id)}
                onLongPress={() => openEditSection(sec)}
              >
                <Text style={[styles.sectionTabNum, activeSectionId === sec.id && { color: Colors.white }]}>{idx + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sectionTabTitle, activeSectionId === sec.id && { color: Colors.white }]} numberOfLines={1}>
                    {sec.title}
                  </Text>
                  {sec.scoring_enabled && (
                    <Text style={{ fontSize: 9, color: activeSectionId === sec.id ? 'rgba(255,255,255,0.7)' : Colors.green, fontWeight: '600' }}>
                      {sec.weight}% · scored
                    </Text>
                  )}
                </View>
                {activeSectionId === sec.id && (
                  <Pressable onPress={() => openEditSection(sec)} hitSlop={8} style={{ marginLeft: 4 }}>
                    <Ionicons name="ellipsis-horizontal" size={14} color={Colors.white} />
                  </Pressable>
                )}
              </Pressable>
            ))}
            <Pressable style={styles.addSectionBtn} onPress={() => {
              setSectionTitle(''); setSectionDesc('');
              setSectionKey(''); setSectionWeight('0');
              setSectionScoring(false);
              setSectionAssessorW('30'); setSectionAiW('20'); setSectionAdminW('50');
              setShowKeyPresets(false);
              setActiveModal('create_section');
            }}>
              <Ionicons name="add" size={16} color={Colors.dark} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>Add Section</Text>
            </Pressable>
          </ScrollView>
        </View>

        {/* CANVAS */}
        <View style={styles.canvasArea}>
          {form.sections.length === 0 && (
            <View style={styles.emptyCanvas}>
              <Ionicons name="layers-outline" size={48} color={Colors.grayLight} style={{ marginBottom: 16 }} />
              <Text style={{ fontSize: 18, fontWeight: '700', color: Colors.dark, marginBottom: 8 }}>Form is empty</Text>
              <Text style={{ fontSize: 14, color: Colors.gray, textAlign: 'center', maxWidth: 300, marginBottom: 24 }}>
                Build it with Sections → Blocks → Fields
              </Text>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary]} onPress={() => {
                setSectionTitle(''); setSectionDesc('');
                setSectionKey(''); setSectionWeight('0');
                setSectionScoring(false);
                setSectionAssessorW('30'); setSectionAiW('20'); setSectionAdminW('50');
                setActiveModal('create_section');
              }}>
                <Text style={globalStyles.btnPrimaryText}>Create First Section</Text>
              </Pressable>
            </View>
          )}

          {form.sections.length > 0 && activeSection && (
            <ScrollView style={{ flex: 1, padding: 16 }} showsVerticalScrollIndicator={false}>

              {/* Section header */}
              <View style={styles.sectionHeader}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={styles.sectionTitle}>{activeSection.title}</Text>
                    {activeSection.scoring_enabled && (
                      <View style={styles.sectionScoringBadge}>
                        <Ionicons name="analytics-outline" size={11} color={Colors.green} />
                        <Text style={{ fontSize: 10, fontWeight: '700', color: Colors.green }}>
                          {activeSection.weight}% weight
                        </Text>
                      </View>
                    )}
                  </View>
                  {activeSection.desc ? (
                    <Text style={styles.sectionDesc}>{activeSection.desc}</Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
                    <Text style={{ fontSize: 12, color: Colors.gray }}>
                      {activeSection.blocks.length} block{activeSection.blocks.length !== 1 ? 's' : ''}
                    </Text>
                    {activeSection.scoring_enabled && activeSection.section_key ? (
                      <Text style={{ fontSize: 12, color: Colors.blue }}>
                        key: {activeSection.section_key}
                      </Text>
                    ) : null}
                    {activeSection.scoring_enabled && (
                      <Text style={{ fontSize: 12, color: Colors.gray }}>
                        Assessor {Math.round(activeSection.assessor_weight * 100)}%
                        · AI {Math.round(activeSection.ai_weight * 100)}%
                        · Admin {Math.round(activeSection.admin_weight * 100)}%
                      </Text>
                    )}
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable style={styles.iconBtn} onPress={() => openEditSection(activeSection)}>
                    <Ionicons name="pencil-outline" size={16} color={Colors.dark} />
                  </Pressable>
                  <Pressable style={[styles.iconBtn, { borderColor: Colors.redLight, backgroundColor: Colors.redLight }]}
                    onPress={() => openDeleteSection(activeSection)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.red} />
                  </Pressable>
                </View>
              </View>

              {activeSection.blocks.map(block => (
                <View key={block.id} style={styles.blockCard}>
                  <View style={styles.blockHeader}>
                    <Text style={styles.blockTitle}>{block.title}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ fontSize: 11, color: Colors.gray }}>{block.fields.length} field{block.fields.length !== 1 ? 's' : ''}</Text>
                      {/* Range slider count indicator */}
                      {block.fields.filter(f => f.type === 'Range Slider').length > 0 && (
                        <View style={{ backgroundColor: Colors.greenLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                          <Text style={{ fontSize: 9, fontWeight: '700', color: Colors.green }}>
                            {block.fields.filter(f => f.type === 'Range Slider').length} scored
                          </Text>
                        </View>
                      )}
                      <Pressable style={styles.blockIconBtn} onPress={() => openEditBlock(block)}>
                        <Ionicons name="pencil-outline" size={13} color={Colors.dark} />
                      </Pressable>
                      <Pressable style={[styles.blockIconBtn, { borderColor: Colors.redLight, backgroundColor: Colors.redLight }]}
                        onPress={() => openDeleteBlock(block)}>
                        <Ionicons name="trash-outline" size={13} color={Colors.red} />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.blockBody}>
                    {block.fields.length === 0 && (
                      <Text style={{ fontSize: 13, color: Colors.grayLight, fontStyle: 'italic', marginBottom: 10 }}>
                        No fields yet. Tap Add Field to start.
                      </Text>
                    )}
                    {block.fields.map(field => (
                      <FieldCard
                        key={field.id}
                        field={field}
                        onEdit={() => openEditField(field, block.id)}
                        onDelete={() => handleDeleteField(field.id)}
                      />
                    ))}
                    <Pressable style={styles.addFieldBtn} onPress={() => openAddField(block.id)}>
                      <Ionicons name="add-circle-outline" size={18} color={Colors.blue} />
                      <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.blue }}>Add Field</Text>
                    </Pressable>
                  </View>
                </View>
              ))}

              <Pressable style={styles.addBlockBtn} onPress={() => {
                setBlockTitle('');
                setActiveModal('create_block');
              }}>
                <Ionicons name="add" size={20} color={Colors.dark} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: Colors.dark }}>Add New Block</Text>
              </Pressable>

              <View style={{ height: 100 }} />
            </ScrollView>
          )}
        </View>

        {/* BOTTOM BAR */}
        {form.sections.length > 0 && (
          <View style={styles.bottomBar}>
            <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={() => router.push('/admin/assessments')}>
              <Text style={globalStyles.btnOutlineText}>Save & Exit</Text>
            </Pressable>
            {form.status === 'Draft' && (
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }]} onPress={() => setActiveModal('publish')}>
                <Text style={globalStyles.btnPrimaryText}>Publish Form</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {/* ═══════════════════════════════════════════
          MODALS
      ═══════════════════════════════════════════ */}

      {/* 1. INITIAL SETUP */}
      <Modal visible={activeModal === 'initial_setup'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="New Assessment Form" onClose={() => { closeModal(); router.push('/admin/assessments'); }} />
            <ScrollView style={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Form Title *</Text>
                <TextInput style={globalStyles.input} placeholder="e.g. Baseline Homestay Audit v1"
                  value={newFormTitle} onChangeText={setNewFormTitle} autoFocus />
              </View>
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Target Audience</Text>
                <TextInput style={globalStyles.input} placeholder="e.g. All Active Homestays"
                  value={newFormTarget} onChangeText={setNewFormTarget} />
              </View>
            </ScrollView>
            <ModalFooter onSave={handleInitialSetup} saving={saving} saveLabel="Save & Continue" />
          </View>
        </View>
      </Modal>

      {/* 2. FORM SETTINGS */}
      <Modal visible={activeModal === 'form_settings'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Form Settings" onClose={closeModal} />
            <ScrollView style={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Form Title *</Text>
                <TextInput style={globalStyles.input} value={newFormTitle} onChangeText={setNewFormTitle} />
              </View>
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Target Audience</Text>
                <TextInput style={globalStyles.input} value={newFormTarget} onChangeText={setNewFormTarget} />
              </View>
            </ScrollView>
            <ModalFooter onSave={handleUpdateFormSettings} saving={saving} saveLabel="Save Changes" />
          </View>
        </View>
      </Modal>

      {/* 3. CREATE SECTION */}
      <Modal visible={activeModal === 'create_section'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Add Section" onClose={closeModal} />
            <ScrollView style={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Section Title *</Text>
                <TextInput style={globalStyles.input} placeholder="e.g. Kitchen & Food Safety"
                  value={sectionTitle} onChangeText={setSectionTitle} autoFocus />
              </View>
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Description (optional)</Text>
                <TextInput style={[globalStyles.input, { height: 80, textAlignVertical: 'top' }]}
                  placeholder="Brief description of what this section covers"
                  value={sectionDesc} onChangeText={setSectionDesc} multiline />
              </View>
              {renderSectionScoringBody()}
            </ScrollView>
            <ModalFooter onSave={handleCreateSection} saving={saving} saveLabel="Create Section" />
          </View>
        </View>
      </Modal>

      {/* 4. EDIT SECTION */}
      <Modal visible={activeModal === 'edit_section'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Edit Section" onClose={closeModal} />
            <ScrollView style={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Section Title *</Text>
                <TextInput style={globalStyles.input} value={sectionTitle} onChangeText={setSectionTitle} autoFocus />
              </View>
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Description (optional)</Text>
                <TextInput style={[globalStyles.input, { height: 80, textAlignVertical: 'top' }]}
                  value={sectionDesc} onChangeText={setSectionDesc} multiline />
              </View>
              {renderSectionScoringBody()}
            </ScrollView>
            <ModalFooter onSave={handleUpdateSection} saving={saving} saveLabel="Save Changes" />
          </View>
        </View>
      </Modal>

      {/* 5. DELETE SECTION CONFIRM */}
      <Modal visible={activeModal === 'delete_section_confirm'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Delete Section" onClose={closeModal} />
            <View style={{ padding: 20 }}>
              <View style={styles.warningBanner}>
                <Ionicons name="warning-outline" size={20} color={Colors.red} />
                <Text style={styles.warningText}>
                  This will permanently delete the section "{form.sections.find(s => s.id === activeSectionId)?.title}" and all its blocks and fields.
                </Text>
              </View>
            </View>
            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, backgroundColor: Colors.red }, saving && { opacity: 0.7 }]}
                onPress={handleDeleteSection} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={globalStyles.btnPrimaryText}>Delete Section</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 6. CREATE BLOCK */}
      <Modal visible={activeModal === 'create_block'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Add Block" onClose={closeModal} />
            <ScrollView style={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Block Title *</Text>
                <TextInput style={globalStyles.input} placeholder="e.g. Bedding Details"
                  value={blockTitle} onChangeText={setBlockTitle} autoFocus />
              </View>
            </ScrollView>
            <ModalFooter onSave={handleCreateBlock} saving={saving} saveLabel="Create Block" />
          </View>
        </View>
      </Modal>

      {/* 7. EDIT BLOCK */}
      <Modal visible={activeModal === 'edit_block'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Edit Block" onClose={closeModal} />
            <ScrollView style={{ padding: 20 }} keyboardShouldPersistTaps="handled">
              <View style={globalStyles.formGroup}>
                <Text style={globalStyles.label}>Block Title *</Text>
                <TextInput style={globalStyles.input} value={blockTitle} onChangeText={setBlockTitle} autoFocus />
              </View>
            </ScrollView>
            <ModalFooter onSave={handleUpdateBlock} saving={saving} saveLabel="Save Changes" />
          </View>
        </View>
      </Modal>

      {/* 8. DELETE BLOCK CONFIRM */}
      <Modal visible={activeModal === 'delete_block_confirm'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Delete Block" onClose={closeModal} />
            <View style={{ padding: 20 }}>
              <View style={styles.warningBanner}>
                <Ionicons name="warning-outline" size={20} color={Colors.red} />
                <Text style={styles.warningText}>
                  This will permanently delete the block "{activeSection?.blocks.find(b => b.id === activeBlockId)?.title}" and all its fields.
                </Text>
              </View>
            </View>
            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal} disabled={saving}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, backgroundColor: Colors.red }, saving && { opacity: 0.7 }]}
                onPress={handleDeleteBlock} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={globalStyles.btnPrimaryText}>Delete Block</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 9. ADD FIELD */}
      <Modal visible={activeModal === 'add_field'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlayFull}>
          <View style={styles.modalSheetFull}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {addFieldStep === 'configure' && (
                  <Pressable onPress={() => setAddFieldStep('select_type')}>
                    <Ionicons name="arrow-back" size={22} color={Colors.dark} />
                  </Pressable>
                )}
                <Text style={styles.modalTitle}>
                  {addFieldStep === 'select_type' ? 'Select Field Type' : `Configure: ${fieldType}`}
                </Text>
              </View>
              <Pressable onPress={closeModal}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            {addFieldStep === 'select_type' && (
              <ScrollView style={{ flex: 1, backgroundColor: Colors.bg }} contentContainerStyle={{ padding: 16 }}
                showsVerticalScrollIndicator={false}>
                {FIELD_CATEGORIES.map(cat => (
                  <View key={cat.title}>
                    <Text style={styles.catTitle}>{cat.title}</Text>
                    <View style={styles.fieldGrid}>
                      {cat.fields.map(f => (
                        <Pressable key={f.type} style={[
                          styles.fieldTypeBox,
                          f.type === 'Range Slider' && styles.fieldTypeBoxScored,
                        ]} onPress={() => {
                          setFieldType(f.type);
                          setAddFieldStep('configure');
                        }}>
                          <Ionicons name={f.icon as any} size={22}
                            color={f.type === 'Range Slider' ? Colors.green : Colors.primary}
                            style={{ marginBottom: 6 }} />
                          <Text style={styles.fieldTypeLabel}>{f.type}</Text>
                          <Text style={styles.fieldTypeDesc}>{f.desc}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
                <View style={{ height: 40 }} />
              </ScrollView>
            )}

            {addFieldStep === 'configure' && (
              <View style={{ flex: 1 }}>
                {renderFieldConfigureBody()}
                <View style={styles.modalFooter}>
                  <Pressable
                    style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, paddingVertical: 14 }, saving && { opacity: 0.7 }]}
                    onPress={handleAddField} disabled={saving}>
                    {saving ? <ActivityIndicator color="#fff" /> : <Text style={[globalStyles.btnPrimaryText, { fontSize: 15 }]}>Add Field to Block</Text>}
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* 10. EDIT FIELD */}
      <Modal visible={activeModal === 'edit_field'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlayFull}>
          <View style={styles.modalSheetFull}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Field</Text>
              <Pressable onPress={closeModal}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>
            <View style={{ flex: 1 }}>
              {renderFieldConfigureBody()}
              <View style={styles.modalFooter}>
                <Pressable
                  style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, paddingVertical: 14 }, saving && { opacity: 0.7 }]}
                  onPress={handleUpdateField} disabled={saving}>
                  {saving ? <ActivityIndicator color="#fff" /> : <Text style={[globalStyles.btnPrimaryText, { fontSize: 15 }]}>Save Changes</Text>}
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* 11. PUBLISH */}
      <Modal visible={activeModal === 'publish'} transparent animationType="fade" statusBarTranslucent hardwareAccelerated>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ModalHeader title="Publish Form" onClose={closeModal} />
            <View style={{ padding: 20 }}>
              <Text style={{ fontSize: 14, color: Colors.dark, fontWeight: '600', marginBottom: 10 }}>
                Deploy "{form.title}" to the field?
              </Text>
              <Text style={{ fontSize: 13, color: Colors.gray, lineHeight: 18, marginBottom: 12 }}>
                Once published, assessors can immediately use this form. You can still add new fields but cannot remove existing ones.
              </Text>
              {/* Weight summary */}
              {totalScoringWeight > 0 && (
                <View style={[styles.configCard, { marginTop: 0 }]}>
                  <Text style={[styles.configCardTitle, { marginBottom: 8 }]}>Scoring Summary</Text>
                  {form.sections.filter(s => s.scoring_enabled).map(s => (
                    <View key={s.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
                      <Text style={{ fontSize: 12, color: Colors.dark }} numberOfLines={1}>{s.title}</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.green }}>{s.weight}%</Text>
                    </View>
                  ))}
                  <View style={{ borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 6, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.dark }}>Total</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: Math.abs(totalScoringWeight - 100) <= 1 ? Colors.green : Colors.red }}>
                      {totalScoringWeight}% {Math.abs(totalScoringWeight - 100) <= 1 ? '✓' : '⚠ should be 100'}
                    </Text>
                  </View>
                </View>
              )}
            </View>
            <View style={styles.modalFooter}>
              <Pressable style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]} onPress={closeModal}>
                <Text style={globalStyles.btnOutlineText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, backgroundColor: Colors.green }, saving && { opacity: 0.7 }]}
                onPress={handlePublish} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={globalStyles.btnPrimaryText}>Publish</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ── HELPER COMPONENTS ──

const ModalHeader = ({ title, onClose }: { title: string; onClose: () => void }) => (
  <View style={styles.modalHeader}>
    <Text style={styles.modalTitle}>{title}</Text>
    <Pressable onPress={onClose} hitSlop={8}><Ionicons name="close" size={24} color={Colors.gray} /></Pressable>
  </View>
);

const ModalFooter = ({ onSave, saving, saveLabel }: { onSave: () => void; saving: boolean; saveLabel: string }) => (
  <View style={styles.modalFooter}>
    <Pressable
      style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]}
      onPress={onSave} disabled={saving}>
      {saving ? <ActivityIndicator color="#fff" /> : <Text style={globalStyles.btnPrimaryText}>{saveLabel}</Text>}
    </Pressable>
  </View>
);

const StatusBadge = ({ status }: { status: string }) => {
  const isPublished = status === 'Published';
  return (
    <View style={{ backgroundColor: isPublished ? Colors.greenLight : Colors.yellowLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5 }}>
      <Text style={{ fontSize: 10, fontWeight: '700', color: isPublished ? Colors.green : Colors.yellowDark }}>{status}</Text>
    </View>
  );
};

function getFieldMeta(type: string) {
  if (['GPS Capture','GPS + Photo'].includes(type))                                    return { color: Colors.red,    icon: 'location-outline' };
  if (['Live Photo','Photo Upload','Multi Photo'].includes(type))                       return { color: Colors.orange, icon: 'image-outline' };
  if (['Audio Note'].includes(type))                                                    return { color: Colors.purple, icon: 'mic-outline' };
  if (['Video Walkthrough'].includes(type))                                             return { color: Colors.purple, icon: 'videocam-outline' };
  if (['Signature'].includes(type))                                                     return { color: Colors.teal,   icon: 'pencil-outline' };
  if (['Barcode / QR'].includes(type))                                                  return { color: Colors.dark,   icon: 'qr-code-outline' };
  if (['Dropdown','Radio Group','Checkbox Group','Multi-Select','Yes/No'].includes(type)) return { color: Colors.teal, icon: 'list-outline' };
  if (['Range Slider','Star Rating','Score Input','Likert Scale'].includes(type))       return { color: Colors.green,  icon: 'analytics-outline' };
  if (['Date','Time','Date & Time'].includes(type))                                     return { color: Colors.blue,   icon: 'calendar-outline' };
  if (['Inventory Table','Matrix / Grid','Repeating Group'].includes(type))             return { color: Colors.green,  icon: 'grid-outline' };
  if (['Section Heading','Instruction','Divider'].includes(type))                       return { color: Colors.gray,   icon: 'text-outline' };
  return { color: Colors.primary, icon: 'text-outline' };
}

const FieldCard = ({ field, onEdit, onDelete }: { field: Field; onEdit: () => void; onDelete: () => void }) => {
  const { color, icon } = getFieldMeta(field.type);
  const isScored = field.type === 'Range Slider';
  return (
    <View style={[styles.fieldCard, isScored && styles.fieldCardScored]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
            <View style={[styles.fieldBadge, { borderColor: color }]}>
              <Ionicons name={icon as any} size={10} color={color} style={{ marginRight: 3 }} />
              <Text style={[styles.fieldBadgeText, { color }]}>{field.type}</Text>
            </View>
            {field.required && <Text style={{ fontSize: 10, fontWeight: '700', color: Colors.red }}>* REQUIRED</Text>}
            {isScored && field.scoring_weight && field.scoring_weight !== 1 && (
              <View style={{ backgroundColor: Colors.greenLight, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 }}>
                <Text style={{ fontSize: 9, fontWeight: '700', color: Colors.green }}>×{field.scoring_weight}</Text>
              </View>
            )}
          </View>
          <Text style={{ fontSize: 14, fontWeight: '700', color: Colors.dark, marginBottom: 4 }}>{field.label}</Text>
          {field.options && field.options.length > 0 && (
            <Text style={{ fontSize: 11, color: Colors.gray }}>
              Options: {field.options.slice(0, 4).join(', ')}{field.options.length > 4 ? '...' : ''}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable style={styles.fieldActionBtn} onPress={onEdit}>
            <Ionicons name="pencil-outline" size={14} color={Colors.dark} />
          </Pressable>
          <Pressable style={[styles.fieldActionBtn, { borderColor: Colors.redLight, backgroundColor: Colors.redLight }]} onPress={onDelete}>
            <Ionicons name="trash-outline" size={14} color={Colors.red} />
          </Pressable>
        </View>
      </View>
    </View>
  );
};

// ── STYLES ──
const styles = StyleSheet.create({
  builderHeader:    { backgroundColor: Colors.white, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn:          { padding: 8, backgroundColor: Colors.bg, borderRadius: 8 },
  headerTitle:      { fontSize: 16, fontWeight: '800', color: Colors.dark, flex: 1 },
  weightPill:       { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5 },
  builderLayout:    { flex: 1 },
  sectionNav:       { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sectionTab:       { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, maxWidth: 200 },
  sectionTabActive: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  sectionTabNum:    { fontSize: 12, fontWeight: '700', color: Colors.gray, marginRight: 6 },
  sectionTabTitle:  { fontSize: 12, fontWeight: '600', color: Colors.dark, flexShrink: 1 },
  addSectionBtn:    { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, backgroundColor: Colors.white, borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.dark, gap: 4 },
  canvasArea:       { flex: 1 },
  emptyCanvas:      { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, margin: 16, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: Colors.border },
  sectionHeader:    { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 20, backgroundColor: Colors.white, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  sectionTitle:     { fontSize: 18, fontWeight: '800', color: Colors.dark },
  sectionDesc:      { fontSize: 13, color: Colors.gray, marginTop: 4, lineHeight: 18 },
  sectionScoringBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.greenLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  iconBtn:          { padding: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  blockCard:        { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 20, overflow: 'hidden' },
  blockHeader:      { backgroundColor: Colors.bg, padding: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  blockTitle:       { fontSize: 13, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 },
  blockIconBtn:     { padding: 5, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  blockBody:        { padding: 16 },
  addFieldBtn:      { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 6, backgroundColor: Colors.blueLight, alignSelf: 'flex-start', marginTop: 4 },
  addBlockBtn:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, borderWidth: 2, borderStyle: 'dashed', borderColor: Colors.grayLight, borderRadius: 12, backgroundColor: Colors.white, marginTop: 8 },
  fieldCard:        { backgroundColor: Colors.bg, borderRadius: 8, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: Colors.border },
  fieldCardScored:  { borderColor: Colors.green, borderWidth: 1.5, backgroundColor: '#f0faf5' },
  fieldBadge:       { flexDirection: 'row', alignItems: 'center', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  fieldBadgeText:   { fontSize: 9, fontWeight: '700', textTransform: 'uppercase' },
  fieldActionBtn:   { padding: 6, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  bottomBar:        { flexDirection: 'row', gap: 10, padding: 16, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.border },
  catTitle:         { fontSize: 11, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 20, marginBottom: 12 },
  fieldGrid:        { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fieldTypeBox:     { width: '31%', backgroundColor: Colors.white, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, alignItems: 'center' },
  fieldTypeBoxScored: { borderColor: Colors.green, borderWidth: 1.5, backgroundColor: '#f0faf5' },
  fieldTypeLabel:   { fontSize: 11, fontWeight: '700', color: Colors.dark, textAlign: 'center', marginBottom: 2 },
  fieldTypeDesc:    { fontSize: 9, color: Colors.gray, textAlign: 'center', lineHeight: 13 },
  typeBadge:        { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 20, alignSelf: 'flex-start', backgroundColor: Colors.blueLight, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  toggleRow:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.border, marginBottom: 16 },
  configCard:       { backgroundColor: Colors.bg, borderRadius: 10, padding: 14, borderWidth: 1, borderColor: Colors.border, marginTop: 16 },
  configCardTitle:  { fontSize: 13, fontWeight: '700', color: Colors.dark, marginBottom: 4 },
  configCardDesc:   { fontSize: 12, color: Colors.gray, lineHeight: 18 },
  scoringBadge:     { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.greenLight, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  scoringToggleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.border, marginBottom: 4 },
  scoringToggleLabel: { fontSize: 14, fontWeight: '700', color: Colors.dark, marginBottom: 2 },
  scoringToggleDesc:  { fontSize: 11, color: Colors.gray, lineHeight: 16, flex: 1 },
  layerLabel:       { fontSize: 11, fontWeight: '700', color: Colors.gray, marginBottom: 4, textAlign: 'center' },
  layerInput:       { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, fontWeight: '700', color: Colors.dark, textAlign: 'center', backgroundColor: Colors.white },
  weightPreset:     { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  weightPresetActive: { borderColor: Colors.green, backgroundColor: Colors.greenLight },
  // Field behaviour
  behaviourOption:       { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg } as const,
  behaviourOptionActive: { borderColor: Colors.orange, backgroundColor: Colors.orangeLight } as const,
  behaviourLabel:        { fontSize: 13, fontWeight: '700', color: Colors.dark },
  behaviourDesc:         { fontSize: 11, color: Colors.gray, marginTop: 2 },
  behaviourRadio:        { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' } as const,
  behaviourRadioActive:  { borderColor: Colors.orange } as const,
  behaviourRadioDot:     { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.orange },
  warningBanner:    { flexDirection: 'row', gap: 12, backgroundColor: Colors.redLight, padding: 16, borderRadius: 12, alignItems: 'flex-start' },
  warningText:      { flex: 1, fontSize: 13, color: Colors.red, lineHeight: 20, fontWeight: '500' },
  // ── Modal layouts ──
  modalOverlay:     { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet:       { backgroundColor: Colors.white, width: '100%', maxWidth: 600, borderRadius: 16, overflow: 'hidden', maxHeight: 780 },
  modalOverlayFull: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheetFull:   { backgroundColor: Colors.white, borderRadius: 16, overflow: 'hidden', width: '100%', maxWidth: 680, maxHeight: '92%' },
  modalHeader:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:       { fontSize: 17, fontWeight: '800', color: Colors.dark, flex: 1 },
  modalFooter:      { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },
});