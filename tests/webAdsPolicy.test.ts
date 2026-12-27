import { describe, expect, it } from 'vitest';
import {
  canLoadWebAdsScript,
  parseWebAdsConfig,
  shouldUnlockBonusWithoutWebAd,
} from '../src/services/webAdsPolicy';

const approvedEnv = {
  VITE_WEB_ADS_ENABLED: '1',
  VITE_ADSENSE_CLIENT_ID: 'ca-pub-8363203084836959',
  VITE_WEB_ADS_PROVIDER: 'h5',
  VITE_WEB_REWARDED_ENABLED: '1',
  VITE_WEB_INTERSTITIAL_ENABLED: '1',
};

describe('parseWebAdsConfig', () => {
  it('reste désactivé par défaut malgré un identifiant public', () => {
    const config = parseWebAdsConfig({
      VITE_ADSENSE_CLIENT_ID: 'ca-pub-8363203084836959',
    });
    expect(config.enabled).toBe(false);
    expect(config.provider).toBe('none');
    expect(config.rewardedEnabled).toBe(false);
    expect(config.interstitialEnabled).toBe(false);
  });

  it('refuse un identifiant ou un fournisseur invalide', () => {
    expect(
      parseWebAdsConfig({ ...approvedEnv, VITE_ADSENSE_CLIENT_ID: 'pub-123' }).enabled,
    ).toBe(false);
    expect(
      parseWebAdsConfig({ ...approvedEnv, VITE_WEB_ADS_PROVIDER: 'auto-ads' }).enabled,
    ).toBe(false);
  });

  it('active séparément récompensée et interstitiel après approbation', () => {
    const config = parseWebAdsConfig(approvedEnv);
    expect(config).toEqual({
      enabled: true,
      clientId: 'ca-pub-8363203084836959',
      provider: 'h5',
      rewardedEnabled: true,
      interstitialEnabled: true,
    });
  });
});

describe('canLoadWebAdsScript', () => {
  it('ne charge rien avant activation et consentement', () => {
    const disabled = parseWebAdsConfig({
      VITE_ADSENSE_CLIENT_ID: 'ca-pub-8363203084836959',
    });
    const enabled = parseWebAdsConfig(approvedEnv);
    expect(canLoadWebAdsScript(disabled, true)).toBe(false);
    expect(canLoadWebAdsScript(enabled, false)).toBe(false);
    expect(canLoadWebAdsScript(enabled, true)).toBe(true);
  });
});

describe('shouldUnlockBonusWithoutWebAd', () => {
  it('laisse le bonus direct tant que la récompensée web n’est pas activée', () => {
    expect(shouldUnlockBonusWithoutWebAd(parseWebAdsConfig({}))).toBe(true);
    expect(
      shouldUnlockBonusWithoutWebAd(
        parseWebAdsConfig({ ...approvedEnv, VITE_WEB_REWARDED_ENABLED: '0' }),
      ),
    ).toBe(true);
    expect(shouldUnlockBonusWithoutWebAd(parseWebAdsConfig(approvedEnv))).toBe(false);
  });
});
