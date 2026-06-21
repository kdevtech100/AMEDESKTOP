// schema.ts

export const initSchema = async (db: any) => {
  await db.execAsync(`

    -- ── SYNC QUEUE ────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS sync_queue (
      id           TEXT PRIMARY KEY NOT NULL,
      type         TEXT,
      endpoint     TEXT,
      method       TEXT,
      payload      TEXT,
      file_paths   TEXT,
      status       TEXT DEFAULT 'pending',
      retry_count  INTEGER DEFAULT 0,
      created_at   TEXT
    );

    -- ── CACHED CLUSTERS ───────────────────────────────────────
    CREATE TABLE IF NOT EXISTS cache_clusters (
      id             INTEGER PRIMARY KEY,
      name           TEXT,
      region         TEXT,
      homestay_count INTEGER DEFAULT 0,
      data_json      TEXT,
      cached_at      TEXT
    );

    -- ── CACHED HOMESTAYS ──────────────────────────────────────
    CREATE TABLE IF NOT EXISTS cache_homestays (
      id               INTEGER PRIMARY KEY,
      name             TEXT,
      owner_name       TEXT,
      cluster_id       INTEGER,
      cluster_name     TEXT,
      village_name     TEXT,
      status           TEXT,
      latest_score     REAL DEFAULT 0,
      sync_status      TEXT DEFAULT 'synced',
      data_json        TEXT,
      cached_at        TEXT
    );

    -- ── CACHED ASSESSMENT FORMS ───────────────────────────────
    -- Stores full form JSON (sections/blocks/fields) for offline use
    CREATE TABLE IF NOT EXISTS cache_forms (
      id          INTEGER PRIMARY KEY,
      title       TEXT,
      version     TEXT,
      target      TEXT,
      data_json   TEXT,
      cached_at   TEXT
    );

    -- ── CACHED ASSESSMENTS ────────────────────────────────────
    CREATE TABLE IF NOT EXISTS cache_assessments (
      id                  INTEGER PRIMARY KEY,
      assessment_number   TEXT,
      assessment_type     TEXT,
      homestay_id         INTEGER,
      homestay_name       TEXT,
      cluster_name        TEXT,
      form_id             INTEGER,
      status              TEXT,
      overall_score       REAL DEFAULT 0,
      score_band          TEXT,
      sync_status         TEXT DEFAULT 'synced',
      reassessment_flag   INTEGER DEFAULT 0,
      reassessment_reason TEXT,
      data_json           TEXT,
      cached_at           TEXT
    );

    -- ── OFFLINE ASSESSMENTS (created while device offline) ────
    -- sync_step tracks exactly where sync got to so it can resume:
    --   0 = not started
    --   1 = created on server (server_id stored)
    --   2 = answers uploaded
    --   3 = gps uploaded
    --   4 = media uploaded
    --   5 = submitted (if applicable)
    CREATE TABLE IF NOT EXISTS offline_assessments (
      local_id        TEXT PRIMARY KEY,
      server_id       INTEGER,
      assessor_id     INTEGER,
      homestay_id     INTEGER,
      form_id         INTEGER,
      assessment_type TEXT,
      visit_mode      TEXT,
      status          TEXT DEFAULT 'Draft',
      created_at      TEXT,
      synced          INTEGER DEFAULT 0,
      sync_step       INTEGER DEFAULT 0,
      sync_error      TEXT
    );

    -- ── OFFLINE GPS ───────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS offline_gps (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      assessment_id TEXT NOT NULL,
      lat           REAL NOT NULL,
      lng           REAL NOT NULL,
      captured_at   TEXT NOT NULL,
      synced        INTEGER DEFAULT 0
    );

    -- ── OFFLINE ANSWERS ───────────────────────────────────────
    -- id is assessmentId_fieldId (TEXT) so answers.repo can upsert
    -- by composite key without AUTOINCREMENT conflicts.
    CREATE TABLE IF NOT EXISTS offline_answers (
      id            TEXT PRIMARY KEY NOT NULL,
      assessment_id TEXT NOT NULL,
      field_id      INTEGER NOT NULL,
      value         TEXT,
      score         REAL,
      synced        INTEGER DEFAULT 0,
      created_at    TEXT,
      updated_at    TEXT
    );

    -- ── OFFLINE MEDIA ─────────────────────────────────────────
    -- sync_error column included to match media.repo.ts
    CREATE TABLE IF NOT EXISTS offline_media (
      id            TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL,
      field_id      INTEGER NOT NULL,
      field_type    TEXT NOT NULL,
      local_uri     TEXT NOT NULL,
      remote_url    TEXT,
      gps_lat       REAL,
      gps_lng       REAL,
      captured_at   TEXT NOT NULL,
      synced        INTEGER DEFAULT 0,
      retry_count   INTEGER DEFAULT 0,
      sync_error    TEXT
    );

    -- ── GENERIC KEY-VALUE STORE ───────────────────────────────
    -- Used for offline credentials, owner cache, misc
    CREATE TABLE IF NOT EXISTS cache_store (
      key       TEXT PRIMARY KEY,
      data      TEXT NOT NULL,
      cached_at TEXT NOT NULL
    );

  `);
};