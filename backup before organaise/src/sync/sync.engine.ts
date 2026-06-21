import { SQLiteDatabase } from 'expo-sqlite';
import { apiRequest } from '../api/client';
import { uploadWithProgress } from '../api/uploadWithProgress';
import { getDB } from '../db'; // Use the async getter
import { getUnsyncedAnswers, markAnswersSynced, markGpsSynced } from '../db/answers.repo';
import { getPendingMedia, markMediaRetry, markMediaSynced } from '../db/media.repo';
import { getPendingQueue } from '../db/queue.repo';

// ── SYNC STEPS (Keep as constants) ───────────────────────────
const STEP_NONE       = 0;
const STEP_CREATED    = 1;
const STEP_ANSWERS    = 2;
const STEP_GPS        = 3;
const STEP_MEDIA      = 4;
const STEP_SUBMITTED  = 5;

// ── ASYNC HELPERS ─────────────────────────────────────────────
const setStep = async (db: SQLiteDatabase, localId: string, step: number, error?: string) => {
  await db.runAsync(
    'UPDATE offline_assessments SET sync_step = ?, sync_error = ? WHERE local_id = ?',
    [step, error ?? null, localId],
  );
};

export interface SyncResult {
  total:   number;
  synced:  number;
  failed:  number;
  skipped: number;
  log:     string[];
}

// ── Main Entry Point (PC Logic) ───────────────────────────────
export const processSyncQueue = async (
  onLog?: (msg: string) => void,
): Promise<SyncResult> => {
  const result: SyncResult = { total: 0, synced: 0, failed: 0, skipped: 0, log: [] };
  const database = await getDB(); // Initialize DB once for the whole process

  const log = (msg: string) => {
    result.log.push(msg);
    onLog?.(msg);
  };

  log('Starting sync...');

  // Pass the database instance into the passes
  await _syncOfflineAssessments(database, result, log);
  await _syncQueueItems(database, result, log);

  const summary = `Done — ${result.synced} synced, ${result.failed} failed, ${result.skipped} skipped`;
  log(result.failed > 0 ? `⚠ ${summary}` : `✓ ${summary}`);

  return result;
};

