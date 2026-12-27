export interface InterstitialEligibilityInput {
  /** Jour calendaire local au format YYYY-MM-DD. */
  today: string;
  /** Dernier jour où un interstitiel a réellement été affiché, si connu. */
  lastShownDay?: string | null;
  /** L'utilisateur a modifié ses disponibilités pendant cette session. */
  availabilityEditedThisSession: boolean;
  /** Une publicité récompensée a déjà été vue pendant cette session. */
  rewardedSeenThisSession: boolean;
  /** Un interstitiel est chargé et prêt à être affiché immédiatement. */
  interstitialReady: boolean;
}

/**
 * Règle produit : un seul interstitiel par jour calendaire local, seulement
 * au premier passage vers les résultats après une modification des
 * disponibilités, et jamais dans la même session qu'une récompensée.
 */
export function isInterstitialEligible(input: InterstitialEligibilityInput): boolean {
  return (
    input.availabilityEditedThisSession &&
    !input.rewardedSeenThisSession &&
    input.interstitialReady &&
    input.lastShownDay !== input.today
  );
}

/**
 * Le plafond n'est consommé que par un affichage réel. Un échec de
 * chargement/affichage, un refus de consentement ou le mode web ne doivent
 * pas empêcher un essai ultérieur le même jour.
 */
export function nextLastShownDay(
  previousLastShownDay: string | null | undefined,
  today: string,
  actuallyShown: boolean,
): string | null {
  return actuallyShown ? today : (previousLastShownDay ?? null);
}

export function localCalendarDay(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
