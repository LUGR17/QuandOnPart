import { Capacitor } from '@capacitor/core';
import { getOrCreateDeviceToken } from './device';
import { HttpRepository } from './httpRepository';
import { LocalRepository } from './localRepository';
import type { QuandOnPartRepository } from './repository';

export function createRepository(): QuandOnPartRepository {
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
  if (apiBaseUrl) {
    return new HttpRepository(apiBaseUrl, getOrCreateDeviceToken());
  }

  // Version web déployée sur le même serveur que l'API : les requêtes
  // partent vers la même origine, donc les groupes sont exactement ceux
  // de l'application Android, sans ouvrir CORS à d'autres sites.
  if (
    import.meta.env.VITE_WEB_SAME_ORIGIN_API === '1' &&
    !Capacitor.isNativePlatform() &&
    /^https?:$/.test(window.location.protocol)
  ) {
    return new HttpRepository(window.location.origin, getOrCreateDeviceToken());
  }

  // Le jeton est créé dès maintenant pour garder le même repère d'appareil
  // lorsque le mode serveur sera activé dans une future version.
  getOrCreateDeviceToken();
  return new LocalRepository();
}
