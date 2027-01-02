import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.secondbrain.app',
  appName: 'Second Brain',
  webDir: 'dist/second-brain/browser',
  backgroundColor: '#000000',
  android: {
    allowMixedContent: false
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#000000',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP'
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#000000'
    },
    LocalNotifications: {
      iconColor: '#d4af37'
    }
  }
};

export default config;
