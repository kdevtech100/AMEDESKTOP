// ─────────────────────────────────────────────────────────
// cache.repo.ts (PC / ELECTRON VERSION)
// All read/write helpers for the local SQLite cache tables.
// Converted to async for WASM compatibility on desktop.
// ─────────────────────────────────────────────────────────

// ── CLUSTERS ─────────────────────────────────────────────
export const saveClusters = async (db: any, clusters: any[]) => {
  await db.runAsync('DELETE FROM cache_clusters');
  for (const c of clusters) {
    await db.runAsync(
      `INSERT OR REPLACE INTO cache_clusters
       (id, name, region, homestay_count, data_json, cached_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [c.id, c.name, c.region ?? null, c.homestay_count ?? 0,
       JSON.stringify(c), new Date().toISOString()]
    );
  }
};

export const getClusters = async (db: any): Promise<any[]> => {
  const rows = await db.getAllAsync('SELECT data_json FROM cache_clusters ORDER BY name ASC');
  return rows.map((r: any) => { try { return JSON.parse(r.data_json); } catch { return null; } }).filter(Boolean);
};

// ── HOMESTAYS ─────────────────────────────────────────────
export const saveHomestays = async (db: any, homestays: any[]) => {
  await db.runAsync('DELETE FROM cache_homestays');
  for (const h of homestays) {
    await db.runAsync(
      `INSERT OR REPLACE INTO cache_homestays
       (id, name, owner_name, cluster_id, cluster_name, village_name,
        status, latest_score, sync_status, data_json, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [h.id, h.name, h.owner_name, h.cluster_id ?? null, h.cluster_name ?? null,
       h.village_name ?? null, h.status ?? null, h.latest_score ?? 0,
       h.sync_status ?? 'synced', JSON.stringify(h), new Date().toISOString()]
    );
  }
};

export const getHomestays = async (db: any, clusterId?: number): Promise<any[]> => {
  const rows = clusterId
    ? await db.getAllAsync('SELECT data_json FROM cache_homestays WHERE cluster_id = ? ORDER BY name ASC', [clusterId])
    : await db.getAllAsync('SELECT data_json FROM cache_homestays ORDER BY name ASC');
  return rows.map((r: any) => { try { return JSON.parse(r.data_json); } catch { return null; } }).filter(Boolean);
};

// ── FORMS ─────────────────────────────────────────────────
export const saveForms = async (db: any, forms: any[]) => {
  for (const f of forms) {
    await db.runAsync(
      `INSERT OR REPLACE INTO cache_forms
       (id, title, version, target, data_json, cached_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [f.id, f.title, f.version ?? null, f.target ?? null,
       JSON.stringify(f), new Date().toISOString()]
    );
  }
};

export const getForms = async (db: any): Promise<any[]> => {
  const rows = await db.getAllAsync('SELECT data_json FROM cache_forms ORDER BY title ASC');
  return rows.map((r: any) => { try { return JSON.parse(r.data_json); } catch { return null; } }).filter(Boolean);
};

export const getForm = async (db: any, formId: number): Promise<any | null> => {
  const row = await db.getFirstAsync('SELECT data_json FROM cache_forms WHERE id = ?', [formId]);
  if (!row) return null;
  try { return JSON.parse(row.data_json); } catch { return null; }
};

export const deleteForm = async (db: any, formId: number) => {
  await db.runAsync('DELETE FROM cache_forms WHERE id = ?', [formId]);
};

export const clearForms = async (db: any) => {
  await db.runAsync('DELETE FROM cache_forms');
};

// ── ASSESSMENTS ───────────────────────────────────────────
export const saveAssessments = async (db: any, assessments: any[]) => {
  for (const a of assessments) {
    await db.runAsync(
      `INSERT OR REPLACE INTO cache_assessments
       (id, assessment_number, assessment_type, homestay_id, homestay_name,
        cluster_name, form_id, status, overall_score, score_band,
        sync_status, reassessment_flag, reassessment_reason, data_json, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.id, a.assessment_number, a.assessment_type, a.homestay_id,
       a.homestay_name, a.cluster_name, a.form_id, a.status,
       a.overall_score ?? 0, a.score_band ?? null, a.sync_status ?? 'synced',
       a.reassessment_flag ?? 0, a.reassessment_reason ?? null,
       JSON.stringify(a), new Date().toISOString()]
    );
  }
};

export const getAssessments = async (db: any): Promise<any[]> => {
  const rows = await db.getAllAsync('SELECT data_json FROM cache_assessments ORDER BY id DESC');
  return rows.map((r: any) => { try { return JSON.parse(r.data_json); } catch { return null; } }).filter(Boolean);
};

// ── OFFLINE CREDENTIALS ───────────────────────────────────
export const saveOfflineCredentials = async (
  db: any, userId: number, email: string,
  passwordHash: string, userJson: string, token: string
) => {
  await db.runAsync(
    `INSERT OR REPLACE INTO cache_store (key, data, cached_at)
     VALUES (?, ?, ?)`,
    [`offline_creds_${email.toLowerCase()}`,
     JSON.stringify({ userId, email, password_hash: passwordHash, user_json: userJson, token }),
     new Date().toISOString()]
  );
};

export const getOfflineCredentials = async (db: any, email: string): Promise<any | null> => {
  const row = await db.getFirstAsync(
    'SELECT data FROM cache_store WHERE key = ?',
    [`offline_creds_${email.toLowerCase()}`]
  );
  if (!row) return null;
  try { return JSON.parse(row.data); } catch { return null; }
};

// ── GENERIC OWNER / MISC CACHE ────────────────────────────
export const saveOwnerCache = async (db: any, key: string, data: any) => {
  await db.runAsync(
    `INSERT OR REPLACE INTO cache_store (key, data, cached_at) VALUES (?, ?, ?)`,
    [key, JSON.stringify(data), new Date().toISOString()]
  );
};

export const getOwnerCache = async (db: any, key: string): Promise<any | null> => {
  const row = await db.getFirstAsync('SELECT data FROM cache_store WHERE key = ?', [key]);
  if (!row) return null;
  try { return JSON.parse(row.data); } catch { return null; }
};

// ── OFFLINE ANSWERS ───────────────────────────────────────
export const upsertOfflineAnswer = async (
  db: any, assessmentId: string, fieldId: number, value: string, score?: number
) => {
  await db.runAsync(
    `INSERT OR REPLACE INTO offline_answers
     (assessment_id, field_id, value, score, synced)
     VALUES (?, ?, ?, ?, 0)`,
    [assessmentId, fieldId, value ?? '', score ?? null]
  );
};

export const getOfflineAnswers = async (db: any, assessmentId: string): Promise<any[]> => {
  return await db.getAllAsync(
    'SELECT field_id, value, score FROM offline_answers WHERE assessment_id = ?',
    [assessmentId]
  );
};

// ── OFFLINE GPS ───────────────────────────────────────────
export const saveOfflineGps = async (db: any, assessmentId: string, lat: number, lng: number) => {
  await db.runAsync(
    `INSERT OR REPLACE INTO offline_gps (assessment_id, lat, lng, captured_at, synced)
     VALUES (?, ?, ?, ?, 0)`,
    [assessmentId, lat, lng, new Date().toISOString()]
  );
};

export const getOfflineGps = async (db: any, assessmentId: string): Promise<any | null> => {
  return await db.getFirstAsync(
    'SELECT lat, lng, captured_at FROM offline_gps WHERE assessment_id = ? ORDER BY id DESC LIMIT 1',
    [assessmentId]
  );
};

// ── CACHE STATS (for sync page) ───────────────────────────
export const getCacheStats = async (db: any) => {
  const clusters     = (await db.getFirstAsync('SELECT COUNT(*) as n FROM cache_clusters') as any)?.n ?? 0;
  const homestays    = (await db.getFirstAsync('SELECT COUNT(*) as n FROM cache_homestays') as any)?.n ?? 0;
  const forms        = (await db.getFirstAsync('SELECT COUNT(*) as n FROM cache_forms') as any)?.n ?? 0;
  const assessments  = (await db.getFirstAsync('SELECT COUNT(*) as n FROM cache_assessments') as any)?.n ?? 0;
  const queuePending = (await db.getFirstAsync("SELECT COUNT(*) as n FROM sync_queue WHERE status = 'pending'") as any)?.n ?? 0;
  const queueFailed  = (await db.getFirstAsync("SELECT COUNT(*) as n FROM sync_queue WHERE status = 'failed'") as any)?.n ?? 0;
  const offlineDrafts  = (await db.getFirstAsync('SELECT COUNT(*) as n FROM offline_assessments WHERE synced = 0') as any)?.n ?? 0;
  const offlineAnswers = (await db.getFirstAsync('SELECT COUNT(*) as n FROM offline_answers WHERE synced = 0') as any)?.n ?? 0;
  const offlineMedia   = (await db.getFirstAsync('SELECT COUNT(*) as n FROM offline_media WHERE synced = 0') as any)?.n ?? 0;

  const formRows = await db.getAllAsync(
    'SELECT id, title, version, cached_at FROM cache_forms ORDER BY title ASC'
  ) as any[];

  const draftRows = await db.getAllAsync(
    'SELECT oa.local_id, oa.status, oa.created_at, oa.form_id, oa.sync_step, oa.sync_error, ch.name as homestay_name, ' +
    '(SELECT COUNT(*) FROM offline_answers WHERE assessment_id = oa.local_id) as answer_count, ' +
    '(SELECT COUNT(*) FROM offline_media WHERE assessment_id = oa.local_id) as media_count, ' +
    '(SELECT COUNT(*) FROM offline_media WHERE assessment_id = oa.local_id AND synced = 0) as media_pending ' +
    'FROM offline_assessments oa LEFT JOIN cache_homestays ch ON ch.id = oa.homestay_id ' +
    'WHERE oa.synced = 0 ORDER BY oa.created_at DESC'
  ) as any[];

  const queueRows = await db.getAllAsync(
    "SELECT id, type, endpoint, status, retry_count, created_at FROM sync_queue WHERE status != 'synced' ORDER BY created_at ASC LIMIT 50"
  ) as any[];

  return {
    clusters, homestays, forms, assessments,
    queuePending, queueFailed,
    offlineDrafts, offlineAnswers, offlineMedia,
    formRows, draftRows, queueRows,
  };
};

// ── CLEAR HELPERS ─────────────────────────────────────────
export const clearAllCache = async (db: any) => {
  await db.runAsync('DELETE FROM cache_clusters');
  await db.runAsync('DELETE FROM cache_homestays');
  await db.runAsync('DELETE FROM cache_forms');
  await db.runAsync('DELETE FROM cache_assessments');
  await db.runAsync("DELETE FROM cache_store WHERE key NOT LIKE 'offline_creds_%'");
};

export const clearSyncedQueue = async (db: any) => {
  await db.runAsync("DELETE FROM sync_queue WHERE status = 'synced'");
};

export const clearFailedQueue = async (db: any) => {
  await db.runAsync("DELETE FROM sync_queue WHERE status = 'failed'");
};

export const retryFailedQueue = async (db: any) => {
  await db.runAsync("UPDATE sync_queue SET status = 'pending', retry_count = 0 WHERE status = 'failed'");
};