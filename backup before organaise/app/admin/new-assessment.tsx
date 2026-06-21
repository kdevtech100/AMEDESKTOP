import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import TopNav from '../../components/TopNav';
import { Colors } from '../../constants/Theme';
import { globalStyles } from '../../styles/globalStyles';

// --- MOCK DATA ---
const CLUSTERS = [
  { id: 'C1', name: 'Sumur Cluster' },
  { id: 'C2', name: 'Hanle Cluster' },
  { id: 'C3', name: 'Diskit–Digger Cluster' },
  { id: 'C4', name: 'Kumik Heritage Cluster' },
];

const HOMESTAYS = [
  { id: 'H1', name: 'Starlight Rooms', clusterId: 'C1', owner: 'Tundup Namgial' },
  { id: 'H2', name: 'Nubra Valley Stay', clusterId: 'C1', owner: 'Sonam Wangchuk' },
  { id: 'H3', name: 'Sky View Homestay', clusterId: 'C2', owner: 'Pema Chodon' },
  { id: 'H4', name: 'Valley Roots Homestay', clusterId: 'C3', owner: 'Rigzin Dorje' },
  { id: 'H5', name: 'Heritage Courtyard', clusterId: 'C4', owner: 'Aman Verma' },
  // Unassigned homestays
  { id: 'H6', name: 'Independent Pine Stay', clusterId: null, owner: 'Rahul Sharma' },
  { id: 'H7', name: 'Riverside Cottage', clusterId: null, owner: 'Meera Devi' },
];

