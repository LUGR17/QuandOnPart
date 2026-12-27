# QuandOnPart — Android et web/iPhone

**QuandOnPart** est une application de disponibilités communes pour groupes de vacances et de sorties, disponible en version Android Capacitor et en version web installable pour iPhone.

- `applicationId` provisoire : `fr.lucasgrand.quandonpart`
- Version : `0.1.13` (`versionCode 14`)
- `minSdkVersion` : 24 (Android 7.0)
- `compileSdkVersion` / `targetSdkVersion` : 36 (Android 16)
- Interface : TypeScript + Vite, emballée avec Capacitor 8
- Données : mode local/démo si aucune URL d’API n’est fournie au build ; l’APK debug actuel est compilé avec l’API publique de test
- Serveur : API Node.js + SQLite déployée le 25 décembre 2026 sur Fly.io à Francfort, à `https://quandonpart.fly.dev` ; détails dans [`HOSTING.md`](HOSTING.md)
- Version web/iPhone : PWA gratuite servie à `https://quandonpart.fly.dev/`, même API et même base SQLite que l’Android, donc groupes mixtes iPhone/Android avec le même code. Installation sur iPhone : ouvrir l’adresse dans Safari, toucher **Partager**, puis **« Sur l’écran d’accueil »**. Publicité web AdSense en préparation : site ajouté le 25 décembre 2026 en « Examen requis », diffusion encore désactivée et analyse détaillée accessible directement en attendant l’approbation. L’application native App Store est reportée.
- Publicité Android : SDK Google AdMob officiel intégré via `@capacitor-community/admob` 8, sans bannière : publicité récompensée volontaire et interstitiel plein écran rare (1 fois par jour maximum) ; mode test Google par défaut, production seulement avec les identifiants du compte de Lucas
- Publication : **rien n’a été publié sur Google Play ni sur l’App Store**
- Migration d’adresse (25 décembre 2026) : l’adresse publique à partager est `https://quandonpart.fly.dev/`, sans nom personnel. L’ancienne application Fly.io reste temporairement en transition : redirection web 308 préservant chemin et `?code=CODE`, proxy API fixe vers la nouvelle adresse pour l’APK 0.1.6, aucune lecture/écriture de son ancienne base. Elle pourra être supprimée après installation de la 0.1.7 et mise à jour de l’URL de confidentialité dans AdMob.

## Ce qui fonctionne dans cette première version

- Page générale avec **Mes groupes**, **Créer un groupe** et **Rejoindre un groupe**.
- Création d’un groupe avec titre, prénom du créateur, fenêtre de dates et durée minimale/maximale.
- Code de groupe court, copie robuste et **lien d’invitation intelligent** (0.1.10) `https://quandonpart.fly.dev/?code=CODE`. Le message partagé ne contient l’URL qu’une seule fois, par exemple : « Rejoins mon groupe QuandOnPart « Vacances » ! Télécharge l’application Android ou, sur iPhone et sans application, continue sur le site : https://quandonpart.fly.dev/?code=Y5B7YT — Code du groupe : Y5B7YT ». Sur Android, la page propose d’abord l’application (ouverture via `quandonpart://groupe/CODE`, téléchargement Play Store quand `VITE_PLAY_STORE_URL` sera renseignée après publication), puis « Continuer sur le site ». Sur iPhone/iPad et ordinateur, elle propose directement le site avec le code prérempli. Un appareil déjà membre ouvre directement le groupe ; aucune jonction automatique sous une identité inventée.
- Rejoindre un groupe existant en choisissant son prénom ou en l’ajoutant.
- Plusieurs groupes pour un même appareil, avec une appartenance distincte par groupe.
- Retour dans un groupe sans créer de doublon.
- Participants par prénom seulement, sans compte.
- **Gestion du groupe** (0.1.5) : le créateur du groupe (badge « Créateur ») peut modifier titre, fenêtre de dates et durées min/max depuis la section « Gérer le groupe » de l’onglet Participants — réduire la fenêtre supprime les disponibilités hors fenêtre —, retirer un autre participant et supprimer définitivement le groupe. Tout membre peut quitter le groupe : son participant et ses disponibilités sont supprimés ; si le créateur quitte, le rôle passe automatiquement au participant restant le plus ancien ; s’il est seul, quitter supprime le groupe. L’API refuse (403) ces actions aux non-créateurs, pas seulement l’interface. Les groupes créés avant cette version désignent leur participant le plus ancien comme créateur (migration serveur et locale, sans perte de données).
- Calendrier tactile compact en forme de calendrier normal, par mois et par semaines lundi-dimanche, avec actions au-dessus du calendrier, glissement horizontal pour remplir et glissement vertical pour faire défiler la page. Cinq niveaux :
  - Sûr
  - Probable
  - Peut-être
  - Peu probable
  - Impossible
