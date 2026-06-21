/**
 * src/api/services/index.ts
 * Central export barrel for all domain services
 * 
 * Import pattern:
 *   import { loginAdmin, fetchClusters, createHomestay } from '@/api/services';
 */

// Authentication
export * from './auth.service';

// Admin operations
export * from './admin.service';

// Cluster & Village management
export * from './cluster.service';

// Homestay management
export * from './homestay.service';

// Assessment forms & submissions
export * from './assessment.service';

// Assessor operations
export * from './assessor.service';

// Training batches
export * from './training.service';

// Owner portal
export * from './owner.service';

// Mentor management
export * from './mentor.service';