export default function StartAssessmentGateway() {
  const router = useRouter();
  const params = useLocalSearchParams<{ clusterId?: string }>();

  // State
  const [selectedCluster, setSelectedCluster] = useState<any>(null);
  const [selectedHomestay, setSelectedHomestay] = useState<any>(null);
  
  // Modals for our "Select" dropdowns
  const [activeModal, setActiveModal] = useState<'none' | 'cluster' | 'homestay'>('none');

  // If a clusterId was passed via URL params, pre-select it
  useEffect(() => {
    if (params.clusterId) {
      const foundCluster = CLUSTERS.find(c => c.id === params.clusterId);
      if (foundCluster) setSelectedCluster(foundCluster);
    }
  }, [params.clusterId]);

  // Derived state: Filter homestays based on the selected cluster
  const availableHomestays = selectedCluster 
    ? HOMESTAYS.filter(h => h.clusterId === selectedCluster.id)
    : HOMESTAYS; // If no cluster is selected, show all (or you could filter to only unassigned: h.clusterId === null)

  const handleContinue = () => {
    if (!selectedHomestay) return;
    
    // Navigate to the actual form, passing the homestay ID
    router.push({
      pathname: '/admin/start-assessment' as any,
      params: { 
        homestayId: selectedHomestay.id,
        clusterId: selectedCluster?.id || 'unassigned'
      }
    });
  };

  return (
    <SafeAreaView style={globalStyles.container} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <TopNav 
        title="Start Assessment" 
        subtitle="Select the target property for this assessment." 
        currentRole="admin" 
      />

      <ScrollView style={globalStyles.pageContent} showsVerticalScrollIndicator={false}>
        
        <View style={styles.gatewayCard}>
          <View style={styles.iconWrapper}>
            <Ionicons name="home-outline" size={32} color={Colors.orange} />
          </View>
          <Text style={styles.cardTitle}>Target Identification</Text>
          <Text style={styles.cardDesc}>
            Select the cluster and the specific homestay you are evaluating. If the homestay is not yet mapped to a cluster, you can search for it directly.
          </Text>

          {/* STEP 1: CLUSTER SELECTION */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>1. Select Cluster (Optional)</Text>
            <Pressable 
              style={styles.selectBox} 
              onPress={() => setActiveModal('cluster')}
            >
              <Text style={[styles.selectText, !selectedCluster && { color: Colors.gray }]}>
                {selectedCluster ? selectedCluster.name : 'All Clusters / Unassigned'}
              </Text>
              {selectedCluster ? (
                <Pressable onPress={() => { setSelectedCluster(null); setSelectedHomestay(null); }} style={{ padding: 4 }}>
                    <Ionicons name="close-circle" size={18} color={Colors.gray} />
                </Pressable>
              ) : (
                <Ionicons name="chevron-down" size={18} color={Colors.gray} />
              )}
            </Pressable>
          </View>

          {/* STEP 2: HOMESTAY SELECTION */}
          <View style={[styles.formGroup, { marginTop: 20 }]}>
            <Text style={styles.label}>2. Select Homestay <Text style={{ color: Colors.red }}>*</Text></Text>
            <Pressable 
              style={[styles.selectBox, !selectedHomestay && { borderColor: Colors.orange }]} 
              onPress={() => setActiveModal('homestay')}
            >
              <Text style={[styles.selectText, !selectedHomestay && { color: Colors.gray }]}>
                {selectedHomestay ? `${selectedHomestay.name} (${selectedHomestay.owner})` : 'Tap to select a homestay...'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={Colors.gray} />
            </Pressable>
            
            {selectedCluster && availableHomestays.length === 0 && (
                <Text style={styles.warningText}>No homestays found in this cluster.</Text>
            )}
          </View>

        </View>

        {/* SUBMIT BUTTON */}
        <Pressable 
          style={[globalStyles.btn, globalStyles.btnPrimary, { marginTop: 20 }, !selectedHomestay && styles.btnDisabled]}
          onPress={handleContinue}
          disabled={!selectedHomestay}
        >
          <Text style={globalStyles.btnPrimaryText}>Start Assessment Form</Text>
          <Ionicons name="arrow-forward" size={18} color={Colors.white} style={{ marginLeft: 8 }} />
        </Pressable>

      </ScrollView>

      {/* --- SELECTION MODALS --- */}
      <Modal visible={activeModal !== 'none'} transparent={true} animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {activeModal === 'cluster' ? 'Select Cluster' : 'Select Homestay'}
              </Text>
              <Pressable onPress={() => setActiveModal('none')} style={{ padding: 4 }}>
                <Ionicons name="close" size={24} color={Colors.dark} />
              </Pressable>
            </View>

            <ScrollView style={{ padding: 20, maxHeight: 400 }}>
              
              {/* CLUSTER LIST */}
              {activeModal === 'cluster' && (
                <View>
                  <Pressable 
                    style={styles.listItem}
                    onPress={() => { setSelectedCluster(null); setSelectedHomestay(null); setActiveModal('none'); }}
                  >
                    <Text style={[styles.listText, !selectedCluster && { color: Colors.orange, fontWeight: '700' }]}>
                      All Clusters / Unassigned
                    </Text>
                    {!selectedCluster && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                  </Pressable>

                  {CLUSTERS.map(cluster => (
                    <Pressable 
                      key={cluster.id} 
                      style={styles.listItem}
                      onPress={() => { 
                        setSelectedCluster(cluster); 
                        setSelectedHomestay(null); // Reset homestay when cluster changes
                        setActiveModal('none'); 
                      }}
                    >
                      <Text style={[styles.listText, selectedCluster?.id === cluster.id && { color: Colors.orange, fontWeight: '700' }]}>
                        {cluster.name}
                      </Text>
                      {selectedCluster?.id === cluster.id && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                    </Pressable>
                  ))}
                </View>
              )}

              {/* HOMESTAY LIST */}
              {activeModal === 'homestay' && (
                <View>
                  {availableHomestays.map(home => (
                    <Pressable 
                      key={home.id} 
                      style={styles.listItem}
                      onPress={() => { setSelectedHomestay(home); setActiveModal('none'); }}
                    >
                      <View>
                        <Text style={[styles.listText, selectedHomestay?.id === home.id && { color: Colors.orange, fontWeight: '700' }]}>
                          {home.name}
                        </Text>
                        <Text style={{ fontSize: 12, color: Colors.gray, marginTop: 4 }}>
                          Owner: {home.owner} {home.clusterId ? '' : '· (Unassigned)'}
                        </Text>
                      </View>
                      {selectedHomestay?.id === home.id && <Ionicons name="checkmark-circle" size={20} color={Colors.orange} />}
                    </Pressable>
                  ))}

                  {availableHomestays.length === 0 && (
                    <Text style={{ textAlign: 'center', color: Colors.gray, marginTop: 20 }}>
                      No properties available.
                    </Text>
                  )}
                </View>
              )}
            </ScrollView>

          </View>
        </KeyboardAvoidingView>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  gatewayCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 10,
  },
  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.orangeLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.2)'
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.dark,
    marginBottom: 8,
  },
  cardDesc: {
    fontSize: 13,
    color: Colors.gray,
    lineHeight: 20,
    marginBottom: 24,
  },
  
  formGroup: {
    marginBottom: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.dark,
    marginBottom: 8,
  },
  selectBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  selectText: {
    fontSize: 15,
    color: Colors.dark,
    fontWeight: '500',
  },
  warningText: {
    fontSize: 12,
    color: Colors.red,
    marginTop: 8,
    fontWeight: '500'
  },
  
  btnDisabled: {
    backgroundColor: Colors.border,
    borderColor: Colors.border,
    opacity: 0.7,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.dark,
  },
  listItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.bg,
  },
  listText: {
    fontSize: 15,
    color: Colors.dark,
    fontWeight: '600',
  }
});