- Les points de chaque niveau ne sont pas affichés dans l’interface.
- Score interne : Sûr 100, Probable 75, Peut-être 50, Peu probable 25, Impossible 0. Les disponibilités enregistrées avant la 0.1.12 restent valides ; leurs « Peut-être » comptent désormais 50. La migration SQLite reconstruit la table `availability` si son ancien `CHECK` refuse encore `unlikely`, sans perdre de ligne.
- Un jour non renseigné compte 0 dans le score global, mais reste distingué d’« Impossible » dans les détails.
- Résultats séparés pour chaque durée, avec le **top 3** des périodes.
- Détails dépliables par personne et par jour.
- **Calendrier en détail** (0.1.9) : une seule fois, dans l’analyse détaillée, le calendrier complet de toute la fenêtre du groupe (semaines lundi-dimanche, mois par mois) ; chaque jour est coloré selon la moyenne du groupe ce jour-là, en dégradé continu rouge à 0, jaune à 50, vert à 100, avec la moyenne affichée dans la case. Un jour non renseigné compte 0, comme dans le score global. Aucun calendrier n’est répété sous les suggestions de dates.
- Analyse bonus Android débloquée uniquement après une publicité récompensée AdMob terminée ; sur le web/iPhone, analyse détaillée accessible directement tant qu’aucun format récompensé web n’est approuvé et activé.
- Aucune bannière (stratégie changée le 25 décembre 2026, version 0.1.6) : interstitiel plein écran rare, préchargé après consentement UMP, affiché au maximum une fois par jour calendaire local et par appareil, uniquement au premier passage aux résultats après modification des disponibilités pendant la session, jamais pendant le remplissage du calendrier, jamais à l’ouverture de l’app et jamais dans la même session qu’une publicité récompensée. Si aucune annonce n’est prête, les résultats s’affichent immédiatement et le plafond du jour n’est pas consommé. Accès aux options de confidentialité conservé. Le script `scripts/patch-admob-no-banner.mjs` (postinstall) retire aussi la constante d’identifiant bannière de test embarquée par le plugin natif, inutilisée par l’app.
- **Cinq niveaux de disponibilité** (0.1.12) : ajout de « Peu probable » entre « Peut-être » et « Impossible », valeurs internes seulement ; barre de saisie à cinq boutons lisible sur mobile, en clair et en sombre. En 0.1.13, seule la couleur « Peut-être » est légèrement décalée vers le vert (clair `#97800a` sur `#f7f8c8`, sombre `#d9b80c` sur `#332b02`), sans changement des autres niveaux ni des valeurs.
- **Mode sombre** (0.1.11) : préférence Auto (défaut, suit le téléphone/navigateur en direct), Clair ou Sombre, choisie dans l’en-tête et persistée par appareil. Android, web/PWA, invitation, pages publiques et dashboard admin partagent la même préférence ; fond natif/splash Android sombre quand le système est en sombre, thème appliqué avant le premier rendu web pour éviter le flash blanc.
- Icône calendrier provisoire ; écrans de démarrage clair ou sombre selon le thème système Android.
- Lien applicatif provisoire : `quandonpart://groupe/CODE`.

Le groupe d’exemple local utilise le code `EXEMPLE`.

## Architecture

