/**
 * media.repo.ts (PC / ELECTRON VERSION)
 * Handles tracking media files in the offline_media table for sync replay.
 * 
 * PC Differences:
 * 1. expo-file-system is removed. PC apps use the direct file paths or 
 *    browser Blobs provided by the file picker, so we don't need to copy 
 *    them to a sandboxed DocumentDirectory.
 * 2. SQLite 'Sync' methods are converted to 'Async' for Electron compatibility.
 */
import * as SQLite from 'expo-sqlite';
import 'react-native-get-random-values';
import { v4 as uuid } from 'uuid';

// We keep the constant format for compatibility, but don't use it for native file movement
const MEDIA_DIR = `offline_media/`;

// Ensure the offline media folder exists (Mocked for PC)
export const ensureMediaDir = async () => {
  // On PC, we don't manage native file system folders through Expo.
  // The user's selected file path is already permanent on their hard drive.
  return Promise.resolve();
};

/**
 * Record media in offline_media and return the URI.
 */
export const saveMediaOffline = async (
  db: SQLite.SQLiteDatabase,
  params: {
    assessmentId: string | number;
    fieldId: number;
    fieldType: string;       // 'Live Photo' | 'GPS + Photo' | 'Video Walkthrough' | 'Audio Note'
    tempUri: string;         // URI returned by ImagePicker / PC file selector
    gpsLat?: number;
    gpsLng?: number;
  },
): Promise<string> => {
  await ensureMediaDir();

  const id = uuid();
  
  // On PC, we skip the FileSystem.copyAsync step.
  // The tempUri is a path on the computer or a persistent Blob URI,
  // so we just track that directly.
  const permanentUri = params.tempUri;

  // Record in DB (Swapped to runAsync)
  await db.runAsync(
    `INSERT INTO offline_media
     (id, assessment_id, field_id, field_type, local_uri, gps_lat, gps_lng,
      captured_at, synced, retry_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
    [
      id,
      String(params.assessmentId),
      params.fieldId,
      params.fieldType,
      permanentUri,
      params.gpsLat ?? null,
      params.gpsLng ?? null,
      new Date().toISOString(),
    ],
  );

  return permanentUri;
};

/**
 * Get all unsynced media for a given assessment.
 */
export const getPendingMedia = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
) => {
  // Swapped to getAllAsync
  return await db.getAllAsync<{
    id: string;
    field_id: number;
    field_type: string;
    local_uri: string;
    gps_lat: number | null;
    gps_lng: number | null;
    retry_count: number;
  }>(
    `SELECT id, field_id, field_type, local_uri, gps_lat, gps_lng, retry_count
     FROM offline_media
     WHERE assessment_id = ? AND synced = 0
     ORDER BY captured_at ASC`,
    [String(assessmentId)],
  );
};

/**
 * Get all media for a given assessment (for UI display in draft resume).
 */
export const getMediaForAssessment = async (
  db: SQLite.SQLiteDatabase,
  assessmentId: string | number,
) => {
  // Swapped to getAllAsync
  return await db.getAllAsync<{
    id: string;
    field_id: number;
    field_type: string;
    local_uri: string;
    remote_url: string | null;
    synced: number;
  }>(
    `SELECT id, field_id, field_type, local_uri, remote_url, synced
     FROM offline_media
     WHERE assessment_id = ?
     ORDER BY captured_at ASC`,
    [String(assessmentId)],
  );
};

/**
 * Mark a media item as synced and record the server URL.
 */
export const markMediaSynced = async (
  db: SQLite.SQLiteDatabase,
  id: string,
  remoteUrl: string,
) => {
  // Swapped to runAsync
  await db.runAsync(
    'UPDATE offline_media SET synced = 1, remote_url = ?, sync_error = NULL WHERE id = ?',
    [remoteUrl, id],
  );
};

/**
 * Increment retry count and optionally record an error.
 */
export const markMediaRetry = async (
  db: SQLite.SQLiteDatabase,
  id: string,
  error?: string,
) => {
  // Swapped to runAsync
  await db.runAsync(
    'UPDATE offline_media SET retry_count = retry_count + 1, sync_error = ? WHERE id = ?',
    [error ?? null, id],
  );
};

/**
 * Delete DB record after successful upload
 */
export const deleteLocalMedia = async (
  db: SQLite.SQLiteDatabase,
  id: string,
  localUri: string,
) => {
  // On PC, we do not forcefully delete files off the user's hard drive 
  // for safety reasons. We only delete the DB record so it stops syncing.
  await db.runAsync('DELETE FROM offline_media WHERE id = ?', [id]);
};