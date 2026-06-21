import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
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
  fetchAssessmentForm,
  fetchAssessorClusters,
  fetchAssessorForms,
  fetchAssessorHomestays,
  fetchMyAssessments,
} from '../../src/api/service';
import { getDB } from '../../src/db';
import {
  clearAllCache,
  clearSyncedQueue,
  deleteForm,
  getCacheStats,
  retryFailedQueue,
  saveAssessments,
  saveClusters,
  saveForms,
  saveHomestays,
} from '../../src/db/cache.repo';
import { processSyncQueue } from '../../src/sync/sync.engine';
import { globalStyles } from '../../styles/globalStyles';

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────
const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

const fmtDateShort = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const STEP_LABELS = ['Not started', 'Created on server', 'Answers uploaded', 'GPS uploaded', 'Media uploaded', 'Submitted'];

const StatusDot = ({ status }: { status: string }) => {
  const color = status === 'synced' ? Colors.green : status === 'failed' ? Colors.red : Colors.orange;
  return <View style={[S.dot, { backgroundColor: color }]} />;
};

// ─────────────────────────────────────────────
// DRAFT DETAIL QUERY
// Returns full detail of a single offline assessment from SQLite
// ─────────────────────────────────────────────
const getDraftDetail = async (localId: string) => {
  // 1. Get the DB instance (Already correct)
  const db = await getDB(); 
  
  try {
    // 2. Use getFirstAsync + await
    const draft = await db.getFirstAsync(
      `SELECT oa.*, ch.name AS homestay_name, ch.cluster_name, cf.title AS form_title
       FROM offline_assessments oa
       LEFT JOIN cache_homestays ch ON ch.id = oa.homestay_id
       LEFT JOIN cache_forms cf ON cf.id = oa.form_id
       WHERE oa.local_id = ?`,
      [localId]
    ) as any;

    // 3. Use getAllAsync + await
    const answers = await db.getAllAsync(
      `SELECT oa.field_id, oa.value, oa.score, oa.synced
       FROM offline_answers oa
       WHERE oa.assessment_id = ?
       ORDER BY oa.field_id ASC`,
      [localId]
    ) as any[];

    // 4. Use getAllAsync + await
    const media = await db.getAllAsync(
      `SELECT id, field_id, field_type, local_uri, synced, retry_count, sync_error, captured_at
       FROM offline_media
       WHERE assessment_id = ?
       ORDER BY captured_at ASC`,
      [localId]
    ) as any[];

    // 5. Use getFirstAsync + await
    const gps = await db.getFirstAsync(
      `SELECT lat, lng, captured_at, synced
       FROM offline_gps
       WHERE assessment_id = ?
       ORDER BY id DESC LIMIT 1`,
      [localId]
    ) as any;

    return { draft, answers, media, gps };
  } catch (error) {
    console.error("Database Error:", error); // Added this to help you debug during migration
    return { draft: null, answers: [], media: [], gps: null };
  }
};

