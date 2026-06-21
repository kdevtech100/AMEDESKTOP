/**
 * owner.service.ts
 * Owner portal services (dashboard, profile, requests, messages)
 */

import { apiRequest } from '../client';
import { uploadFormWithFile } from '../uploadWithProgress';

// ══════════════════════════════════════════════════════════════════
// OWNER DASHBOARD
// ══════════════════════════════════════════════════════════════════

export const fetchOwnerDashboard = () => apiRequest('/api/owner/dashboard');

// ══════════════════════════════════════════════════════════════════
// OWNER PROFILE
// ══════════════════════════════════════════════════════════════════

export const fetchOwnerProfile = () => apiRequest('/api/owner/profile');

export const updateOwnerProfile = (data: {
  name?: string;
  contact?: string;
  alternate_contact?: string;
  email?: string;
  address?: string;
}) =>
  apiRequest('/api/owner/profile', {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const uploadOwnerPhoto = (photoUri: string) =>
  uploadFormWithFile(
    '/api/owner/photo',
    {},
    { fieldName: 'photo', uri: photoUri }
  );

export const requestOwnerProfileChange = (data: {
  field: string;
  current_value: string;
  requested_value: string;
  reason?: string;
}) =>
  apiRequest('/api/owner/profile/change-request', {
    method: 'POST',
    body: JSON.stringify(data),
  });

// ══════════════════════════════════════════════════════════════════
// OWNER HOMESTAY
// ══════════════════════════════════════════════════════════════════

export const fetchOwnerHomestay = () => apiRequest('/api/owner/homestay');

export const fetchOwnerAssessments = () =>
  apiRequest('/api/owner/assessments');

export const fetchOwnerAssessmentDetail = (id: number) =>
  apiRequest(`/api/owner/assessments/${id}`);

export const requestOwnerHomestayChange = (data: {
  field: string;
  current_value: string;
  requested_value: string;
  reason?: string;
}) =>
  apiRequest('/api/owner/homestay/change-request', {
    method: 'POST',
    body: JSON.stringify(data),
  });

// ══════════════════════════════════════════════════════════════════
// OWNER TRAINING
// ══════════════════════════════════════════════════════════════════

export const fetchOwnerTraining = () => apiRequest('/api/owner/training');

export const fetchOwnerTrainingDetail = (batchId: number) =>
  apiRequest(`/api/owner/training/${batchId}`);

// ══════════════════════════════════════════════════════════════════
// OWNER SUPPORT JOURNEY
// ══════════════════════════════════════════════════════════════════

export const fetchOwnerJourney = () => apiRequest('/api/owner/journey');

export const fetchOwnerActions = () => apiRequest('/api/owner/actions');

export const updateOwnerActionStatus = (actionId: number, status: string) =>
  apiRequest(`/api/owner/actions/${actionId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

// ══════════════════════════════════════════════════════════════════
// OWNER REQUESTS (Tickets)
// ══════════════════════════════════════════════════════════════════

export const fetchOwnerRequests = (params?: {
  status?: string;
  type?: string;
  page?: number;
  per_page?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.status) q.append('status', params.status);
  if (params?.type) q.append('type', params.type);
  if (params?.page) q.append('page', String(params.page));
  if (params?.per_page) q.append('per_page', String(params.per_page));
  const qs = q.toString();
  return apiRequest(`/api/owner/requests${qs ? `?${qs}` : ''}`);
};

export const createOwnerRequest = (data: {
  type: string;
  subject: string;
  message: string;
}) =>
  apiRequest('/api/owner/requests', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const fetchOwnerRequestThread = (id: number) =>
  apiRequest(`/api/owner/requests/${id}/thread`);

export const replyToOwnerRequest = (id: number, message: string) =>
  apiRequest(`/api/owner/requests/${id}/reply`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });

export const closeOwnerRequest = (id: number) =>
  apiRequest(`/api/owner/requests/${id}/close`, {
    method: 'POST',
  });

// ══════════════════════════════════════════════════════════════════
// OWNER MESSAGES (Assessor Communication)
// ══════════════════════════════════════════════════════════════════

export const fetchOwnerMessages = () => apiRequest('/api/owner/messages');

export const sendOwnerMessage = (message: string) =>
  apiRequest('/api/owner/messages', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });

export const markOwnerMessagesRead = () =>
  apiRequest('/api/owner/messages/mark-read', {
    method: 'PUT',
  });
