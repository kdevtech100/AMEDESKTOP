import { Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useSync } from "../src/hooks/useSync";

export default function RootLayout() {
  // 1. Destructure the readiness state from our updated hook
  const { isDbReady, dbError } = useSync();

  // 2. If there is a fatal DB error, show a fallback UI
  if (dbError) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' }}>
        <View style={{ padding: 20, backgroundColor: '#ffebee', borderRadius: 8 }}>
          <View style={{ marginBottom: 8 }}>
            {/* You can add an error icon here */}
          </View>
          <View>
             {/* Text components for error message */}
             <View style={{ marginBottom: 4 }}>
                 Fatal Error: Could not initialize database
             </View>
             <View>
                {/* {dbError.message} */}
             </View>
          </View>
        </View>
      </View>
    );
  }

  // 3. While the DB is initializing (WASM booting up), show a loader
  if (!isDbReady) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f5' }}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  // 4. Only when isDbReady is true, render the navigation stack
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* --- Auth / Entry --- */}
      <Stack.Screen name="index" />

      {/* --- Admin / Command Centre --- */}
      <Stack.Screen name="admin/dashboard" />
      <Stack.Screen name="admin/homestays" />
      <Stack.Screen name="admin/cluster-detail" />
      <Stack.Screen name="admin/new-assessment" />
      <Stack.Screen name="admin/start-assessment" />
      <Stack.Screen name="admin/assessments" />
      <Stack.Screen name="admin/preview-assessment" />
      <Stack.Screen name="admin/add-mentor" />
      <Stack.Screen name="admin/mentors-list" />
      <Stack.Screen name="admin/mentor-profile" />
      
      {/* Admin Program Workflow */}
      <Stack.Screen name="admin/training" />
      <Stack.Screen name="admin/training-detail" />
      <Stack.Screen name="admin/support" />
      <Stack.Screen name="admin/knowledgebase" />
      <Stack.Screen name="admin/evidence" />
      <Stack.Screen name="admin/sync" />
      <Stack.Screen name="admin/tickets" />
      <Stack.Screen name="admin/form-builder" />
      <Stack.Screen name="admin/profile" />
      <Stack.Screen name="admin/assessment-detail" />
      <Stack.Screen name="admin/assessment-queue" />
      <Stack.Screen name="admin/assessment-review" />
      <Stack.Screen name="admin/assessment-verdict" />

      {/* --- Assessor / Field Ops --- */}
      <Stack.Screen name="assessor/dashboard" />
      <Stack.Screen name="assessor/homestays" />
      <Stack.Screen name="assessor/homestay-profile" />
      <Stack.Screen name="assessor/new-assessment" />
      <Stack.Screen name="assessor/start-assessment" />
      <Stack.Screen name="assessor/profile" />
      <Stack.Screen name="assessor/assessments" />
      <Stack.Screen name="assessor/reassessments" />
      <Stack.Screen name="assessor/journeys" />
      <Stack.Screen name="assessor/requests" />
      <Stack.Screen name="assessor/sync" />

      {/* --- Owner / My Homestay --- */}
      <Stack.Screen name="owner/dashboard" />
      <Stack.Screen name="owner/profile" />
      <Stack.Screen name="owner/reports" />
      <Stack.Screen name="owner/journey" />
      <Stack.Screen name="owner/request" />
      <Stack.Screen name="owner/requests" />
    </Stack>
  );
}