```text
android-app/
├── android/                 Projet Android natif généré par Capacitor
├── server/
│   ├── index.mjs            API HTTP Node.js sans dépendance externe
│   ├── schema.sql           Schéma SQLite
│   └── index.test.mjs       Tests API
├── scripts/
│   ├── backup-sqlite.mjs    Sauvegarde SQLite cohérente
│   ├── restore-sqlite.mjs   Restauration SQLite contrôlée
│   ├── build-android-debug.sh
│   ├── generate-assets.py
│   └── local-maven.init.gradle
├── public/                  Manifest PWA, service worker et icônes web/iPhone
├── Dockerfile               Image multi-stage : build web + serveur API
├── fly.toml                 Configuration Fly.io déployée pour le serveur de test
├── docker-compose.yml       Alternative générique pour VPS
├── HOSTING.md               Guide d’hébergement, coûts et sauvegardes
├── src/
│   ├── data/                Dépôts local et HTTP, jeton d’appareil
│   ├── domain/              Dates, types et calcul des périodes
│   ├── services/            Publicité abstraite, copie et partage
│   └── ui/                  Interface mobile
├── tests/                   Tests unitaires du calcul
├── capacitor.config.ts
└── package.json
```

### Couche données

L’interface dépend de `QuandOnPartRepository` (`src/data/repository.ts`) :

- `LocalRepository` : mode par défaut, données dans le stockage local de la WebView. Il sert à tester immédiatement l’application sans serveur. Les groupes ne sont **pas synchronisés entre téléphones** dans ce mode.
- `HttpRepository` : mode serveur, activé au build avec `VITE_API_BASE_URL`, ou en même origine pour la version web avec `VITE_WEB_SAME_ORIGIN_API=1`.

Un jeton anonyme aléatoire est créé sur l’appareil. Il sert de repère principal pour retrouver les groupes. Côté serveur, seul son hash SHA-256 est stocké.

### Serveur inclus

Le serveur `server/index.mjs` utilise uniquement Node.js 22+ et son module SQLite intégré. Il sert aussi l’application web/PWA à la racine et fournit notamment :

- `GET /` (application web/iPhone), `GET /manifest.webmanifest`, `GET /sw.js`, assets et icônes PWA
- `GET /health`
- `GET /api/my-groups`
- `POST /api/groups`
- `GET /api/groups/:code`
- `POST /api/groups/:code/join`
- `POST /api/groups/:code/participants`
- `PUT /api/groups/:code/participants/:participantId/availability`
- `PATCH /api/groups/:code/participants/:participantId`
- `DELETE /api/groups/:code/participants/:participantId` (créateur uniquement, pas soi-même)
- `PATCH /api/groups/:code` (modifier le groupe, créateur uniquement)
- `POST /api/groups/:code/leave` (quitter le groupe, transfert du rôle créateur si besoin)
- `DELETE /api/groups/:code` (créateur uniquement)
- `GET /privacy`, `GET /comment-ca-marche`, `GET /guides` (+ 6 guides), `GET /faq`, `GET /a-propos`, `GET /ads.txt`, `GET /app-ads.txt`, `GET /robots.txt` et `GET /sitemap.xml` (publics, sans jeton ; contenu dans `server/content-pages.mjs`)
- `GET /admin` : dashboard privé d’administration réservé à l’éditeur (voir ci-dessous)

### Dashboard privé d’administration

`https://quandonpart.fly.dev/admin` permet à Lucas, et à lui seul, de voir
tous les groupes créés (nom, code, participants et prénoms, créateur, dates,
durée, disponibilités remplies, création et dernière activité), de les
rechercher/trier, de modifier nom/dates/durées, de retirer un participant
(transfert du rôle créateur au plus ancien restant, suppression du groupe si
le participant retiré était seul) et de supprimer un groupe avec confirmation
par saisie de son code. Les jetons d’appareil et adresses IP ne sont jamais
affichés.

Sécurité : aucune donnée sans authentification ; premier accès par code
d’installation temporaire à usage unique, dont seul le hash scrypt est
configuré en secret Fly.io `ADMIN_SETUP_CODE_HASH` (jamais dans le code
source), puis mot de passe admin choisi par Lucas (12 caractères minimum,
stocké uniquement en hash scrypt salé dans SQLite). Session serveur avec
cookie `HttpOnly; Secure; SameSite=Strict` limité à `/admin`, protection
CSRF sur les mutations, rate limits sur installation/connexion, en-têtes
`no-store`/`noindex`/anti-frame, service worker excluant `/admin`, journal
d’actions minimal sans contenu des groupes.

