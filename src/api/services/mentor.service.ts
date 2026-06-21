/**
 * mentor.service.ts
 * Mentor management and mentor journey services
 */

import { apiRequest } from '../client';

// ══════════════════════════════════════════════════════════════════
// MENTOR MANAGEMENT (Admin)
// ══════════════════════════════════════════════════════════════════

export const fetchMentors = (params?: {
  search?: string;
  status?: string;
  cluster_id?: number;
  page?: number;
  per_page?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.search) q.append('search', params.search);
  if (params?.status) q.append('status', params.status);
  if (params?.cluster_id) q.append('cluster_id', String(params.cluster_id));
  if (params?.page) q.append('page', String(params.page));
  if (params?.per_page) q.append('per_page', String(params.per_page));
  const qs = q.toString();
  return apiRequest(`/api/admin/mentors${qs ? `?${qs}` : ''}`);
};

export const fetchMentorProfile = (id: number) =>
  apiRequest(`/api/admin/mentors/${id}`);

export const createMentor = (data: {
  name: string;
  email: string;
  phone?: string;
  cluster_id?: number;
  specialization?: string;
  experience?: string;
  bio?: string;
}) =>
  apiRequest('/api/admin/mentors', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateMentor = (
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
  apiRequest(`/api/admin/mentors/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const suspendMentor = (id: number) =>
  apiRequest(`/api/admin/mentors/${id}/suspend`, {
    method: 'PUT',
  });

export const reassignMentorCluster = (id: number, clusterId: number) =>
  apiRequest(`/api/admin/mentors/${id}/reassign-cluster`, {
    method: 'PUT',
    body: JSON.stringify({ cluster_id: clusterId }),
  });

export const deactivateMentor = (id: number) =>
  apiRequest(`/api/admin/mentors/${id}`, {
    method: 'DELETE',
  });

// ══════════════════════════════════════════════════════════════════
// MENTOR JOURNEYS (Admin View)
// ══════════════════════════════════════════════════════════════════

export const fetchMentorJourneys = (mentorId: number) =>
  apiRequest(`/api/admin/mentors/${mentorId}/journeys`);

export const fetchMentorJourneyDetail = (mentorId: number, homestayId: number) =>
  apiRequest(`/api/admin/mentors/${mentorId}/journeys/${homestayId}`);

export const fetchMentorVisitLogs = (mentorId: number, homestayId: number) =>
  apiRequest(`/api/admin/mentors/${mentorId}/journeys/${homestayId}/visits`);

// ══════════════════════════════════════════════════════════════════
// MENTOR ASSIGNMENTS
// ══════════════════════════════════════════════════════════════════

export const assignMentorToHomestay = (
  homestayId: number,
  mentorId: number
) =>
  apiRequest(`/api/admin/homestays/${homestayId}/assign-mentor`, {
    method: 'POST',
    body: JSON.stringify({ mentor_id: mentorId }),
  });

export const reassignMentorHomestay = (
  homestayId: number,
  newMentorId: number
) =>
  apiRequest(`/api/admin/homestays/${homestayId}/reassign-mentor`, {
    method: 'PUT',
    body: JSON.stringify({ mentor_id: newMentorId }),
  });
