/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_WEB_SAME_ORIGIN_API?: string;
  readonly VITE_ADMOB_MODE?: string;
  readonly VITE_ADMOB_APP_ID?: string;
  readonly VITE_ADMOB_INTERSTITIAL_UNIT_ID?: string;
  readonly VITE_ADMOB_REWARDED_UNIT_ID?: string;
  readonly VITE_WEB_ADS_ENABLED?: string;
  readonly VITE_ADSENSE_CLIENT_ID?: string;
  readonly VITE_WEB_ADS_PROVIDER?: string;
  readonly VITE_WEB_REWARDED_ENABLED?: string;
  readonly VITE_WEB_INTERSTITIAL_ENABLED?: string;
  readonly VITE_PLAY_STORE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
