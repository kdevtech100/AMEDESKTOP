/**
 * ModalPrimitives.tsx
 * Shared header and footer strips for bottom-sheet / full-screen modals.
 *
 * Exports:
 *   - ModalHeader  — title row with a close (×) button
 *   - ModalFooter  — primary action button row with loading state
 *
 * Used in: admin/form-builder, admin/profile, admin/cluster-detail,
 *          assessor/new-assessment, assessor/start-assessment, etc.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';
import { globalStyles } from '../../styles/globalStyles';

// ── ModalHeader ───────────────────────────────────────────────────────────
interface ModalHeaderProps {
  title: string;
  onClose: () => void;
}

export const ModalHeader = ({ title, onClose }: ModalHeaderProps) => (
  <View style={{
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  }}>
    <Text style={{ fontSize: 16, fontWeight: '700', color: Colors.dark }}>{title}</Text>
    <Pressable onPress={onClose} hitSlop={8}>
      <Ionicons name="close" size={24} color={Colors.gray} />
    </Pressable>
  </View>
);

// ── ModalFooter ───────────────────────────────────────────────────────────
interface ModalFooterProps {
  onSave: () => void;
  saving: boolean;
  saveLabel?: string;
  /** Optional cancel handler; renders a secondary outline button if provided */
  onCancel?: () => void;
  cancelLabel?: string;
}

export const ModalFooter = ({
  onSave,
  saving,
  saveLabel = 'Save',
  onCancel,
  cancelLabel = 'Cancel',
}: ModalFooterProps) => (
  <View style={{
    flexDirection: 'row',
    gap: 10,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  }}>
    {onCancel && (
      <Pressable
        style={[globalStyles.btn, globalStyles.btnOutline, { flex: 1 }]}
        onPress={onCancel}
        disabled={saving}
      >
        <Text style={globalStyles.btnOutlineText}>{cancelLabel}</Text>
      </Pressable>
    )}
    <Pressable
      style={[globalStyles.btn, globalStyles.btnPrimary, { flex: 1 }, saving && { opacity: 0.7 }]}
      onPress={onSave}
      disabled={saving}
    >
      {saving
        ? <ActivityIndicator color={Colors.white} />
        : <Text style={globalStyles.btnPrimaryText}>{saveLabel}</Text>
      }
    </Pressable>
  </View>
);
