import { describe, expect, it } from 'vitest';
import {
  androidAppDeepLink,
  buildGroupInviteText,
  configuredPlayStoreUrl,
  detectInvitePlatform,
  normalizeGroupCode,
  parseAndroidAppDeepLink,
} from '../src/services/invite';

describe('lien d’invitation intelligent', () => {
  it('produit un message avec une seule URL', () => {
    const url = 'https://quandonpart.fly.dev/?code=Y5B7YT';
    const text = buildGroupInviteText('Vacances', 'y5b7yt', url);
    expect(text).toBe(
      [
        'Rejoins mon groupe QuandOnPart « Vacances » !',
        `Télécharge l’application Android ou, sur iPhone et sans application, continue sur le site : ${url}`,
        'Code du groupe : Y5B7YT',
      ].join('\n'),
    );
    expect(text.split(url)).toHaveLength(2);
    expect(text.match(/https:\/\//g)).toHaveLength(1);
  });

  it('détecte Android, iPhone, iPad tactile et ordinateur', () => {
    expect(
      detectInvitePlatform({
        userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36',
      }),
    ).toBe('android');
    expect(
      detectInvitePlatform({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
      }),
    ).toBe('ios');
    expect(
      detectInvitePlatform({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe('ios');
    expect(
      detectInvitePlatform({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36',
        platform: 'Win32',
        maxTouchPoints: 0,
      }),
    ).toBe('other');
  });

  it('normalise et relit le deep link Android', () => {
    expect(normalizeGroupCode(' y5-b7yt ')).toBe('Y5B7YT');
    expect(androidAppDeepLink('y5b7yt')).toBe('quandonpart://groupe/Y5B7YT');
    expect(parseAndroidAppDeepLink('quandonpart://groupe/y5b7yt')).toBe('Y5B7YT');
    expect(parseAndroidAppDeepLink('quandonpart://groupe/Y5B7YT?source=invite')).toBe('Y5B7YT');
    expect(parseAndroidAppDeepLink('https://quandonpart.fly.dev/?code=Y5B7YT')).toBeUndefined();
  });

  it('n’accepte le lien Play Store que lorsqu’il est configuré et valide', () => {
    expect(configuredPlayStoreUrl(undefined)).toBeUndefined();
    expect(configuredPlayStoreUrl('')).toBeUndefined();
    expect(configuredPlayStoreUrl('https://example.com/app')).toBeUndefined();
    expect(
      configuredPlayStoreUrl(
        'https://play.google.com/store/apps/details?id=fr.lucasgrand.quandonpart',
      ),
    ).toBe('https://play.google.com/store/apps/details?id=fr.lucasgrand.quandonpart');
  });
});
