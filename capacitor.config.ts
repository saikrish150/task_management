import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.secondbrain.app',
  appName: 'Second Brain',
  webDir: 'dist/second-brain/browser',
  backgroundColor: '#050505',
  android: {
    allowMixedContent: false
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#050505',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP'
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#050505'
    },
    LocalNotifications: {
      iconColor: '#d4af37'
    }
  }
};

export default config;
