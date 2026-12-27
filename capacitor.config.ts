import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'fr.lucasgrand.quandonpart',
  appName: 'QuandOnPart',
  webDir: 'dist',
  backgroundColor: '#00000000',
  android: {
    allowMixedContent: false,
  },
};

export default config;
