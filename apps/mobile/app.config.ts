import type { ExpoConfig } from 'expo/config';

// SERVER_URL: the game server address. For phones on your Wi-Fi use your PC's LAN IP,
// e.g. SERVER_URL=http://192.168.1.20:3000 npm run dev:mobile
const serverUrl = process.env.SERVER_URL ?? 'http://localhost:3000';

const config: ExpoConfig = {
  name: 'Category X',
  slug: 'category-x',
  version: '0.1.0',
  scheme: 'categoryx',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
  },
  android: {
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: ['expo-router', 'expo-status-bar'],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    serverUrl,
  },
};

export default config;