Réinitialisation du mot de passe admin (procédure serveur, Lucas uniquement) :
générer un nouveau code d’installation temporaire et son hash scrypt, mettre
à jour le secret Fly.io `ADMIN_SETUP_CODE_HASH`, supprimer les lignes
`admin_auth` et `admin_sessions` dans SQLite pendant une fenêtre de
maintenance (serveur arrêté ou machine console), redéployer, puis refaire le
premier accès sur `/admin` avec le nouveau code. Ne jamais écrire le code ou
le mot de passe en clair dans un fichier du projet, un log ou `fly.toml`.

Le schéma contient :

- `groups`
- `participants`
- `availability`
- `memberships`

Chaque ligne `memberships` relie un groupe, un participant propre à ce groupe, le hash du jeton d’appareil, la première et la dernière activité, la dernière action et l’adresse IP vue par le serveur.

L’adresse IP :

- est capturée uniquement côté serveur ;
- n’est jamais acceptée depuis le client ;
- n’est jamais renvoyée par l’API ;
- n’est jamais affichée aux membres ;
- ne sert jamais seule d’autorisation, car elle peut être partagée ou changer.

Par défaut, le serveur utilise l’adresse du socket et ignore les en-têtes IP
fournis par le client. Sur Fly.io, `TRUST_PROXY=fly` lit uniquement
`Fly-Client-IP`, écrasé par Fly Proxy, et ignore `X-Forwarded-For`.
`TRUST_PROXY=x-forwarded-for` est réservé à un reverse proxy générique de
confiance qui est le seul point d’entrée et contrôle correctement cet en-tête.

La CORS autorise par défaut `https://localhost` et
`capacitor://localhost`, origines habituelles de Capacitor, plus les origines
Vite locales. La version web appelle l’API en même origine ; le serveur
autorise aussi l’en-tête `Origin` de Safari uniquement lorsque son hôte est
exactement celui de la requête. `CORS_ORIGINS` accepte une liste séparée par
des virgules ; ne pas mettre `*` en production.

## Prérequis

- Node.js 22 ou plus récent
- JDK 21
- Android SDK Platform 36
- Android SDK Build-Tools 35.0.0 (requis par AGP 8.13) et 36.0.0
- Python 3 + Pillow uniquement pour régénérer les icônes/splash screens

Dans l’environnement Muse actuel, l’outillage local est installé sous :

```text
~/workspace/tools/quandonpart-android/
├── jdk-21/
├── android-sdk/
├── gradle-8.14.3/
├── gradle-home/
└── maven-local/             Cache Maven pré-téléchargé pour l’environnement Muse
```

Il n’a pas été installé dans le système.

## Installation des dépendances

```bash
cd ~/workspace/goals/application-quandonpart/android-app
npm install --legacy-peer-deps
```

`--legacy-peer-deps` est nécessaire avec la version de npm fournie dans l’environnement actuel, qui échoue sinon pendant la résolution des dépendances Capacitor/Vitest.

## Version web/iPhone

Adresse publique : <https://quandonpart.fly.dev/>

Sur iPhone, ouvrir cette adresse dans Safari, toucher **Partager**, puis
**« Sur l’écran d’accueil »**. QuandOnPart s’ouvre ensuite en plein écran
comme une application. Les groupes sont les mêmes que sur Android : un code
créé sur Android fonctionne sur iPhone et inversement, et le lien
`https://quandonpart.fly.dev/?code=CODE` affiche la page d’invitation intelligente : application d’abord sur Android, site directement sur iPhone/ordinateur, code prérempli dans les deux cas. Aucune publicité web n’est diffusée tant que l’examen AdSense et les réglages de consentement/formats ne sont pas terminés.

Compiler le build web même origine :

```bash
npm run build:web
```

Lancer l’interface de développement :

```bash
npm run dev
```

Puis ouvrir l’adresse affichée par Vite. Ce mode sert au développement et aux
vérifications visuelles ; l’application Android utilise le build de `dist/`
copié dans le projet Capacitor.

## Tests

