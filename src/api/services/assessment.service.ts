/**
 * assessment.service.ts
 * Assessment and assessment form services
 */

import { getDB } from '../../db';
import { addToQueue } from '../../db/queue.repo';
import { apiRequest } from '../client';
import { uploadWithProgress } from '../uploadWithProgress';

// ══════════════════════════════════════════════════════════════════
// ASSESSMENT FORMS
// ══════════════════════════════════════════════════════════════════

export const fetchAssessmentForms = () =>
  apiRequest('/api/admin/assessment-forms');

export const fetchAssessmentForm = (id: number) =>
  apiRequest(`/api/admin/assessment-forms/${id}`);

export const createAssessmentForm = (data: {
  title: string;
  target?: string;
  version?: string;
  sections?: any[];
}) =>
  apiRequest('/api/admin/assessment-forms', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateAssessmentForm = (
  id: number,
  data: {
    title?: string;
    target?: string;
    version?: string;
  }
) =>
  apiRequest(`/api/admin/assessment-forms/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const publishAssessmentForm = (id: number) =>
  apiRequest(`/api/admin/assessment-forms/${id}/publish`, {
    method: 'PUT',
  });

export const deleteAssessmentForm = (id: number) =>
  apiRequest(`/api/admin/assessment-forms/${id}`, {
    method: 'DELETE',
  });

// ══════════════════════════════════════════════════════════════════
// FORM SECTIONS
// ══════════════════════════════════════════════════════════════════

export const createFormSection = (
  formId: number,
  data: {
    title: string;
    desc?: string;
  }
) =>
  apiRequest(`/api/admin/assessment-forms/${formId}/sections`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateFormSection = (
  sectionId: number,
  data: {
    title?: string;
    desc?: string;
  }
) =>
  apiRequest(`/api/admin/sections/${sectionId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const deleteFormSection = (sectionId: number) =>
  apiRequest(`/api/admin/sections/${sectionId}`, {
    method: 'DELETE',
  });

// ══════════════════════════════════════════════════════════════════
// FORM BLOCKS
// ══════════════════════════════════════════════════════════════════

export const createFormBlock = (
  sectionId: number,
  data: {
    title: string;
  }
) =>
  apiRequest(`/api/admin/sections/${sectionId}/blocks`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateFormBlock = (
  blockId: number,
  data: {
    title?: string;
  }
) =>
  apiRequest(`/api/admin/blocks/${blockId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const deleteFormBlock = (blockId: number) =>
  apiRequest(`/api/admin/blocks/${blockId}`, {
    method: 'DELETE',
  });

// ══════════════════════════════════════════════════════════════════
// FORM FIELDS
// ══════════════════════════════════════════════════════════════════

export const createFormField = (
  blockId: number,
  data: {
    type: string;
    label: string;
    required?: boolean;
    options?: string[];
    field_behaviour?: 'normal' | 'auto_generate' | 'auto_fill';
    generate_format?: string;
    generate_scope?: 'global' | 'per_homestay' | 'per_assessor';
    prefill_key?: string;
    prefill_locked?: 0 | 1;
    scoring_weight?: number;
  }
) =>
  apiRequest(`/api/admin/blocks/${blockId}/fields`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateFormField = (
  fieldId: number,
  data: {
    label?: string;
    required?: boolean;
    options?: string[];
    field_behaviour?: 'normal' | 'auto_generate' | 'auto_fill';
    generate_format?: string;
    generate_scope?: 'global' | 'per_homestay' | 'per_assessor';
    scoring_weight?: number;
    prefill_key?: string | undefined;
    prefill_locked?: 0 | 1;
  }
) =>
  apiRequest(`/api/admin/fields/${fieldId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const deleteFormField = (fieldId: number) =>
  apiRequest(`/api/admin/fields/${fieldId}`, {
    method: 'DELETE',
  });

// ══════════════════════════════════════════════════════════════════
// ASSESSMENT SUBMISSION
// ══════════════════════════════════════════════════════════════════

export const submitAssessment = async (
  data: any,
  files: string[],
  onProgress?: (p: number) => void
) => {
  const id = crypto.randomUUID();

  try {
    const fields: Record<string, string> = {};
    Object.keys(data).forEach((key) => {
      fields[key] = String(data[key]);
    });

    await uploadWithProgress('/api/assessments', fields, files, onProgress);

    return { id, uploaded: true, queued: false };
  } catch (error) {
    const db = await getDB();
    await addToQueue(db, {
      id,
      type: 'assessment',
      endpoint: '/api/assessments',
      method: 'POST',
      payload: JSON.stringify(data),
      file_paths: JSON.stringify(files),
      status: 'pending',
      retry_count: 0,
      created_at: new Date().toISOString(),
    });

    return { id, uploaded: false, queued: true };
  }
};

// ══════════════════════════════════════════════════════════════════
// ADMIN ASSESSMENT REVIEW
// ══════════════════════════════════════════════════════════════════

export const fetchAllAssessments = () => apiRequest('/api/admin/assessments');

export const fetchAssessmentQueue = () =>
  apiRequest('/api/admin/assessments/queue');

export const fetchAssessmentById = (id: number) =>
  apiRequest(`/api/admin/assessments/${id}`);

export const reviewAssessment = (
  id: number,
  status: 'Approved' | 'Rejected' | 'Under Review',
  recommendation: string,
  admin_review_note?: string
) =>
  apiRequest(`/api/admin/assessments/${id}/review`, {
    method: 'PUT',
    body: JSON.stringify({ status, recommendation, admin_review_note }),
  });

export const saveAdminSectionScore = (
  assessmentId: number,
  data: {
    section_id: number;
    section_key: string;
    admin_score: number;
    admin_note?: string;
  }
) =>
  apiRequest(`/api/admin/assessments/${assessmentId}/section-score`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const submitFinalVerdict = (
  assessmentId: number,
  data: {
    status: string;
    final_score: number;
    score_band: string;
    support_category?: string;
    assessor_feedback?: string;
    ai_narrative?: string;
    admin_feedback?: string;
    combined_narrative?: string;
    section_scores?: Record<string, any>;
  }
) =>
  apiRequest(`/api/admin/assessments/${assessmentId}/final-verdict`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const adminUpdateAnswer = (
  assessmentId: number,
  fieldId: number,
  value: string
) =>
  apiRequest(`/api/admin/assessments/${assessmentId}/answers/${fieldId}`, {
    method: 'PUT',
    body: JSON.stringify({ value }),
  });

export const assignAssessorToHomestay = (
  homestayId: number,
  assessorId: number
) =>
  apiRequest(`/api/admin/homestays/${homestayId}/assign-assessor`, {
    method: 'POST',
    body: JSON.stringify({ assessor_id: assessorId }),
  });
