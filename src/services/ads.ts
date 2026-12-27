import {
  AdMob,
  AdmobConsentStatus,
  InterstitialAdPluginEvents,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';
import {
  isInterstitialEligible,
  localCalendarDay,
  nextLastShownDay,
} from './interstitialPolicy';
import {
  canLoadWebAdsScript,
  parseWebAdsConfig,
  shouldUnlockBonusWithoutWebAd,
  type WebAdsConfig,
} from './webAdsPolicy';

export type AdsMode = 'demo' | 'test' | 'production';

export interface AdsService {
  readonly configured: boolean;
  readonly bonusRequiresAd: boolean;
  readonly mode: AdsMode;
  /** Initialise AdMob après consentement et précharge l'interstitiel. */
  initialize(): Promise<boolean>;
  /**
   * Affiche l'interstitiel rare si toutes les conditions sont réunies.
   * Retourne true seulement s'il a réellement été affiché. Dans tous les
   * autres cas, l'appelant doit continuer immédiatement vers les résultats.
   */
  maybeShowInterstitialAfterAvailabilityEdit(
    availabilityEditedThisSession: boolean,
  ): Promise<boolean>;
  showRewardedBonus(): Promise<boolean>;
  showPrivacyOptions(): Promise<boolean>;
}

/**
 * Identifiants de démonstration officiels Google pour Android.
 * Ils affichent de vraies annonces de test via le SDK AdMob, sans revenu
 * et sans risque de trafic invalide. Les identifiants de production ne
 * doivent être activés qu'après création du compte AdMob de Lucas,
 * configuration du message de consentement européen, liaison à Google Play
 * et validation de l'application par AdMob.
 *
 * Stratégie choisie le 25 décembre 2026 : aucune bannière. Une publicité
 * récompensée volontaire pour l'analyse bonus, plus un interstitiel plein
 * écran rare, au maximum une fois par jour calendaire local.
 */
const GOOGLE_TEST_INTERSTITIAL_UNIT_ID = 'ca-app-pub-3940256099942544/1033173712';
const GOOGLE_TEST_REWARDED_UNIT_ID = 'ca-app-pub-3940256099942544/5224354917';

const AD_UNIT_ID_PATTERN = /^ca-app-pub-\d+\/\d+$/;
const APP_ID_PATTERN = /^ca-app-pub-\d+~\d+$/;
const LAST_INTERSTITIAL_DAY_KEY = 'quandonpart:last-interstitial-day';

interface NativeAdsConfig {
  mode: Exclude<AdsMode, 'demo'>;
  interstitialUnitId: string;
  rewardedUnitId: string;
}

function nativeAdsConfig(): NativeAdsConfig {
  const requestedMode = import.meta.env.VITE_ADMOB_MODE?.trim().toLowerCase();
  const appId = import.meta.env.VITE_ADMOB_APP_ID?.trim();
  const interstitialUnitId = import.meta.env.VITE_ADMOB_INTERSTITIAL_UNIT_ID?.trim();
  const rewardedUnitId = import.meta.env.VITE_ADMOB_REWARDED_UNIT_ID?.trim();

  if (
    requestedMode === 'production' &&
    appId &&
    interstitialUnitId &&
    rewardedUnitId &&
    APP_ID_PATTERN.test(appId) &&
    AD_UNIT_ID_PATTERN.test(interstitialUnitId) &&
    AD_UNIT_ID_PATTERN.test(rewardedUnitId)
  ) {
    return { mode: 'production', interstitialUnitId, rewardedUnitId };
  }

  if (requestedMode === 'production') {
    console.warn(
      'Mode AdMob production demandé sans identifiants valides : retour aux annonces de test Google.',
    );
  }

  return {
    mode: 'test',
    interstitialUnitId: GOOGLE_TEST_INTERSTITIAL_UNIT_ID,
    rewardedUnitId: GOOGLE_TEST_REWARDED_UNIT_ID,
  };
}

function readLastInterstitialDay(): string | null {
  try {
    return window.localStorage.getItem(LAST_INTERSTITIAL_DAY_KEY);
  } catch {
    return null;
  }
}

function writeLastInterstitialDay(day: string | null): void {
  try {
    if (day) window.localStorage.setItem(LAST_INTERSTITIAL_DAY_KEY, day);
    else window.localStorage.removeItem(LAST_INTERSTITIAL_DAY_KEY);
  } catch {
    // Stockage indisponible : le plafond en mémoire de session reste appliqué
    // par l'état du service, sans bloquer l'application.
  }
}

class NativeAdMobService implements AdsService {
  readonly configured = true;
  readonly bonusRequiresAd = true;
  readonly mode: Exclude<AdsMode, 'demo'>;

  private readonly config: NativeAdsConfig;
  private initialization?: Promise<boolean>;
  private listenersRegistered = false;
  private interstitialReady = false;
  private interstitialLoading?: Promise<boolean>;
  private interstitialShowing = false;
  private rewardedSeenThisSession = false;
  private lastInterstitialDay: string | null = readLastInterstitialDay();
  private settleInterstitial?: (actuallyShown: boolean) => void;
  private interstitialActuallyShown = false;

  constructor() {
    this.config = nativeAdsConfig();
    this.mode = this.config.mode;
  }

  initialize(): Promise<boolean> {
    this.initialization ??= this.initializeOnce();
    return this.initialization;
  }

  private async initializeOnce(): Promise<boolean> {
    try {
      let consentInfo = await AdMob.requestConsentInfo();
      if (
        consentInfo.isConsentFormAvailable &&
        consentInfo.status === AdmobConsentStatus.REQUIRED
      ) {
        consentInfo = await AdMob.showConsentForm();
      }

      if (!consentInfo.canRequestAds) return false;

      await AdMob.initialize();
      await this.registerListeners();
      // Préchargement sans bloquer l'interface : si l'utilisateur arrive aux
      // résultats avant la fin du chargement, on laisse passer sans pub.
      void this.preloadInterstitial();
      return true;
    } catch (error) {
      console.warn('AdMob indisponible pour le moment.', error);
      return false;
    }
  }

  private async registerListeners(): Promise<void> {
    if (this.listenersRegistered) return;
    this.listenersRegistered = true;

    await AdMob.addListener(InterstitialAdPluginEvents.Showed, () => {
      this.interstitialActuallyShown = true;
      const today = localCalendarDay();
      this.lastInterstitialDay = nextLastShownDay(this.lastInterstitialDay, today, true);
      writeLastInterstitialDay(this.lastInterstitialDay);
    });
    await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => {
      this.finishInterstitial(this.interstitialActuallyShown);
    });
    await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => {
      this.finishInterstitial(this.interstitialActuallyShown);
    });
    await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
      this.rewardedSeenThisSession = true;
    });
  }

  private finishInterstitial(actuallyShown: boolean): void {
    this.interstitialReady = false;
    this.interstitialShowing = false;
    const settle = this.settleInterstitial;
    this.settleInterstitial = undefined;
    settle?.(actuallyShown);
  }

  private preloadInterstitial(): Promise<boolean> {
    if (this.interstitialReady) return Promise.resolve(true);
    if (this.lastInterstitialDay === localCalendarDay()) return Promise.resolve(false);

    this.interstitialLoading ??= (async () => {
      try {
        await AdMob.prepareInterstitial({
          adId: this.config.interstitialUnitId,
          isTesting: this.config.mode === 'test',
          immersiveMode: true,
        });
        this.interstitialReady = true;
        return true;
      } catch (error) {
        this.interstitialReady = false;
        console.warn('Interstitiel AdMob non chargé.', error);
        return false;
      } finally {
        this.interstitialLoading = undefined;
      }
    })();

    return this.interstitialLoading;
  }

  async maybeShowInterstitialAfterAvailabilityEdit(
    availabilityEditedThisSession: boolean,
  ): Promise<boolean> {
    const today = localCalendarDay();
    const eligible = isInterstitialEligible({
      today,
      lastShownDay: this.lastInterstitialDay,
      availabilityEditedThisSession,
      rewardedSeenThisSession: this.rewardedSeenThisSession,
      interstitialReady: this.interstitialReady,
    });

    if (!eligible || this.interstitialShowing) {
      // Si l'initialisation est terminée mais que le préchargement avait
      // échoué, on relance un chargement en arrière-plan pour un prochain
      // passage éligible, sans faire attendre l'utilisateur maintenant.
      if (
        availabilityEditedThisSession &&
        !this.rewardedSeenThisSession &&
        this.lastInterstitialDay !== today &&
        this.initialization
      ) {
        void this.initialization.then((ready) => {
          if (ready) void this.preloadInterstitial();
        });
      }
      return false;
    }

    this.interstitialShowing = true;
    this.interstitialActuallyShown = false;

    const shown = new Promise<boolean>((resolve) => {
      let settled = false;
      const settle = (actuallyShown: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (this.settleInterstitial === settle) this.settleInterstitial = undefined;
        resolve(actuallyShown);
      };
      // Filet de sécurité : ne jamais rester bloqué avant les résultats si
      // le plugin ne renvoie ni fermeture ni échec.
      const timeout = window.setTimeout(() => {
        this.interstitialShowing = false;
        settle(this.interstitialActuallyShown);
      }, 60_000);
      this.settleInterstitial = settle;
    });

    try {
      await AdMob.showInterstitial({ adId: this.config.interstitialUnitId });
    } catch (error) {
      console.warn('Interstitiel AdMob non affiché.', error);
      this.finishInterstitial(this.interstitialActuallyShown);
    }

    const actuallyShown = await shown;
    if (!actuallyShown) {
      const nextDay = nextLastShownDay(this.lastInterstitialDay, today, false);
      this.lastInterstitialDay = nextDay;
      writeLastInterstitialDay(nextDay);
      // L'annonce préparée a pu être consommée par l'échec : on prépare la
      // suivante en arrière-plan, toujours sans bloquer les résultats.
      void this.preloadInterstitial();
    }
    return actuallyShown;
  }

  async showRewardedBonus(): Promise<boolean> {
    const ready = await this.initialize();
    if (!ready) return false;

    try {
      await AdMob.prepareRewardVideoAd({
        adId: this.config.rewardedUnitId,
        isTesting: this.config.mode === 'test',
        immersiveMode: true,
      });
      await AdMob.showRewardVideoAd({ adId: this.config.rewardedUnitId });
      this.rewardedSeenThisSession = true;
      return true;
    } catch (error) {
      // Annulation avant récompense ou échec de chargement : aucun bonus.
      console.warn('Publicité récompensée non terminée.', error);
      return false;
    }
  }

  async showPrivacyOptions(): Promise<boolean> {
    try {
      await AdMob.showPrivacyOptionsForm();
      return true;
    } catch (error) {
      console.warn('Options de confidentialité AdMob indisponibles.', error);
      return false;
    }
  }
}

