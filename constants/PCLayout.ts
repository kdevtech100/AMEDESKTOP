/**
 * PCLayout.ts
 * ─────────────────────────────────────────────────────────────────
 * Desktop / Electron layout constants for Firgun PC.
 *
 * Import this wherever you need to know if we're on a wide screen
 * or need sidebar / content dimensions.
 *
 * Usage:
 *   import { isPC, SIDEBAR_WIDTH, PC_CONTENT_MAX } from '../../constants/PCLayout';
 */

import { Dimensions, Platform } from 'react-native';

const { width } = Dimensions.get('window');

/**
 * True when running inside Electron or on a viewport wider than 900 px.
 * You can also force-override with the FIRGUN_PC env variable if needed.
 */
export const isPC: boolean =
  (Platform.OS === 'web' && width >= 900) ||
  // Electron sets navigator.userAgent to contain 'Electron'
  (typeof navigator !== 'undefined' && /electron/i.test(navigator.userAgent));

// ── Sidebar ──────────────────────────────────────────────────────
/** Full expanded sidebar width */
export const SIDEBAR_WIDTH = 240;

/** Mini/collapsed icon-only sidebar width */
export const SIDEBAR_COLLAPSED_WIDTH = 64;

// ── Content area ─────────────────────────────────────────────────
/** Maximum width for the main content column on large screens */
export const PC_CONTENT_MAX = 1200;

/** Horizontal padding inside the content area */
export const PC_CONTENT_PADDING = 28;

/** Top padding below the window drag-region / title-bar area */
export const PC_CONTENT_TOP = 0;

// ── Grid helpers ─────────────────────────────────────────────────
/** Two-column grid gap */
export const PC_GRID_GAP = 20;

/** KPI card min-width on desktop (allows 3-per-row) */
export const PC_KPI_MIN_WIDTH = 200;

// ── Z-index layers ───────────────────────────────────────────────
export const Z_SIDEBAR   = 100;
export const Z_OVERLAY   = 200;
export const Z_MODAL     = 300;