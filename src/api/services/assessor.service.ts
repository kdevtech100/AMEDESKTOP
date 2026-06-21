/**
 * assessor.service.ts
 * Assessor-specific services (assessor operations, assessments, journeys)
 */

import { apiRequest } from '../client';
import { uploadFormWithFile } from '../uploadWithProgress';

// ══════════════════════════════════════════════════════════════════
// ASSESSOR MANAGEMENT
// ══════════════════════════════════════════════════════════════════

export const deactivateAssessor = (id: number) =>
  apiRequest(`/api/admin/assessors/${id}`, { method: 'DELETE' });

export const fetchAssessors = (params?: {
  search?: string;
  status?: string;
  cluster_id?: number;
  specialization?: string;
  page?: number;
  per_page?: number;
}) => {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search);
  if (params?.status) query.append('status', params.status);
  if (params?.cluster_id) query.append('cluster_id', String(params.cluster_id));
  if (params?.specialization)
    query.append('specialization', params.specialization);
  if (params?.page) query.append('page', String(params.page));
  if (params?.per_page) query.append('per_page', String(params.per_page));
  const qs = query.toString();
  return apiRequest(`/api/admin/assessors${qs ? `?${qs}` : ''}`);
};

export const fetchAssessorProfile = (id: number) =>
  apiRequest(`/api/admin/assessors/${id}`);

export const updateAssessor = (
  id: number,
  data: {
    name?: string;
    email?: string;
    phone?: string;
    specialization?: string;
    experience?: string;
    bio?: string;
  }
) =>
  apiRequest(`/api/admin/assessors/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const suspendAssessor = (id: number) =>
  apiRequest(`/api/admin/assessors/${id}/suspend`, {
    method: 'PUT',
  });

export const reassignAssessorCluster = (id: number, clusterId: number) =>
  apiRequest(`/api/admin/assessors/${id}/reassign-cluster`, {
    method: 'PUT',
    body: JSON.stringify({ cluster_id: clusterId }),
  });

export const createAssessor = async (data: {
  name: string;
  email: string;
  phone?: string;
  cluster_id?: string | null;
  specialization?: string;
  experience?: string;
  bio?: string;
  photoUri?: string | null;
}) => {
  const fields: Record<string, string> = {
    name: data.name,
    email: data.email,
  };
  if (data.phone) fields['phone'] = data.phone;
  if (data.cluster_id) fields['cluster_id'] = data.cluster_id;
  if (data.specialization) fields['specialization'] = data.specialization;
  if (data.experience) fields['experience'] = data.experience;
  if (data.bio) fields['bio'] = data.bio;

  const fileField = data.photoUri
    ? { fieldName: 'photo', uri: data.photoUri }
    : undefined;

  return uploadFormWithFile('/api/admin/assessors', fields, fileField);
};

// ══════════════════════════════════════════════════════════════════
// ASSESSOR GATEWAY (New Assessment)
// ══════════════════════════════════════════════════════════════════

export const fetchAssessorClusters = () =>
  apiRequest('/api/assessor/clusters');

export const fetchAssessorHomestays = (params?: {
  cluster_id?: number;
  form_id?: number;
  assessment_status?: string;
  training_status?: string;
  homestay_status?: string;
  search?: string;
  page?: number;
  per_page?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.cluster_id) q.append('cluster_id', String(params.cluster_id));
  if (params?.form_id) q.append('form_id', String(params.form_id));
  if (params?.assessment_status)
    q.append('assessment_status', params.assessment_status);
  if (params?.training_status)
    q.append('training_status', params.training_status);
  if (params?.homestay_status)
    q.append('homestay_status', params.homestay_status);
  if (params?.search) q.append('search', params.search);
  if (params?.page) q.append('page', String(params.page));
  if (params?.per_page) q.append('per_page', String(params.per_page));
  const qs = q.toString();
  return apiRequest(`/api/assessor/homestays${qs ? `?${qs}` : ''}`);
};

export const fetchAssessorForms = () => apiRequest('/api/assessor/forms');

// ══════════════════════════════════════════════════════════════════
// ASSESSOR ASSESSMENT LIFECYCLE
// ══════════════════════════════════════════════════════════════════

export const createAssessment = (data: {
  form_id: number;
  homestay_id: number;
  assessment_type?: string;
  visit_mode?: string;
}) =>
  apiRequest('/api/assessor/assessments', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const saveAssessmentAnswers = (
  id: number,
  answers: {
    field_id: number;
    value?: string;
    score?: number;
  }[]
) =>
  apiRequest(`/api/assessor/assessments/${id}/answers`, {
    method: 'POST',
    body: JSON.stringify({ answers }),
  });

export const saveAssessmentGps = (id: number, lat: number, lng: number) =>
  apiRequest(`/api/assessor/assessments/${id}/gps`, {
    method: 'POST',
    body: JSON.stringify({ lat, lng }),
  });

export const uploadAssessmentMedia = (
  assessmentId: number,
  fileUri: string,
  fieldId?: number,
  gpsLat?: number,
  gpsLng?: number
) => {
  const fields: Record<string, string> = {};
  if (fieldId) fields['field_id'] = String(fieldId);
  if (gpsLat) fields['gps_lat'] = String(gpsLat);
  if (gpsLng) fields['gps_lng'] = String(gpsLng);

  return uploadFormWithFile(
    `/api/assessor/assessments/${assessmentId}/media`,
    fields,
    { fieldName: 'file', uri: fileUri }
  );
};

export const submitAssessmentFinal = (
  id: number,
  data: {
    recommendation?: string;
    assessor_notes?: string;
    owner_present?: string;
    visit_mode?: string;
    assessment_type?: string;
  }
) =>
  apiRequest(`/api/assessor/assessments/${id}/submit`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const saveAssessmentDraft = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}/draft`, {
    method: 'PUT',
  });

