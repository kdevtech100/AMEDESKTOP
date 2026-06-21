import { getDB } from '../db';
import { addToQueue } from '../db/queue.repo';
import { clearSession, saveToken, saveUser } from '../storage/secureStore';
import { apiRequest } from './client';
import { uploadFormWithFile, uploadWithProgress } from './uploadWithProgress';


// ════════════════════════════════════════════════
// AUTH
// ════════════════════════════════════════════════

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

export const logout = async (role: 'admin' | 'assessor' | 'owner') => {
  try {
    await apiRequest(`/api/auth/${role}/logout`, { method: 'POST' });
  } catch (_) { }
  await clearSession();
};


// ════════════════════════════════════════════════
// ASSESSORS
// ════════════════════════════════════════════════



export const deactivateAssessor = (id: number) =>
  apiRequest(`/api/admin/assessors/${id}`, { method: 'DELETE' });


// ════════════════════════════════════════════════
// CLUSTERS
// ════════════════════════════════════════════════

export const fetchClusters = () =>
  apiRequest('/api/admin/clusters');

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
}) => apiRequest('/api/admin/clusters', {
  method: 'POST',
  body: JSON.stringify(data),
});

export const updateCluster = (id: number, data: any) =>
  apiRequest(`/api/admin/clusters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });


// ════════════════════════════════════════════════
// VILLAGES
// ════════════════════════════════════════════════

export const fetchVillages = (clusterId: number) =>
  apiRequest(`/api/admin/clusters/${clusterId}/villages`);

export const createVillage = (clusterId: number, data: {
  name: string;
  gps_lat?: string;
  gps_lng?: string;
  sarpanch_name?: string;
  sarpanch_contact?: string;
  coordinator_name?: string;
  support_contact_1?: string;
  support_contact_2?: string;
  notes?: string;
}) => apiRequest(`/api/admin/clusters/${clusterId}/villages`, {
  method: 'POST',
  body: JSON.stringify(data),
});


// ════════════════════════════════════════════════
// HOMESTAYS
// ════════════════════════════════════════════════

export const fetchClusterHomestays = (clusterId: number) =>
  apiRequest(`/api/admin/clusters/${clusterId}/homestays`);

export const createHomestay = (clusterId: number, data: {
  name: string;
  owner_name: string;
  village_id?: number | null;
  registration_number?: string;
  contact?: string;
  room_count?: number;
  operational_stage?: string;
  assessor_id?: number | null;
}) => apiRequest(`/api/admin/clusters/${clusterId}/homestays`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const fetchClusterAssessments = (clusterId?: number) =>
  apiRequest(`/api/admin/cluster/assessments${clusterId ? `?cluster_id=${clusterId}` : ''}`);


export const updateHomestay = (id: number, data: any) =>
  apiRequest(`/api/admin/homestays/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });


// ── BULK UPLOAD ──
export const bulkUploadHomestays = async (
  fileUri: string,
  fileName: string,
  mimeType: string
) => {
  return uploadFormWithFile(
    '/api/admin/bulk-upload/homestays',
    {},  // no extra text fields
    { fieldName: 'file', uri: fileUri }
  );
};

export const downloadBulkTemplate = () =>
  apiRequest('/api/admin/bulk-upload/template');


// ════════════════════════════════════════════════
// ASSESSMENTS
// ════════════════════════════════════════════════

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

// ════════════════════════════════════════════
// ASSESSMENT FORMS
// ════════════════════════════════════════════

export const fetchAssessmentForms = () =>
  apiRequest('/api/admin/assessment-forms');

export const fetchAssessmentForm = (id: number) =>
  apiRequest(`/api/admin/assessment-forms/${id}`);

export const createAssessmentForm = (data: {
  title: string;
  target?: string;
  version?: string;
  sections?: any[];
}) => apiRequest('/api/admin/assessment-forms', {
  method: 'POST',
  body: JSON.stringify(data),
});

