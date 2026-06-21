import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';

import AppShell from '../../components/AppShell';
import { Colors } from '../../constants/Theme';
import { fetchAssessmentForm, publishAssessmentForm } from '../../src/api/service';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────
interface Field {
  id: string;
  type: string;
  label: string;
  required: boolean;
  options?: string[];
  config?: any;
}
interface Block   { id: string; title: string;  fields: Field[]; }
interface Section { id: string; title: string;  desc: string; blocks: Block[]; }
interface Form    {
  id: string; title: string; target: string;
  status: 'Draft' | 'Published'; version: string; sections: Section[];
}

// ─────────────────────────────────────────────
// FIELD TYPE META
// ─────────────────────────────────────────────
function fieldMeta(type: string): { icon: string; color: string; category: string } {
  const map: Record<string, { icon: string; color: string; category: string }> = {
    'Short Text':      { icon: 'text-outline',            color: Colors.dark,   category: 'Text' },
    'Long Text':       { icon: 'document-text-outline',   color: Colors.dark,   category: 'Text' },
    'Number':          { icon: 'calculator-outline',      color: Colors.blue,   category: 'Number' },
    'Phone':           { icon: 'call-outline',            color: Colors.blue,   category: 'Text' },
    'Email':           { icon: 'mail-outline',            color: Colors.blue,   category: 'Text' },
    'Date':            { icon: 'calendar-outline',        color: Colors.blue,   category: 'Date' },
    'Time':            { icon: 'time-outline',            color: Colors.blue,   category: 'Date' },
    'Date & Time':     { icon: 'calendar-number-outline', color: Colors.blue,   category: 'Date' },
    'Dropdown':        { icon: 'chevron-down-circle-outline', color: Colors.teal, category: 'Choice' },
    'Radio Group':     { icon: 'radio-button-on-outline', color: Colors.teal,   category: 'Choice' },
    'Checkbox Group':  { icon: 'checkbox-outline',        color: Colors.teal,   category: 'Choice' },
    'Multi-Select':    { icon: 'list-outline',            color: Colors.teal,   category: 'Choice' },
    'Yes/No':          { icon: 'help-circle-outline',     color: Colors.teal,   category: 'Choice' },
    'Range Slider':    { icon: 'options-outline',         color: Colors.blue,   category: 'Scale' },
    'Star Rating':     { icon: 'star-outline',            color: Colors.orange, category: 'Scale' },
    'Score Input':     { icon: 'podium-outline',          color: Colors.blue,   category: 'Scale' },
    'Likert Scale':    { icon: 'stats-chart-outline',     color: Colors.blue,   category: 'Scale' },
    'Live Photo':      { icon: 'camera-outline',          color: Colors.orange, category: 'Media' },
    'Photo Upload':    { icon: 'image-outline',           color: Colors.orange, category: 'Media' },
    'Multi Photo':     { icon: 'images-outline',          color: Colors.orange, category: 'Media' },
    'Audio Note':      { icon: 'mic-outline',             color: 'purple',      category: 'Media' },
    'Video Walkthrough':{ icon: 'videocam-outline',       color: 'purple',      category: 'Media' },
    'File Upload':     { icon: 'document-attach-outline', color: Colors.gray,   category: 'Media' },
    'Signature':       { icon: 'pencil-outline',          color: Colors.teal,   category: 'Media' },
    'GPS Capture':     { icon: 'location-outline',        color: Colors.red,    category: 'Location' },
    'GPS + Photo':     { icon: 'map-outline',             color: Colors.red,    category: 'Location' },
    'Barcode / QR':    { icon: 'qr-code-outline',         color: Colors.dark,   category: 'Location' },
    'Inventory Table': { icon: 'grid-outline',            color: Colors.green,  category: 'Structured' },
    'Repeating Group': { icon: 'refresh-outline',         color: Colors.green,  category: 'Structured' },
    'Matrix / Grid':   { icon: 'apps-outline',            color: Colors.green,  category: 'Structured' },
    'Section Heading': { icon: 'text-outline',            color: Colors.gray,   category: 'Layout' },
    'Instruction':     { icon: 'information-circle-outline', color: Colors.gray, category: 'Layout' },
    'Divider':         { icon: 'remove-outline',          color: Colors.gray,   category: 'Layout' },
  };
  return map[type] ?? { icon: 'help-outline', color: Colors.gray, category: 'Unknown' };
}

const LAYOUT_TYPES = ['Section Heading', 'Instruction', 'Divider'];

