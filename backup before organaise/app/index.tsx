import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import * as Crypto from 'expo-crypto';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Colors } from '../constants/Theme';
import { loginAdmin, loginAssessor, loginOwner } from '../src/api/service';
import { getDB } from '../src/db';
import { getOfflineCredentials, saveOfflineCredentials } from '../src/db/cache.repo';
import { getToken, getUser, saveToken, saveUser } from '../src/storage/secureStore';
import { warmUpAssessorCache } from '../src/sync/cache.warmup';
import { globalStyles } from '../styles/globalStyles';

const hashPassword = async (password: string): Promise<string> => {
  return await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    password
  );
};

type Role = 'admin' | 'assessor' | 'owner';
const { width } = Dimensions.get('window');

export default function LoginScreen() {
  const router = useRouter();

  const [activeRole, setActiveRole]   = useState<Role>('admin');
  const [identifier, setIdentifier]   = useState('');
  const [password, setPassword]       = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading]         = useState(false);
  const [errorMsg, setErrorMsg]       = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  // ── Auto-resume if already logged in ────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const [token, user] = await Promise.all([getToken(), getUser()]);
        if (token && user?.role) {
          router.replace(`/${user.role}/dashboard` as any);
          return;
        }
      } catch { /* no session */ }
      setIsCheckingSession(false);
    })();
  }, []);

  const handleRoleChange = (role: Role) => {
    setActiveRole(role);
    setErrorMsg(null);
  };

  // ── MAIN LOGIN HANDLER ───────────────────────────────────────
  const handleLogin = async () => {
    if (!identifier.trim() || !password.trim()) {
      setErrorMsg('Please enter your credentials.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    // ── 1. Try online login first ────────────────────────────
    try {
      if (activeRole === 'admin') {
        await loginAdmin(identifier.trim(), password);
        router.replace('/admin/dashboard');
        return;
      }

      if (activeRole === 'assessor') {
        const res = await loginAssessor(identifier.trim(), password);

        // Save offline credentials immediately after successful online login
        if (res?.data?.token && res?.data?.user) {
          const hash = await hashPassword(password);
          const db = await getDB();
          await saveOfflineCredentials(
            db,
            res.data.user.id,
            identifier.trim().toLowerCase(),
            hash,
            JSON.stringify({ ...res.data.user, role: 'assessor' }),
            res.data.token,
          );

          // Warm up the offline cache in the background — don't await,
          // don't block navigation. It runs while the dashboard loads.
          warmUpAssessorCache().catch(() => {});
        }

        router.replace('/assessor/dashboard');
        return;
      }

      if (activeRole === 'owner') {
        await loginOwner(identifier.trim(), password);
        router.replace('/owner/dashboard');
        return;
      }

    } catch (onlineError: any) {
      // ── 2. Online failed — try offline login for assessor ──
      if (activeRole === 'assessor') {
        const offlineResult = await tryOfflineLogin(identifier.trim(), password);
        if (offlineResult === 'ok') {
          router.replace('/assessor/dashboard');
          return;
        }
        if (offlineResult === 'wrong_password') {
          setErrorMsg('Incorrect password. Connect to internet to reset.');
          setLoading(false);
          return;
        }
        // offlineResult === 'no_offline_data'
        setErrorMsg(onlineError.message );
        setLoading(false);
        return;
      }

      // Admin and owner have no offline login — show network error
      setErrorMsg(
        onlineError.message?.toLowerCase().includes('network') ||
        onlineError.message?.toLowerCase().includes('fetch')
          ? 'No internet connection. Connect to log in.'
          : onlineError.message || 'Login failed. Please try again.',
      );
      setLoading(false);
    }
  };

  // ── OFFLINE LOGIN ────────────────────────────────────────────
  const tryOfflineLogin = async (
    email: string,
    password: string,
  ): Promise<'ok' | 'wrong_password' | 'no_offline_data'> => {
    try {
      const db = await getDB();
      const creds = await getOfflineCredentials(db, email.toLowerCase());
      if (!creds) return 'no_offline_data';

      const hash = await hashPassword(password);
      if (hash !== creds.password_hash) return 'wrong_password';

      // Credentials match — restore session from stored data
      const user = JSON.parse(creds.user_json);
      await saveToken(creds.token);
      await saveUser(user);

      return 'ok';
    } catch {
      return 'no_offline_data';
    }
  };

  // ── Show nothing while checking existing session ─────────────
  if (isCheckingSession) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <LinearGradient
          colors={[Colors.dark, '#1a2f2f', Colors.teal]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <ActivityIndicator color="#fff" size="large" />
      </View>
    );
  }

  // ── RENDER ───────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <LinearGradient
        colors={[Colors.dark, '#1a2f2f', Colors.teal]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        {/* Brand Header */}
        <View style={styles.brandContainer}>
          <Image
            source={require('../assets/logo.webp')}
            style={styles.logoImage}
            resizeMode="contain"
          />
          <Text style={styles.tagline}>Homestay Assessment Platform</Text>
        </View>

        {/* Login Card */}
        <BlurView intensity={40} tint="dark" style={styles.loginCard}>
          <Text style={styles.cardTitle}>Welcome back</Text>
          <Text style={styles.cardSubtitle}>Sign in to your dashboard</Text>

          {/* Role Tabs */}
          <View style={styles.roleTabs}>
            {(['admin', 'assessor', 'owner'] as Role[]).map(role => (
              <Pressable
                key={role}
                style={[styles.roleTab, activeRole === role && { backgroundColor: Colors.orange }]}
                onPress={() => handleRoleChange(role)}
                disabled={loading}
              >
                <Text style={[styles.roleTabText, activeRole === role && styles.roleTabTextActive]}>
                  {role.charAt(0).toUpperCase() + role.slice(1)}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Offline badge for assessor */}
          {activeRole === 'assessor' && (
            <View style={styles.offlineBadge}>
              <Text style={styles.offlineBadgeText}>
                ✓ Offline login supported — log in once online to enable
              </Text>
            </View>
          )}

          {/* Email / Identifier */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>
              {activeRole === 'owner' ? 'PHONE NUMBER OR EMAIL' : 'EMAIL ADDRESS'}
            </Text>
            <TextInput
              style={styles.input}
              placeholder={activeRole === 'owner' ? '+91 XXXXX / owner@demo.com' : `demo@${activeRole}.com`}
              placeholderTextColor="rgba(255,255,255,0.2)"
              keyboardType={activeRole === 'owner' ? 'default' : 'email-address'}
              autoCapitalize="none"
              autoCorrect={false}
              value={identifier}
              onChangeText={setIdentifier}
              editable={!loading}
            />
          </View>

          {/* Password */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>PASSWORD</Text>
            <View style={styles.passwordWrapper}>
              <TextInput
                style={[styles.input, { flex: 1, borderWidth: 0, backgroundColor: 'transparent' }]}
                placeholder="••••••••"
                placeholderTextColor="rgba(255,255,255,0.2)"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                editable={!loading}
                onSubmitEditing={handleLogin}
                returnKeyType="done"
              />
              <Pressable style={styles.eyeBtn} onPress={() => setShowPassword(v => !v)} hitSlop={10}>
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color="rgba(255,255,255,0.4)"
                />
              </Pressable>
            </View>
          </View>

          {/* Error */}
          {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}

          {/* Login Button */}
          <Pressable
            style={[
              globalStyles.btn,
              globalStyles.btnPrimary,
              { marginTop: 10, paddingVertical: 14 },
              loading && { opacity: 0.7 },
            ]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={globalStyles.btnPrimaryText}>Login to Dashboard</Text>
            }
          </Pressable>

        </BlurView>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Powered by</Text>
          <Image
            source={require('../assets/gram_connect.webp')}
            style={styles.footerLogo}
            resizeMode="contain"
          />
        </View>

      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container:       { flex: 1 },
  keyboardView:    { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },

  brandContainer:  { alignItems: 'center', marginBottom: 40, zIndex: 1 },
  logoImage:       { width: 200, height: 80, marginBottom: 12 },
  tagline:         { color: 'rgba(255,255,255,0.5)', fontSize: 12, letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: '500' },

  loginCard:       { width: width > 420 ? 420 : '100%', padding: 30, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', overflow: 'hidden', zIndex: 1 },
  cardTitle:       { color: '#fff', fontSize: 22, fontWeight: '700', marginBottom: 6 },
  cardSubtitle:    { color: 'rgba(255,255,255,0.45)', fontSize: 13, marginBottom: 28 },

  roleTabs:        { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 10, padding: 4, marginBottom: 16 },
  roleTab:         { flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  roleTabText:     { fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.4)' },
  roleTabTextActive: { color: '#fff' },

  offlineBadge:    { backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 8, padding: 8, marginBottom: 20, alignItems: 'center' },
  offlineBadgeText: { fontSize: 11, color: Colors.teal, fontWeight: '600' },

  formGroup:       { marginBottom: 18 },
  label:           { fontSize: 12, fontWeight: '600', color: 'rgba(255,255,255,0.5)', marginBottom: 6, letterSpacing: 0.5 },
  input:           { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 10, paddingVertical: 14, paddingHorizontal: 16, color: '#fff', fontSize: 14 },
  passwordWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 10 },
  eyeBtn:          { padding: 14 },
  errorText:       { color: '#ff6b6b', fontSize: 13, marginBottom: 15, textAlign: 'center', fontWeight: '500' },
  footer:          { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 32, justifyContent: 'center' },
  footerText:      { color: 'rgba(255,255,255,0.3)', fontSize: 11, fontWeight: '500' },
  footerLogo:      { width: 80, height: 24, opacity: 0.5 },
});