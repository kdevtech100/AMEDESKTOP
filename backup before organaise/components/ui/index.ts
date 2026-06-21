/**
 * components/ui/index.ts
 * Central export barrel — import everything from here.
 *
 * Example:
 *   import { StatusBadge, EmptyState, KpiBox, TabBar } from '../../components/ui';
 */

// Data display
export { InfoRow, KV, Pill, SectionHeader } from './DataDisplay';

// Status / badge
export { StatusBadge } from './StatusBadge';

// Empty placeholder
export { EmptyState } from './EmptyState';

// KPI / stat cards
export { KpiBox, KpiChip, ListRow } from './KpiCards';

// Modal chrome
export { ModalFooter, ModalHeader } from './ModalPrimitives';

// Table layout
export { Td, THeader, Th, TRow } from './TablePrimitives';

// Form inputs
export { FormField, FormRow } from './FormField';

// Navigation
export type { Tab } from './TabBar';
export { TabBar } from './TabBar';

// Timeline
export { TimelineItem } from './TimelineItem';

// Buttons
export { ActionButton } from './ActionButton';
