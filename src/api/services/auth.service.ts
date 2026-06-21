/**
 * auth.service.ts
 * Authentication services - login and logout for all user roles
 */

import { clearSession, saveToken, saveUser } from '../../storage/secureStore';
import { apiRequest } from '../client';

// ══════════════════════════════════════════════════════════════════
// LOGIN SERVICES
// ══════════════════════════════════════════════════════════════════

export const loginAdmin = async (email: string, password: string) => {
  const response = await apiRequest('/api/auth/admin/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (response?.data?.token) {
    await saveToken(response.data.token);
    await saveUser({ ...response.data.user, role: 'admin' });
  }
  return response;
};

export const loginAssessor = async (email: string, password: string) => {
  const response = await apiRequest('/api/auth/assessor/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (response?.data?.token) {
    await saveToken(response.data.token);
    await saveUser({ ...response.data.user, role: 'assessor' });
  }
  return response;
};

export const loginOwner = async (identifier: string, password: string) => {
  const response = await apiRequest('/api/auth/owner/login', {
    method: 'POST',
    body: JSON.stringify({ email: identifier, password }),
  });
  if (response?.data?.token) {
    await saveToken(response.data.token);
    await saveUser({ ...response.data.user, role: 'owner' });
  }
  return response;
};

// ══════════════════════════════════════════════════════════════════
// LOGOUT SERVICE
// ══════════════════════════════════════════════════════════════════

export const logout = async (role: 'admin' | 'assessor' | 'owner') => {
  try {
    await apiRequest(`/api/auth/${role}/logout`, { method: 'POST' });
  } catch (_) {
    // Ignore logout errors
  }
  await clearSession();
};
