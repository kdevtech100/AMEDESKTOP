import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Colors } from '../constants/Theme';
import { clearSession, getUser } from '../src/storage/secureStore';

type Role = 'admin' | 'assessor' | 'owner';

interface TopNavProps {
  title?: string;
  subtitle?: string;
  currentRole?: Role;
}

// ── Nav definitions per role ───────────────────────────────────
const NAV: Record<Role, { sections: { title: string; items: { label: string; icon: string; path: string; badge?: string; badgeColor?: string }[] }[] }> = {
  admin: {
    sections: [
      {
        title: 'Command Centre',
        items: [
          { label: 'Dashboard',           icon: 'grid-outline',                   path: '/admin/dashboard' },
          { label: 'All Homestays',        icon: 'home-outline',                   path: '/admin/homestays' },
          { label: 'Clusters',             icon: 'layers-outline',                 path: '/admin/cluster-detail' },
          { label: 'Assessments',          icon: 'clipboard-outline',              path: '/admin/assessments' },
          { label: 'Evidence Review',      icon: 'checkmark-done-circle-outline',  path: '/admin/evidence' },
          { label: 'Form Builder',         icon: 'construct-outline',              path: '/admin/form-builder' },
        ],
      },
      {
        title: 'People',
        items: [
          { label: 'Add Assessor / Mentor',    icon: 'person-add-outline', path: '/admin/add-mentor' },
          { label: 'Assessors & Mentors List', icon: 'list-outline',       path: '/admin/mentors-list' },
        ],
      },
      {
        title: 'Programme Workflow',
        items: [
          { label: 'Training Management',    icon: 'school-outline',     path: '/admin/training' },
          { label: 'Post-Training Support',  icon: 'ribbon-outline',     path: '/admin/support' },
          { label: 'Knowledgebase',          icon: 'library-outline',    path: '/admin/knowledgebase' },
          { label: 'Sync Monitor',           icon: 'sync-outline',       path: '/admin/sync' },
          { label: 'Support Tickets',        icon: 'ticket-outline',     path: '/admin/tickets' },
        ],
      },
    ],
  },

  assessor: {
    sections: [
      {
        title: 'Field Ops',
        items: [
          { label: 'Dashboard',              icon: 'grid-outline',          path: '/assessor/dashboard' },
          { label: 'My Homestays',           icon: 'home-outline',          path: '/assessor/homestays' },
          { label: 'New Assessment',         icon: 'add-circle-outline',    path: '/assessor/new-assessment' },
          { label: 'My Profile',             icon: 'person-outline',        path: '/assessor/profile' },
        ],
      },
      
      {
        title: 'Assessment Work',
        items: [
          { label: 'My Assessments',         icon: 'document-text-outline', path: '/assessor/assessments' },
          { label: 'Drafts & Reassessments', icon: 'alert-circle-outline',  path: '/assessor/reassessments' },
          { label: 'Sync Manager',           icon: 'sync-outline',          path: '/assessor/sync' }
        ],
      },
      {
        title: 'Mentor Support',
        items: [
          { label: '6-Month Journeys',       icon: 'map-outline',           path: '/assessor/journeys' },
          { label: 'Support Requests',       icon: 'chatbubbles-outline',   path: '/assessor/requests' },
        ],
      },
    ],
  },

  owner: {
    sections: [
      {
        title: 'My Homestay',
        items: [
          { label: 'My Dashboard',           icon: 'grid-outline',          path: '/owner/dashboard' },
          { label: 'Profile & Services',     icon: 'storefront-outline',    path: '/owner/profile' },
          { label: 'Assessment Reports',     icon: 'analytics-outline',     path: '/owner/reports' },
        ],
      },
      {
        title: 'Support & Growth',
        items: [
          { label: 'My Support Journey',     icon: 'trending-up-outline',   path: '/owner/journey' },
          { label: 'Request Support',        icon: 'help-buoy-outline',     path: '/owner/request' },
          { label: 'My Requests',            icon: 'mail-unread-outline',   path: '/owner/requests' },
        ],
      },
    ],
  },
};

const ROLE_LABEL: Record<Role, string> = {
  admin:    'Admin',
  assessor: 'Assessor',
  owner:    'Owner',
};

const ROLE_COLOR: Record<Role, string> = {
  admin:    Colors.dark,
  assessor: Colors.teal,
  owner:    Colors.orange,
};

