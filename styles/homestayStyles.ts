import { StyleSheet } from 'react-native';
import { Colors, Layout, Shadows } from '../constants/Theme';

export const homestayStyles = StyleSheet.create({

  // ─────────────────────────────
  // LAYOUT HELPERS (SHARED)
  // ─────────────────────────────
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  gap8: { gap: 8 },
  gap10: { gap: 10 },
  gap12: { gap: 12 },
  gap16: { gap: 16 },

  flex1: { flex: 1 },
  center: { justifyContent: 'center', alignItems: 'center' },

  // ─────────────────────────────
  // CARDS (CORE SYSTEM)
  // ─────────────────────────────
  card: {
    backgroundColor: Colors.white,
    borderRadius: Layout.radius,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    marginBottom: 16,
    ...Shadows.sm,
  },

  cardHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },

  cardBody: {
    padding: 16,
  },

  cardCompact: {
    padding: 14,
  },

  // ─────────────────────────────
  // KPI SYSTEM (IMPORTANT FOR ALL ROLES)
  // ─────────────────────────────
  kpiStrip: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },

  kpiItem: {
    flex: 1,
    padding: 14,
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: Colors.border,
  },

  kpiLastItem: {
    borderRightWidth: 0,
  },

  kpiValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.dark,
  },

  kpiLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.gray,
    textTransform: 'uppercase',
    marginTop: 2,
    textAlign: 'center',
  },

  // ─────────────────────────────
  // TABLE SYSTEM (SHARED LISTS)
  // ─────────────────────────────
  table: {
    minWidth: 700,
  },

  tableHeader: {
    flexDirection: 'row',
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: Colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },

  tableRow: {
    flexDirection: 'row',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    alignItems: 'center',
  },

  tableCell: {
    paddingRight: 10,
    justifyContent: 'center',
  },

  // ─────────────────────────────
  // SUPPORT SYSTEM (6-MONTH MODULE CORE)
  // ─────────────────────────────


  supportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: 12,
  },

  supportDateCol: {
    alignItems: 'center',
    width: 52,
  },

  supportMeta: {
    fontSize: 10,
    color: Colors.gray,
    fontWeight: '600',
    textAlign: 'center',
  },

  supportTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.dark,
    lineHeight: 20,
  },

  // ─────────────────────────────
  // TICKET SYSTEM (SHARED ACROSS ROLES)
  // ─────────────────────────────
  ticketCard: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Layout.radius,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    gap: 12,
  },

  ticketTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.dark,
  },

  ticketMeta: {
    fontSize: 11,
    color: Colors.gray,
  },

  // ─────────────────────────────
  // TIMELINE SYSTEM (SHARED ACTIVITY LOG)
  // ─────────────────────────────
  timelineCard: {
    backgroundColor: Colors.white,
    borderRadius: Layout.radius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
  },

  timelineItem: {
    flexDirection: 'row',
    marginBottom: 16,
  },

  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.dark,
    marginTop: 4,
  },

  timelineLine: {
    position: 'absolute',
    left: 4,
    top: 14,
    bottom: -20,
    width: 2,
    backgroundColor: Colors.border,
  },

  timelineContent: {
    flex: 1,
    paddingLeft: 12,
  },

  timelineTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.dark,
  },

  timelineDesc: {
    fontSize: 12,
    color: Colors.gray,
    marginTop: 2,
  },

  timelineDate: {
    fontSize: 11,
    color: Colors.gray,
    marginBottom: 2,
  },

  // ─────────────────────────────
  // MODAL SYSTEM (CRITICAL FIX AREA)
  // ─────────────────────────────
  modalContent: {
    padding: 20,
    paddingBottom: 12,
  },

  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.white,
  },

  // ─────────────────────────────
  // EMPTY STATE (GLOBAL FOR MODULE)
  // ─────────────────────────────
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 60,
  },

  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.dark,
    marginTop: 12,
  },

  emptyDesc: {
    fontSize: 13,
    color: Colors.gray,
    textAlign: 'center',
    marginTop: 4,
  },
});