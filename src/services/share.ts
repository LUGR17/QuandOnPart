import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import { buildGroupInviteText } from './invite';

export type CopyResult = 'copied' | 'manual';

async function copyWithBrowserFallback(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // On continue avec la méthode de sélection ci-dessous.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
  }
}

export async function copyText(text: string): Promise<CopyResult> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Clipboard.write({ string: text });
      return 'copied';
    } catch {
      // Repli navigateur ci-dessous.
    }
  }

  return (await copyWithBrowserFallback(text)) ? 'copied' : 'manual';
}

export async function copyGroupCode(code: string): Promise<CopyResult> {
  return copyText(code);
}

/**
 * Lien d'invitation intelligent : la page web propose d'abord
 * l'application sur Android, puis la version web en repli et sur iPhone.
 * Le code reste inclus séparément dans le texte pour l'app.
 */
export function groupInviteUrl(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!Capacitor.isNativePlatform() && /^https?:$/.test(window.location.protocol)) {
    return `${window.location.origin}/?code=${encodeURIComponent(normalized)}`;
  }
  return `https://quandonpart.fly.dev/?code=${encodeURIComponent(normalized)}`;
}

export function groupInviteText(groupTitle: string, code: string): string {
  return buildGroupInviteText(groupTitle, code, groupInviteUrl(code));
}

export async function shareGroupCode(groupTitle: string, code: string): Promise<boolean> {
  const text = groupInviteText(groupTitle, code);

  try {
    const canShare = await Share.canShare();
    if (canShare.value) {
      // Pas de champ url séparé : l'URL est déjà dans le texte et
      // plusieurs applications la dupliqueraient sinon.
      await Share.share({
        title: 'QuandOnPart',
        text,
        dialogTitle: 'Partager le lien du groupe',
      });
      return true;
    }
  } catch {
    // L'utilisateur a pu annuler le partage ; on ne force pas la copie.
    return false;
  }

  if (navigator.share) {
    try {
      await navigator.share({ title: 'QuandOnPart', text });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
