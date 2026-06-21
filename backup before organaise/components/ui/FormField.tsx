/**
 * FormField.tsx
 * Labelled text input used inside modals and inline forms.
 *
 * Exports:
 *   - FormField  — label + TextInput with optional textarea mode
 *   - FormRow    — horizontal flex wrapper for side-by-side FormFields
 *
 * Used in: admin/cluster-detail, admin/form-builder, admin/add-mentor,
 *          assessor/new-assessment, owner/request, etc.
 */
import React from 'react';
import { KeyboardTypeOptions, StyleSheet, Text, TextInput, View } from 'react-native';
import { Colors } from '../../constants/Theme';

// ── FormField ─────────────────────────────────────────────────────────────
interface FormFieldProps {
  label: string;
  placeholder?: string;
  value: string;
  onChangeText: (text: string) => void;
  isTextArea?: boolean;
  keyboardType?: KeyboardTypeOptions;
  editable?: boolean;
  /** Additional flex override — defaults to 1 */
  flex?: number;
}

export const FormField = ({
  label,
  placeholder,
  value,
  onChangeText,
  isTextArea = false,
  keyboardType = 'default',
  editable = true,
  flex = 1,
}: FormFieldProps) => (
  <View style={[S.wrap, { flex }]}>
    <Text style={S.label}>{label}</Text>
    <TextInput
      style={[S.input, isTextArea && S.textArea, !editable && S.disabled]}
      placeholder={placeholder}
      placeholderTextColor={Colors.grayLight}
      value={value}
      onChangeText={onChangeText}
      multiline={isTextArea}
      numberOfLines={isTextArea ? 4 : 1}
      keyboardType={keyboardType}
      editable={editable}
    />
  </View>
);

// ── FormRow ───────────────────────────────────────────────────────────────
interface FormRowProps {
  children: React.ReactNode;
  gap?: number;
}

export const FormRow = ({ children, gap = 14 }: FormRowProps) => (
  <View style={{ flexDirection: 'row', gap }}>{children}</View>
);

// ── Styles ────────────────────────────────────────────────────────────────
const S = StyleSheet.create({
  wrap: {
    marginBottom: 14,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.gray,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    fontSize: 14,
    color: Colors.dark,
  },
  textArea: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  disabled: {
    backgroundColor: Colors.bg,
    color: Colors.gray,
  },
});