```bash
npm test
npm run test:server
npm run build
```

- `npm test` vérifie le top 3 par durée, le score, les jours non renseignés et la validation.
- `npm run test:server` vérifie notamment qu’un même appareil peut appartenir à plusieurs groupes sans doublon, l’IP Fly sans exposition dans l’API, la CORS Capacitor et même hôte web, le service statique PWA (racine, manifest, service worker, cache, anti-traversal), les routes publiques, la persistance SQLite après redémarrage et la sauvegarde/restauration.
- `npm run build` vérifie TypeScript et produit `dist/` ; `npm run build:web` produit le build web même origine déployé sur Fly.io.

## Lancer le serveur localement

```bash
SEED_EXAMPLE=1 npm run server
```

Par défaut :

- adresse : `http://0.0.0.0:8787`
- base : `server/quandonpart.sqlite`

Variables utiles :

```bash
PORT=8787
HOST=0.0.0.0
DATABASE_PATH=/chemin/quandonpart.sqlite
SEED_EXAMPLE=1
CORS_ORIGINS=https://localhost,capacitor://localhost
TRUST_PROXY=0
```

Pour compiler l’application en mode serveur :

```bash
VITE_API_BASE_URL=https://api.exemple.fr npm run build
npx cap sync android
```

Ne pas utiliser une URL HTTP publique pour la production : l’API doit être derrière HTTPS.

## Compiler l’APK et l’AAB de test

Dans l’environnement Muse :

```bash
./scripts/build-android-debug.sh
```

Le script :

1. configure Java, le SDK Android et Gradle depuis `~/workspace/tools/quandonpart-android/` ;
2. compile l’interface web ;
3. synchronise Capacitor ;
4. compile `assembleDebug` et `bundleDebug` ;
5. copie les résultats dans `../files/`.

Dans Muse, les processus Java ne peuvent pas ouvrir directement les connexions TCP nécessaires au démon Gradle, aux workers de compilation et au téléchargement Maven. Le script force donc Gradle à rester dans le processus client, active l’accès au compilateur Java interne pour compiler sans worker daemon, et utilise `scripts/local-maven.init.gradle` avec le cache `~/workspace/tools/quandonpart-android/maven-local/` lorsqu’il existe. Hors de Muse, un environnement Android normal peut utiliser les dépôts `google()` et `mavenCentral()` du projet sans ce cache.

Résultats attendus :

```text
../files/QuandOnPart-0.1.13-debug.apk
../files/QuandOnPart-0.1.13-debug.aab
```

L’APK debug est installable pour tester sur un téléphone Android, après autorisation d’installation depuis la source utilisée.

L’AAB debug est uniquement un artefact de test. Il n’est **pas publiable** sur Google Play : il faudra un AAB release signé avec la clé de production de Lucas et le processus Play Console complet.

Aucune clé de signature de production n’a été créée.

## Publicité web AdSense (préparation, diffusion désactivée)

Le 25 décembre 2026, le site `quandonpart.fly.dev` a été ajouté au compte
AdSense existant de Lucas (identifiant public `ca-pub-8363203084836959`) et
Google l’a accepté à l’inscription malgré le sous-domaine Fly.io. État :
**« Examen requis »**. Cela ne garantit pas l’approbation finale.

Préparé dans le code et déployé pour la vérification :

- balise meta `google-adsense-account` dans le HTML ;
- `/ads.txt` et `/app-ads.txt` publics avec la ligne Google de l’éditeur ;
- pages publiques `/comment-ca-marche`, `/guides` (+ 6 guides), `/faq` et `/a-propos`, `robots.txt`, `sitemap.xml`
  (sans `/admin`) ;
- politique de confidentialité mentionnant AdSense, les cookies/identifiants
  publicitaires et le consentement européen ;
- logique web à la même fréquence que l’Android, mais **diffusion désactivée
  par configuration** (`VITE_WEB_ADS_ENABLED=0`) : aucun script publicitaire
  n’est chargé, aucune fausse pub n’est simulée et le bonus reste direct.

