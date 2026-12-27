export type WebAdsProvider = 'none' | 'h5';

export interface WebAdsConfig {
  /** Diffusion web activée explicitement après approbation et réglages console. */
  enabled: boolean;
  /** Identifiant public AdSense, au format ca-pub-1234567890123456. */
  clientId: string;
  /**
   * Fournisseur capable d'afficher manuellement les formats plein écran.
   * `h5` désigne l'Ad Placement API Google, utilisable seulement après
   * approbation du programme concerné. Aucun fournisseur n'est actif par
   * défaut : la vérification AdSense repose alors sur la balise meta et
   * ads.txt, sans charger de script publicitaire.
   */
  provider: WebAdsProvider;
  rewardedEnabled: boolean;
  interstitialEnabled: boolean;
}

export interface WebAdsEnv {
  VITE_WEB_ADS_ENABLED?: string;
  VITE_ADSENSE_CLIENT_ID?: string;
  VITE_WEB_ADS_PROVIDER?: string;
  VITE_WEB_REWARDED_ENABLED?: string;
  VITE_WEB_INTERSTITIAL_ENABLED?: string;
}

const ADSENSE_CLIENT_ID_PATTERN = /^ca-pub-\d+$/;

function isEnabled(value: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

export function parseWebAdsConfig(env: WebAdsEnv): WebAdsConfig {
  const clientId = String(env.VITE_ADSENSE_CLIENT_ID ?? '').trim();
  const provider =
    String(env.VITE_WEB_ADS_PROVIDER ?? '').trim().toLowerCase() === 'h5' ? 'h5' : 'none';
  const enabled =
    isEnabled(env.VITE_WEB_ADS_ENABLED) &&
    provider === 'h5' &&
    ADSENSE_CLIENT_ID_PATTERN.test(clientId);

  return {
    enabled,
    clientId: ADSENSE_CLIENT_ID_PATTERN.test(clientId) ? clientId : '',
    provider,
    rewardedEnabled: enabled && isEnabled(env.VITE_WEB_REWARDED_ENABLED),
    interstitialEnabled: enabled && isEnabled(env.VITE_WEB_INTERSTITIAL_ENABLED),
  };
}

/**
 * Le script publicitaire ne doit jamais être chargé avant l'approbation,
 * l'activation explicite et un consentement européen valide recueilli par
 * la CMP Google. En attendant, la balise meta et ads.txt suffisent à la
 * vérification de propriété du site.
 */
export function canLoadWebAdsScript(
  config: WebAdsConfig,
  consentGranted: boolean,
): boolean {
  return config.enabled && consentGranted && Boolean(config.clientId);
}

/**
 * Tant qu'aucun format récompensé web n'est approuvé et activé, l'analyse
 * bonus reste directement accessible : aucune fausse vidéo, aucun blocage
 * trompeur. Une fois le format activé, la récompense suit le fournisseur.
 */
export function shouldUnlockBonusWithoutWebAd(config: WebAdsConfig): boolean {
  return !config.enabled || !config.rewardedEnabled;
}
