import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.galb.pasofacil',
  appName: 'GALB - PasoFácil',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
