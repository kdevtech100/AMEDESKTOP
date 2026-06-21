/**
 * training.service.ts
 * Training batch and participant management services
 */

import { apiRequest } from '../client';
import { uploadFormWithFile } from '../uploadWithProgress';

// ══════════════════════════════════════════════════════════════════
// TRAINING BATCHES
// ══════════════════════════════════════════════════════════════════

export const fetchTrainingBatches = () => apiRequest('/api/admin/training');

export const fetchTrainingBatch = (id: number | string) =>
  apiRequest(`/api/admin/training/${id}`);

export const createTrainingBatch = (data: Record<string, any>) =>
  apiRequest('/api/admin/training', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateTrainingBatch = (
  id: number | string,
  data: Record<string, any>
) =>
  apiRequest(`/api/admin/training/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const updateTrainingBatchStatus = (
  id: number | string,
  status: string
) =>
  apiRequest(`/api/admin/training/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

export const addTrainingParticipants = (
  batchId: number | string,
  homestayIds: number[]
) =>
  apiRequest(`/api/admin/training/${batchId}/participants`, {
    method: 'POST',
    body: JSON.stringify({ homestay_ids: homestayIds }),
  });

export const updateTrainingParticipant = (
  id: number,
  data: Record<string, any>
) =>
  apiRequest(`/api/admin/training/participant/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

// Used by the participant assign picker — returns all active homestays (flat list)
export const fetchAllHomestaysTraining = () =>
  apiRequest('/api/admin/homestays?per_page=500');

// ══════════════════════════════════════════════════════════════════
// TRAINING ATTENDANCE
// ══════════════════════════════════════════════════════════════════

export const downloadAttendanceTemplate = (batchId: number | string) =>
  apiRequest(`/api/admin/training/${batchId}/attendance-template`);

export const bulkUploadAttendance = (
  batchId: number | string,
  fileUri: string,
  fileName: string,
  mimeType: string
) =>
  uploadFormWithFile(
    `/api/admin/training/${batchId}/attendance`,
    {},
    { fieldName: 'file', uri: fileUri }
  );
