/**
 * sharedStyles.ts
 * Shared style patterns used across multiple screens.
 * Extracted to eliminate duplication and ensure consistency.
 * 
 * Usage:
 *   import { modalStyles, filterStyles, tableStyles } from '@/styles/sharedStyles';
 */

import { StyleSheet } from 'react-native';
import { Colors } from '../constants/Theme';

// ══════════════════════════════════════════════════════════════════
// MODAL STYLES
// ══════════════════════════════════════════════════════════════════
// Used in: dashboard, homestays, cluster-detail, form-builder, etc.
export const modalStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheet: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    width: '90%',
    maxWidth: 600,
    maxHeight: '80%',
    overflow: 'hidden',
  },
  sheetPC: {
    width: '100%',
    maxWidth: 700,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.dark,
  },
  content: {
    padding: 20,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});

// ══════════════════════════════════════════════════════════════════
// FILTER CHIP STYLES
// ══════════════════════════════════════════════════════════════════
// Used in: dashboard, homestays, assessments, evidence, etc.
export const filterStyles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  chipActive: {
    backgroundColor: Colors.orangeLight,
    borderColor: Colors.orange,
  },
  chipApplied: {
    backgroundColor: Colors.orangeLight,
    borderColor: Colors.orange,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.gray,
  },
  chipTextActive: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.orange,
  },
  chipTextApplied: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.orange,
  },
});

// ══════════════════════════════════════════════════════════════════
// TABLE STYLES
// ══════════════════════════════════════════════════════════════════
// Used in: homestays, assessments, training, tickets, etc.
export const tableStyles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: Colors.bg,
  },
  headerCell: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.gray,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: 'row',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  cell: {
    justifyContent: 'center',
  },
  cellTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.dark,
  },
  cellSub: {
    fontSize: 11,
    color: Colors.gray,
    marginTop: 2,
  },
  cellText: {
    fontSize: 13,
    color: Colors.dark,
  },
  // Serial number column
  snCell: {
    width: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  snText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.gray,
  },
});

// ══════════════════════════════════════════════════════════════════
// PICKER / DROPDOWN STYLES
// ══════════════════════════════════════════════════════════════════
// Used in: homestays, cluster-detail, form-builder, etc.
export const pickerStyles = StyleSheet.create({
  list: {
    maxHeight: 200,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    backgroundColor: Colors.white,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  optionActive: {
    backgroundColor: Colors.orangeLight,
  },
  optionText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.dark,
  },
  optionTextActive: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.orange,
  },
});

// ══════════════════════════════════════════════════════════════════
// SEARCH BAR STYLES
// ══════════════════════════════════════════════════════════════════
// Used in: homestays, assessments, mentors-list, etc.
export const searchStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: Colors.dark,
  },
  icon: {
    // Icon styling handled by Ionicons
  },
});

// ══════════════════════════════════════════════════════════════════
// PAGINATION STYLES
// ══════════════════════════════════════════════════════════════════
// Used in: all list screens
export const paginationStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.white,
  },
  info: {
    fontSize: 13,
    color: Colors.gray,
    fontWeight: '500',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  btn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.white,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  pageBtn: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  pageBtnActive: {
    backgroundColor: Colors.orange,
  },
  pageText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.dark,
  },
  pageTextActive: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.white,
  },
  ellipsis: {
    fontSize: 13,
    color: Colors.gray,
    paddingHorizontal: 4,
  },
});

// ══════════════════════════════════════════════════════════════════
// FORM STYLES (Extended)
// ══════════════════════════════════════════════════════════════════
// Additional form patterns beyond globalStyles
export const formStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  col: {
    flex: 1,
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Colors.blueLight,
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
  },
  infoNoteText: {
    flex: 1,
    fontSize: 12,
    color: Colors.gray,
    lineHeight: 16,
  },
});

// ══════════════════════════════════════════════════════════════════
// TOOLBAR STYLES
// ══════════════════════════════════════════════════════════════════
// Action button rows at top of screens
export const toolbarStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  right: {
    flexDirection: 'row',
    gap: 10,
  },
});
