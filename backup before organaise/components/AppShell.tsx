/**
 * AppShell.tsx — Firgun Desktop Layout Shell
 * Renders SideNav on the left + page content on the right.
 * This is PC/Electron only — no mobile fallback needed.
 */

import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { PC_CONTENT_MAX } from '../constants/PCLayout';
import { Colors } from '../constants/Theme';
import SideNav from './SideNav';

type Role = 'admin' | 'assessor' | 'owner';

interface AppShellProps {
  children: React.ReactNode;
  currentRole?: Role;
}

export default function AppShell({ children, currentRole = 'admin' }: AppShellProps) {
  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Persistent left sidebar */}
      <SideNav currentRole={currentRole} />

      {/* Main content area */}
      <View style={styles.content}>
        <View style={styles.contentInner}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: Colors.bg,
  },
  content: {
    flex: 1,
    overflow: 'hidden',
  },
  contentInner: {
    flex: 1,
    width: '100%',
    maxWidth: PC_CONTENT_MAX,
  },
});