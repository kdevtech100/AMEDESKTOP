/**
 * answers.repo.ts (PC / ELECTRON VERSION)
 * Write assessment answers to local SQLite.
 * 
 * PC Differences:
 * Converted all Sync SQLite methods to Async for Electron WASM compatibility.
 */
import * as SQLite from 'expo-sqlite';
import 'react-native-get-random-values';

export const upsertOfflineAnswer = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
  fieldId: number,
  value: string,
  score?: number,
) => {
  const id = `${assessmentId}_${fieldId}`;
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO offline_answers
     (id, assessment_id, field_id, value, score, synced, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       value = excluded.value,
       score = excluded.score,
       synced = 0,
       updated_at = excluded.updated_at`,
    [id, String(assessmentId), fieldId, value, score ?? null, now, now],
  );
};

export const getOfflineAnswers = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
): Promise<{ field_id: number; value: string; score?: number }[]> => {
  const rows = await db.getAllAsync<{ field_id: number; value: string; score: number | null }>(
    `SELECT field_id, value, score
     FROM offline_answers
     WHERE assessment_id = ?
     ORDER BY updated_at ASC`,
    [String(assessmentId)],
  );
  
  return rows.map(r => ({ field_id: r.field_id, value: r.value, score: r.score ?? undefined }));
};

export const getUnsyncedAnswers = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
): Promise<{ field_id: number; value: string; score?: number }[]> => {
  const rows = await db.getAllAsync<{ field_id: number; value: string; score: number | null }>(
    `SELECT field_id, value, score
     FROM offline_answers
     WHERE assessment_id = ? AND synced = 0`,
    [String(assessmentId)],
  );

  return rows.map(r => ({ field_id: r.field_id, value: r.value, score: r.score ?? undefined }));
};

export const markAnswersSynced = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
) => {
  await db.runAsync(
    'UPDATE offline_answers SET synced = 1 WHERE assessment_id = ?',
    [String(assessmentId)],
  );
};

// Save GPS capture locally
export const saveOfflineGps = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
  lat: number,
  lng: number,
) => {
  await db.runAsync(
    `INSERT OR REPLACE INTO offline_gps (assessment_id, lat, lng, captured_at, synced)
     VALUES (?, ?, ?, ?, 0)`,
    [String(assessmentId), lat, lng, new Date().toISOString()],
  );
};

export const getOfflineGps = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
) => {
  return await db.getFirstAsync<{ lat: number; lng: number; captured_at: string; synced: number }>(
    'SELECT lat, lng, captured_at, synced FROM offline_gps WHERE assessment_id = ?',
    [String(assessmentId)],
  );
};

export const markGpsSynced = async (db: SQLite.SQLiteDatabase, assessmentId: string | number) => {
  await db.runAsync('UPDATE offline_gps SET synced = 1 WHERE assessment_id = ?', [String(assessmentId)]);
};