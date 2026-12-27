import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import './styles.css';
import { parseAndroidAppDeepLink } from './services/invite';
import { initializeTheme } from './services/theme';
import { QuandOnPartApp } from './ui/app';

const root = document.querySelector<HTMLElement>('#app');

if (!root) {
  throw new Error('Élément racine introuvable.');
}

initializeTheme();
const app = new QuandOnPartApp(root);

function openDeepLink(url: string): boolean {
  const code = parseAndroidAppDeepLink(url);
  if (!code) return false;
  window.location.hash = `/groupe/${code}`;
  return true;
}

async function startApp(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await App.addListener('appUrlOpen', ({ url }) => {
      if (openDeepLink(url)) window.location.reload();
    });

    try {
      const launch = await App.getLaunchUrl();
      if (launch?.url) openDeepLink(launch.url);
    } catch {
      // Un lancement normal sans lien ne doit jamais bloquer l'application.
    }

    void App.addListener('backButton', ({ canGoBack }) => {
      if (window.location.hash.startsWith('#/groupe/')) {
        app.goHome();
      } else if (canGoBack) {
        window.history.back();
      } else {
        void App.exitApp();
      }
    });
  }

  await app.start();
}

void startApp();

// PWA web/iPhone uniquement : jamais dans l'APK Android, jamais en dev.
if (
  import.meta.env.PROD &&
  !Capacitor.isNativePlatform() &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
      console.warn('Service worker QuandOnPart non enregistré.', error);
    });
  });
}