export const fetchAssessmentDraft = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}/draft`);

export const deleteAssessmentDraft = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}`, {
    method: 'DELETE',
  });

// ══════════════════════════════════════════════════════════════════
// ASSESSOR MY ASSESSMENTS
// ══════════════════════════════════════════════════════════════════

export const fetchMyAssessments = (params?: {
  status?: string;
  page?: number;
  training_batch?: string;
  location?: string;
  date_from?: string;
  date_to?: string;
  per_page?: number;
}) => {
  const query = new URLSearchParams();
  if (params?.status) query.append('status', params.status);
  if (params?.page) query.append('page', String(params.page));
  if (params?.training_batch)
    query.append('training_batch', params.training_batch);
  if (params?.location) query.append('location', params.location);
  if (params?.date_from) query.append('date_from', params.date_from);
  if (params?.date_to) query.append('date_to', params.date_to);
  if (params?.per_page) query.append('per_page', String(params.per_page));
  const qs = query.toString();
  return apiRequest(`/api/assessor/assessments${qs ? `?${qs}` : ''}`);
};

export const fetchAssessmentDetail = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}`);

export const fetchAssessmentView = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}/view`);

// ══════════════════════════════════════════════════════════════════
// ASSESSOR SELF-PROFILE
// ══════════════════════════════════════════════════════════════════

export const fetchAssessorMe = () => apiRequest('/api/assessor/me');

export const updateAssessorMe = (data: {
  name?: string;
  phone?: string;
  specialization?: string;
  experience?: string;
  bio?: string;
}) =>
  apiRequest('/api/assessor/me', {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const uploadAssessorPhoto = (assessorId: number, photoUri: string) =>
  uploadFormWithFile(
    `/api/assessor/photo`,
    { assessor_id: String(assessorId) },
    { fieldName: 'photo', uri: photoUri }
  );

// ══════════════════════════════════════════════════════════════════
// ASSESSOR DASHBOARD
// ══════════════════════════════════════════════════════════════════

export const fetchAssessorDashboard = () =>
  apiRequest('/api/assessor/dashboard');

// ══════════════════════════════════════════════════════════════════
// ASSESSOR JOURNEYS (6-Month Support)
// ══════════════════════════════════════════════════════════════════

export const fetchAssessorJourneys = () => apiRequest('/api/assessor/journeys');

export const fetchJourneyDetail = (homestayId: number) =>
  apiRequest(`/api/assessor/journeys/${homestayId}`);

export const fetchAssessorOwnerMessages = (homestayId: number) =>
  apiRequest(`/api/assessor/journeys/${homestayId}/messages`);

export const logMentorVisit = (
  homestayId: number,
  data: {
    visit_date: string;
    mode: string;
    objective?: string;
    improvements?: string;
    next_steps?: string;
    escalation?: string;
    owner_present?: number;
  }
) =>
  apiRequest(`/api/assessor/journeys/${homestayId}/log`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const createAssessorAction = (
  homestayId: number,
  data: {
    action_point: string;
    action_type?: string;
    action_owner: 'admin' | 'assessor' | 'owner';
    due_date?: string;
  }
) =>
  apiRequest(`/api/assessor/journeys/${homestayId}/actions`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateAssessorActionStatus = (actionId: number, status: string) =>
  apiRequest(`/api/assessor/journeys/actions/${actionId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

export const fetchAssessorHomestayById = (id: number) =>
  apiRequest(`/api/assessor/homestays/${id}`);

export const fetchAssessorTrainingBatches = () =>
  apiRequest('/api/assessor/training');

export const fetchAssessorBatchHomestays = (batchId: number) =>
  apiRequest(`/api/assessor/training/${batchId}/homestays`);

// ══════════════════════════════════════════════════════════════════
// ASSESSOR REQUESTS
// ══════════════════════════════════════════════════════════════════

export const fetchAssessorRequests = (params?: {
  search?: string;
  status?: string;
  type?: string;
  page?: number;
  per_page?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.search) q.append('search', params.search);
  if (params?.status) q.append('status', params.status);
  if (params?.type) q.append('type', params.type);
  if (params?.page) q.append('page', String(params.page));
  if (params?.per_page) q.append('per_page', String(params.per_page));
  const qs = q.toString();
  return apiRequest(`/api/assessor/requests${qs ? `?${qs}` : ''}`);
};

export const scheduleAssessorVisit = (
  ticketId: number,
  data: { visit_date: string; mode: string; note?: string }
) =>
  apiRequest(`/api/assessor/requests/${ticketId}/schedule`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const fetchAssessorTicketThread = (id: number) =>
  apiRequest(`/api/assessor/requests/${id}/thread`);

export const replyToAssessorTicket = (id: number, message: string) =>
  apiRequest(`/api/assessor/requests/${id}/reply`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });

export const closeAssessorTicket = (id: number, note?: string) =>
  apiRequest(`/api/assessor/requests/${id}/close`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });

export const escalateAssessorTicket = (id: number, note?: string) =>
  apiRequest(`/api/assessor/requests/${id}/escalate`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