// ─────────────────────────────────────────────
// COMPONENT
// ─────────────────────────────────────────────
export default function PreviewAssessment() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [form,         setForm]         = useState<Form | null>(null);
  const [loading,      setLoading]      = useState(true);
  const [publishing,   setPublishing]   = useState(false);
  const [activeSection, setActiveSection] = useState(0);
  const [summaryModal, setSummaryModal] = useState(false);

  const sectionNavRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!id) return;
    fetchAssessmentForm(Number(id))
      .then(res => {
        const f = res.data;
        setForm({
          id:      String(f.id),
          title:   f.title,
          target:  f.target ?? '',
          status:  f.status,
          version: f.version,
          sections: f.sections.map((s: any) => ({
            id:    String(s.id),
            title: s.title,
            desc:  s.description ?? '',
            blocks: s.blocks.map((b: any) => ({
              id:     String(b.id),
              title:  b.title,
              fields: b.fields.map((fi: any) => ({
                id:       String(fi.id),
                type:     fi.type,
                label:    fi.label,
                required: fi.is_required,
                options:  fi.options ?? [],
                config:   fi.config  ?? {},
              })),
            })),
          })),
        });
      })
      .catch(() => Alert.alert('Error', 'Failed to load form preview.'))
      .finally(() => setLoading(false));
  }, [id]);

  const handlePublish = async () => {
    if (!form) return;
    Alert.alert(
      'Publish Form',
      `Deploy "${form.title}" to all assessors? Once published, fields cannot be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Publish',
          onPress: async () => {
            setPublishing(true);
            try {
              await publishAssessmentForm(Number(form.id));
              setForm(f => f ? { ...f, status: 'Published' } : f);
              Alert.alert('✅ Published', 'Form is now live for assessors.');
            } catch (e: any) {
              Alert.alert('Error', e.message || 'Failed to publish.');
            } finally {
              setPublishing(false);
            }
          },
        },
      ]
    );
  };

  // Stats
  const stats = useMemo(() => {
    if (!form) return { sections: 0, blocks: 0, fields: 0, required: 0, mediaFields: 0 };
    const allFields = form.sections.flatMap(s => s.blocks.flatMap(b => b.fields));
    return {
      sections:    form.sections.length,
      blocks:      form.sections.reduce((a, s) => a + s.blocks.length, 0),
      fields:      allFields.length,
      required:    allFields.filter(f => f.required).length,
      mediaFields: allFields.filter(f => ['Live Photo','Photo Upload','Multi Photo','GPS Capture','GPS + Photo','Video Walkthrough','Audio Note'].includes(f.type)).length,
    };
  }, [form]);

  const goToSection = (idx: number) => {
    setActiveSection(idx);
    sectionNavRef.current?.scrollTo({ x: idx * 130, animated: true });
  };

  if (loading) {
    return (
      <AppShell currentRole="admin">
        <ActivityIndicator color={Colors.orange} style={{ marginTop: 80 }} size="large" />
      </AppShell>
    );
  }

  if (!form) {
    return (
      <AppShell currentRole="admin">
        <View style={globalStyles.emptyState}>
          <Ionicons name="warning-outline" size={48} color={Colors.orange} />
          <Text style={globalStyles.emptyTitle}>Form Not Found</Text>
          <Text style={globalStyles.emptyDesc}>Could not load form ID: {id}</Text>
          <Pressable style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 16 }]} onPress={() => router.back()}>
            <Text style={globalStyles.btnPrimaryText}>Go Back</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const currentSection = form.sections[activeSection];

  return (
    <AppShell currentRole="admin">

      {/* ── HEADER ── */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color={Colors.dark} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>{form.title}</Text>
            <View style={[styles.statusBadge, { backgroundColor: form.status === 'Published' ? Colors.greenLight : Colors.yellowLight }]}>
              <Text style={[styles.statusBadgeText, { color: form.status === 'Published' ? Colors.green : Colors.yellowDark }]}>
                {form.status}
              </Text>
            </View>
          </View>
          <Text style={styles.headerSub}>
            {form.version} · {form.target || 'No target set'} · {stats.sections} sections · {stats.fields} fields
          </Text>
        </View>
        {form.status === 'Draft' && (
          <Pressable style={styles.publishBtn} onPress={handlePublish} disabled={publishing}>
            {publishing
              ? <ActivityIndicator size="small" color={Colors.white} />
              : <><Ionicons name="cloud-upload-outline" size={14} color={Colors.white} /><Text style={styles.publishBtnText}>Publish</Text></>
            }
          </Pressable>
        )}
      </View>

      {/* ── STATS STRIP ── */}
      <View style={styles.statsStrip}>
        <StatChip label="Sections"    value={String(stats.sections)}    color={Colors.dark} />
        <View style={styles.statDiv} />
        <StatChip label="Blocks"      value={String(stats.blocks)}      color={Colors.dark} />
        <View style={styles.statDiv} />
        <StatChip label="Fields"      value={String(stats.fields)}      color={Colors.blue} />
        <View style={styles.statDiv} />
        <StatChip label="Required"    value={String(stats.required)}    color={Colors.red} />
        <View style={styles.statDiv} />
        <StatChip label="Media"       value={String(stats.mediaFields)} color={Colors.orange} />
      </View>

      {/* ── SECTION NAV ── */}
      <View style={styles.sectionNavWrap}>
        <ScrollView
          ref={sectionNavRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ padding: 12, gap: 8 }}
        >
          {form.sections.map((sec, idx) => (
            <Pressable
              key={sec.id}
              style={[styles.sectionPill, activeSection === idx && styles.sectionPillActive]}
              onPress={() => goToSection(idx)}
            >
              <Text style={[styles.sectionPillNum, activeSection === idx && { color: Colors.white }]}>
                {idx + 1}
              </Text>
              <Text
                style={[styles.sectionPillText, activeSection === idx && { color: Colors.white }]}
                numberOfLines={1}
              >
                {sec.title}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* ── CANVAS ── */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        {form.sections.length === 0 ? (
          <View style={globalStyles.emptyState}>
            <Ionicons name="layers-outline" size={48} color={Colors.grayLight} />
            <Text style={globalStyles.emptyTitle}>Form has no sections</Text>
            <Text style={globalStyles.emptyDesc}>Go to the form builder to add sections, blocks and fields.</Text>
          </View>
        ) : currentSection ? (
          <View>
            {/* Section header */}
            <View style={styles.sectionHeader}>
              <View style={styles.sectionNumCircle}>
                <Text style={styles.sectionNumText}>{activeSection + 1}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>{currentSection.title}</Text>
                {currentSection.desc ? (
                  <Text style={styles.sectionDesc}>{currentSection.desc}</Text>
                ) : null}
                <Text style={{ fontSize: 11, color: Colors.gray, marginTop: 4 }}>
                  {currentSection.blocks.length} block{currentSection.blocks.length !== 1 ? 's' : ''} ·{' '}
                  {currentSection.blocks.flatMap(b => b.fields).length} field{currentSection.blocks.flatMap(b => b.fields).length !== 1 ? 's' : ''}
                </Text>
              </View>
            </View>

            {/* GPS gateway banner on section 0 */}
            {activeSection === 0 && (
              <View style={styles.gpsGatewayBanner}>
                <Ionicons name="information-circle" size={16} color={Colors.blue} />
                <Text style={styles.gpsGatewayText}>
                  Assessors will capture GPS coordinates at the start of Section 1 to verify physical presence.
                </Text>
              </View>
            )}

            {/* Blocks */}
            <View style={{ gap: 16 }}>
              {currentSection.blocks.map(block => (
                <View key={block.id} style={styles.blockCard}>
                  <View style={styles.blockHeader}>
                    <Text style={styles.blockTitle}>{block.title}</Text>
                    <Text style={{ fontSize: 11, color: Colors.gray }}>
                      {block.fields.length} field{block.fields.length !== 1 ? 's' : ''}
                    </Text>
                  </View>
                  <View style={styles.blockBody}>
                    {block.fields.length === 0 ? (
                      <Text style={{ fontSize: 13, color: Colors.grayLight, fontStyle: 'italic' }}>
                        No fields in this block.
                      </Text>
                    ) : (
                      block.fields.map(field => (
                        <FieldPreview key={field.id} field={field} />
                      ))
                    )}
                  </View>
                </View>
              ))}
            </View>

            {/* Section nav buttons */}
            <View style={styles.sectionNav}>
              <Pressable
                style={[styles.navBtn, activeSection === 0 && { opacity: 0.35 }]}
                onPress={() => goToSection(activeSection - 1)}
                disabled={activeSection === 0}
              >
                <Ionicons name="arrow-back" size={16} color={Colors.dark} />
                <Text style={styles.navBtnText}>Previous</Text>
              </Pressable>

              {activeSection < form.sections.length - 1 ? (
                <Pressable
                  style={[styles.navBtn, styles.navBtnPrimary]}
                  onPress={() => goToSection(activeSection + 1)}
                >
                  <Text style={styles.navBtnPrimaryText}>Next Section</Text>
                  <Ionicons name="arrow-forward" size={16} color={Colors.white} />
                </Pressable>
              ) : (
                <Pressable
                  style={[styles.navBtn, styles.navBtnTeal]}
                  onPress={() => setSummaryModal(true)}
                >
                  <Ionicons name="eye-outline" size={16} color={Colors.white} />
                  <Text style={styles.navBtnPrimaryText}>Form Summary</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* ═══════════════════════════════════════════
          FORM SUMMARY MODAL
      ═══════════════════════════════════════════ */}
      <Modal
        visible={summaryModal}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setSummaryModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Form Summary</Text>
              <Pressable onPress={() => setSummaryModal(false)} hitSlop={8}>
                <Ionicons name="close" size={24} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20 }} showsVerticalScrollIndicator={false}>
              {/* Overview */}
              <View style={styles.summarySection}>
                <Text style={styles.summaryLabel}>OVERVIEW</Text>
                {[
                  { label: 'Form Title',      value: form.title },
                  { label: 'Target',          value: form.target || '—' },
                  { label: 'Version',         value: form.version },
                  { label: 'Status',          value: form.status },
                  { label: 'Total Sections',  value: String(stats.sections) },
                  { label: 'Total Blocks',    value: String(stats.blocks) },
                  { label: 'Total Fields',    value: String(stats.fields) },
                  { label: 'Required Fields', value: String(stats.required) },
                  { label: 'Media Fields',    value: String(stats.mediaFields) },
                ].map(row => (
                  <View key={row.label} style={styles.summaryRow}>
                    <Text style={styles.summaryRowLabel}>{row.label}</Text>
                    <Text style={styles.summaryRowValue}>{row.value}</Text>
                  </View>
                ))}
              </View>

              {/* Section breakdown */}
              <Text style={[styles.summaryLabel, { marginTop: 16 }]}>SECTION BREAKDOWN</Text>
              {form.sections.map((sec, idx) => {
                const secFields = sec.blocks.flatMap(b => b.fields);
                const reqCount  = secFields.filter(f => f.required).length;
                // Count by category
                const byType: Record<string, number> = {};
                secFields.forEach(f => {
                  const cat = fieldMeta(f.type).category;
                  byType[cat] = (byType[cat] ?? 0) + 1;
                });
                return (
                  <View key={sec.id} style={styles.secBreakCard}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.dark }}>
                        {idx + 1}. {sec.title}
                      </Text>
                      <Text style={{ fontSize: 12, color: Colors.gray }}>
                        {secFields.length} fields · {reqCount} req
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {Object.entries(byType).map(([cat, count]) => (
                        <View key={cat} style={styles.catChip}>
                          <Text style={styles.catChipText}>{cat}: {count}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                );
              })}

              <View style={{ height: 20 }} />
            </ScrollView>

            <View style={styles.modalFooter}>
              {form.status === 'Draft' && (
                <Pressable
                  style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1, backgroundColor: Colors.green }, publishing && { opacity: 0.6 }]}
                  onPress={() => { setSummaryModal(false); setTimeout(handlePublish, 150); }}
                  disabled={publishing}
                >
                  <Ionicons name="cloud-upload-outline" size={15} color={Colors.white} />
                  <Text style={[globalStyles.btnPrimaryText, { marginLeft: 6 }]}>Publish Form</Text>
                </Pressable>
              )}
              <Pressable
                style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
                onPress={() => setSummaryModal(false)}
              >
                <Text style={globalStyles.btnOutlineText}>Close</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────
// FIELD PREVIEW RENDERER
// ─────────────────────────────────────────────
const FieldPreview = ({ field }: { field: Field }) => {
  const meta = fieldMeta(field.type);

  // ── LAYOUT / DISPLAY types — no wrapper ──
  if (field.type === 'Divider') {
    return <View style={{ height: 1, backgroundColor: Colors.border, marginVertical: 12 }} />;
  }
  if (field.type === 'Section Heading') {
    return (
      <View style={styles.fieldWrap}>
        <Text style={styles.sectionHeadingText}>{field.label}</Text>
      </View>
    );
  }
  if (field.type === 'Instruction') {
    return (
      <View style={[styles.fieldWrap, styles.instructionBox]}>
        <Ionicons name="information-circle" size={18} color={Colors.blue} />
        <Text style={styles.instructionText}>{field.label}</Text>
      </View>
    );
  }

  return (
    <View style={styles.fieldWrap}>
      {/* Field type badge + label */}
      <View style={styles.fieldTopRow}>
        <View style={[styles.typeBadge, { borderColor: meta.color }]}>
          <Ionicons name={meta.icon as any} size={10} color={meta.color} style={{ marginRight: 3 }} />
          <Text style={[styles.typeBadgeText, { color: meta.color }]}>{field.type}</Text>
        </View>
        {field.required && (
          <View style={styles.requiredBadge}>
            <Text style={styles.requiredBadgeText}>REQUIRED</Text>
          </View>
        )}
      </View>
      <Text style={styles.fieldLabel}>{field.label}</Text>

      {/* ── TEXT INPUTS ── */}
      {['Short Text', 'Phone', 'Email'].includes(field.type) && (
        <View style={styles.mockInput}>
          <Text style={styles.mockInputPlaceholder}>
            {field.type === 'Phone' ? '+91 XXXXX XXXXX' : field.type === 'Email' ? 'email@example.com' : 'Enter text…'}
          </Text>
        </View>
      )}
      {['Number', 'Score Input'].includes(field.type) && (
        <View style={styles.mockInput}>
          <Text style={styles.mockInputPlaceholder}>
            {field.type === 'Score Input' ? '0 – 100' : 'Enter number…'}
          </Text>
        </View>
      )}
      {field.type === 'Long Text' && (
        <View style={[styles.mockInput, { height: 80, alignItems: 'flex-start', paddingTop: 10 }]}>
          <Text style={styles.mockInputPlaceholder}>Enter paragraph…</Text>
        </View>
      )}

      {/* ── DATE / TIME ── */}
      {['Date', 'Time', 'Date & Time'].includes(field.type) && (
        <View style={styles.mockInputRow}>
          <Ionicons
            name={field.type === 'Time' ? 'time-outline' : 'calendar-outline'}
            size={16}
            color={Colors.gray}
          />
          <Text style={styles.mockInputPlaceholder}>
            {field.type === 'Date' ? 'DD/MM/YYYY' : field.type === 'Time' ? 'HH:MM' : 'DD/MM/YYYY HH:MM'}
          </Text>
        </View>
      )}

      {/* ── DROPDOWN / MULTI-SELECT ── */}
      {['Dropdown', 'Multi-Select'].includes(field.type) && (
        <View>
          <View style={styles.mockInputRow}>
            <Text style={[styles.mockInputPlaceholder, { flex: 1 }]}>
              {field.type === 'Multi-Select' ? 'Select one or more…' : 'Select an option…'}
            </Text>
            <Ionicons name="chevron-down" size={16} color={Colors.gray} />
          </View>
          {field.options && field.options.length > 0 && (
            <View style={styles.optionHint}>
              <Text style={styles.optionHintText}>
                {field.options.slice(0, 4).join(' · ')}{field.options.length > 4 ? ` +${field.options.length - 4} more` : ''}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* ── YES/NO ── */}
      {field.type === 'Yes/No' && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {['Yes', 'No'].map(opt => (
            <View key={opt} style={[styles.choiceRow, { flex: 1 }]}>
              <View style={[styles.radioOuter, { borderRadius: 10 }]} />
              <Text style={styles.choiceText}>{opt}</Text>
            </View>
          ))}
        </View>
      )}

      {/* ── RADIO GROUP / CHECKBOX GROUP ── */}
      {['Radio Group', 'Checkbox Group'].includes(field.type) && (
        <View style={{ gap: 8 }}>
          {(field.options && field.options.length > 0 ? field.options : ['Option 1', 'Option 2', 'Option 3']).map((opt, i) => (
            <View key={i} style={styles.choiceRow}>
              <View style={[
                styles.radioOuter,
                field.type === 'Checkbox Group' && { borderRadius: 4 },
              ]} />
              <Text style={styles.choiceText}>{opt}</Text>
            </View>
          ))}
        </View>
      )}

      {/* ── LIKERT SCALE ── */}
      {field.type === 'Likert Scale' && (
        <View style={{ gap: 8 }}>
          {(field.options && field.options.length > 0
            ? field.options
            : ['Strongly Agree', 'Agree', 'Neutral', 'Disagree', 'Strongly Disagree']
          ).map((opt, i) => (
            <View key={i} style={styles.choiceRow}>
              <View style={styles.radioOuter} />
              <Text style={styles.choiceText}>{opt}</Text>
            </View>
          ))}
        </View>
      )}

      {/* ── RANGE SLIDER ── */}
      {field.type === 'Range Slider' && (
        <View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <View key={n} style={[styles.sliderBtn, n === 3 && styles.sliderBtnActive]}>
                <Text style={[styles.sliderBtnText, n === 3 && { color: Colors.white }]}>{n}</Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.sliderHint}>1 = Very Poor</Text>
            <Text style={styles.sliderHint}>5 = Excellent</Text>
          </View>
        </View>
      )}

      {/* ── STAR RATING ── */}
      {field.type === 'Star Rating' && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[1, 2, 3, 4, 5].map(n => (
            <Ionicons
              key={n}
              name={n <= 3 ? 'star' : 'star-outline'}
              size={30}
              color={n <= 3 ? Colors.orange : Colors.grayLight}
            />
          ))}
        </View>
      )}

      {/* ── SCORE INPUT ── already above, but with bar */}
      {field.type === 'Score Input' && (
        <View style={{ marginTop: 8 }}>
          <View style={styles.scoreBar}>
            <View style={[styles.scoreBarFill, { width: '60%' }]} />
          </View>
          <Text style={styles.sliderHint}>0 = No Score · 100 = Perfect</Text>
        </View>
      )}

      {/* ── GPS CAPTURE ── */}
      {field.type === 'GPS Capture' && (
        <View style={styles.actionBox}>
          <Ionicons name="location" size={20} color={Colors.red} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionBoxLabel, { color: Colors.red }]}>Capture GPS Coordinates</Text>
            <Text style={styles.actionBoxSub}>Records latitude & longitude</Text>
          </View>
        </View>
      )}

      {/* ── GPS + PHOTO ── */}
      {field.type === 'GPS + Photo' && (
        <View style={{ gap: 8 }}>
          <View style={styles.actionBox}>
            <Ionicons name="location" size={20} color={Colors.red} />
            <Text style={[styles.actionBoxLabel, { color: Colors.red }]}>Capture GPS Coordinates</Text>
          </View>
          <View style={styles.mediaBox}>
            <Ionicons name="camera" size={26} color={Colors.grayLight} />
            <Text style={styles.mediaBoxText}>Take Geotagged Photo</Text>
          </View>
        </View>
      )}

      {/* ── LIVE PHOTO ── */}
      {field.type === 'Live Photo' && (
        <View style={styles.mediaBox}>
          <Ionicons name="camera" size={26} color={Colors.grayLight} />
          <Text style={styles.mediaBoxText}>Open Camera</Text>
        </View>
      )}

      {/* ── PHOTO UPLOAD ── */}
      {field.type === 'Photo Upload' && (
        <View style={styles.mediaBox}>
          <Ionicons name="image" size={26} color={Colors.grayLight} />
          <Text style={styles.mediaBoxText}>Upload from Gallery</Text>
        </View>
      )}

      {/* ── MULTI PHOTO ── */}
      {field.type === 'Multi Photo' && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {[1, 2, 3].map(n => (
            <View key={n} style={[styles.mediaBox, { flex: 1, height: 80 }]}>
              <Ionicons name="camera-outline" size={20} color={Colors.grayLight} />
              <Text style={{ fontSize: 10, color: Colors.gray, marginTop: 4 }}>Photo {n}</Text>
            </View>
          ))}
        </View>
      )}

      {/* ── VIDEO WALKTHROUGH ── */}
      {field.type === 'Video Walkthrough' && (
        <View style={[styles.mediaBox, { borderColor: 'purple' }]}>
          <Ionicons name="videocam" size={26} color={'purple'} />
          <Text style={[styles.mediaBoxText, { color: 'purple' }]}>Record Video Walkthrough</Text>
        </View>
      )}

      {/* ── AUDIO NOTE ── */}
      {field.type === 'Audio Note' && (
        <View style={[styles.actionBox, { borderColor: 'purple', backgroundColor: '#F5F0FF' }]}>
          <Ionicons name="mic" size={20} color={'purple'} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionBoxLabel, { color: 'purple' }]}>Record Audio Note</Text>
            <Text style={styles.actionBoxSub}>Voice observation note</Text>
          </View>
        </View>
      )}

      {/* ── FILE UPLOAD ── */}
      {field.type === 'File Upload' && (
        <View style={[styles.actionBox, { borderStyle: 'dashed' }]}>
          <Ionicons name="document-attach-outline" size={20} color={Colors.gray} />
          <Text style={styles.actionBoxLabel}>Attach a File</Text>
        </View>
      )}

      {/* ── SIGNATURE ── */}
      {field.type === 'Signature' && (
        <View style={[styles.mediaBox, { height: 100, borderColor: Colors.teal }]}>
          <Ionicons name="pencil-outline" size={24} color={Colors.teal} />
          <Text style={[styles.mediaBoxText, { color: Colors.teal }]}>Draw Signature</Text>
        </View>
      )}

      {/* ── BARCODE / QR ── */}
      {field.type === 'Barcode / QR' && (
        <View style={styles.actionBox}>
          <Ionicons name="qr-code-outline" size={20} color={Colors.dark} />
          <View style={{ flex: 1 }}>
            <Text style={styles.actionBoxLabel}>Scan Barcode / QR Code</Text>
            <Text style={styles.actionBoxSub}>Opens camera in scan mode</Text>
          </View>
        </View>
      )}

      {/* ── INVENTORY TABLE ── */}
      {field.type === 'Inventory Table' && (
        <View style={styles.tablePreview}>
          <View style={[styles.tablePreviewRow, styles.tablePreviewHeader]}>
            {['Item', 'Qty', 'Condition', 'Notes'].map(h => (
              <Text key={h} style={styles.tablePreviewHeaderCell}>{h}</Text>
            ))}
          </View>
          {(field.options && field.options.length > 0
            ? field.options.slice(0, 3)
            : ['Item 1', 'Item 2', 'Item 3']
          ).map(item => (
            <View key={item} style={styles.tablePreviewRow}>
              <Text style={[styles.tablePreviewCell, { flex: 1.5 }]} numberOfLines={1}>{item}</Text>
              <Text style={styles.tablePreviewCell}>—</Text>
              <Text style={styles.tablePreviewCell}>—</Text>
              <Text style={styles.tablePreviewCell}>—</Text>
            </View>
          ))}
          {field.options && field.options.length > 3 && (
            <Text style={{ fontSize: 11, color: Colors.gray, padding: 8, textAlign: 'center' }}>
              +{field.options.length - 3} more items
            </Text>
          )}
        </View>
      )}

      {/* ── MATRIX / GRID ── */}
      {field.type === 'Matrix / Grid' && (
        <View style={styles.tablePreview}>
          <View style={[styles.tablePreviewRow, styles.tablePreviewHeader]}>
            <Text style={[styles.tablePreviewHeaderCell, { flex: 2 }]}>Item</Text>
            {[1, 2, 3, 4, 5].map(n => (
              <Text key={n} style={styles.tablePreviewHeaderCell}>{n}</Text>
            ))}
          </View>
          {(field.options && field.options.length > 0
            ? field.options.slice(0, 3)
            : ['Cleanliness', 'Hospitality', 'Room Quality']
          ).map(row => (
            <View key={row} style={styles.tablePreviewRow}>
              <Text style={[styles.tablePreviewCell, { flex: 2 }]} numberOfLines={1}>{row}</Text>
              {[1, 2, 3, 4, 5].map(n => (
                <View key={n} style={[styles.tablePreviewCell, { alignItems: 'center' }]}>
                  <View style={styles.matrixDot} />
                </View>
              ))}
            </View>
          ))}
        </View>
      )}

      {/* ── REPEATING GROUP ── */}
      {field.type === 'Repeating Group' && (
        <View style={styles.repeatBox}>
          <View style={styles.repeatEntry}>
            <Text style={styles.repeatEntryLabel}>Entry 1</Text>
            <View style={styles.mockInput}><Text style={styles.mockInputPlaceholder}>Name / Identifier…</Text></View>
            <View style={[styles.mockInput, { marginTop: 8 }]}><Text style={styles.mockInputPlaceholder}>Value / Details…</Text></View>
          </View>
          <View style={styles.addEntryBtn}>
            <Ionicons name="add-circle-outline" size={16} color={Colors.blue} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.blue }}>
              Add Entry {field.config?.count ? `(min ${field.config.count})` : ''}
            </Text>
          </View>
        </View>
      )}

    </View>
  );
};

// ─────────────────────────────────────────────
// STAT CHIP HELPER
// ─────────────────────────────────────────────
const StatChip = ({ label, value, color }: { label: string; value: string; color: string }) => (
  <View style={styles.statChip}>
    <Text style={[styles.statVal, { color }]}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const styles = StyleSheet.create({
  header:         { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.white, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  backBtn:        { padding: 8, backgroundColor: Colors.bg, borderRadius: 8 },
  headerTitle:    { fontSize: 15, fontWeight: '800', color: Colors.dark, flex: 1 },
  headerSub:      { fontSize: 11, color: Colors.gray, marginTop: 2 },
  statusBadge:    { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  statusBadgeText:{ fontSize: 10, fontWeight: '700' },
  publishBtn:     { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: Colors.green, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  publishBtnText: { fontSize: 12, fontWeight: '700', color: Colors.white },

  statsStrip:  { flexDirection: 'row', backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  statChip:    { flex: 1, alignItems: 'center', paddingVertical: 10 },
  statDiv:     { width: 1, backgroundColor: Colors.border, marginVertical: 8 },
  statVal:     { fontSize: 16, fontWeight: '900' },
  statLabel:   { fontSize: 9, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', marginTop: 2 },

  sectionNavWrap: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sectionPill:    { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, backgroundColor: Colors.bg, borderWidth: 1, borderColor: Colors.border, gap: 6, maxWidth: 180 },
  sectionPillActive: { backgroundColor: Colors.dark, borderColor: Colors.dark },
  sectionPillNum: { fontSize: 11, fontWeight: '800', color: Colors.gray },
  sectionPillText:{ fontSize: 11, fontWeight: '600', color: Colors.dark, flexShrink: 1 },

  sectionHeader:    { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginBottom: 16, backgroundColor: Colors.white, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  sectionNumCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.dark, justifyContent: 'center', alignItems: 'center', marginTop: 2 },
  sectionNumText:   { color: Colors.white, fontWeight: '800', fontSize: 14 },
  sectionTitle:     { fontSize: 17, fontWeight: '800', color: Colors.dark },
  sectionDesc:      { fontSize: 12, color: Colors.gray, marginTop: 4, lineHeight: 18 },

  gpsGatewayBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: Colors.blueLight, padding: 12, borderRadius: 8, marginBottom: 16 },
  gpsGatewayText:   { fontSize: 12, color: Colors.blue, flex: 1, lineHeight: 18 },

  blockCard:   { backgroundColor: Colors.white, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  blockHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.bg, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  blockTitle:  { fontSize: 12, fontWeight: '800', color: Colors.dark, textTransform: 'uppercase', letterSpacing: 0.5 },
  blockBody:   { padding: 16 },

  sectionNav:         { flexDirection: 'row', gap: 10, marginTop: 24, paddingTop: 16, borderTopWidth: 1, borderTopColor: Colors.border },
  navBtn:             { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  navBtnPrimary:      { backgroundColor: Colors.orange, borderColor: Colors.orange },
  navBtnTeal:         { backgroundColor: Colors.teal, borderColor: Colors.teal },
  navBtnText:         { fontSize: 13, fontWeight: '600', color: Colors.dark },
  navBtnPrimaryText:  { fontSize: 13, fontWeight: '700', color: Colors.white },

  fieldWrap:         { marginBottom: 20 },
  fieldTopRow:       { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  typeBadge:         { flexDirection: 'row', alignItems: 'center', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  typeBadgeText:     { fontSize: 9, fontWeight: '700', textTransform: 'uppercase' },
  requiredBadge:     { backgroundColor: Colors.redLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  requiredBadgeText: { fontSize: 9, fontWeight: '700', color: Colors.red, textTransform: 'uppercase' },
  fieldLabel:        { fontSize: 14, fontWeight: '700', color: Colors.dark, marginBottom: 10 },

  sectionHeadingText: { fontSize: 16, fontWeight: '800', color: Colors.dark },
  instructionBox:     { flexDirection: 'row', gap: 10, backgroundColor: Colors.blueLight, padding: 12, borderRadius: 8, alignItems: 'flex-start' },
  instructionText:    { fontSize: 13, color: Colors.blue, flex: 1, lineHeight: 18 },

  mockInput:       { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, backgroundColor: Colors.bg, justifyContent: 'center' },
  mockInputRow:    { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 12, backgroundColor: Colors.bg },
  mockInputPlaceholder: { fontSize: 14, color: Colors.grayLight },

  optionHint:     { marginTop: 6, backgroundColor: Colors.bg, borderRadius: 6, padding: 8 },
  optionHintText: { fontSize: 11, color: Colors.gray },

  choiceRow:   { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },
  radioOuter:  { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.white },
  choiceText:  { fontSize: 14, color: Colors.dark },

  sliderBtn:        { flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg, alignItems: 'center' },
  sliderBtnActive:  { backgroundColor: Colors.orange, borderColor: Colors.orange },
  sliderBtnText:    { fontSize: 14, fontWeight: '800', color: Colors.dark },
  sliderHint:       { fontSize: 10, color: Colors.gray },

  scoreBar:     { height: 6, backgroundColor: Colors.border, borderRadius: 3, overflow: 'hidden', marginBottom: 6 },
  scoreBarFill: { height: 6, borderRadius: 3, backgroundColor: Colors.orange },

  actionBox:      { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.border, borderRadius: 10, backgroundColor: Colors.bg },
  actionBoxLabel: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  actionBoxSub:   { fontSize: 11, color: Colors.gray, marginTop: 2 },

  mediaBox:     { height: 110, justifyContent: 'center', alignItems: 'center', gap: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.border, borderRadius: 10, backgroundColor: Colors.bg },
  mediaBoxText: { fontSize: 13, fontWeight: '600', color: Colors.gray },

  tablePreview:       { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, overflow: 'hidden' },
  tablePreviewHeader: { backgroundColor: Colors.bg },
  tablePreviewRow:    { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.border, alignItems: 'center' },
  tablePreviewHeaderCell: { flex: 1, fontSize: 10, fontWeight: '700', color: Colors.gray, padding: 8, textTransform: 'uppercase' },
  tablePreviewCell:   { flex: 1, fontSize: 12, color: Colors.gray, padding: 8 },
  matrixDot:          { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.bg },

  repeatBox:        { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, overflow: 'hidden' },
  repeatEntry:      { padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  repeatEntryLabel: { fontSize: 12, fontWeight: '700', color: Colors.gray, marginBottom: 10 },
  addEntryBtn:      { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 12, backgroundColor: Colors.blueLight },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet: { backgroundColor: Colors.white, borderRadius: 16, overflow: 'hidden', width: '100%', maxWidth: 640, maxHeight: '88%' },
  modalHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: Colors.border },
  modalTitle:   { fontSize: 17, fontWeight: '800', color: Colors.dark },
  modalFooter:  { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.white },

  summarySection:   { marginBottom: 4 },
  summaryLabel:     { fontSize: 11, fontWeight: '700', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  summaryRow:       { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  summaryRowLabel:  { fontSize: 13, color: Colors.gray, fontWeight: '500' },
  summaryRowValue:  { fontSize: 13, color: Colors.dark, fontWeight: '700' },
  secBreakCard:     { backgroundColor: Colors.bg, borderRadius: 10, padding: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 10 },
  catChip:          { backgroundColor: Colors.white, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: Colors.border },
  catChipText:      { fontSize: 11, color: Colors.gray, fontWeight: '600' },
});