Fréquence prévue une fois un format manuel approuvé : récompensée volontaire
pour l’analyse bonus, interstitiel uniquement après modification des
disponibilités puis ouverture des résultats, plafond strict d’un affichage
par jour calendaire local et par appareil, jamais dans la même session qu’une
récompensée, aucune bannière. Le plafond n’est consommé que par un affichage
réel.

Étapes restantes dans AdSense, dans l’ordre :

1. Sur la page du site, cocher la confirmation d’intégration du code/meta,
   cliquer **Valider**, puis **Demander un examen** une fois la propriété
   reconnue.
2. Lucas traite l’alerte de vérification du compte de paiement et les
   informations de paiement demandées par Google.
3. Configurer et publier le message de confidentialité européen Google pour
   le web (Privacy & messaging / CMP), puis brancher son signal de
   consentement avant tout chargement du script publicitaire.
4. Après approbation seulement : choisir les formats. Si Auto ads est
   utilisé, n’activer que la vignette plein écran, désactiver les déclencheurs
   supplémentaires et régler la fréquence la plus rare proposée ; vérifier
   que cela ne dépasse pas le plafond produit d’une fois par jour. Pour la
   récompensée web, demander l’accès au format manuel approprié (H5/Ad
   Placement API ou Google Ad Manager/AdX selon l’éligibilité) ; ne pas
   activer `VITE_WEB_ADS_ENABLED=1` avant cette approbation et un test réel
   du consentement, de l’affichage et du plafond.

## Limites actuelles

- Un build sans `VITE_API_BASE_URL` reste en mode local : un code créé sur un téléphone ne permettra alors pas à un autre téléphone de rejoindre le même groupe. L’APK debug actuel contient l’URL Fly.io de test et doit donc utiliser le serveur public.
- Le serveur de test est hébergé publiquement sur `https://quandonpart.fly.dev`, sans domaine personnalisé. Il utilise une seule Machine Fly.io de 512 Mo à Francfort, l’auto-stop et un volume persistant de 1 Go ; voir [`HOSTING.md`](HOSTING.md).
- SQLite convient pour un premier déploiement simple avec une seule Machine. Il faudra surveiller la charge, télécharger des sauvegardes hors de l’hébergeur et envisager PostgreSQL si l’usage ou le besoin de haute disponibilité augmente.
- Le code de groupe fonctionne comme un secret partagé. Il faudra ajouter, avant un lancement public, une politique de conservation/suppression, des limites anti-abus renforcées, une surveillance des erreurs et des tests de charge.
- Aucun compte utilisateur n’existe : perdre l’appareil ou effacer les données de l’application peut empêcher de retrouver automatiquement ses appartenances, même si le code du groupe permet de rejoindre à nouveau en choisissant son prénom.
- Les notifications push ne sont pas implémentées.
- Les liens d’invitation HTTPS `/?code=CODE` ouvrent une page web intelligente qui propose l’application sur Android puis le site en repli ; ils n’ouvrent pas automatiquement l’application installée sans action de l’utilisateur. Le schéma `quandonpart://groupe/CODE` ouvre l’app sur le parcours Rejoindre avec code prérempli, ou directement le groupe si l’appareil est déjà membre. `VITE_PLAY_STORE_URL` reste vide jusqu’à la publication Google Play pour éviter tout lien mort ; la renseigner ensuite avec l’URL de la fiche activera le bouton « Télécharger l’application Android » sans changer le message partagé.
- La version web/iPhone ne diffuse pas encore de publicité et ne rapporte donc pas encore de revenu publicitaire web ; une éventuelle application native App Store est reportée.
- AdMob est intégré. Le compte de Lucas, l’application Android non publiée QuandOnPart et les unités bannière/récompensée ont été créés le 25 décembre 2026 ; leurs identifiants publics sont dans `.env.production.example`. L’app AdMob est en « Examen requis », le profil de paiement Particulier/France/EUR est créé par Lucas (seuil 70 €, aucun IBAN demandé avant le seuil), le message de consentement européen est publié et `app-ads.txt` est public mais pas encore vérifié par AdMob (vérification via le site développeur de la fiche Google Play). L’APK de test garde donc les identifiants de démonstration officiels Google : annonces de test réelles via le SDK, aucun revenu, aucun risque de trafic invalide.
- Le flux de consentement UMP est intégré et le message européen est publié dans AdMob ; la politique de confidentialité publique est en ligne sur `/privacy` (contact `quandonpart.support@gmail.com`, liens depuis l’écran d’accueil depuis la 0.1.4) ; la section Sécurité des données Google Play reste à remplir dans la Play Console.
- L’icône et les splash screens sont provisoires.
- Le nom QuandOnPart, le domaine, la marque et la disponibilité sur les stores doivent encore être vérifiés avant publication.

