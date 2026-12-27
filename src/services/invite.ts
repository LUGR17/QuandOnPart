export type InvitePlatform = 'android' | 'ios' | 'other';

export interface InviteEnvironment {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  native?: boolean;
}

export function normalizeGroupCode(value: string | null | undefined): string | undefined {
  const code = (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  return code || undefined;
}

export function detectInvitePlatform(environment: InviteEnvironment): InvitePlatform {
  if (environment.native) return 'other';
  const userAgent = environment.userAgent ?? '';
  if (/Android/i.test(userAgent)) return 'android';
  if (
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (environment.platform === 'MacIntel' && (environment.maxTouchPoints ?? 0) > 1)
  ) {
    return 'ios';
  }
  return 'other';
}

export function androidAppDeepLink(code: string): string {
  return `quandonpart://groupe/${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function parseAndroidAppDeepLink(url: string): string | undefined {
  const match = url.trim().match(/^quandonpart:\/\/groupe\/([A-Z0-9]+)(?:[/?#].*)?$/i);
  return match ? normalizeGroupCode(match[1]) : undefined;
}

export function configuredPlayStoreUrl(value: string | undefined): string | undefined {
  const candidate = value?.trim();
  if (!candidate) return undefined;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || url.hostname !== 'play.google.com') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function buildGroupInviteText(groupTitle: string, code: string, inviteUrl: string): string {
  const normalizedCode = code.trim().toUpperCase();
  return [
    `Rejoins mon groupe QuandOnPart « ${groupTitle} » !`,
    `Télécharge l’application Android ou, sur iPhone et sans application, continue sur le site : ${inviteUrl}`,
    `Code du groupe : ${normalizedCode}`,
  ].join('\n');
}
