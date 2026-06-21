/**
 * AppModal.tsx
 * Full-featured modal component with header, scrollable content, and footer.
 * 
 * Features:
 * - Backdrop overlay with tap-to-close
 * - Header with title and close button
 * - Scrollable content area
 * - Optional footer for action buttons
 * 
 * Usage:
 *   <AppModal
 *     visible={showModal}
 *     title="Create Homestay"
 *     onClose={() => setShowModal(false)}
 *     footer={<ModalFooter onSave={handleSave} saving={saving} />}
 *   >
 *     <FormField label="Name" value={name} onChangeText={setName} />
 *   </AppModal>
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';
import { modalStyles } from '../../styles/sharedStyles';

interface AppModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Use wider modal for desktop/PC */
  pcMode?: boolean;
}

export const AppModal = ({
  visible,
  title,
  onClose,
  children,
  footer,
  pcMode = false,
}: AppModalProps) => {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={modalStyles.overlay}>
        {/* Backdrop - tap to close */}
        <Pressable
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          onPress={onClose}
        />

        {/* Modal sheet */}
        <View
          style={[modalStyles.sheet, pcMode && modalStyles.sheetPC]}
          onStartShouldSetResponder={() => true} // Prevent backdrop tap from closing
        >
          {/* Header */}
          <View style={modalStyles.header}>
            <Text style={modalStyles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={24} color={Colors.gray} />
            </Pressable>
          </View>

          {/* Scrollable content */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={modalStyles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>

          {/* Footer (optional) */}
          {footer && <View style={modalStyles.footer}>{footer}</View>}
        </View>
      </View>
    </Modal>
  );
};