// ── Component ─────────────────────────────────────────────────
export default function TopNav({
  title    = 'Command Centre',
  subtitle = 'Holistic Homestay Support',
  currentRole = 'admin',
}: TopNavProps) {
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [userName, setUserName] = useState('');

  useEffect(() => {
    getUser().then(u => { if (u?.name) setUserName(u.name); });
  }, []);

  const handleNavigate = (path: string) => {
    setMenuVisible(false);
    setTimeout(() => router.push(path as any), 150);
  };

  const handleLogout = () => {
    Alert.alert(
      'Log Out',
      'Are you sure you want to log out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            setMenuVisible(false);
            await clearSession();
            router.replace('/' as any);
          },
        },
      ]
    );
  };

  const nav = NAV[currentRole];
  const roleColor = ROLE_COLOR[currentRole];

  return (
    <>
      {/* ── HEADER BAR ── */}
      <View style={styles.headerContainer}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerSubtitle}>{subtitle}</Text>
          <Text style={styles.headerTitle}>{title}</Text>
        </View>
        <Pressable style={styles.menuButton} onPress={() => setMenuVisible(true)}>
          <Ionicons name="menu" size={24} color={Colors.white} />
        </Pressable>
      </View>

      {/* ── SLIDE-UP MENU ── */}
      <Modal visible={menuVisible} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setMenuVisible(false)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setMenuVisible(false)} />
          <View style={styles.sheet}>

            {/* Sheet header */}
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                {/* Role pill */}
                <View style={[styles.rolePill, { backgroundColor: roleColor + '18', borderColor: roleColor }]}>
                  <View style={[styles.roleDot, { backgroundColor: roleColor }]} />
                  <Text style={[styles.roleLabel, { color: roleColor }]}>{ROLE_LABEL[currentRole]}</Text>
                </View>
                {userName ? (
                  <Text style={styles.userName} numberOfLines={1}>{userName}</Text>
                ) : null}
              </View>
              <Pressable onPress={() => setMenuVisible(false)} style={{ padding: 4 }} hitSlop={8}>
                <Ionicons name="close-circle" size={28} color={Colors.gray} />
              </Pressable>
            </View>

            {/* Nav items — only the current role's pages */}
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              {nav.sections.map(section => (
                <View key={section.title}>
                  <NavSection title={section.title} />
                  {section.items.map(item => (
                    <NavItem
                      key={item.path}
                      label={item.label}
                      icon={item.icon}
                      badge={item.badge}
                      badgeColor={item.badgeColor}
                      onPress={() => handleNavigate(item.path)}
                    />
                  ))}
                </View>
              ))}

              {/* Logout at the bottom */}
              <View style={styles.logoutSection}>
                <Pressable style={styles.logoutBtn} onPress={handleLogout}>
                  <Ionicons name="log-out-outline" size={20} color={Colors.red} />
                  <Text style={styles.logoutText}>Log Out</Text>
                </Pressable>
              </View>
            </ScrollView>

          </View>
        </View>
      </Modal>
    </>
  );
}

// ── Sub-components ─────────────────────────────────────────────
const NavSection = ({ title }: { title: string }) => (
  <View style={styles.navSection}>
    <Text style={styles.navSectionText}>{title}</Text>
    <View style={styles.navSectionLine} />
  </View>
);

const NavItem = ({ label, icon, badge, badgeColor, onPress }: any) => (
  <Pressable style={styles.navItem} onPress={onPress}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Ionicons name={icon} size={20} color={Colors.dark} />
      <Text style={styles.navItemText}>{label}</Text>
    </View>
    {badge ? (
      <View style={[styles.badge, { backgroundColor: badgeColor || Colors.orange }]}>
        <Text style={styles.badgeText}>{badge}</Text>
      </View>
    ) : (
      <Ionicons name="chevron-forward" size={16} color={Colors.grayLight} />
    )}
  </Pressable>
);

// ── Styles ─────────────────────────────────────────────────────
const styles = StyleSheet.create({
  headerContainer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.white, paddingHorizontal: 20, paddingBottom: 15,
    paddingTop: Platform.OS === 'ios' ? 10 : 20,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerSubtitle: { fontSize: 11, color: Colors.orange, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 },
  headerTitle:    { fontSize: 22, fontWeight: '800', color: Colors.dark },
  menuButton:     { padding: 8, backgroundColor: Colors.dark, borderRadius: 10, marginLeft: 10 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.bg,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    overflow: 'hidden',
    height: Math.round(Dimensions.get('window').height * 0.88),
  },
  sheetHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 20, backgroundColor: Colors.white,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  rolePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 99, borderWidth: 1, marginBottom: 6,
  },
  roleDot:   { width: 7, height: 7, borderRadius: 4 },
  roleLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  userName:  { fontSize: 16, fontWeight: '700', color: Colors.dark },

  navSection: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24, marginBottom: 12 },
  navSectionText: { fontSize: 11, fontWeight: '800', color: Colors.gray, textTransform: 'uppercase', letterSpacing: 1 },
  navSectionLine: { flex: 1, height: 1, backgroundColor: Colors.border },

  navItem: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.white, padding: 16, borderRadius: 12,
    marginBottom: 8, borderWidth: 1, borderColor: Colors.border,
  },
  navItemText: { fontSize: 15, fontWeight: '600', color: Colors.dark },

  badge:     { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  badgeText: { color: Colors.white, fontSize: 11, fontWeight: '800' },

  logoutSection: { marginTop: 24, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 20 },
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: Colors.redLight, padding: 16, borderRadius: 12,
    borderWidth: 1, borderColor: Colors.red,
  },
  logoutText: { fontSize: 15, fontWeight: '700', color: Colors.red },
});