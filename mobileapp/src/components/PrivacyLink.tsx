import { Alert, Linking, Pressable, StyleSheet, Text } from 'react-native';
import { WEB_URL } from '../config';
import { colors } from '../theme';

export function PrivacyLink() {
  const openPrivacy = () => {
    void Linking.openURL(`${WEB_URL}/privacy`).catch(() => {
      Alert.alert('Could not open privacy information', 'Please check your connection and try again.');
    });
  };

  return (
    <Pressable onPress={openPrivacy} accessibilityRole="link" style={styles.link}>
      <Text style={styles.text}>Privacy and data requests</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  text: { color: colors.muted, textDecorationLine: 'underline' },
});
