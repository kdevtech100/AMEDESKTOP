/**
 * SideNav.tsx — Firgun Desktop Sidebar
 * PC / Electron only. Uses web-native confirm() for logout.
 */

import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_WIDTH,
  Z_SIDEBAR,
} from '../constants/PCLayout';
import { Colors } from '../constants/Theme';
import { clearSession, getUser } from '../src/storage/secureStore';

type Role = 'admin' | 'assessor' | 'owner';

interface NavItem {
  label: string;
  icon: string;
  path: string;
  badge?: string;
  badgeColor?: string;
}
interface NavSection {
  title: string;
  items: NavItem[];
}
interface SideNavProps {
  currentRole?: Role;
}

const NAV: Record<Role, { sections: NavSection[] }> = {
  admin: {
    sections: [
      {
        title: 'Command Centre',
        items: [
          { label: 'Dashboard',         icon: 'grid-outline',                  path: '/admin/dashboard' },
          { label: 'All Homestays',     icon: 'home-outline',                  path: '/admin/homestays' },
          { label: 'Clusters',          icon: 'layers-outline',                path: '/admin/cluster-detail' },
          { label: 'Assessment Queue',  icon: 'checkbox-outline',              path: '/admin/assessment-queue' },
          { label: 'Assessment Forms',  icon: 'clipboard-outline',             path: '/admin/assessments' },
          { label: 'Evidence Review',   icon: 'checkmark-done-circle-outline', path: '/admin/evidence' },
          { label: 'Form Builder',      icon: 'construct-outline',             path: '/admin/form-builder' },
        ],
      },
      {
        title: 'People',
        items: [
          { label: 'Add Assessor / Mentor', icon: 'person-add-outline', path: '/admin/add-mentor' },
          { label: 'Assessors & Mentors',   icon: 'list-outline',       path: '/admin/mentors-list' },
        ],
      },
      {
        title: 'Programme',
        items: [
          { label: 'Training',        icon: 'school-outline',  path: '/admin/training' },
          { label: 'Post-Training',   icon: 'ribbon-outline',  path: '/admin/support' },
          { label: 'Knowledgebase',   icon: 'library-outline', path: '/admin/knowledgebase' },
          { label: 'Sync Monitor',    icon: 'sync-outline',    path: '/admin/sync' },
          { label: 'Support Tickets', icon: 'ticket-outline',  path: '/admin/tickets' },
        ],
      },
    ],
  },
  assessor: {
    sections: [
      {
        title: 'Field Ops',
        items: [
          { label: 'Dashboard',        icon: 'grid-outline',       path: '/assessor/dashboard' },
          { label: 'My Homestays',     icon: 'home-outline',       path: '/assessor/homestays' },
          { label: 'New Assessment',   icon: 'add-circle-outline', path: '/assessor/new-assessment' },
          { label: 'My Profile',       icon: 'person-outline',     path: '/assessor/profile' },
        ],
      },
      {
        title: 'Assessment Work',
        items: [
          { label: 'My Assessments',         icon: 'document-text-outline', path: '/assessor/assessments' },
          { label: 'Drafts & Reassessments', icon: 'alert-circle-outline',  path: '/assessor/reassessments' },
          { label: 'Sync Manager',           icon: 'sync-outline',          path: '/assessor/sync' },
        ],
      },
      {
        title: 'Mentor Support',
        items: [
          { label: '6-Month Journeys', icon: 'map-outline',        path: '/assessor/journeys' },
          { label: 'Support Requests', icon: 'chatbubbles-outline', path: '/assessor/requests' },
        ],
      },
    ],
  },
  owner: {
    sections: [
      {
        title: 'My Homestay',
        items: [
          { label: 'My Dashboard',       icon: 'grid-outline',       path: '/owner/dashboard' },
          { label: 'Profile & Services', icon: 'storefront-outline', path: '/owner/profile' },
          { label: 'Assessment Reports', icon: 'analytics-outline',  path: '/owner/reports' },
        ],
      },
      { 
        title: 'Support & Growth',
        items: [
          { label: 'My Support Journey', icon: 'trending-up-outline', path: '/owner/journey' },
          { label: 'Request Support',    icon: 'help-buoy-outline',   path: '/owner/request' },
          { label: 'My Requests',        icon: 'mail-unread-outline', path: '/owner/requests' },
          { label: 'Knowledge Base',     icon: 'library-outline',           path: '/owner/owner_knowledge' },
        ],
      },
    ],
  },
};

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', assessor: 'Assessor', owner: 'Owner' };
const ROLE_COLOR: Record<Role, string> = { admin: Colors.dark, assessor: Colors.teal, owner: Colors.orange };