/**
 * Version web/iPhone.
 *
 * État au 25 décembre 2026 : le site quandonpart.fly.dev est ajouté à
 * AdSense en « Examen requis ». La propriété est vérifiable par la balise
 * meta google-adsense-account et /ads.txt ; aucun script publicitaire
 * n'est chargé tant que VITE_WEB_ADS_ENABLED n'est pas activé après
 * approbation, réglages console et consentement européen valide.
 *
 * Quand un format manuel approuvé sera disponible (Ad Placement API H5 ou
 * équivalent Google), la fréquence reste exactement celle de l'Android :
 * récompensée volontaire pour le bonus, interstitiel seulement après une
 * modification des disponibilités puis l'ouverture des résultats, plafond
 * strict d'un affichage par jour calendaire local et par appareil, jamais
 * dans la même session qu'une récompensée, aucune bannière. Tant que la
 * récompensée web n'est pas activée, le bonus reste direct et honnête.
 */
const WEB_LAST_INTERSTITIAL_DAY_KEY = 'quandonpart:web-last-interstitial-day';

interface H5AdBreakOptions {
  type: 'next' | 'reward';
  name: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward?: (showAdFn: () => void) => void;
  adViewed?: () => void;
  adDismissed?: () => void;
  adBreakDone?: (placementInfo?: { breakStatus?: string }) => void;
}

