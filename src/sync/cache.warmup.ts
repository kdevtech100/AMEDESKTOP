/**
 * cache.warmup.ts (PC / ELECTRON VERSION)
 * Fetches everything the assessor needs to work offline.
 * 
 * PC Updates:
 * 1. Uses getDB() to acquire the database instance asynchronously.
 * 2. Awaits all cache saving operations (since we converted cache.repo to async).
 */
import {
  fetchAssessorClusters,
  fetchAssessorForms,
  fetchAssessorHomestays,
  fetchMyAssessments,
} from '../api/service';
import { getDB } from '../db'; // Use the async getter
import {
  saveAssessments,
  saveClusters,
  saveForms,
  saveHomestays,
} from '../db/cache.repo';

export type WarmUpStatus = {
  clusters:     'ok' | 'failed';
  homestays:    'ok' | 'failed';
  forms:        'ok' | 'failed';
  assessments:  'ok' | 'failed';
};

export const warmUpAssessorCache = async (): Promise<WarmUpStatus> => {
  // 1. Get the database instance first
  const database = await getDB();

  const status: WarmUpStatus = {
    clusters:     'failed',
    homestays:    'failed',
    forms:        'failed',
    assessments:  'failed',
  };

  // 2. We run the fetches in parallel, awaiting the internal save logic
  await Promise.allSettled([

    // ── Clusters ──────────────────────────────────────────────
    (async () => {
      try {
        const res = await fetchAssessorClusters();
        const clusters = res?.data ?? [];
        if (clusters.length > 0) {
          await saveClusters(database, clusters); // Must await the async save
          status.clusters = 'ok';
        }
      } catch (e) {
        console.error("Cluster warmup failed:", e);
      }
    })(),

    // ── Homestays ─────────────────────────────────────────────
    (async () => {
      try {
        const res = await fetchAssessorHomestays();
        const homestays = res?.data ?? [];
        if (homestays.length > 0) {
          await saveHomestays(database, homestays); // Must await the async save
          status.homestays = 'ok';
        }
      } catch (e) {
        console.error("Homestay warmup failed:", e);
      }
    })(),

    // ── Published assessment forms ─────────────────────────────
    (async () => {
      try {
        const res = await fetchAssessorForms();
        const forms = res?.data ?? [];
        if (forms.length > 0) {
          const { fetchAssessmentForm } = await import('../api/service');
          const fullForms = await Promise.all(
            forms.map((f: any) =>
              fetchAssessmentForm(f.id).then(r => r?.data).catch(() => null)
            )
          );
          const valid = fullForms.filter(Boolean);
          if (valid.length > 0) {
            await saveForms(database, valid); // Must await the async save
            status.forms = 'ok';
          }
        }
      } catch (e) {
        console.error("Forms warmup failed:", e);
      }
    })(),

    // ── This assessor's assessments ────────────────────────────
    (async () => {
      try {
        const res = await fetchMyAssessments();
        const assessments = res?.data ?? [];
        if (assessments.length > 0) {
          await saveAssessments(database, assessments); // Must await the async save
          status.assessments = 'ok';
        }
      } catch (e) {
        console.error("Assessments warmup failed:", e);
      }
    })(),

  ]);

  return status;
};