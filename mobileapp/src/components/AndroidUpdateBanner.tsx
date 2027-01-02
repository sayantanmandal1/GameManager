import { nativeBuildVersion } from 'expo-application';
import { useEffect, useState } from 'react';
import { Alert, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ANDROID_UPDATE_URL, allowsDirectApkUpdates, hasAndroidUpdate } from '../services/appUpdate';
import { colors } from '../theme';

export function AndroidUpdateBanner() {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android' || __DEV__ || !allowsDirectApkUpdates(process.env.EXPO_PUBLIC_ANDROID_DISTRIBUTION)) return;
    let active = true;
    let pending: AbortController | undefined;
    const check = async () => {
      if (pending) return;
      const request = new AbortController();
      pending = request;
      const timeout = setTimeout(() => request.abort(), 10_000);
      try {
        const available = await hasAndroidUpdate(Number(nativeBuildVersion), request.signal);
        if (active) setUpdateAvailable(available);
      } catch {
        if (active) console.warn('Could not check for a GameVerse Android update.');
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
  }, []);

  if (!updateAvailable) return null;

  return (
    <View style={styles.banner}>
      <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">Update available</Text>
      <Text style={styles.message}>A new GameVerse version is ready. You can keep playing and update later.</Text>
      <Pressable
        style={styles.button}
        accessibilityRole="button"
        onPress={() => {
          void Linking.openURL(ANDROID_UPDATE_URL).catch(() => {
            Alert.alert('Could not open the download', 'Please try again.');
          });
        }}
      >
        <Text style={styles.buttonText}>Download update</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { marginTop: 16, padding: 16, gap: 8, borderRadius: 16, backgroundColor: colors.surface },
  title: { fontSize: 16, fontWeight: '700', color: colors.text },
  message: { color: colors.muted },
  button: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 12, backgroundColor: colors.mint },
  buttonText: { color: colors.background, fontWeight: '700' },
});
