/**
 * globalStyles.ts — Firgun Desktop (PC / Electron)
 * All values are tuned for a desktop viewport.
 */
import { StyleSheet } from 'react-native';
import { PC_CONTENT_MAX, PC_CONTENT_PADDING, PC_KPI_MIN_WIDTH } from '../constants/PCLayout';
import { Colors, Layout, Shadows } from '../constants/Theme';

export const globalStyles = StyleSheet.create({
  // ── BASE LAYOUT ──
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  pageContent: {
    flex: 1,
    padding: PC_CONTENT_PADDING,
    width: '100%',
    maxWidth: PC_CONTENT_MAX,
  },

  // ── TYPOGRAPHY ──
  h1: { fontSize: 28, fontWeight: '700', color: Colors.dark },
  h2: { fontSize: 22, fontWeight: '700', color: Colors.dark },
  h3: { fontSize: 19, fontWeight: '700', color: Colors.dark },
  text: { fontSize: 14, color: Colors.dark },
  textLight: { fontSize: 13, color: Colors.gray },

  // ── BUTTONS ──
  // On PC, buttons sit inside rows/toolbars — do NOT force alignSelf or flex.
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  btnPrimary: {
    backgroundColor: Colors.orange,
  },
  btnPrimaryText: {
    color: Colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  btnText: {
    color: Colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
  btnOutline: {
    backgroundColor: 'transparent',
    borderColor: Colors.border,
    borderWidth: 1,
  },
  btnOutlineText: {
    color: Colors.dark,
    fontSize: 13,
    fontWeight: '600',
  },

  // ── CARDS ──
  card: {
    backgroundColor: Colors.white,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: Layout.radius,
    ...Shadows.sm,
    marginBottom: 16,
    overflow: 'hidden',
  },
  cardHeader: {
    paddingTop: 18,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.dark,
  },
  cardBody: {
    padding: 20,
  },

  // ── BADGES ──
  badgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 99,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  badgeOperational:     { backgroundColor: Colors.greenLight },
  badgeOperationalText: { color: Colors.green },
  badgePending:         { backgroundColor: Colors.yellowLight },
  badgePendingText:     { color: Colors.yellow },
  badgeDanger:          { backgroundColor: Colors.redLight },
  badgeDangerText:      { color: Colors.red },

  // ── FORM FIELDS ──
  formGroup: { marginBottom: 16 },
  label: {
    fontSize: 11, fontWeight: '700', color: Colors.gray,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.white,
    borderWidth: 1, borderColor: Colors.border,
    borderRadius: 8,
    paddingVertical: 10, paddingHorizontal: 14,
    fontSize: 14, color: Colors.dark,
    maxWidth: 600,
  },

  // ── KPI CARDS ──
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  kpiMini: {
    backgroundColor: Colors.white,
    borderColor: Colors.border, borderWidth: 1,
    borderRadius: 14,
    padding: 18,
    ...Shadows.sm,
    flex: 1,
    minWidth: PC_KPI_MIN_WIDTH,
  },
  kpiLabel: {
    fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.8,
    color: Colors.gray, fontWeight: '700',
  },
  kpiValue: {
    fontSize: 30, fontWeight: '700', color: Colors.dark, marginTop: 6,
  },
  kpiSub: { fontSize: 11, color: Colors.gray, marginTop: 4 },

  // ── AI BOX ──
  aiBox: {
    backgroundColor: Colors.dark, borderRadius: Layout.radius,
    padding: 20, flexDirection: 'row', gap: 16,
  },
  aiIconWrap: { marginTop: 2 },
  aiContent:  { flex: 1 },
  aiLabel: {
    fontSize: 10, fontWeight: '700', letterSpacing: 0.8,
    textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)', marginBottom: 6,
  },
  aiText: { fontSize: 13, lineHeight: 20, color: 'rgba(255,255,255,0.85)' },

  // ── TIMELINE ──
  timelineWrap:  { paddingLeft: 10 },
  timelineItem:  { flexDirection: 'row', gap: 12, marginBottom: 20 },
  timelineLine: {
    position: 'absolute', left: 14, top: 20, bottom: -20, width: 2,
    backgroundColor: Colors.border,
  },
  timelineDot: { width: 12, height: 12, borderRadius: 6, marginTop: 4, zIndex: 1 },
  timelineDotDone:    { backgroundColor: Colors.green },
  timelineDotCurrent: { backgroundColor: Colors.orange },
  timelineDotFuture:  { backgroundColor: Colors.border },
  timelineContent: { flex: 1 },
  timelineDate: { fontSize: 11, color: Colors.gray, fontWeight: '500', marginBottom: 2 },
  timelineTitle: { fontWeight: '700', fontSize: 13, color: Colors.dark },
  timelineDesc: { fontSize: 12, color: Colors.gray, marginTop: 3 },

  // ── TICKETS ──
  ticketCard: {
    backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border,
    borderRadius: Layout.radius, paddingVertical: 18, paddingHorizontal: 20,
    marginBottom: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 14,
  },
  ticketIcon: {
    width: 40, height: 40, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bg,
  },
  ticketContent: { flex: 1 },
  ticketTitle: { fontWeight: '700', fontSize: 13, color: Colors.dark, marginBottom: 3 },
  ticketMeta: { fontSize: 11, color: Colors.gray },

  // ── PROGRESS ──
  progressBarWrap: {
    height: 6, backgroundColor: Colors.border,
    borderRadius: 99, overflow: 'hidden', width: '100%',
  },
  progressFillOrange: { height: '100%', backgroundColor: Colors.orange, borderRadius: 99 },
  progressFillTeal:   { height: '100%', backgroundColor: Colors.teal,   borderRadius: 99 },
  progressFillGreen:  { height: '100%', backgroundColor: Colors.green,  borderRadius: 99 },

  // ── HORIZONTAL TABS ──
  tabNav: {
    flexDirection: 'row', gap: 4,
    backgroundColor: Colors.bg, padding: 4,
    borderRadius: 10, borderWidth: 1, borderColor: Colors.border,
    marginBottom: 20,
  },
  tabItem:          { paddingVertical: 7, paddingHorizontal: 20, borderRadius: 8 },
  tabItemActive:    { backgroundColor: Colors.white, ...Shadows.sm },
  tabItemText:      { fontSize: 13, fontWeight: '600', color: Colors.gray },
  tabItemTextActive: { color: Colors.dark },

  // ── EMPTY STATES ──
  emptyState: {
    alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 15, fontWeight: '700', color: Colors.dark, marginBottom: 6, marginTop: 12,
  },
  emptyDesc: { fontSize: 13, color: Colors.gray, textAlign: 'center' },
});