type H5Window = Window & {
  __quandonpartAdsConsentGranted?: boolean;
  adBreak?: (options: H5AdBreakOptions) => void;
  adConfig?: (options: { preloadAdBreaks?: 'on' | 'off'; sound?: 'on' | 'off' }) => void;
};

function readWebLastInterstitialDay(): string | null {
  try {
    return window.localStorage.getItem(WEB_LAST_INTERSTITIAL_DAY_KEY);
  } catch {
    return null;
  }
}

function writeWebLastInterstitialDay(day: string | null): void {
  try {
    if (day) window.localStorage.setItem(WEB_LAST_INTERSTITIAL_DAY_KEY, day);
    else window.localStorage.removeItem(WEB_LAST_INTERSTITIAL_DAY_KEY);
  } catch {
    // Stockage indisponible : l'état en mémoire de session reste appliqué.
  }
}

class WebAdsService implements AdsService {
  readonly configured: boolean;
  readonly bonusRequiresAd: boolean;
  readonly mode: AdsMode;

  private readonly config: WebAdsConfig = parseWebAdsConfig(import.meta.env);
  private initialization?: Promise<boolean>;
  private providerReady = false;
  private interstitialShowing = false;
  private rewardedSeenThisSession = false;
  private lastInterstitialDay: string | null = readWebLastInterstitialDay();
  private consentListenerRegistered = false;

  constructor() {
    this.configured = this.config.enabled;
    this.bonusRequiresAd = this.config.rewardedEnabled;
    this.mode = this.config.enabled ? 'production' : 'demo';
  }

  private consentGranted(): boolean {
    // La CMP Google web (Privacy & messaging) devra positionner ce signal
    // uniquement après un consentement valide, puis émettre l'événement
    // ci-dessous. Aucun mécanisme local ne prétend remplacer cette CMP.
    return (window as H5Window).__quandonpartAdsConsentGranted === true;
  }

