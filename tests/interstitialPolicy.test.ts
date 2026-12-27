import { describe, expect, it } from 'vitest';
import {
  isInterstitialEligible,
  localCalendarDay,
  nextLastShownDay,
  type InterstitialEligibilityInput,
} from '../src/services/interstitialPolicy';

const eligible: InterstitialEligibilityInput = {
  today: '2026-12-25',
  lastShownDay: null,
  availabilityEditedThisSession: true,
  rewardedSeenThisSession: false,
  interstitialReady: true,
};

describe('isInterstitialEligible', () => {
  it('autorise le premier affichage après une modification', () => {
    expect(isInterstitialEligible(eligible)).toBe(true);
  });

  it('autorise un nouvel affichage un autre jour', () => {
    expect(isInterstitialEligible({ ...eligible, lastShownDay: '2026-12-24' })).toBe(true);
  });

  it('refuse un deuxième affichage le même jour', () => {
    expect(isInterstitialEligible({ ...eligible, lastShownDay: '2026-12-25' })).toBe(false);
  });

  it('refuse sans modification des disponibilités pendant la session', () => {
    expect(
      isInterstitialEligible({ ...eligible, availabilityEditedThisSession: false }),
    ).toBe(false);
  });

  it('refuse après une publicité récompensée dans la même session', () => {
    expect(isInterstitialEligible({ ...eligible, rewardedSeenThisSession: true })).toBe(false);
  });

  it('refuse si aucun interstitiel n’est chargé', () => {
    expect(isInterstitialEligible({ ...eligible, interstitialReady: false })).toBe(false);
  });
});

describe('nextLastShownDay', () => {
  it('consomme le plafond seulement après un affichage réel', () => {
    expect(nextLastShownDay(null, '2026-12-25', true)).toBe('2026-12-25');
  });

  it('ne consomme pas le plafond après un échec', () => {
    expect(nextLastShownDay(null, '2026-12-25', false)).toBeNull();
    expect(nextLastShownDay('2026-12-24', '2026-12-25', false)).toBe('2026-12-24');
  });
});

describe('localCalendarDay', () => {
  it('formate le jour calendaire local', () => {
    expect(localCalendarDay(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05');
  });
});
