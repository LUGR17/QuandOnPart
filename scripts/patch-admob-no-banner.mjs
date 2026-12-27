import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * QuandOnPart n'affiche plus de bannière. Le plugin AdMob embarque pourtant
 * l'identifiant Google de test bannière comme constante native, même si
 * showBanner n'est jamais appelé. On remplace cette constante inutilisée par
 * l'identifiant interstitiel de test afin qu'aucun identifiant bannière ne
 * subsiste dans l'APK. Le comportement de l'app est inchangé : aucun code
 * n'appelle la bannière.
 */
const projectDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const adOptionsPath = join(
  projectDir,
  'node_modules/@capacitor-community/admob/android/src/main/java/com/getcapacitor/community/admob/models/AdOptions.java',
);

if (!existsSync(adOptionsPath)) {
  console.warn('Plugin AdMob absent : patch sans bannière ignoré.');
  process.exit(0);
}

const bannerTestId = 'ca-app-pub-3940256099942544/6300978111';
const interstitialTestId = 'ca-app-pub-3940256099942544/1033173712';
const source = readFileSync(adOptionsPath, 'utf8');

if (source.includes(bannerTestId)) {
  writeFileSync(adOptionsPath, source.replaceAll(bannerTestId, interstitialTestId));
  console.log('Plugin AdMob patché : constante bannière de test retirée.');
}
