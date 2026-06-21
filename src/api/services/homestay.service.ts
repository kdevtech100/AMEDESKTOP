/**
 * homestay.service.ts
 * Homestay management services
 */

import { apiRequest } from '../client';
import { uploadFormWithFile } from '../uploadWithProgress';

// ══════════════════════════════════════════════════════════════════
// HOMESTAY CRUD
// ══════════════════════════════════════════════════════════════════

export const fetchClusterHomestays = (clusterId: number) =>
  apiRequest(`/api/admin/clusters/${clusterId}/homestays`);

export const createHomestay = (
  clusterId: number,
  data: {
    name: string;
    owner_name: string;
    village_id?: number | null;
    registration_number?: string;
    contact?: string;
    room_count?: number;
    operational_stage?: string;
    assessor_id?: number | null;
  }
) =>
  apiRequest(`/api/admin/clusters/${clusterId}/homestays`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const fetchClusterAssessments = (clusterId?: number) =>
  apiRequest(
    `/api/admin/cluster/assessments${clusterId ? `?cluster_id=${clusterId}` : ''}`
  );

export const updateHomestay = (id: number, data: any) =>
  apiRequest(`/api/admin/homestays/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

// ══════════════════════════════════════════════════════════════════
// BULK UPLOAD
// ══════════════════════════════════════════════════════════════════

export const bulkUploadHomestays = async (
  fileUri: string,
  fileName: string,
  mimeType: string
) => {
  return uploadFormWithFile(
    '/api/admin/bulk-upload/homestays',
    {}, // no extra text fields
    { fieldName: 'file', uri: fileUri }
  );
};

export const downloadBulkTemplate = () =>
  apiRequest('/api/admin/bulk-upload/template');

// ══════════════════════════════════════════════════════════════════
// ALL HOMESTAYS (with pagination support)
// ══════════════════════════════════════════════════════════════════

export const fetchAllHomestays = (params?: {
  search?: string;
  district?: string;
  cluster_id?: number;
  village_id?: number;
  assessor_id?: number;
  status?: string;
  sync_status?: string;
  score_band?: string;
  workflow_stage?: string;
  page?: number; // Backend will ignore for now
  per_page?: number; // Backend will ignore for now
}) => {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search);
  if (params?.district) query.append('district', params.district);
  if (params?.cluster_id) query.append('cluster_id', String(params.cluster_id));
  if (params?.village_id) query.append('village_id', String(params.village_id));
  if (params?.assessor_id)
    query.append('assessor_id', String(params.assessor_id));
  if (params?.status) query.append('status', params.status);
  if (params?.sync_status) query.append('sync_status', params.sync_status);
  if (params?.score_band) query.append('score_band', params.score_band);
  if (params?.workflow_stage)
    query.append('workflow_stage', params.workflow_stage);
  if (params?.page) query.append('page', String(params.page));
  if (params?.per_page) query.append('per_page', String(params.per_page));

  const qs = query.toString();
  return apiRequest(`/api/admin/homestays${qs ? `?${qs}` : ''}`);
};

export const fetchHomestayFilters = () =>
  apiRequest('/api/admin/homestays/filters');

export const updateHomestayStatus = (
  id: number,
  data: {
    status?: string;
    risk_level?: string;
    workflow_stage?: string;
    notes?: string;
  }
) =>
  apiRequest(`/api/admin/homestays/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const addHomestaySupport = (
  id: number,
  data: {
    action_point: string;
    action_owner?: string;
    due_date?: string;
  }
) =>
  apiRequest(`/api/admin/homestays/${id}/support-action`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const assignHomestayTraining = (
  id: number,
  data: {
    training_batch: string;
    mode?: string;
    start_date?: string;
    completion_requirement?: string;
  }
) =>
  apiRequest(`/api/admin/homestays/${id}/assign-training`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const fetchHomestayTimeline = (id: number) =>
  apiRequest(`/api/admin/homestays/${id}/timeline`);

export const fetchHomestay = (id: number) =>
  apiRequest(`/api/admin/homestays/${id}`);

export const fetchHomestaySupport = (id: number) =>
  apiRequest(`/api/admin/homestays/${id}/support-actions`);

export const fetchHomestayTraining = (id: number) =>
  apiRequest(`/api/admin/homestays/${id}/training`);

export const fetchHomestayProfile = (id: number) =>
  apiRequest(`/api/admin/homestays/${id}`);

export const fetchHomestayChangeRequests = (homestayId: number) =>
  apiRequest(`/api/admin/homestays/${homestayId}/change-requests`);

export const reviewHomestayChangeRequest = (
  homestayId: number,
  changeId: number,
  action: 'approve' | 'reject',
  note?: string
) =>
  apiRequest(
    `/api/admin/homestays/${homestayId}/change-requests/${changeId}/review`,
    {
      method: 'POST',
      body: JSON.stringify({ action, note }),
    }
  );

export const fetchAssessorHomestayChangeRequests = (homestayId: number) =>
  apiRequest(`/api/assessor/homestays/${homestayId}/change-requests`);

export const reviewAssessorHomestayChangeRequest = (
  homestayId: number,
  changeId: number,
  action: 'approve' | 'reject',
  note?: string
) =>
  apiRequest(
    `/api/assessor/homestays/${homestayId}/change-requests/${changeId}/review`,
    {
      method: 'POST',
      body: JSON.stringify({ action, note }),
    }
  );

export const updateHomestayProfile = (id: number, data: any) =>
  apiRequest(`/api/admin/homestays/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
