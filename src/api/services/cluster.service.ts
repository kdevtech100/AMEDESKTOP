/**
 * cluster.service.ts
 * Cluster and village management services
 */

import { apiRequest } from '../client';

// ══════════════════════════════════════════════════════════════════
// CLUSTER SERVICES
// ══════════════════════════════════════════════════════════════════

export const fetchClusters = () => apiRequest('/api/admin/clusters');

export const fetchCluster = (id: number) =>
  apiRequest(`/api/admin/clusters/${id}`);

export const fetchClusterFilters = () =>
  apiRequest('/api/admin/clusters/filters');

export const fetchClusterStats = (id: number) =>
  apiRequest(`/api/admin/clusters/${id}/stats`);

export const createCluster = (data: {
  name: string;
  code?: string;
  region?: string;
  coordinator?: string;
  phase?: string;
  target_villages?: number;
  target_homes?: number;
  notes?: string;
  assessor_id?: number | null;
  mentor_id?: number | null;
}) =>
  apiRequest('/api/admin/clusters', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateCluster = (id: number, data: any) =>
  apiRequest(`/api/admin/clusters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

// ══════════════════════════════════════════════════════════════════
// VILLAGE SERVICES
// ══════════════════════════════════════════════════════════════════

export const fetchVillages = (clusterId: number) =>
  apiRequest(`/api/admin/clusters/${clusterId}/villages`);

export const createVillage = (
  clusterId: number,
  data: {
    name: string;
    gps_lat?: string;
    gps_lng?: string;
    sarpanch_name?: string;
    sarpanch_contact?: string;
    coordinator_name?: string;
    support_contact_1?: string;
    support_contact_2?: string;
    notes?: string;
  }
) =>
  apiRequest(`/api/admin/clusters/${clusterId}/villages`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