// ─────────────────────────────────────────────
// MAIN
// ─────────────────────────────────────────────
export default function AssessorSyncPage() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [downloadLog, setDownloadLog] = useState<string[]>([]);
  const [showLog,      setShowLog]      = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);

  // Draft detail modal
  const [detailModal, setDetailModal] = useState(false);
  const [selectedDraft, setSelectedDraft] = useState<any>(null);
  const [draftDetail, setDraftDetail] = useState<{ draft: any; answers: any[]; media: any[]; gps: any } | null>(null);

  // ── Load stats ─────────────────────────────
  const loadStats = useCallback(async (isRefresh = false) => { // 1. Add async here
    if (isRefresh) setRefreshing(true);
    try {
      // 2. Await the new async function
      const db = await getDB();
      const currentStats = await getCacheStats(db);
      setStats(currentStats);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to read local cache.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadStats(); }, []);

  // ── Log helper ─────────────────────────────
  const log = (msg: string) => {
    const ts = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setDownloadLog(prev => [`[${ts}] ${msg}`, ...prev].slice(0, 100));
  };

  // ── Open draft detail modal ────────────────
  const openDraftDetail = async (d: any) => {
    setSelectedDraft(d);
    const detail = await getDraftDetail(d.local_id);
    setDraftDetail(detail);
    setDetailModal(true);
  };

  // ── Download All ───────────────────────────
  const handleDownloadAll = async () => {
    setDownloading(true);
    setShowLog(true);
    setDownloadLog([]);
    let errors = 0;
    try {
      log('Downloading clusters...');
      try {
        const res = await fetchAssessorClusters();
        const db = await getDB();
        await saveClusters(db, res.data ?? []);
        log(`✓ ${res.data?.length ?? 0} clusters saved`);
      } catch (e: any) { log(`✗ Clusters: ${e.message}`); errors++; }

      log('Downloading homestays...');
      try {
        const res = await fetchAssessorHomestays();
        const db = await getDB();
        await saveHomestays(db, res.data ?? []);
        log(`✓ ${res.data?.length ?? 0} homestays saved`);
      } catch (e: any) { log(`✗ Homestays: ${e.message}`); errors++; }

      log('Downloading form list...');
      let forms: any[] = [];
      try {
        const res = await fetchAssessorForms();
        forms = res.data ?? [];
        log(`✓ ${forms.length} form(s) found`);
      } catch (e: any) { log(`✗ Form list: ${e.message}`); errors++; }

      for (const form of forms) {
        log(`Downloading form: ${form.title}...`);
        try {
          const res = await fetchAssessmentForm(form.id);
          const full = res.data;
          let fieldCount = 0;
          (full.sections ?? []).forEach((sec: any) =>
            (sec.blocks ?? []).forEach((b: any) => { fieldCount += (b.fields ?? []).length; })
          );
          const db = await getDB();
          await saveForms(db, [full]);
          log(`  ✓ ${full.sections?.length ?? 0} sections, ${fieldCount} fields`);
        } catch (e: any) { log(`  ✗ Form ${form.id}: ${e.message}`); errors++; }
      }

      log('Downloading my assessments...');
      try {
        const res = await fetchMyAssessments();
        const db = await getDB();
        await saveAssessments(db, res.data ?? []);
        log(`✓ ${res.data?.length ?? 0} assessments saved`);
      } catch (e: any) { log(`✗ Assessments: ${e.message}`); errors++; }

      log(errors === 0 ? '✓ All data downloaded successfully!' : `⚠ Done with ${errors} error(s)`);
    } catch (e: any) {
      log(`✗ Unexpected error: ${e.message}`);
    } finally {
      setDownloading(false);
      loadStats();
    }
  };

  // ── Download single form ───────────────────
  const handleDownloadForm = async (formId: number, title: string) => {
    setDownloading(true);
    setShowLog(true);
    log(`Re-downloading: ${title}...`);
    try {
      const res = await fetchAssessmentForm(formId);
      const db = await getDB();
      await saveForms(db, [res.data]);
      let fieldCount = 0;
      (res.data.sections ?? []).forEach((sec: any) =>
        (sec.blocks ?? []).forEach((b: any) => { fieldCount += (b.fields ?? []).length; })
      );
      log(`✓ ${title} — ${res.data.sections?.length ?? 0} sections, ${fieldCount} fields`);
    } catch (e: any) { log(`✗ ${e.message}`); }
    finally { setDownloading(false); loadStats(); }
  };

  // ── Delete form ────────────────────────────
  const handleDeleteForm = (formId: number, title: string) => {
    Alert.alert('Delete Cached Form', `Remove "${title}" from local storage?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {const db = await getDB(); await  deleteForm(db, formId); loadStats(); } },
    ]);
  };

  // ── Sync Now ───────────────────────────────
  const handleSyncNow = async () => {
    setSyncing(true);
    setShowLog(true);
    setDownloadLog([]);
    log('─────────────────────────────────');
    try {
      const result = await processSyncQueue(msg => log(msg));
      if (result.failed === 0) {
        Alert.alert('✓ Sync Complete', `${result.synced} item(s) synced successfully.`);
      } else {
        Alert.alert('⚠ Sync Partial', `${result.synced} synced, ${result.failed} failed.\n\nCheck the activity log for details.`);
      }
    } catch (e: any) {
      log(`✗ Unexpected error: ${e.message}`);
      Alert.alert('Sync Error', e.message || 'Sync failed unexpectedly.');
    } finally {
      setSyncing(false);
      loadStats();
    }
  };

  // ── Clear cache ────────────────────────────
  const handleClearCache = () => setClearConfirm(true);

  const executeClearCache = async () => {
    setClearConfirm(false);
    const db = await getDB();
    await clearAllCache(db);
    loadStats();
    log('Cache cleared.');
    setShowLog(true);
  };

  if (loading) {
    return (
      <AppShell currentRole="assessor">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={Colors.teal} />
        </View>
      </AppShell>
    );
  }

  const s = stats ?? {};

  return (
    <AppShell currentRole="assessor">

      <ScrollView
        style={globalStyles.pageContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadStats(true)} tintColor={Colors.teal} />}
      >
        {/* ── PRIMARY ACTIONS ── */}
        <View style={S.actionRow}>
          <Pressable style={[S.primaryBtn, (downloading || syncing) && { opacity: 0.6 }]} onPress={handleDownloadAll} disabled={downloading || syncing}>
            {downloading ? <ActivityIndicator color={Colors.white} size="small" /> : <Ionicons name="cloud-download-outline" size={18} color={Colors.white} />}
            <Text style={S.primaryBtnText}>{downloading ? 'Downloading...' : 'Download All'}</Text>
          </Pressable>
          <Pressable style={[S.secondaryBtn, (syncing || downloading) && { opacity: 0.6 }]} onPress={handleSyncNow} disabled={syncing || downloading}>
            {syncing ? <ActivityIndicator color={Colors.teal} size="small" /> : <Ionicons name="sync-outline" size={18} color={Colors.teal} />}
            <Text style={S.secondaryBtnText}>{syncing ? 'Syncing...' : 'Sync Now'}</Text>
          </Pressable>
        </View>

        {/* ── CACHE STATUS ── */}
        <View style={[globalStyles.card, { padding: 0, marginBottom: 16 }]}>
          <View style={S.cardHeader}>
            <Text style={S.cardTitle}>What's on this device</Text>
            <Text style={S.cardSub}>Pull down to refresh</Text>
          </View>
          <View style={S.kpiGrid}>
            <KpiCell icon="layers-outline" label="Clusters" value={s.clusters} color={s.clusters > 0 ? Colors.green : Colors.gray} />
            <KpiCell icon="home-outline" label="Homestays" value={s.homestays} color={s.homestays > 0 ? Colors.green : Colors.gray} />
            <KpiCell icon="document-outline" label="Forms" value={s.forms} color={s.forms > 0 ? Colors.green : Colors.red} />
            <KpiCell icon="clipboard-outline" label="Assessments" value={s.assessments} color={s.assessments > 0 ? Colors.green : Colors.gray} />
          </View>
          {s.forms === 0 && (
            <View style={S.warningBox}>
              <Ionicons name="warning-outline" size={16} color={Colors.orange} />
              <Text style={S.warningText}>No forms downloaded. Tap "Download All" before going offline.</Text>
            </View>
          )}
        </View>

        {/* ── OFFLINE ASSESSMENTS ── */}
        <View style={[globalStyles.card, { padding: 0, marginBottom: 16 }]}>
          <View style={S.cardHeader}>
            <Text style={S.cardTitle}>Offline Assessments ({s.offlineDrafts ?? 0})</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {s.queueFailed > 0 && (
                <Pressable style={S.chipBtn} onPress={async () => { const db = await getDB(); await retryFailedQueue(db); loadStats(); }}>
                  <Text style={[S.chipBtnText, { color: Colors.orange }]}>Retry Failed</Text>
                </Pressable>
              )}
              <Pressable style={S.chipBtn} onPress={async () => { const db = await getDB(); await clearSyncedQueue(db); loadStats(); }}>
                <Text style={S.chipBtnText}>Clear Synced</Text>
              </Pressable>
            </View>
          </View>

          {/* Summary KPIs */}
          <View style={S.kpiGrid}>
            <KpiCell icon="create-outline" label="Drafts" value={s.offlineDrafts} color={s.offlineDrafts > 0 ? Colors.blue : Colors.gray} />
            <KpiCell icon="chatbubble-outline" label="Answers" value={s.offlineAnswers} color={s.offlineAnswers > 0 ? Colors.teal : Colors.gray} />
            <KpiCell icon="images-outline" label="Media" value={s.offlineMedia} color={s.offlineMedia > 0 ? Colors.orange : Colors.gray} />
            <KpiCell icon="time-outline" label="Pending" value={s.queuePending} color={s.queuePending > 0 ? Colors.orange : Colors.green} />
          </View>

          {/* Draft rows — each tappable for full detail */}
          {s.draftRows?.length === 0 ? (
            <View style={S.emptyMini}>
              <Ionicons name="checkmark-circle-outline" size={20} color={Colors.green} />
              <Text style={S.emptyMiniText}>No offline assessments — all synced</Text>
            </View>
          ) : (
            s.draftRows?.map((d: any, i: number) => {
              const step = d.sync_step ?? 0;
              const hasError = !!d.sync_error;
              const isLast = i === s.draftRows.length - 1;
              return (
                <Pressable
                  key={d.local_id}
                  style={[S.draftRow, isLast && { borderBottomWidth: 0 }]}
                  onPress={() => openDraftDetail(d)}
                >
                  {/* Left: icon + info */}
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <Ionicons
                        name={hasError ? 'alert-circle' : step === 5 ? 'checkmark-circle' : 'create'}
                        size={16}
                        color={hasError ? Colors.red : step === 5 ? Colors.green : Colors.blue}
                      />
                      <Text style={S.draftTitle} numberOfLines={1}>{d.homestay_name ?? 'Unknown Homestay'}</Text>
                    </View>

                    {/* Step progress bar */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 5 }}>
                      {[1, 2, 3, 4, 5].map(n => (
                        <View
                          key={n}
                          style={{
                            flex: 1, height: 4, borderRadius: 2,
                            backgroundColor: step >= n
                              ? (hasError && step === n - 1 ? Colors.red : Colors.teal)
                              : Colors.border,
                          }}
                        />
                      ))}
                    </View>
                    <Text style={S.draftStep}>
                      {STEP_LABELS[step] ?? `Step ${step}`}
                      {hasError ? ' — failed' : ''}
                    </Text>

                    <Text style={S.draftMeta}>
                      {d.answer_count} answers · {d.media_count} media ({d.media_pending ?? 0} pending) · {fmtDate(d.created_at)}
                    </Text>
                    {hasError && (
                      <Text style={S.draftError} numberOfLines={1}>✗ {d.sync_error}</Text>
                    )}
                  </View>

                  {/* Right: chevron + status */}
                  <View style={{ alignItems: 'flex-end', gap: 6, paddingLeft: 8 }}>
                    <View style={[S.statusPill, { backgroundColor: hasError ? Colors.redLight : step === 5 ? Colors.greenLight : Colors.blueLight }]}>
                      <Text style={[S.statusPillText, { color: hasError ? Colors.red : step === 5 ? Colors.green : Colors.blue }]}>
                        {hasError ? 'Failed' : step === 5 ? 'Done' : 'Offline'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={14} color={Colors.gray} />
                  </View>
                </Pressable>
              );
            })
          )}
        </View>

        {/* ── DOWNLOADED FORMS ── */}
        <View style={[globalStyles.card, { padding: 0, marginBottom: 16 }]}>
          <View style={S.cardHeader}>
            <Text style={S.cardTitle}>Downloaded Forms ({s.forms ?? 0})</Text>
          </View>
          {s.formRows?.length === 0 ? (
            <View style={S.emptyMini}>
              <Ionicons name="document-outline" size={20} color={Colors.grayLight} />
              <Text style={S.emptyMiniText}>No forms cached — tap Download All</Text>
            </View>
          ) : (
            s.formRows?.map((f: any, i: number) => (
              <View key={f.id} style={[S.formRow, i === s.formRows.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={S.formTitle}>{f.title}</Text>
                  <Text style={S.formMeta}>{f.version} · Cached {fmtDate(f.cached_at)}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable style={S.iconBtn} onPress={() => handleDownloadForm(f.id, f.title)} disabled={downloading}>
                    <Ionicons name="refresh-outline" size={16} color={Colors.teal} />
                  </Pressable>
                  <Pressable style={[S.iconBtn, { borderColor: Colors.redLight }]} onPress={() => handleDeleteForm(f.id, f.title)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.red} />
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

        {/* ── ACTIVITY LOG ── */}
        {showLog && downloadLog.length > 0 && (
          <View style={[globalStyles.card, { padding: 0, marginBottom: 16 }]}>
            <View style={S.cardHeader}>
              <Text style={S.cardTitle}>Activity Log</Text>
              <Pressable onPress={() => { setShowLog(false); setDownloadLog([]); }}>
                <Text style={{ fontSize: 12, color: Colors.gray }}>Clear</Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ padding: 14 }}>
              {downloadLog.map((line, i) => (
                <Text key={i} style={[
                  S.logLine,
                  line.includes('✓') && { color: Colors.green },
                  line.includes('✗') && { color: Colors.red },
                  line.includes('⚠') && { color: Colors.orange },
                ]}>
                  {line}
                </Text>
              ))}
            </ScrollView>
          </View>
        )}

        {/* ── DANGER ZONE ── */}
        <View style={[globalStyles.card, { padding: 16, borderColor: Colors.redLight, borderWidth: 1, marginBottom: 40 }]}>
          <Text style={[S.cardTitle, { color: Colors.red, marginBottom: 12 }]}>Danger Zone</Text>
          {clearConfirm ? (
            <View style={S.confirmBox}>
              <Text style={S.confirmText}>Remove all cached forms, homestays and assessments? Drafts and credentials are kept.</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pressable style={S.confirmCancelBtn} onPress={() => setClearConfirm(false)}>
                  <Text style={S.confirmCancelText}>Cancel</Text>
                </Pressable>
                <Pressable style={S.confirmDeleteBtn} onPress={executeClearCache}>
                  <Text style={S.confirmDeleteText}>Clear Cache</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <Pressable style={S.dangerBtn} onPress={handleClearCache}>
                <Ionicons name="trash-outline" size={16} color={Colors.red} />
                <Text style={S.dangerBtnText}>Clear All Cache</Text>
              </Pressable>
              <Text style={S.dangerNote}>
                Removes downloaded forms, homestays, clusters and assessments. Offline drafts and credentials are preserved.
              </Text>
            </>
          )}
        </View>
      </ScrollView>

      {/* ════════════════════════════════════════
          OFFLINE ASSESSMENT DETAIL MODAL
      ════════════════════════════════════════ */}
      <Modal
        visible={detailModal}
        transparent
        animationType="fade"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setDetailModal(false)}
      >
        <Pressable style={S.modalBackdrop} onPress={() => setDetailModal(false)} />
        <View style={S.modalWrapper} pointerEvents="box-none">
          <View style={S.modalSheet}>
            {/* Handle */}

            {/* Header */}
            <View style={S.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={S.modalTitle}>{draftDetail?.draft?.homestay_name ?? selectedDraft?.homestay_name ?? 'Offline Assessment'}</Text>
                <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 2 }}>
                  {draftDetail?.draft?.form_title ?? '—'} · {fmtDateShort(draftDetail?.draft?.created_at)}
                </Text>
              </View>
              <Pressable onPress={() => setDetailModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.gray} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 30 }}>
              {draftDetail && (
                <>
                  {/* Sync progress */}
                  <View style={{ marginBottom: 20 }}>
                    <Text style={S.detailSection}>Sync Progress</Text>
                    <View style={{ flexDirection: 'row', gap: 3, marginBottom: 6 }}>
                      {[1, 2, 3, 4, 5].map(n => {
                        const step = draftDetail.draft?.sync_step ?? 0;
                        const done = step >= n;
                        const errored = !!draftDetail.draft?.sync_error && step === n - 1;
                        return (
                          <View key={n} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: errored ? Colors.red : done ? Colors.teal : Colors.border }} />
                        );
                      })}
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 12, color: Colors.dark, fontWeight: '600' }}>
                        {STEP_LABELS[draftDetail.draft?.sync_step ?? 0]}
                      </Text>
                      <Text style={{ fontSize: 11, color: Colors.gray }}>
                        Step {draftDetail.draft?.sync_step ?? 0} / 5
                      </Text>
                    </View>
                    {draftDetail.draft?.sync_error && (
                      <View style={{ backgroundColor: Colors.redLight, borderRadius: 8, padding: 10, marginTop: 8 }}>
                        <Text style={{ fontSize: 12, color: Colors.red, fontWeight: '600' }}>Last error:</Text>
                        <Text style={{ fontSize: 12, color: Colors.red, marginTop: 2 }}>{draftDetail.draft.sync_error}</Text>
                      </View>
                    )}
                    {draftDetail.draft?.server_id && (
                      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, alignItems: 'center' }}>
                        <Ionicons name="checkmark-circle-outline" size={14} color={Colors.green} />
                        <Text style={{ fontSize: 12, color: Colors.green, fontWeight: '600' }}>
                          Created on server — ID #{draftDetail.draft.server_id}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* GPS */}
                  <View style={{ marginBottom: 20 }}>
                    <Text style={S.detailSection}>GPS Capture</Text>
                    {draftDetail.gps ? (
                      <View style={S.detailRow}>
                        <Ionicons name="location" size={14} color={Colors.green} />
                        <Text style={S.detailRowText}>
                          {Number(draftDetail.gps.lat).toFixed(5)}, {Number(draftDetail.gps.lng).toFixed(5)}
                          {'  '}·{'  '}
                          {draftDetail.gps.synced ? '✓ Synced' : 'Pending sync'}
                        </Text>
                      </View>
                    ) : (
                      <Text style={{ fontSize: 13, color: Colors.gray, fontStyle: 'italic' }}>No GPS captured</Text>
                    )}
                  </View>

                  {/* Answers */}
                  <View style={{ marginBottom: 20 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                      <Text style={S.detailSection}>Answers ({draftDetail.answers.length})</Text>
                      <Text style={{ fontSize: 12, color: Colors.teal, fontWeight: '600' }}>
                        {draftDetail.answers.filter((a: any) => a.synced).length} synced
                        {'  '}·{'  '}
                        {draftDetail.answers.filter((a: any) => !a.synced).length} pending
                      </Text>
                    </View>
                    {draftDetail.answers.length === 0 ? (
                      <Text style={{ fontSize: 13, color: Colors.gray, fontStyle: 'italic' }}>No answers saved yet</Text>
                    ) : (
                      draftDetail.answers.slice(0, 10).map((a: any, i: number) => (
                        <View key={i} style={[S.detailRow, { alignItems: 'flex-start' }]}>
                          <View style={[S.syncDot, { backgroundColor: a.synced ? Colors.green : Colors.orange, marginTop: 4 }]} />
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 11, color: Colors.gray }}>Field #{a.field_id}</Text>
                            <Text style={{ fontSize: 13, color: Colors.dark }} numberOfLines={2}>
                              {a.value ?? '—'}{a.score != null ? `  (score: ${a.score})` : ''}
                            </Text>
                          </View>
                        </View>
                      ))
                    )}
                    {draftDetail.answers.length > 10 && (
                      <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 4, fontStyle: 'italic' }}>
                        +{draftDetail.answers.length - 10} more answers
                      </Text>
                    )}
                  </View>

                  {/* Media */}
                  <View style={{ marginBottom: 20 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                      <Text style={S.detailSection}>Media Files ({draftDetail.media.length})</Text>
                      <Text style={{ fontSize: 12, color: Colors.teal, fontWeight: '600' }}>
                        {draftDetail.media.filter((m: any) => m.synced).length} synced
                        {'  '}·{'  '}
                        {draftDetail.media.filter((m: any) => !m.synced).length} pending
                      </Text>
                    </View>
                    {draftDetail.media.length === 0 ? (
                      <Text style={{ fontSize: 13, color: Colors.gray, fontStyle: 'italic' }}>No media captured</Text>
                    ) : (
                      draftDetail.media.map((m: any, i: number) => (
                        <View key={i} style={[S.detailRow, { alignItems: 'flex-start' }]}>
                          <Ionicons
                            name={m.synced ? 'checkmark-circle-outline' : m.sync_error ? 'alert-circle-outline' : 'cloud-upload-outline'}
                            size={16}
                            color={m.synced ? Colors.green : m.sync_error ? Colors.red : Colors.orange}
                            style={{ marginTop: 2 }}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 12, color: Colors.dark, fontWeight: '600' }}>
                              Field #{m.field_id} · {m.field_type}
                              {m.retry_count > 0 ? `  · ${m.retry_count} retries` : ''}
                            </Text>
                            <Text style={{ fontSize: 11, color: Colors.gray }} numberOfLines={1}>
                              {m.local_uri.split('/').pop()}
                            </Text>
                            {m.sync_error && (
                              <Text style={{ fontSize: 11, color: Colors.red, marginTop: 2 }} numberOfLines={2}>
                                ✗ {m.sync_error}
                              </Text>
                            )}
                          </View>
                        </View>
                      ))
                    )}
                  </View>

                  {/* Raw IDs for debugging */}
                  <View style={{ backgroundColor: Colors.bg, borderRadius: 8, padding: 12 }}>
                    <Text style={{ fontSize: 10, color: Colors.gray, fontWeight: '700', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>Debug Info</Text>
                    <Text style={{ fontSize: 11, color: Colors.dark, fontFamily: 'monospace' as any }}>
                      Local ID: {draftDetail.draft?.local_id?.slice(0, 16)}...{'\n'}
                      Server ID: {draftDetail.draft?.server_id ?? 'None yet'}{'\n'}
                      Assessor ID: {draftDetail.draft?.assessor_id}{'\n'}
                      Homestay ID: {draftDetail.draft?.homestay_id}{'\n'}
                      Form ID: {draftDetail.draft?.form_id}{'\n'}
                      Status: {draftDetail.draft?.status}{'\n'}
                      Created: {fmtDate(draftDetail.draft?.created_at)}
                    </Text>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

    </AppShell>
  );
}

// ─────────────────────────────────────────────
// SUB COMPONENTS
// ─────────────────────────────────────────────
const KpiCell = ({ icon, label, value, color }: any) => (
  <View style={S.kpiCell}>
    <Ionicons name={icon} size={20} color={color} />
    <Text style={[S.kpiVal, { color }]}>{value ?? 0}</Text>
    <Text style={S.kpiLabel}>{label}</Text>
  </View>
);

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const S = StyleSheet.create({
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  primaryBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.dark, paddingVertical: 14, borderRadius: 12 },
  primaryBtnText: { fontSize: 14, fontWeight: '700', color: Colors.white },
  secondaryBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.tealLight, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: Colors.teal },
  secondaryBtnText: { fontSize: 14, fontWeight: '700', color: Colors.teal },

  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  cardTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  cardSub: { fontSize: 11, color: Colors.gray },

  kpiGrid: { flexDirection: 'row', padding: 12, gap: 8 },
  kpiCell: { flex: 1, alignItems: 'center', gap: 4, backgroundColor: Colors.bg, borderRadius: 10, padding: 12 },
  kpiVal: { fontSize: 22, fontWeight: '900' },
  kpiLabel: { fontSize: 10, fontWeight: '600', color: Colors.gray, textAlign: 'center' },

  warningBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: Colors.orangeLight, padding: 12, margin: 12, borderRadius: 8 },
  warningText: { fontSize: 12, color: Colors.orange, fontWeight: '600', flex: 1 },

  // Draft rows
  draftRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  draftTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark, flex: 1 },
  draftStep: { fontSize: 11, color: Colors.teal, fontWeight: '600', marginBottom: 4 },
  draftMeta: { fontSize: 11, color: Colors.gray },
  draftError: { fontSize: 11, color: Colors.red, marginTop: 3 },

  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusPillText: { fontSize: 10, fontWeight: '700' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  syncDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8, flexShrink: 0 },

  formRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10 },
  formTitle: { fontSize: 14, fontWeight: '700', color: Colors.dark },
  formMeta: { fontSize: 11, color: Colors.gray, marginTop: 3 },
  iconBtn: { padding: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bg },

  logLine: { fontSize: 11, fontFamily: 'monospace' as any, color: Colors.dark, marginBottom: 4, lineHeight: 16 },

  emptyMini: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 16 },
  emptyMiniText: { fontSize: 13, color: Colors.gray },
  chipBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white },
  chipBtnText: { fontSize: 11, fontWeight: '700', color: Colors.gray },

  confirmBox:        { backgroundColor: Colors.redLight, borderRadius: 10, borderWidth: 1, borderColor: Colors.red, padding: 14 },
  confirmText:       { fontSize: 13, color: Colors.red, lineHeight: 18 },
  confirmCancelBtn:  { flex: 1, paddingVertical: 8, borderRadius: 7, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.white, alignItems: 'center' },
  confirmCancelText: { fontSize: 13, fontWeight: '600', color: Colors.dark },
  confirmDeleteBtn:  { flex: 1, paddingVertical: 8, borderRadius: 7, backgroundColor: Colors.red, alignItems: 'center' },
  confirmDeleteText: { fontSize: 13, fontWeight: '700', color: Colors.white },
  dangerBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: Colors.red, marginBottom: 10 },
  dangerBtnText: { fontSize: 13, fontWeight: '700', color: Colors.red },
  dangerNote: { fontSize: 12, color: Colors.gray, lineHeight: 18 },

  // Modal — correct pattern, no keyboard jump
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  modalWrapper: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalSheet: {
    backgroundColor: Colors.white, width: '100%', maxWidth: 600,
    borderRadius: 16,
    overflow: 'hidden',
    maxHeight: '90%',
  },
  modalHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: Colors.border, alignSelf: 'center', marginTop: 10, marginBottom: 4 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border, backgroundColor: Colors.bg },
  modalTitle: { fontSize: 15, fontWeight: '700', color: Colors.dark },

  detailSection: { fontSize: 12, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.bg },
  detailRowText: { fontSize: 13, color: Colors.dark, flex: 1 },
});