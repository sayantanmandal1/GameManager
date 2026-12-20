import { nativeBuildVersion } from 'expo-application';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Linking, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ANDROID_UPDATE_URL, requiresAndroidUpdate } from '../services/appUpdate';
import { colors } from '../theme';

type Status = 'checking' | 'allowed' | 'required' | 'unavailable';

export function AndroidUpdateGate({ children }: { children: ReactNode }) {
  const enabled = Platform.OS === 'android' && !__DEV__;
  const [status, setStatus] = useState<Status>('checking');
  const [attempt, setAttempt] = useState(0);
  const [downloadError, setDownloadError] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let pending: AbortController | undefined;
    const check = async () => {
      if (pending) return;
      const request = new AbortController();
      pending = request;
      const timeout = setTimeout(() => request.abort(), 10_000);
      try {
        const required = await requiresAndroidUpdate(Number(nativeBuildVersion), request.signal);
        if (active) setStatus(required ? 'required' : 'allowed');
      } catch {
        if (active) setStatus((previous) => previous === 'required' ? previous : 'unavailable');
      } finally {
        clearTimeout(timeout);
        pending = undefined;
      }
    };
    void check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void check();
    }, 300_000);
    return () => {
      active = false;
      pending?.abort();
      subscription.remove();
      clearInterval(interval);
    };
  }, [enabled, attempt]);

  if (!enabled || status === 'allowed') return children;
  if (status === 'checking') {
    return (
      <SafeAreaView style={styles.screen}>
        <ActivityIndicator color={colors.mint} />
        <Text style={styles.message}>Checking for updates...</Text>
      </SafeAreaView>
    );
  }

  const required = status === 'required';
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title} accessibilityRole="header">
        {required ? 'Update required' : 'Could not check for updates'}
      </Text>
      <Text style={styles.message}>
        {required ? 'Download and install the latest GameVerse APK to keep playing.'
          : 'Check your internet connection and try again.'}
      </Text>
      {downloadError && <Text style={styles.message} accessibilityRole="alert">Could not open the download. Try again.</Text>}
      <Pressable
        style={styles.button}
        accessibilityRole="button"
        onPress={() => {
          if (required) {
            setDownloadError(false);
            void Linking.openURL(ANDROID_UPDATE_URL).catch(() => setDownloadError(true));
          } else {
            setStatus('checking');
            setAttempt((value) => value + 1);
          }
        }}
      >
        <Text style={styles.buttonText}>{required ? 'Download update' : 'Check again'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: colors.background },
  title: { textAlign: 'center', fontSize: 26, fontWeight: '700', color: colors.text },
  message: { textAlign: 'center', color: colors.muted },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 24, borderRadius: 16, backgroundColor: colors.mint },
  buttonText: { color: colors.background, fontWeight: '700' },
});