// ── PASS 1: Offline Assessments ──────────────────────────────
const _syncOfflineAssessments = async (
  db: SQLiteDatabase,
  result: SyncResult,
  log: (msg: string) => void,
) => {
  let drafts: any[] = [];
  try {
    drafts = await db.getAllAsync(
      'SELECT * FROM offline_assessments WHERE synced = 0 ORDER BY created_at ASC',
    );
  } catch {
    log('  (offline_assessments table not ready)');
    return;
  }

  if (drafts.length === 0) {
    log('  No offline assessments to sync');
    return;
  }

  log(`  Found ${drafts.length} offline assessment(s)`);
  result.total += drafts.length;

  for (const draft of drafts) {
    const shortId = draft.local_id.slice(0, 8).toUpperCase();
    const label   = `Assessment ${shortId}`;
    const step    = draft.sync_step ?? STEP_NONE;
    log(`  Syncing ${label} (resuming from step ${step})...`);

    try {
      let serverId: number = draft.server_id;

      // ── STEP 1: Create on server ───────────────────────────
      if (step < STEP_CREATED) {
        log(`    → [Step 1] Creating on server...`);
        const res = await apiRequest('/api/assessor/assessments', {
          method: 'POST',
          body: JSON.stringify({
            form_id:         draft.form_id,
            homestay_id:     draft.homestay_id,
            assessment_type: draft.assessment_type,
            visit_mode:      draft.visit_mode,
          }),
        });
        serverId = res?.data?.id;
        if (!serverId) throw new Error('Server did not return an assessment ID');

        await db.runAsync(
          'UPDATE offline_assessments SET server_id = ?, sync_step = ? WHERE local_id = ?',
          [serverId, STEP_CREATED, draft.local_id],
        );
        log(`    ✓ Created — server ID: ${serverId}`);
      } else {
        log(`    ↷ [Step 1] Already created — server ID: ${serverId}`);
      }

      // ── STEP 2: Answers ────────────────────────────────────
      if (step < STEP_ANSWERS) {
        const answers = await getUnsyncedAnswers(db, draft.local_id);
        if (answers.length > 0) {
          log(`    → [Step 2] Uploading ${answers.length} answers...`);
          await apiRequest(`/api/assessor/assessments/${serverId}/answers`, {
            method: 'POST',
            body: JSON.stringify({ answers }),
          });
          await markAnswersSynced(db, draft.local_id);
          log(`    ✓ ${answers.length} answers uploaded`);
        } else {
          log(`    ↷ [Step 2] No answers to upload`);
        }
        await setStep(db, draft.local_id, STEP_ANSWERS);
      } else {
        log(`    ↷ [Step 2] Answers already synced`);
      }

      // ── STEP 3: GPS ────────────────────────────────────────
      if (step < STEP_GPS) {
        const gps = await db.getFirstAsync(
          'SELECT lat, lng FROM offline_gps WHERE assessment_id = ? AND synced = 0 ORDER BY id DESC LIMIT 1',
          [draft.local_id],
        ) as any;
        if (gps) {
          log(`    → [Step 3] Uploading GPS (${Number(gps.lat).toFixed(4)}, ${Number(gps.lng).toFixed(4)})...`);
          await apiRequest(`/api/assessor/assessments/${serverId}/gps`, {
            method: 'POST',
            body: JSON.stringify({ lat: gps.lat, lng: gps.lng }),
          });
          await markGpsSynced(db, draft.local_id);
          log(`    ✓ GPS uploaded`);
        } else {
          log(`    ↷ [Step 3] No GPS to upload`);
        }
        await setStep(db, draft.local_id, STEP_GPS);
      } else {
        log(`    ↷ [Step 3] GPS already synced`);
      }

      // ── STEP 4: Media ──────────────────────────────────────
      {
        const mediaItems = await getPendingMedia(db, draft.local_id);
        if (mediaItems.length > 0) {
          log(`    → [Step 4] Uploading ${mediaItems.length} pending media file(s)...`);
          let mediaOk = 0;
          for (const m of mediaItems) {
            try {
              log(`      → File ${m.id.slice(0, 8)} (field ${m.field_id}, retry ${m.retry_count})...`);
              const res = await uploadWithProgress(
                `/api/assessor/assessments/${serverId}/media`,
                { field_id: String(m.field_id), field_type: m.field_type },
                [m.local_uri],
              );
              await markMediaSynced(db, m.id, res?.data?.url ?? '');
              mediaOk++;
              log(`      ✓ File uploaded`);
            } catch (mediaErr: any) {
              await markMediaRetry(db, m.id, mediaErr?.message ?? 'Upload failed');
              log(`      ✗ File failed (retry ${(m.retry_count ?? 0) + 1}): ${mediaErr?.message}`);
            }
          }
          log(`    ✓ ${mediaOk}/${mediaItems.length} media files uploaded`);

          const stillPending = await getPendingMedia(db, draft.local_id);
          if (stillPending.length === 0) {
            await setStep(db, draft.local_id, STEP_MEDIA);
          } else {
            throw new Error(`${stillPending.length} media file(s) still pending — will retry next sync`);
          }
        } else {
          if (step < STEP_MEDIA) await setStep(db, draft.local_id, STEP_MEDIA);
          log(`    ↷ [Step 4] No pending media`);
        }
      }

      // ── STEP 5: Submit ─────────────────────────────────────
      if (draft.status === 'submitted_offline' && step < STEP_SUBMITTED) {
        log(`    → [Step 5] Submitting assessment...`);
        await apiRequest(`/api/assessor/assessments/${serverId}/submit`, {
          method: 'POST',
        });
        await setStep(db, draft.local_id, STEP_SUBMITTED);
        log(`    ✓ Submitted`);
      } else if (step >= STEP_SUBMITTED) {
        log(`    ↷ [Step 5] Already submitted`);
      }

      // ── Final Synced Flag ──────────────────────────────────
      await db.runAsync(
        'UPDATE offline_assessments SET synced = 1, sync_error = NULL WHERE local_id = ?',
        [draft.local_id],
      );
      log(`  ✓ ${label} fully synced`);
      result.synced++;

    } catch (e: any) {
      await setStep(db, draft.local_id, draft.sync_step ?? STEP_NONE, e?.message ?? 'Unknown error');
      log(`  ✗ ${label} failed: ${e?.message ?? 'Unknown error'}`);
      result.failed++;
    }
  }
};

// ── PASS 2: Queue Items ──────────────────────────────────────
const _syncQueueItems = async (
  db: SQLiteDatabase,
  result: SyncResult,
  log: (msg: string) => void,
) => {
  let items: any[] = [];
  try {
    items = await getPendingQueue(db);
  } catch { return; }

  if (items.length === 0) {
    log('  No queued items to sync');
    return;
  }

  log(`  Found ${items.length} queued item(s)`);
  result.total += items.length;

  for (const item of items) {
    const label = `Queue ${item.id?.slice?.(0, 8) ?? item.id}`;
    log(`  Syncing ${label} (${item.type || item.endpoint})...`);

    try {
      const payload = JSON.parse(item.payload   || '{}');
      const files   = JSON.parse(item.file_paths || '[]');

      if (files.length > 0) {
        log(`    → Uploading ${files.length} file(s)...`);
        await uploadWithProgress(item.endpoint, payload, files);
      } else {
        await apiRequest(item.endpoint, {
          method: item.method || 'POST',
          body:   JSON.stringify(payload),
        });
      }

      await db.runAsync("UPDATE sync_queue SET status = 'synced' WHERE id = ?", [item.id]);
      log(`  ✓ ${label} synced`);
      result.synced++;

    } catch (e: any) {
      const retry = (item.retry_count ?? 0) + 1;
      await db.runAsync(
        'UPDATE sync_queue SET retry_count = ?, status = ? WHERE id = ?',
        [retry, retry > 3 ? 'failed' : 'pending', item.id],
      );
      log(`  ✗ ${label} failed (retry ${retry}): ${e?.message ?? 'Unknown error'}`);
      result.failed++;
    }
  }
};