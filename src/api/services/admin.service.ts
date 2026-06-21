/**
 * admin.service.ts
 * Admin-specific services (dashboard, analytics, reports, tickets)
 */

import { apiRequest } from '../client';

// ══════════════════════════════════════════════════════════════════
// ADMIN DASHBOARD
// ══════════════════════════════════════════════════════════════════

export const fetchAdminDashboard = (params?: Record<string, string>) => {
  const qs = params && Object.keys(params).length
    ? '?' + new URLSearchParams(params).toString()
    : '';
  return apiRequest(`/api/admin/dashboard${qs}`);
};

export const fetchAdminStats = () => apiRequest('/api/admin/stats');

// ══════════════════════════════════════════════════════════════════
// KNOWLEDGE BASE
// ══════════════════════════════════════════════════════════════════

export const createKnowledgeResource = (
  fields: Record<string, string>,
  fileField?: { fieldName: string; uri: string }
) => {
  const { uploadFormWithFile } = require('../uploadWithProgress');
  return uploadFormWithFile('/api/admin/knowledge', fields, fileField);
};

export const fetchKnowledgeResources = () => apiRequest('/api/admin/knowledge');

export const updateKnowledgeResource = (
  id: number | string,
  fields: Record<string, string>,
  fileField?: { fieldName: string; uri: string }
) => {
  const { uploadFormWithFile } = require('../uploadWithProgress');
  return uploadFormWithFile(`/api/admin/knowledge/${id}`, { ...fields, _method: 'PUT' }, fileField);
};

export const deleteKnowledgeResource = (id: number | string) =>
  apiRequest(`/api/admin/knowledge/${id}`, { method: 'DELETE' });

// ══════════════════════════════════════════════════════════════════
// AI REVIEW
// ══════════════════════════════════════════════════════════════════

export const fetchAIReview = (assessmentId: number) =>
  apiRequest(`/api/admin/ai-review/${assessmentId}`);

export const runAIReview = (assessmentId: number) =>
  apiRequest(`/api/admin/ai-review/${assessmentId}/run`, { method: 'POST' });

export const runAIReviewBatch = () =>
  apiRequest('/api/admin/ai-review/run', { method: 'POST' });

// ══════════════════════════════════════════════════════════════════
// SUPPORT BATCHES
// ══════════════════════════════════════════════════════════════════

export const fetchSupportBatches = () => apiRequest('/api/admin/support/batches');

export const updateSupportStatus = (id: number, status: string) =>
  apiRequest(`/api/admin/support/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

export const assignMentor = (id: number, mentorId: number) =>
  apiRequest(`/api/admin/support/${id}/mentor`, {
    method: 'PUT',
    body: JSON.stringify({ mentor_id: mentorId }),
  });

export const addSupportAction = (id: number, data: any) =>
  apiRequest(`/api/admin/support/${id}/actions`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

// ══════════════════════════════════════════════════════════════════
// ADMIN ANALYTICS
// ══════════════════════════════════════════════════════════════════

export const fetchAnalytics = (params?: {
  metric?: string;
  period?: string;
  cluster_id?: number;
  start_date?: string;
  end_date?: string;
}) => {
  const q = new URLSearchParams();
  if (params?.metric) q.append('metric', params.metric);
  if (params?.period) q.append('period', params.period);
  if (params?.cluster_id) q.append('cluster_id', String(params.cluster_id));
  if (params?.start_date) q.append('start_date', params.start_date);
  if (params?.end_date) q.append('end_date', params.end_date);
  const qs = q.toString();
  return apiRequest(`/api/admin/analytics${qs ? `?${qs}` : ''}`);
};

// ══════════════════════════════════════════════════════════════════
// ADMIN REPORTS
// ══════════════════════════════════════════════════════════════════

export const generateReport = (data: {
  report_type: string;
  format?: string;
  filters?: Record<string, any>;
}) =>
  apiRequest('/api/admin/reports/generate', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const fetchReportHistory = () => apiRequest('/api/admin/reports');

export const downloadReport = (reportId: number) =>
  apiRequest(`/api/admin/reports/${reportId}/download`);

// ══════════════════════════════════════════════════════════════════
// ADMIN TICKETS (Support Requests)
// ══════════════════════════════════════════════════════════════════

export const fetchAdminTickets = (params?: {
  search?: string;
  status?: string;
  type?: string;
  priority?: string;
  assigned_to?: number;
  page?: number;
  per_page?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.search) q.append('search', params.search);
  if (params?.status) q.append('status', params.status);
  if (params?.type) q.append('type', params.type);
  if (params?.priority) q.append('priority', params.priority);
  if (params?.assigned_to) q.append('assigned_to', String(params.assigned_to));
  if (params?.page) q.append('page', String(params.page));
  if (params?.per_page) q.append('per_page', String(params.per_page));
  const qs = q.toString();
  return apiRequest(`/api/admin/tickets${qs ? `?${qs}` : ''}`);
};

export const fetchTicketDetail = (id: number) =>
  apiRequest(`/api/admin/tickets/${id}`);

export const fetchTicketThread = (id: number) =>
  apiRequest(`/api/admin/tickets/${id}/thread`);

export const replyToTicket = (id: number, message: string) =>
  apiRequest(`/api/admin/tickets/${id}/reply`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });

export const updateTicketStatus = (id: number, status: string) =>
  apiRequest(`/api/admin/tickets/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

export const assignTicket = (id: number, assigneeId: number) =>
  apiRequest(`/api/admin/tickets/${id}/assign`, {
    method: 'PUT',
    body: JSON.stringify({ assignee_id: assigneeId }),
  });

export const updateTicketPriority = (id: number, priority: string) =>
  apiRequest(`/api/admin/tickets/${id}/priority`, {
    method: 'PUT',
    body: JSON.stringify({ priority }),
  });

export const closeTicket = (id: number, note?: string) =>
  apiRequest(`/api/admin/tickets/${id}/close`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });

export const resolveTicket = (id: number, note?: string) =>
  apiRequest(`/api/admin/tickets/${id}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });

// ══════════════════════════════════════════════════════════════════
// ADMIN NOTIFICATIONS
// ══════════════════════════════════════════════════════════════════

export const fetchAdminNotifications = () =>
  apiRequest('/api/admin/notifications');

export const markNotificationRead = (id: number) =>
  apiRequest(`/api/admin/notifications/${id}/read`, {
    method: 'PUT',
  });

export const markAllNotificationsRead = () =>
  apiRequest('/api/admin/notifications/mark-all-read', {
    method: 'PUT',
  });

// ══════════════════════════════════════════════════════════════════
// ADMIN SETTINGS
// ══════════════════════════════════════════════════════════════════

export const fetchAdminSettings = () => apiRequest('/api/admin/settings');

export const updateAdminSettings = (data: Record<string, any>) =>
  apiRequest('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(data),
  });

// ══════════════════════════════════════════════════════════════════
// ADMIN PROFILE
// ══════════════════════════════════════════════════════════════════

export const fetchAdminProfile = () => apiRequest('/api/admin/me');

export const updateAdminProfile = (data: {
  name?: string;
  email?: string;
  phone?: string;
}) =>
  apiRequest('/api/admin/me', {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const changeAdminPassword = (data: {
  current_password: string;
  new_password: string;
  confirm_password: string;
}) =>
  apiRequest('/api/admin/change-password', {
    method: 'POST',
    body: JSON.stringify(data),
  });