export const updateAssessmentForm = (id: number, data: {
  title?: string;
  target?: string;
  version?: string;
}) => apiRequest(`/api/admin/assessment-forms/${id}`, {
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

// ── SECTIONS ──
export const createFormSection = (formId: number, data: {
  title: string;
  desc?: string;
}) => apiRequest(`/api/admin/assessment-forms/${formId}/sections`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const deleteFormSection = (sectionId: number) =>
  apiRequest(`/api/admin/sections/${sectionId}`, {
    method: 'DELETE',
  });

// ── BLOCKS ──
export const createFormBlock = (sectionId: number, data: {
  title: string;
}) => apiRequest(`/api/admin/sections/${sectionId}/blocks`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const deleteFormBlock = (blockId: number) =>
  apiRequest(`/api/admin/blocks/${blockId}`, {
    method: 'DELETE',
  });

// ── FIELDS ──
export const createFormField = (blockId: number, data: {
  type: string;
  label: string;
  required?: boolean;
  options?: string[];
  field_behaviour?: 'normal' | 'auto_generate' | 'auto_fill';
  generate_format?: string;
  generate_scope?: 'global' | 'per_homestay' | 'per_assessor';
  prefill_key?: string;
  prefill_locked?: 0 | 1;
}) => apiRequest(`/api/admin/blocks/${blockId}/fields`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const deleteFormField = (fieldId: number) =>
  apiRequest(`/api/admin/fields/${fieldId}`, {
    method: 'DELETE',
  });

// ════════════════════════════════════════════
// ASSESSOR — NEW ASSESSMENT GATEWAY
// ════════════════════════════════════════════

export const fetchAssessorClusters = () =>
  apiRequest('/api/assessor/clusters');

export const fetchAssessorHomestays = (params?: {
  cluster_id?: number; form_id?: number; assessment_status?: string;
  training_status?: string; homestay_status?: string; search?: string;
}) => {
  const q = new URLSearchParams();
  if (params?.cluster_id)        q.append('cluster_id',        String(params.cluster_id));
  if (params?.form_id)           q.append('form_id',           String(params.form_id));
  if (params?.assessment_status) q.append('assessment_status', params.assessment_status);
  if (params?.training_status)   q.append('training_status',   params.training_status);
  if (params?.homestay_status)   q.append('homestay_status',   params.homestay_status);
  if (params?.search)            q.append('search',            params.search);
  const qs = q.toString();
  return apiRequest(`/api/assessor/homestays${qs ? `?${qs}` : ''}`);
};


export const fetchAssessorForms = () =>
  apiRequest('/api/assessor/forms');

// ════════════════════════════════════════════
// ASSESSOR — ASSESSMENT LIFECYCLE
// ════════════════════════════════════════════

export const createAssessment = (data: {
  form_id: number;
  homestay_id: number;
  assessment_type?: string;
  visit_mode?: string;
}) => apiRequest('/api/assessor/assessments', {
  method: 'POST',
  body: JSON.stringify(data),
});


export const saveAssessmentAnswers = (id: number, answers: {
  field_id: number;
  value?: string;
  score?: number;
}[]) => apiRequest(`/api/assessor/assessments/${id}/answers`, {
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

export const submitAssessmentFinal = (id: number, data: {
  recommendation?: string;
  assessor_notes?: string;
  owner_present?: string;
  visit_mode?: string;
  assessment_type?: string;
}) => apiRequest(`/api/assessor/assessments/${id}/submit`, {
  method: 'PUT',
  body: JSON.stringify(data),
});

// ════════════════════════════════════════════
// ADMIN — ASSESSMENT REVIEW
// ════════════════════════════════════════════

export const fetchAllAssessments = () =>
  apiRequest('/api/admin/assessments');

export const fetchAssessmentQueue = () =>
  apiRequest('/api/admin/assessments/queue');

export const fetchAssessmentById = (id: number) =>
  apiRequest(`/api/admin/assessments/${id}`);

export const reviewAssessment = (
  id: number,
  status: 'Approved' | 'Rejected' | 'Under Review',
  recommendation: string,
  admin_review_note?: string,
) =>
  apiRequest(`/api/admin/assessments/${id}/review`, {
    method: 'PUT',
    body: JSON.stringify({ status, recommendation, admin_review_note }),
  });

export const saveAdminSectionScore = (
  assessmentId: number,
  data: {
    section_id:  number;
    section_key: string;
    admin_score: number;
    admin_note?: string;
  }
) => apiRequest(`/api/admin/assessments/${assessmentId}/section-score`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const submitFinalVerdict = (
  assessmentId: number,
  data: {
    status:              string;
    final_score:         number;
    score_band:          string;
    support_category?:   string;
    assessor_feedback?:  string;
    ai_narrative?:       string;
    admin_feedback?:     string;
    combined_narrative?: string;
    section_scores?:     Record<string, any>;
  }
) => apiRequest(`/api/admin/assessments/${assessmentId}/final-verdict`, {
  method: 'PUT',
  body: JSON.stringify(data),
});

export const adminUpdateAnswer = (
  assessmentId: number,
  fieldId: number,
  value: string,
) => apiRequest(`/api/admin/assessments/${assessmentId}/answers/${fieldId}`, {
  method: 'PUT',
  body: JSON.stringify({ value }),
});

export const assignAssessorToHomestay = (homestayId: number, assessorId: number) =>
  apiRequest(`/api/admin/homestays/${homestayId}/assign-assessor`, {
    method: 'POST',
    body: JSON.stringify({ assessor_id: assessorId }),
  });

// ── ASSESSORS LIST & PROFILE ──

export const fetchAssessors = (params?: {
  search?: string;
  status?: string;
  cluster_id?: number;
  specialization?: string;
}) => {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search);
  if (params?.status) query.append('status', params.status);
  if (params?.cluster_id) query.append('cluster_id', String(params.cluster_id));
  if (params?.specialization) query.append('specialization', params.specialization);
  const qs = query.toString();
  return apiRequest(`/api/admin/assessors${qs ? `?${qs}` : ''}`);
};

export const fetchAssessorProfile = (id: number) =>
  apiRequest(`/api/admin/assessors/${id}`);

export const updateAssessor = (id: number, data: {
  name?: string;
  email?: string;
  phone?: string;
  specialization?: string;
  experience?: string;
  bio?: string;
}) => apiRequest(`/api/admin/assessors/${id}`, {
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

// ════════════════════════════════════════════
// ADMIN — ALL HOMESTAYS
// ════════════════════════════════════════════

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
  page?: number;
}) => {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search);
  if (params?.district) query.append('district', params.district);
  if (params?.cluster_id) query.append('cluster_id', String(params.cluster_id));
  if (params?.village_id) query.append('village_id', String(params.village_id));
  if (params?.assessor_id) query.append('assessor_id', String(params.assessor_id));
  if (params?.status) query.append('status', params.status);
  if (params?.sync_status) query.append('sync_status', params.sync_status);
  if (params?.score_band) query.append('score_band', params.score_band);
  if (params?.workflow_stage) query.append('workflow_stage', params.workflow_stage);
  if (params?.page) query.append('page', String(params.page));
  const qs = query.toString();
  return apiRequest(`/api/admin/homestays${qs ? `?${qs}` : ''}`);
};

export const fetchHomestayFilters = () =>
  apiRequest('/api/admin/homestays/filters');

export const updateHomestayStatus = (id: number, data: {
  status?: string;
  risk_level?: string;
  workflow_stage?: string;
  notes?: string;
}) => apiRequest(`/api/admin/homestays/${id}/status`, {
  method: 'PUT',
  body: JSON.stringify(data),
});

export const addHomestaySupport = (id: number, data: {
  action_point: string;
  action_owner?: string;
  due_date?: string;
}) => apiRequest(`/api/admin/homestays/${id}/support-action`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const assignHomestayTraining = (id: number, data: {
  training_batch: string;
  mode?: string;
  start_date?: string;
  completion_requirement?: string;
}) => apiRequest(`/api/admin/homestays/${id}/assign-training`, {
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

// ── HOMESTAY PROFILE (full 7-tab data) ──
export const fetchHomestayProfile = (id: number) =>
  apiRequest(`/api/admin/homestays/${id}`);

export const fetchHomestayChangeRequests = (homestayId: number) =>
  apiRequest(`/api/admin/homestays/${homestayId}/change-requests`);

export const reviewHomestayChangeRequest = (homestayId: number, changeId: number, action: 'approve' | 'reject', note?: string) =>
  apiRequest(`/api/admin/homestays/${homestayId}/change-requests/${changeId}/review`, {
    method: 'POST',
    body: JSON.stringify({ action, note }),
  });

export const fetchAssessorHomestayChangeRequests = (homestayId: number) =>
  apiRequest(`/api/assessor/homestays/${homestayId}/change-requests`);

export const reviewAssessorHomestayChangeRequest = (homestayId: number, changeId: number, action: 'approve' | 'reject', note?: string) =>
  apiRequest(`/api/assessor/homestays/${homestayId}/change-requests/${changeId}/review`, {
    method: 'POST',
    body: JSON.stringify({ action, note }),
  });

export const updateHomestayProfile = (id: number, data: any) =>
  apiRequest(`/api/admin/homestays/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

// ── ASSESSOR — MY ASSESSMENTS ──

export const fetchMyAssessments = (params?: {
  status?: string;
  page?: number;
  training_batch?: string;
  location?: string;
  date_from?: string;
  date_to?: string;
}) => {
  const query = new URLSearchParams();
  if (params?.status)         query.append('status',         params.status);
  if (params?.page)           query.append('page',           String(params.page));
  if (params?.training_batch) query.append('training_batch', params.training_batch);
  if (params?.location)       query.append('location',       params.location);
  if (params?.date_from)      query.append('date_from',      params.date_from);
  if (params?.date_to)        query.append('date_to',        params.date_to);
  const qs = query.toString();
  return apiRequest(`/api/assessor/assessments${qs ? `?${qs}` : ''}`);
};

export const fetchAssessmentDetail = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}`);

export const fetchAssessmentView = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}/view`);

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
// ── UPDATE SECTION ──
export const updateFormSection = (sectionId: number, data: {
  title?: string;
  desc?: string;
}) => apiRequest(`/api/admin/sections/${sectionId}`, {
  method: 'PUT',
  body: JSON.stringify(data),
});

// ── UPDATE BLOCK ──
export const updateFormBlock = (blockId: number, data: {
  title?: string;
}) => apiRequest(`/api/admin/blocks/${blockId}`, {
  method: 'PUT',
  body: JSON.stringify(data),
});

// ── UPDATE FIELD ──
export const updateFormField = (fieldId: number, data: {
  label?: string;
  required?: boolean;
  options?: string[];
  field_behaviour?: 'normal' | 'auto_generate' | 'auto_fill';
  generate_format?: string;
  generate_scope?: 'global' | 'per_homestay' | 'per_assessor';
  prefill_key?: string | undefined;
  prefill_locked?: 0 | 1;
}) => apiRequest(`/api/admin/fields/${fieldId}`, {
  method: 'PUT',
  body: JSON.stringify(data),
});

// ── ASSESSMENT DRAFT ──
export const saveAssessmentDraft = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}/draft`, {
    method: 'PUT',
  });

export const fetchAssessmentDraft = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}/draft`);

// ── DELETE DRAFT ──
export const deleteAssessmentDraft = (id: number) =>
  apiRequest(`/api/assessor/assessments/${id}`, {
    method: 'DELETE',
  });

// ── ASSESSOR SELF-PROFILE ──
export const fetchAssessorMe = () =>
  apiRequest('/api/assessor/me');

export const updateAssessorMe = (data: {
  name?: string;
  phone?: string;
  specialization?: string;
  experience?: string;
  bio?: string;
}) => apiRequest('/api/assessor/me', {
  method: 'PUT',
  body: JSON.stringify(data),
});

// ── ASSESSOR SELF PHOTO UPLOAD ──
export const uploadAssessorPhoto = (assessorId: number, photoUri: string) =>
  uploadFormWithFile(
    `/api/assessor/photo`,
    { assessor_id: String(assessorId) },
    { fieldName: 'photo', uri: photoUri }
  );

  // ════════════════════════════════════════════
// TRAINING BATCHES
// ════════════════════════════════════════════
 
// ── TRAINING BATCHES ──
export const fetchTrainingBatches = () =>
  apiRequest('/api/admin/training');
 
// id is numeric batch id, not batch_code string
export const fetchTrainingBatch = (id: number | string) =>
  apiRequest(`/api/admin/training/${id}`);
 
export const createTrainingBatch = (data: Record<string, any>) =>
  apiRequest('/api/admin/training', {
    method: 'POST',
    body:   JSON.stringify(data),
  });
 
export const updateTrainingBatch = (id: number | string, data: Record<string, any>) =>
  apiRequest(`/api/admin/training/${id}`, {
    method: 'PUT',
    body:   JSON.stringify(data),
  });
 
export const updateTrainingBatchStatus = (id: number | string, status: string) =>
  apiRequest(`/api/admin/training/${id}/status`, {
    method: 'PUT',
    body:   JSON.stringify({ status }),
  });
 
export const addTrainingParticipants = (batchId: number | string, homestayIds: number[]) =>
  apiRequest(`/api/admin/training/${batchId}/participants`, {
    method: 'POST',
    body:   JSON.stringify({ homestay_ids: homestayIds }),
  });
 
export const updateTrainingParticipant = (id: number, data: Record<string, any>) =>
  apiRequest(`/api/admin/training/participant/${id}`, {
    method: 'PUT',
    body:   JSON.stringify(data),
  });
 
// Used by the participant assign picker — returns all active homestays (flat list)
export const fetchAllHomestaysTraining = () =>
  apiRequest('/api/admin/homestays?per_page=500');

// ── TRAINING ATTENDANCE ──
export const downloadAttendanceTemplate = (batchId: number | string) =>
  apiRequest(`/api/admin/training/${batchId}/attendance-template`);

export const bulkUploadAttendance = (
  batchId: number | string,
  fileUri: string,
  fileName: string,
  mimeType: string
) => uploadFormWithFile(
  `/api/admin/training/${batchId}/attendance`,
  {},
  { fieldName: 'file', uri: fileUri }
);



// --- Add these to your service.ts ---
export const fetchSupportHomestays = () => apiRequest('/api/admin/support');
export const fetchSupportBatches = () =>
  apiRequest('/api/admin/support/batches');
export const assignMentor = (id: number, mentorId: number) => apiRequest(`/api/admin/support/${id}/mentor`, { method: 'PUT', body: JSON.stringify({ mentor_id: mentorId }) });
export const updateSupportStatus = (id: number, status: string) => apiRequest(`/api/admin/support/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
export const addSupportAction = (id: number, data: any) => apiRequest(`/api/admin/support/${id}/actions`, { method: 'POST', body: JSON.stringify(data) });

// New function to update a specific action/task
export const updateSupportActionStatus = (actionId: number, status: string, notes?: string) => 
  apiRequest(`/api/admin/support/actions/${actionId}/status`, { method: 'PUT', body: JSON.stringify({ status, notes }) });

// ── KNOWLEDGE BASE ──
export const fetchKnowledgeResources = () => 
  apiRequest('/api/admin/knowledge');

export const deleteKnowledgeResource = (id: number | string) => 
  apiRequest(`/api/admin/knowledge/${id}`, { method: 'DELETE' });

export const createKnowledgeResource = (
  fields: Record<string, string>, 
  fileField?: { fieldName: string; uri: string }
) => {
  return uploadFormWithFile('/api/admin/knowledge', fields, fileField);
};

export const updateKnowledgeResource = (
  id: number | string, 
  fields: Record<string, string>, 
  fileField?: { fieldName: string; uri: string }
) => {
  // Pass _method inside the fields record so CI4 knows it's a PUT request
  return uploadFormWithFile(`/api/admin/knowledge/${id}`, { ...fields, _method: 'PUT' }, fileField);
};

// ── EVIDENCE REVIEW ──────────────────────────────────────────
export const fetchEvidenceQueue = (params?: {
  district?: string;
  assessor_id?: number;
  sync_status?: string;
  review_status?: string;
  cluster_id?: number;
}) => {
  const q = new URLSearchParams();
  if (params?.district)      q.append('district',      params.district);
  if (params?.assessor_id)   q.append('assessor_id',   String(params.assessor_id));
  if (params?.sync_status)   q.append('sync_status',   params.sync_status);
  if (params?.review_status) q.append('review_status', params.review_status);
  if (params?.cluster_id)    q.append('cluster_id',    String(params.cluster_id));
  const qs = q.toString();
  return apiRequest(`/api/admin/evidence${qs ? '?' + qs : ''}`);
};

export const fetchEvidenceDetail = (id: number) =>
  apiRequest(`/api/admin/evidence/${id}`);

export const reviewEvidence = (id: number, data: {
  status: 'Approved' | 'Rejected' | 'Under Review';
  review_notes?: string;
  homestay_status?: string;
}) => apiRequest(`/api/admin/evidence/${id}/review`, {
  method: 'PUT',
  body: JSON.stringify(data),
});

// ── AI REVIEW ─────────────────────────────────────────────────
// Fetch existing AI review results for an assessment
export const fetchAIReview = (assessmentId: number) =>
  apiRequest(`/api/admin/ai-review/${assessmentId}`);
 
// Trigger AI review for a single assessment on-demand
export const runAIReview = (assessmentId: number) =>
  apiRequest(`/api/admin/ai-review/${assessmentId}/run`, { method: 'POST' });
 
// Trigger batch AI review for all pending assessments (called by cron or admin)
export const runAIReviewBatch = () =>
  apiRequest('/api/admin/ai-review/run', { method: 'POST' });


// ════════════════════════════════════════════════════════
// ADMIN DASHBOARD
// ════════════════════════════════════════════════════════
 
export const fetchAdminDashboard = (params?: Record<string, string>) => {
  const qs = params && Object.keys(params).length
    ? '?' + new URLSearchParams(params).toString()
    : '';
  return apiRequest(`/api/admin/dashboard${qs}`);
};



// ════════════════════════════════════════════════════════
// ASSESSOR DASHBOARD
// ════════════════════════════════════════════════════════

export const fetchAssessorDashboard = () =>
  apiRequest('/api/assessor/dashboard');


// ════════════════════════════════════════════════════════
// ADMIN TICKETS
// ════════════════════════════════════════════════════════
export const fetchAdminTickets = (params?: { status?: string; priority?: string; category?: string; search?: string }) => {
  const qs = params ? '?' + new URLSearchParams(params as any).toString() : '';
  return apiRequest(`/api/admin/tickets${qs}`);
};
export const fetchTicketThread  = (id: number) => apiRequest(`/api/admin/tickets/${id}/thread`);
export const replyToTicket      = (id: number, message: string) =>
  apiRequest(`/api/admin/tickets/${id}/reply`, { method: 'POST', body: JSON.stringify({ message }) });
export const resolveTicket      = (id: number, note?: string) =>
  apiRequest(`/api/admin/tickets/${id}/resolve`, { method: 'POST', body: JSON.stringify({ note }) });
export const assignTicket       = (id: number, assessorId: number) =>
  apiRequest(`/api/admin/tickets/${id}/assign`, { method: 'POST', body: JSON.stringify({ assessor_id: assessorId }) });
export const escalateTicket     = (id: number, note?: string) =>
  apiRequest(`/api/admin/tickets/${id}/escalate`, { method: 'POST', body: JSON.stringify({ note }) });
export const reopenTicket       = (id: number, note?: string) =>
  apiRequest(`/api/admin/tickets/${id}/reopen`, { method: 'POST', body: JSON.stringify({ note }) });
export const changeTicketPriority = (id: number, priority: string) =>
  apiRequest(`/api/admin/tickets/${id}/priority`, { method: 'POST', body: JSON.stringify({ priority }) });

// ════════════════════════════════════════════════════════
// ASSESSOR JOURNEYS
// ════════════════════════════════════════════════════════
export const fetchAssessorJourneys    = () => apiRequest('/api/assessor/journeys');
export const fetchJourneyDetail       = (homestayId: number) => apiRequest(`/api/assessor/journeys/${homestayId}`);
export const fetchAssessorOwnerMessages = (homestayId: number) =>
  apiRequest(`/api/assessor/journeys/${homestayId}/messages`);

export const logMentorVisit           = (homestayId: number, data: {
  visit_date: string; mode: string; objective?: string;
  improvements?: string; next_steps?: string; escalation?: string; owner_present?: number;
}) => apiRequest(`/api/assessor/journeys/${homestayId}/log`, { method: 'POST', body: JSON.stringify(data) });

// ════════════════════════════════════════════════════════
// ASSESSOR REQUESTS
// ════════════════════════════════════════════════════════
export const fetchAssessorRequests = (params?: { search?: string; status?: string; type?: string }) => {
  const q = new URLSearchParams();
  if (params?.search) q.append('search', params.search);
  if (params?.status) q.append('status', params.status);
  if (params?.type)   q.append('type',   params.type);
  const qs = q.toString();
  return apiRequest(`/api/assessor/requests${qs ? `?${qs}` : ''}`);
};

export const scheduleAssessorVisit = (ticketId: number, data: { visit_date: string; mode: string; note?: string }) =>
  apiRequest(`/api/assessor/requests/${ticketId}/schedule`, { method: 'POST', body: JSON.stringify(data) });

export const createAssessorAction = (homestayId: number, data: {
  action_point: string;
  action_type?: string;
  action_owner: 'admin' | 'assessor' | 'owner';
  due_date?: string;
}) => apiRequest(`/api/assessor/journeys/${homestayId}/actions`, {
  method: 'POST',
  body: JSON.stringify(data),
});

export const updateAssessorActionStatus = (actionId: number, status: string) =>
  apiRequest(`/api/assessor/journeys/actions/${actionId}/status`, { method: 'PUT', body: JSON.stringify({ status }) });

export const fetchAssessorHomestayById = (id: number) =>
  apiRequest(`/api/assessor/homestays/${id}`);

export const fetchAssessorTrainingBatches = () =>
  apiRequest('/api/assessor/training');

export const fetchAssessorBatchHomestays = (batchId: number) =>
  apiRequest(`/api/assessor/training/${batchId}/homestays`);
export const fetchAssessorTicketThread = (id: number) => apiRequest(`/api/assessor/requests/${id}/thread`);
export const replyToAssessorTicket     = (id: number, message: string) =>
  apiRequest(`/api/assessor/requests/${id}/reply`, { method: 'POST', body: JSON.stringify({ message }) });
export const closeAssessorTicket       = (id: number, note?: string) =>
  apiRequest(`/api/assessor/requests/${id}/close`, { method: 'POST', body: JSON.stringify({ note }) });
export const escalateAssessorTicket    = (id: number, note?: string) =>
  apiRequest(`/api/assessor/requests/${id}/escalate`, { method: 'POST', body: JSON.stringify({ note }) });


// ════════════════════════════════════════════════════════
// OWNER
// ════════════════════════════════════════════════════════

export const fetchOwnerDashboard = () =>
  apiRequest('/api/owner/dashboard');

export const fetchOwnerProfile = () =>
  apiRequest('/api/owner/profile');

export const fetchOwnerReports = () =>
  apiRequest('/api/owner/reports');

export const fetchOwnerJourney = () =>
  apiRequest('/api/owner/journey');

export const fetchOwnerKnowledge = (params?: { search?: string; type?: string }) => {
  const q = new URLSearchParams();
  if (params?.search) q.append('search', params.search);
  if (params?.type)   q.append('type',   params.type);
  const qs = q.toString();
  return apiRequest(`/api/owner/knowledge${qs ? `?${qs}` : ''}`);
};

export const requestOwnerProfileUpdate = (changes: Array<{
  field_name: string;
  field_label?: string;
  current_value?: string;
  value: string;
}>) => apiRequest('/api/owner/profile/request-update', {
  method: 'POST',
  body: JSON.stringify({ changes }),
});

export const fetchOwnerRequests = () =>
  apiRequest('/api/owner/requests');

export const fetchOwnerRequestDetail = (id: number) =>
  apiRequest(`/api/owner/requests/${id}`);

export const createOwnerRequest = (data: {
  subject:      string;
  description?: string;
  category?:    string;
  priority?:    string;
}) =>
  apiRequest('/api/owner/requests', {
    method: 'POST',
    body:   JSON.stringify(data),
  });
export const replyToOwnerRequest = (id: number, message: string) =>
  apiRequest(`/api/owner/requests/${id}/reply`, {
    method: 'POST',
    body:   JSON.stringify({ message }),
  });
 
export const updateOwnerProfile = (data: {
  name?:    string;
  phone?:   string;
  email?:   string;
  address?: string;
}) =>
  apiRequest('/api/owner/profile', {
    method: 'PUT',
    body:   JSON.stringify(data),
  });