  initialize(): Promise<boolean> {
    if (!canLoadWebAdsScript(this.config, this.consentGranted())) {
      this.registerConsentListener();
      return Promise.resolve(false);
    }
    this.initialization ??= this.loadProvider();
    return this.initialization;
  }

  private registerConsentListener(): void {
    if (!this.config.enabled || this.consentListenerRegistered) return;
    this.consentListenerRegistered = true;
    window.addEventListener('quandonpart:ads-consent-granted', () => {
      void this.initialize();
    });
  }

  private loadProvider(): Promise<boolean> {
    return new Promise((resolve) => {
      const h5Window = window as H5Window;
      if (typeof h5Window.adBreak === 'function') {
        this.providerReady = true;
        resolve(true);
        return;
      }

      const script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.dataset.adClient = this.config.clientId;
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(this.config.clientId)}`;
      script.onload = () => {
        this.providerReady = typeof h5Window.adBreak === 'function';
        if (this.providerReady) {
          h5Window.adConfig?.({ preloadAdBreaks: 'on', sound: 'on' });
        }
        resolve(this.providerReady);
      };
      script.onerror = () => {
        this.providerReady = false;
        console.warn('Script publicitaire web indisponible pour le moment.');
        resolve(false);
      };
      document.head.appendChild(script);
    });
  }

  async maybeShowInterstitialAfterAvailabilityEdit(
    availabilityEditedThisSession: boolean,
  ): Promise<boolean> {
    if (!this.config.enabled || !this.config.interstitialEnabled) return false;

    const today = localCalendarDay();
    const eligibleBeforeLoad = isInterstitialEligible({
      today,
      lastShownDay: this.lastInterstitialDay,
      availabilityEditedThisSession,
      rewardedSeenThisSession: this.rewardedSeenThisSession,
      interstitialReady: true,
    });
    if (!eligibleBeforeLoad || this.interstitialShowing) return false;

    const ready = await this.initialize();
    const eligible = isInterstitialEligible({
      today,
      lastShownDay: this.lastInterstitialDay,
      availabilityEditedThisSession,
      rewardedSeenThisSession: this.rewardedSeenThisSession,
      interstitialReady: ready && this.providerReady,
    });
    if (!eligible) return false;

    const h5Window = window as H5Window;
    if (typeof h5Window.adBreak !== 'function') return false;

    this.interstitialShowing = true;
    let actuallyShown = false;
    try {
      await new Promise<void>((resolve) => {
        let settled = false;
        const settle = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          resolve();
        };
        const timeout = window.setTimeout(settle, 60_000);
        h5Window.adBreak?.({
          type: 'next',
          name: 'quandonpart-results-interstitial',
          beforeAd: () => {
            actuallyShown = true;
          },
          afterAd: settle,
          adBreakDone: settle,
        });
      });
    } catch (error) {
      console.warn('Interstitiel web non affiché.', error);
    } finally {
      this.interstitialShowing = false;
      this.lastInterstitialDay = nextLastShownDay(
        this.lastInterstitialDay,
        today,
        actuallyShown,
      );
      writeWebLastInterstitialDay(this.lastInterstitialDay);
    }
    return actuallyShown;
  }

  async showRewardedBonus(): Promise<boolean> {
    if (shouldUnlockBonusWithoutWebAd(this.config)) return true;

    const ready = await this.initialize();
    const h5Window = window as H5Window;
    if (!ready || typeof h5Window.adBreak !== 'function') {
      // Fournisseur approuvé indisponible ou consentement absent : on ne
      // simule aucune vidéo et on ne bloque pas le bonus de façon trompeuse.
      return true;
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let rewarded = false;
      const settle = (value: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (value) this.rewardedSeenThisSession = true;
        resolve(value);
      };
      const timeout = window.setTimeout(() => settle(rewarded), 120_000);
      try {
        h5Window.adBreak?.({
          type: 'reward',
          name: 'quandonpart-bonus-analysis',
          beforeReward: (showAdFn) => showAdFn(),
          adViewed: () => {
            rewarded = true;
          },
          adDismissed: () => settle(rewarded),
          adBreakDone: () => settle(rewarded),
        });
      } catch (error) {
        console.warn('Publicité récompensée web indisponible.', error);
        settle(true);
      }
    });
  }

  async showPrivacyOptions(): Promise<boolean> {
    // L'entrée de révocation sera celle de la CMP Google web une fois le
    // message de confidentialité publié dans AdSense. En attendant, la
    // politique de confidentialité publique reste accessible depuis
    // l'accueil et aucune publicité web n'est diffusée.
    return false;
  }
}

export function createAdsService(): AdsService {
  return Capacitor.isNativePlatform() ? new NativeAdMobService() : new WebAdsService();
}