export default function SideNav({ currentRole = 'admin' }: SideNavProps) {
  const router = useRouter();
  const activePath = usePathname();

  const [collapsed, setCollapsed] = useState(false);
  const [userName, setUserName] = useState('');
  // Inline logout confirmation state — no Alert.alert() on PC
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  useEffect(() => {
    getUser().then(u => { if (u?.name) setUserName(u.name); });
  }, []);

  const sidebarWidth = collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH;
  const nav = NAV[currentRole];
  const roleColor = ROLE_COLOR[currentRole];

  const handleNavigate = (path: string) => {
    router.push(path as any);
  };

  const handleLogout = async () => {
    await clearSession();
    router.replace('/' as any);
  };

  return (
    <View style={[styles.sidebar, { width: sidebarWidth }]}>

      {/* ── Brand ── */}
      <View style={styles.brand}>
        <View style={[styles.brandIcon, { backgroundColor: Colors.orange }]}>
          <Text style={styles.brandIconText}>F</Text>
        </View>
        {!collapsed && (
          <View style={{ flex: 1 }}>
            <Text style={styles.brandName}>Firgun</Text>
            <Text style={styles.brandSub}>Homestay Platform</Text>
          </View>
        )}
        <Pressable style={styles.collapseBtn} onPress={() => setCollapsed(c => !c)} hitSlop={8}>
          <Ionicons name={collapsed ? 'chevron-forward' : 'chevron-back'} size={14} color={Colors.gray} />
        </Pressable>
      </View>

      {/* ── Role pill ── */}
      {!collapsed && (
        <View style={[styles.rolePill, { backgroundColor: roleColor + '18', borderColor: roleColor }]}>
          <View style={[styles.roleDot, { backgroundColor: roleColor }]} />
          <Text style={[styles.roleLabel, { color: roleColor }]}>{ROLE_LABEL[currentRole]}</Text>
        </View>
      )}

      {/* ── Nav Items ── */}
      <ScrollView
        style={{ flex: 1, marginTop: 8 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 12 }}
      >
        {nav.sections.map(section => (
          <View key={section.title}>
            {!collapsed
              ? <Text style={styles.sectionLabel}>{section.title}</Text>
              : <View style={styles.sectionDivider} />
            }
            {section.items.map(item => {
              const isActive =
                activePath === item.path ||
                activePath.startsWith(item.path + '?') ||
                activePath.startsWith(item.path + '/') ||
                (item.path === '/admin/assessment-queue' && (
                  activePath.startsWith('/admin/assessment-review') ||
                  activePath.startsWith('/admin/assessment-verdict')
                ));
              return (
                <Pressable
                  key={item.path}
                  style={({ hovered }: any) => [
                    styles.navItem,
                    collapsed && styles.navItemCollapsed,
                    isActive && styles.navItemActive,
                    !isActive && hovered && styles.navItemHover,
                  ]}
                  onPress={() => handleNavigate(item.path)}
                >
                  <Ionicons
                    name={item.icon as any}
                    size={18}
                    color={isActive ? Colors.orange : Colors.dark}
                  />
                  {!collapsed && (
                    <Text style={[styles.navItemText, isActive && styles.navItemTextActive]} numberOfLines={1}>
                      {item.label}
                    </Text>
                  )}
                  {!collapsed && item.badge && (
                    <View style={[styles.badge, { backgroundColor: item.badgeColor || Colors.orange }]}>
                      <Text style={styles.badgeText}>{item.badge}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      {/* ── Footer ── */}
      <View style={styles.footer}>
        {/* Inline logout confirmation */}
        {showLogoutConfirm ? (
          <View style={styles.logoutConfirm}>
            <Text style={styles.logoutConfirmText}>Log out?</Text>
            <View style={styles.logoutConfirmBtns}>
              <Pressable style={styles.logoutCancelBtn} onPress={() => setShowLogoutConfirm(false)}>
                <Text style={styles.logoutCancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.logoutConfirmBtn} onPress={handleLogout}>
                <Text style={styles.logoutConfirmBtnText}>Log Out</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            {!collapsed && (
              <View style={styles.userRow}>
                <View style={styles.userAvatar}>
                  <Text style={styles.userAvatarText}>
                    {userName ? userName.charAt(0).toUpperCase() : '?'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.userName} numberOfLines={1}>{userName || '—'}</Text>
                  <Text style={[styles.userRole, { color: roleColor }]}>{ROLE_LABEL[currentRole]}</Text>
                </View>
              </View>
            )}
            <Pressable
              style={[styles.logoutBtn, collapsed && styles.logoutBtnCollapsed]}
              onPress={() => setShowLogoutConfirm(true)}
            >
              <Ionicons name="log-out-outline" size={16} color={Colors.red} />
              {!collapsed && <Text style={styles.logoutText}>Log Out</Text>}
            </Pressable>
          </>
        )}
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    height: '100%',
    backgroundColor: Colors.white,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
    flexDirection: 'column',
    zIndex: Z_SIDEBAR,
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 0 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
  },

  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  brandIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandIconText: { color: Colors.white, fontWeight: '800', fontSize: 15 },
  brandName:     { fontSize: 15, fontWeight: '800', color: Colors.dark, letterSpacing: -0.3 },
  brandSub:      { fontSize: 9, color: Colors.gray, fontWeight: '500', textTransform: 'uppercase', letterSpacing: 0.5 },
  collapseBtn:   { padding: 4, marginLeft: 'auto' },

  rolePill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginHorizontal: 12, marginTop: 12, marginBottom: 4,
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 99, borderWidth: 1, alignSelf: 'flex-start',
  },
  roleDot:  { width: 7, height: 7, borderRadius: 4 },
  roleLabel: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },

  sectionLabel: {
    fontSize: 10, fontWeight: '800', color: Colors.gray,
    textTransform: 'uppercase', letterSpacing: 1,
    marginTop: 18, marginBottom: 3, paddingHorizontal: 14,
  },
  sectionDivider: {
    height: 1, backgroundColor: Colors.border,
    marginHorizontal: 10, marginVertical: 8,
  },

  navItem: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 8, paddingHorizontal: 14,
    marginHorizontal: 6, borderRadius: 8, marginBottom: 1,
  },
  navItemCollapsed: {
    justifyContent: 'center', paddingHorizontal: 0, marginHorizontal: 8,
  },
  navItemActive: { backgroundColor: Colors.orangeLight },
  navItemHover:  { backgroundColor: Colors.bg },
  navItemText: { flex: 1, fontSize: 13, fontWeight: '600', color: Colors.dark },
  navItemTextActive: { color: Colors.orange },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10 },
  badgeText: { color: Colors.white, fontSize: 10, fontWeight: '800' },

  footer: {
    borderTopWidth: 1, borderTopColor: Colors.border,
    padding: 12, gap: 8,
  },
  userRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4,
  },
  userAvatar: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: Colors.dark, alignItems: 'center', justifyContent: 'center',
  },
  userAvatarText: { color: Colors.white, fontSize: 12, fontWeight: '700' },
  userName: { fontSize: 12, fontWeight: '700', color: Colors.dark },
  userRole: { fontSize: 10, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },

  logoutBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: Colors.redLight, paddingVertical: 8, paddingHorizontal: 12,
    borderRadius: 8, borderWidth: 1, borderColor: Colors.red,
  },
  logoutBtnCollapsed: { paddingHorizontal: 0 },
  logoutText: { fontSize: 12, fontWeight: '700', color: Colors.red },

  // Inline confirm UI
  logoutConfirm: {
    backgroundColor: Colors.redLight, borderRadius: 10,
    borderWidth: 1, borderColor: Colors.red, padding: 12, gap: 10,
  },
  logoutConfirmText: { fontSize: 13, fontWeight: '700', color: Colors.red, textAlign: 'center' },
  logoutConfirmBtns: { flexDirection: 'row', gap: 8 },
  logoutCancelBtn: {
    flex: 1, paddingVertical: 7, borderRadius: 6,
    backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center',
  },
  logoutCancelText: { fontSize: 12, fontWeight: '600', color: Colors.dark },
  logoutConfirmBtn: {
    flex: 1, paddingVertical: 7, borderRadius: 6,
    backgroundColor: Colors.red, alignItems: 'center',
  },
  logoutConfirmBtnText: { fontSize: 12, fontWeight: '700', color: Colors.white },
});