import Constants from 'expo-constants';
import { StyleSheet, Text, View } from 'react-native';
import { MAX_PLAYERS, MIN_PLAYERS } from '@catx/shared';

// Placeholder home screen; replaced in prompt 06/07. Proves the shared package resolves.
export default function Home() {
  const serverUrl = Constants.expoConfig?.extra?.serverUrl as string | undefined;
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Category X</Text>
      <Text>
        {MIN_PLAYERS}–{MAX_PLAYERS} players
      </Text>
      <Text style={styles.small}>Server: {serverUrl}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 32, fontWeight: '700' },
  small: { fontSize: 12, opacity: 0.6 },
});