## Prochaines étapes exactes

### 1. Valider le produit sur téléphone

1. Installer l’APK debug sur un téléphone Android.
2. Tester création, copie/partage du code, ajout de participants, peinture des disponibilités et résultats.
3. Tester plusieurs groupes sur le même appareil.
4. Corriger les problèmes d’ergonomie avant d’investir dans l’hébergement et les comptes.

### 2. Tester le serveur hébergé

Le serveur de test est déployé sur Fly.io à Francfort : une Machine
`shared-cpu-1x` 512 Mo, un volume de 1 Go, HTTPS `fly.dev`, auto-stop pendant
les tests et snapshots de 7 jours. L’APK debug actuel est compilé avec
`VITE_API_BASE_URL=https://quandonpart.fly.dev`. Le guide complet
est dans [`HOSTING.md`](HOSTING.md).

Il reste à :

1. Tester avec au moins deux téléphones et deux réseaux différents.
2. Surveiller le crédit de bienvenue et décider si une carte doit être ajoutée
   avant son épuisement.
3. Télécharger régulièrement une sauvegarde logique hors de Fly.
4. Décider plus tard d’un domaine personnalisé, après validation du nom
   définitif de l’application.

### 3. Préparer la confidentialité

1. Rédiger une politique de confidentialité publique et l’héberger sur une URL HTTPS stable.
2. Décrire prénom, disponibilités, jeton anonyme d’appareil, adresse IP, journaux techniques et données publicitaires éventuelles.
3. Définir les durées de conservation et la procédure de suppression.
4. Ajouter dans l’application un accès visible à la politique de confidentialité.
5. Préparer les réponses Google Play « Sécurité des données » à partir du comportement réel de la version publiée.

### 4. Intégrer AdMob

1. Lucas a créé son compte AdMob le 25 décembre 2026 ; son profil de paiement Particulier/France/EUR est créé, seuil de versement 70 €.
2. L’application AdMob QuandOnPart et l’unité récompensée sont créées ; créer encore l’unité interstitielle de production dans AdMob (l’ancienne unité bannière n’est plus utilisée) et le compte Google Play Console à son nom.
3. Créer et publier le message de consentement européen dans AdMob.
4. Tester uniquement avec les identifiants de test Google pendant le développement.
5. Compiler la production avec `VITE_ADMOB_MODE=production`, les trois identifiants `VITE_ADMOB_*` et `ADMOB_APP_ID` pour Android.
6. Lier l’application à Google Play, publier `app-ads.txt`, attendre la validation AdMob, puis déclarer les publicités dans Play Console et la politique de confidentialité.

### 5. Signature et Google Play

1. Lucas crée son compte développeur Google Play personnel et paie les frais d’inscription.
2. Vérifier définitivement le nom, l’`applicationId`, l’icône et les captures d’écran.
3. Créer la clé d’upload de production avec Lucas et la sauvegarder de façon sécurisée.
4. Compiler un AAB release signé ciblant l’API 36.
5. Remplir fiche Play Store, classification du contenu, public cible, publicités, accès à l’application et Sécurité des données.
6. Lancer le test fermé requis pour un nouveau compte personnel : au moins 12 testeurs inscrits pendant 14 jours sans interruption.
7. Recueillir les retours, corriger, puis demander l’accès à la production.
8. Publier progressivement après validation Google.

## Sécurité des secrets

Ne jamais committer :

- clé de signature Android (`.jks`, `.keystore`) ;
- `keystore.properties` ;
- identifiants AdMob de production avant leur phase d’utilisation ;
- base SQLite de production ;
- jetons d’appareil ou adresses IP d’utilisateurs.

Le `.gitignore` du projet exclut déjà ces éléments courants.
