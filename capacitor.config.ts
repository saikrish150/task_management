import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.secondbrain.app',
  appName: 'Second Brain',
  webDir: 'dist/second-brain/browser',
  backgroundColor: '#0b0d11',
  android: {
    allowMixedContent: false
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#0b0d11',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP'
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b0d11'
    },
    LocalNotifications: {
      iconColor: '#f97316'
    }
  }
};

export default config;
