# Hébergement du serveur QuandOnPart

Le serveur de test a été déployé le 25 décembre 2026 sur le compte Fly.io
personnel de Lucas, sans carte ajoutée au moment du déploiement, à l’adresse
`https://quandonpart.fly.dev`. L’application Fly.io
`quandonpart` utilise une Machine `shared-cpu-1x` de 512 Mo à
Francfort (`fra`), l’auto-stop et le volume persistant `quandonpart_data` de
1 Go. Le contrôle `GET /health` répondait `{"ok":true,"service":"quandonpart-api"}`
après le déploiement, et un test API création/jonction depuis un second
identifiant d’appareil a réussi avant suppression du groupe de test.

La même adresse sert aussi la version web/iPhone gratuite de QuandOnPart à la
racine `/`. Sur iPhone : ouvrir l’adresse dans Safari, toucher **Partager**,
puis **« Sur l’écran d’accueil »**. La PWA appelle l’API en même origine, donc
les groupes sont exactement ceux de l’application Android et les groupes
mixtes iPhone/Android fonctionnent avec le même code ou le lien
`https://quandonpart.fly.dev/?code=CODE`. La publicité web AdSense est en
préparation (site en « Examen requis ») mais sa diffusion reste désactivée
tant que l’approbation, le consentement et les formats ne sont pas prêts ;
l’application native App Store est reportée.


## Migration vers quandonpart.fly.dev

Le 25 décembre 2026, QuandOnPart a été migré vers l’application Fly.io
`quandonpart` et l’adresse publique `https://quandonpart.fly.dev/`, sans nom
personnel dans le lien. La base SQLite a été sauvegardée de façon cohérente,
restaurée sur le nouveau volume Frankfurt de 1 Go et vérifiée par comptes
agrégés avant/après. La nouvelle application est la seule source de vérité.

L’ancienne application `quandonpart-api-lucasgrand` est conservée
temporairement uniquement en transition, avec `fly.transition.toml` :

- requêtes web GET/HEAD : redirection permanente 308 vers la même route sur
  `https://quandonpart.fly.dev`, en préservant la query (`?code=CODE`) ;
- requêtes `/api/*` de l’APK Android 0.1.6 : proxy fixe vers la nouvelle
  adresse, en-têtes d’appareil et CORS préservés ;
- `/health` : réponse locale de transition pour le health check Fly.io ;
- aucune ouverture de l’ancienne base SQLite dans ce mode, donc aucune
  divergence possible entre anciennes et nouvelles données.

`fly.maintenance.toml` sert uniquement à geler proprement l’ancienne
application pendant une migration : `/health` répond, le reste renvoie 503 et
SQLite n’est pas ouverte.

Avant suppression définitive de l’ancienne application : installer l’APK
0.1.7 pointant directement vers `https://quandonpart.fly.dev`, vérifier les
groupes existants, mettre à jour l’URL de politique de confidentialité du
message de consentement AdMob vers `https://quandonpart.fly.dev/privacy`,
puis seulement détruire l’ancienne application et son volume.

## Choix recommandé

### Fly.io à Frankfurt, une seule Machine et un volume SQLite

Architecture retenue pour commencer :

```text
Android ───────────────┐
                       │ HTTPS
iPhone Safari / PWA ───┤
                       ▼
              Fly Proxy ──► 1 Machine Fly.io à Frankfurt (fra)
                                  │
                                  ▼
                    Node.js :8787 (PWA + API)
                                  │
                                  ▼
                      Volume Fly de 1 Go monté sur /data
                                  │
                                  ▼
                        /data/quandonpart.sqlite
```

Pourquoi ce choix :

- HTTPS est fourni immédiatement sur le sous-domaine `*.fly.dev`.
- Le volume persistant convient à SQLite.
- Frankfurt évite de démarrer à Paris (`cdg`), région annoncée comme devant
  fermer en 2027 avec migration vers Frankfurt.
- Une Machine `shared-cpu-1x` avec 512 Mo suffit largement pour les premiers
  tests et laisse plus de marge que 256 Mo.
- L’auto-stop peut réduire le coût pendant la phase de test.
- L’administration est beaucoup plus simple qu’un VPS : pas de système à
  mettre à jour, pas de reverse proxy ni de certificat à gérer soi-même.

Limite importante : **une seule Machine doit écrire dans le fichier SQLite**.
Ne pas lancer `fly scale count 2` et ne pas créer une deuxième Machine avec un
autre volume : les téléphones ne verraient plus les mêmes groupes.

## Comparaison courte

Prix relevés le 25 décembre 2026, hors taxes éventuelles et hors trafic sortant
supplémentaire. Les prix Fly.io varient selon la région.

| Option | Coût de départ estimé | Avantages | Inconvénients |
|---|---:|---|---|
| **Fly.io Frankfurt, 512 Mo + volume 1 Go** | environ **3,84 USD/30 jours** si toujours active ; moins avec auto-stop | HTTPS, volume, snapshots, très simple | Une seule Machine pour SQLite, prix régional variable |
| Fly.io, 256 Mo + volume 1 Go | environ **2,34 USD/30 jours** si toujours active | Le moins cher | Marge mémoire faible |
| Railway Hobby | **5 USD/mois** d’abonnement/usage inclus + volume | Interface simple | Plus cher pour ce besoin ; le plan gratuit peut dormir |
| Render | environ **7 USD/mois** + disque | Simple | Disque persistant réservé aux services payants, plus cher |
| VPS européen type Hetzner | historiquement autour de **3,79 € HT/mois** pour un petit modèle, prix/disponibilité à revérifier | Contrôle total, prix stable | Mises à jour, pare-feu, HTTPS, sauvegardes et supervision à gérer |

Détail du calcul Fly.io toujours actif :

- Machine `shared-cpu-1x` 512 Mo : 3,69 USD/30 jours dans les régions les
  moins chères ;
- volume de 1 Go : 0,15 USD/mois ;
- snapshots : 0,08 USD/Go/mois après les 10 premiers Go gratuits chaque mois,
  donc probablement 0 USD au début pour ce petit volume ;
- total de base : **3,84 USD/30 jours**, avant variation régionale, taxes et
  éventuel trafic facturé.

Avec `min_machines_running = 0`, la Machine s’arrête après une période sans
trafic et redémarre à la requête suivante. Le coût machine dépend alors du
temps réellement actif ; le volume reste facturé. En contrepartie, la première
requête après un arrêt est plus lente.

Sources :

- Fly.io, prix : <https://docs.fly.io/about/pricing>
- Fly.io, volumes : <https://fly.io/volumes/>
- Fly.io, régions : <https://docs.fly.io/reference/regions>
- Fly.io, domaine personnalisé : <https://docs.fly.io/networking/custom-domain>
- Fly.io, en-têtes de requête : <https://docs.fly.io/networking/request-headers>
- Railway, prix : <https://docs.railway.com/pricing>
- Railway, plan gratuit : <https://docs.railway.com/pricing/free-plan>
- Render, coûts : <https://render.com/articles/how-much-does-cloud-application-hosting-cost-for-small-businesses>

## Fichiers préparés

- `Dockerfile` : image multi-stage Node.js 24 slim ; la première étape compile la PWA web même origine sans identifiants AdMob de production, la seconde sert la PWA et l’API en processus non-root, port 8787, healthcheck `/health`, base dans `/data/quandonpart.sqlite`.
- `.dockerignore` : empêche d’envoyer Android, `node_modules`, les bases locales
  et les secrets dans le contexte Docker.
- `fly.toml` : Frankfurt, une Machine 512 Mo, volume de 1 Go, auto-stop,
  auto-start, HTTPS forcé, healthcheck et déploiement `rolling`.
- `docker-compose.yml` : alternative générique pour VPS, port lié uniquement à
  `127.0.0.1` pour placer un reverse proxy HTTPS devant.
- `scripts/backup-sqlite.mjs` : sauvegarde SQLite cohérente pendant que le
  serveur tourne.
- `scripts/restore-sqlite.mjs` : restauration contrôlée, serveur arrêté.

Variables de production déjà mises dans `fly.toml` :

```text
NODE_ENV=production
HOST=0.0.0.0
PORT=8787
DATABASE_PATH=/data/quandonpart.sqlite
TRUST_PROXY=fly
CORS_ORIGINS=https://localhost,capacitor://localhost
SEED_EXAMPLE=0
```

Le dashboard privé d’administration (`/admin`) utilise un secret Fly.io :
`ADMIN_SETUP_CODE_HASH`, hash scrypt du code d’installation temporaire à
usage unique du premier accès. Le code en clair n’est jamais dans le code
source, `fly.toml`, les logs ou la documentation. Après installation, Lucas
se connecte avec le mot de passe admin qu’il a choisi (stocké uniquement en
hash scrypt salé dans SQLite) ; le code temporaire devient inutilisable même
si le secret existe encore. Ne mets jamais de mot de passe, jeton ou clé dans
`fly.toml` ; utilise `fly secrets set NOM=valeur` sans afficher la valeur.

Rotation / réinitialisation du mot de passe admin : générer un nouveau code
temporaire et son hash scrypt, mettre à jour `ADMIN_SETUP_CODE_HASH`, puis,
pendant une fenêtre de maintenance avec le serveur arrêté (ou une machine
console montant le volume), supprimer les lignes `admin_auth` et
`admin_sessions` de `/data/quandonpart.sqlite`, redéployer et refaire le
premier accès sur `/admin`. Les groupes ne sont pas touchés par cette
procédure.

### Adresse IP et CORS

En mode `TRUST_PROXY=fly`, le serveur lit uniquement `Fly-Client-IP`, en-tête
écrasé par Fly Proxy. Il ignore `X-Forwarded-For`, qu’un client pourrait tenter
de falsifier. L’IP est stockée dans `memberships.ip_address`, mais elle n’est
jamais renvoyée par l’API ni affichée dans l’application.

La CORS autorise par défaut :

- `https://localhost` : origine habituelle de Capacitor Android ;
- `capacitor://localhost` : origine Capacitor iOS éventuelle ;
- l’origine web uniquement lorsque son hôte est exactement celui de la
  requête, car Safari envoie l’en-tête `Origin` même en même origine.

La PWA publique appelle donc l’API en même origine sans ouvrir CORS à un site
tiers. Ne pas mettre `*` dans `CORS_ORIGINS` en production.

## Déploiement Fly.io, étape par étape

Les commandes ci-dessous sont à lancer seulement après validation de Lucas.
Elles créent des ressources facturables.

### 1. Installer flyctl

Linux ou macOS :

```bash
curl -L https://fly.io/install.sh | sh
fly version
```

Sur macOS avec Homebrew :

```bash
brew install flyctl
fly version
```

### 2. Créer le compte et se connecter

```bash
fly auth signup
```

Si le compte existe déjà :

```bash
fly auth login
fly auth whoami
```

Ajoute ensuite un moyen de paiement dans le tableau de bord Fly.io si la
plateforme le demande. Vérifie aussi l’organisation utilisée :

```bash
fly orgs list
```

### 3. Choisir le nom Fly de l’application

Le fichier préparé utilise :

```toml
app = "quandonpart"
```

Les noms Fly sont uniques au niveau mondial. Si ce nom est pris, remplace-le
dans `fly.toml` par un autre nom en minuscules, chiffres et tirets. L’adresse
deviendra :

```text
https://<nom-choisi>.fly.dev
```

Ce nom n’est pas le nom public définitif de l’application mobile ; il peut
rester technique, surtout si un domaine personnalisé est ajouté ensuite.

### 4. Créer l’application Fly

Depuis le dossier du projet :

```bash
cd ~/workspace/goals/application-quandonpart/android-app
fly apps create quandonpart
```

Remplace le nom par celui mis dans `fly.toml`. Si Fly demande une organisation,
choisis l’organisation personnelle de Lucas.

### 5. Créer le volume persistant à Frankfurt

```bash
fly volumes create quandonpart_data \
  --app quandonpart \
  --region fra \
  --size 1 \
  --snapshot-retention 7 \
  --yes
```

Vérifie qu’il n’existe qu’un volume de données pour cette application :

```bash
fly volumes list --app quandonpart
```

### 6. Déployer une seule Machine

```bash
fly deploy --ha=false
```

`--ha=false` évite la création d’une deuxième Machine de haute disponibilité,
incompatible avec l’architecture SQLite actuelle.

La stratégie `rolling` dans `fly.toml` remplace l’unique Machine une par une.
Il y a donc une courte interruption pendant les mises à jour, mais jamais deux
écrivains SQLite en parallèle.

### 7. Vérifier le déploiement

```bash
fly status --app quandonpart
fly machine list --app quandonpart
fly volumes list --app quandonpart
fly logs --app quandonpart
curl https://quandonpart.fly.dev/health
curl -I https://quandonpart.fly.dev/
curl -I https://quandonpart.fly.dev/manifest.webmanifest
curl https://quandonpart.fly.dev/privacy
curl https://quandonpart.fly.dev/app-ads.txt
curl https://quandonpart.fly.dev/ads.txt
curl -I https://quandonpart.fly.dev/comment-ca-marche
curl -I https://quandonpart.fly.dev/faq
```

Réponse attendue pour `/health` :

```json
{"ok":true,"service":"quandonpart-api"}
```

La racine `/` doit renvoyer l’application web QuandOnPart en HTTP 200.

Il doit y avoir **une seule Machine** et **un seul volume**
`quandonpart_data` à Frankfurt.

## Compiler Android avec le serveur

Une fois l’URL HTTPS connue, compile l’application avec cette URL. Exemple avec
le sous-domaine Fly :

```bash
cd ~/workspace/goals/application-quandonpart/android-app
VITE_API_BASE_URL=https://quandonpart.fly.dev \
  ./scripts/build-android-debug.sh
```

Le script produit l’APK debug dans `../files/`. Installe la même version sur
deux téléphones Android, idéalement sur deux réseaux différents.

### Test avec deux téléphones

1. Téléphone A : ouvrir QuandOnPart, créer un groupe de test.
2. Téléphone A : copier ou partager le code.
3. Téléphone B : rejoindre avec le code et un autre prénom.
4. Téléphone B : renseigner ses disponibilités.
5. Téléphone A : fermer puis rouvrir le groupe ; B et ses disponibilités doivent
   apparaître.
6. Téléphone A : rejoindre ou créer un deuxième groupe, puis vérifier la
   section **Mes groupes**.
7. Redémarrer l’application sur les deux téléphones et vérifier qu’aucun
   doublon de participant n’est créé.
8. Laisser le serveur sans trafic jusqu’à l’auto-stop, puis rouvrir un groupe :
   la première requête peut être plus lente, mais doit réussir grâce à
   l’auto-start.
9. Vérifier les logs sans y chercher d’IP ou de jeton :

```bash
fly logs --app quandonpart
```

## Domaine personnalisé optionnel

Le sous-domaine `fly.dev` suffit pour les tests et même pour un premier
lancement. Un domaine comme `api.quandonpart.fr` est plus propre et permet de
changer d’hébergeur plus tard sans recompiler l’application avec une nouvelle
URL, à condition de le configurer avant la diffusion publique.

Après achat du domaine par Lucas :

```bash
fly certs add api.quandonpart.fr --app quandonpart
fly certs setup api.quandonpart.fr --app quandonpart
```

Crée chez le fournisseur DNS les enregistrements indiqués par Fly, en général
A et AAAA, ou le CNAME proposé pour un sous-domaine. Puis vérifie :

```bash
fly certs check api.quandonpart.fr --app quandonpart
curl https://api.quandonpart.fr/health
```

Ensuite seulement, compile Android avec :

```bash
VITE_API_BASE_URL=https://api.quandonpart.fr ./scripts/build-android-debug.sh
```

Ne pas acheter de domaine tant que le nom définitif de l’application n’est pas
tranché et vérifié.

## Quand passer à une Machine toujours active ?

Configuration actuelle de test :

```toml
auto_stop_machines = "stop"
auto_start_machines = true
min_machines_running = 0
```

Passer à une Machine toujours active lorsque :

- l’application est publiée publiquement ;
- le démarrage à froid gêne les utilisateurs ;
- des notifications, webhooks ou tâches planifiées doivent fonctionner sans
  requête entrante ;
- les sauvegardes logiques doivent être déclenchées depuis le serveur lui-même ;
- le trafic devient régulier.

Modifier alors `fly.toml` :

```toml
auto_stop_machines = "off"
auto_start_machines = true
min_machines_running = 1
```

Puis :

```bash
fly deploy --ha=false
fly status --app quandonpart
```

Le coût devient proche du prix toujours actif estimé plus haut. Cela ne crée
toujours qu’une seule Machine.

## Sauvegardes

Deux niveaux sont prévus.

### 1. Snapshots Fly automatiques

Le volume est configuré avec une rétention de 7 jours. Fly prend des snapshots
quotidiens du volume. Ils servent surtout à récupérer après une panne d’hôte ou
une erreur récente.

Lister les volumes et snapshots :

```bash
fly volumes list --app quandonpart
fly volumes snapshots list <volume-id> --app quandonpart
```

Créer un snapshot manuel avant une mise à jour risquée :

```bash
fly volumes snapshots create <volume-id> --app quandonpart
```

Limites :

- un snapshot est une copie du disque à un instant donné ; les données écrites
  après ne sont pas dedans ;
- la restauration crée un nouveau volume ;
- les snapshots restent chez Fly : ce n’est pas une sauvegarde externe complète.

### 2. Sauvegarde logique SQLite téléchargeable

Le script utilise l’API de sauvegarde SQLite et vérifie l’intégrité. Il peut
tourner pendant que le serveur est actif.

Créer une sauvegarde sur le volume Fly :

```bash
fly ssh console --app quandonpart -C \
  "node scripts/backup-sqlite.mjs --source /data/quandonpart.sqlite --destination /data/backups/quandonpart-manuelle.sqlite"
```

Change le nom de destination à chaque sauvegarde, car le script refuse
d’écraser un fichier existant. Puis télécharge-la hors de Fly :

```bash
mkdir -p ~/quandonpart-backups
fly ssh sftp get \
  /data/backups/quandonpart-manuelle.sqlite \
  ~/quandonpart-backups/quandonpart-manuelle.sqlite \
  --app quandonpart
```

Fréquence conseillée :

- phase de test : une sauvegarde logique par semaine et avant chaque mise à
  jour importante ;
- avant publication : sauvegarde logique quotidienne téléchargée hors de Fly ;
- conserver au minimum 7 sauvegardes quotidiennes et 4 hebdomadaires ;
- tester une restauration au moins une fois par mois sur une copie locale ;
- chiffrer ou protéger le dossier de sauvegardes, car il contient prénoms,
  disponibilités, hash de jetons d’appareil et adresses IP.

Ne jamais mettre une sauvegarde de production dans le dépôt du projet.

## Restauration

### Restaurer un snapshot Fly

1. Identifier le volume et le snapshot :

```bash
fly volumes list --app quandonpart
fly volumes snapshots list <volume-id> --app quandonpart
```

2. Créer un nouveau volume depuis le snapshot, sans supprimer l’ancien :

```bash
fly volumes create quandonpart_data_restored \
  --app quandonpart \
  --region fra \
  --size 1 \
  --snapshot-retention 7 \
  --snapshot-id <snapshot-id> \
  --yes
```

3. Dans `fly.toml`, remplacer temporairement ou définitivement :

```toml
source = "quandonpart_data_restored"
```

4. Arrêter l’ancienne Machine, puis redéployer une seule Machine :

```bash
fly machine list --app quandonpart
fly machine stop <machine-id> --app quandonpart
fly deploy --ha=false
curl https://quandonpart.fly.dev/health
```

5. Tester les groupes depuis l’application. Garder l’ancien volume jusqu’à
   validation complète, puis seulement le supprimer pour éviter de payer deux
   volumes.

Si Fly refuse d’attacher le nouveau volume parce que l’ancienne Machine existe
encore, détruire cette ancienne Machine après avoir noté son identifiant et
vérifié que le nouveau volume restauré existe. Ne jamais détruire l’ancien
volume avant validation.

### Restaurer une sauvegarde logique

En local ou sur un VPS, serveur arrêté :

```bash
node scripts/restore-sqlite.mjs \
  --source /chemin/quandonpart-manuelle.sqlite \
  --destination /data/quandonpart.sqlite \
  --server-stopped \
  --force
```

Le script :

- vérifie l’intégrité et les tables obligatoires ;
- refuse de restaurer sans `--server-stopped` ;
- conserve l’ancienne base dans un fichier
  `quandonpart.sqlite.avant-restauration-<date>` ;
- supprime les anciens fichiers WAL/SHM de la destination ;
- revérifie la base restaurée.

Sur Fly, privilégier la restauration par snapshot. Pour une sauvegarde logique,
faire une fenêtre de maintenance : arrêter la Machine applicative, utiliser une
Machine console temporaire montant le volume pour exécuter le script, puis
redéployer. Ne jamais remplacer le fichier pendant que le serveur écrit dedans.

## Mise à jour et rollback

### Mise à jour normale

```bash
cd ~/workspace/goals/application-quandonpart/android-app
npm test
npm run test:server
npm run build
fly volumes snapshots create <volume-id> --app quandonpart
fly deploy --ha=false
curl https://quandonpart.fly.dev/health
fly logs --app quandonpart
```

### Rollback du code

Lister les versions déployées :

```bash
fly releases --app quandonpart
```

Redéployer l’image précédente exacte :

```bash
fly deploy --ha=false --image <image-ref-precedente>
curl https://quandonpart.fly.dev/health
fly logs --app quandonpart
```

Le rollback restaure le code et l’image, pas la base de données. Si une mise à
jour a modifié le schéma de façon destructive, il faut aussi restaurer une
sauvegarde compatible.

## Surveillance des coûts

À vérifier chaque semaine pendant les tests, puis chaque mois :

```bash
fly status --app quandonpart
fly machine list --app quandonpart
fly volumes list --app quandonpart
```

Dans le tableau de bord Fly.io :

- vérifier la facture en cours ;
- activer les alertes de dépense si elles sont proposées ;
- vérifier qu’il n’y a qu’une Machine et un volume actif ;
- supprimer les anciens volumes restaurés après validation ;
- surveiller le trafic sortant si l’application grandit ;
- ne pas augmenter la mémoire ou le volume sans mesure préalable.

Signaux d’alerte : plusieurs Machines, plusieurs volumes, Machine toujours
active pendant les tests, ou facture très supérieure à environ 4 USD/30 jours
sans trafic correspondant.

## Alternative VPS avec Docker Compose

Le fichier `docker-compose.yml` permet de lancer la même image sur un VPS :

```bash
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:8787/health
docker compose logs -f api
```

Le port n’est écouté que sur `127.0.0.1`. Il faut placer devant un reverse
proxy HTTPS, par exemple Caddy ou Nginx, avec un domaine valide.

Dans ce cas :

- laisser `TRUST_PROXY=0` si le proxy ne contrôle pas les en-têtes ;
- utiliser `TRUST_PROXY=x-forwarded-for` uniquement si le reverse proxy est le
  seul point d’entrée et écrase ou reconstruit correctement
  `X-Forwarded-For` ;
- ne jamais utiliser `TRUST_PROXY=fly` hors Fly.io ;
- sauvegarder le volume Docker et télécharger les sauvegardes hors du VPS ;
- maintenir le système, Docker, le pare-feu et les certificats à jour.

## Quand migrer vers PostgreSQL ?

SQLite est adapté au lancement : peu d’écritures, une seule Machine, requêtes
simples et coût minimal.

Prévoir PostgreSQL si plusieurs de ces signaux apparaissent :

- besoin de plusieurs Machines ou de plusieurs régions ;
- erreurs fréquentes `SQLITE_BUSY` malgré `busy_timeout` ;
- dizaines d’écritures simultanées de façon régulière ;
- base de plusieurs Go ou sauvegardes/restaurations trop lentes ;
- besoin de haute disponibilité réelle ;
- besoin d’administration, d’analytique ou de requêtes complexes ;
- besoin de restauration à un instant précis ;
- indisponibilité d’une Machine unique devenue inacceptable.

La migration impliquera un service PostgreSQL managé ou auto-hébergé, une
nouvelle couche d’accès aux données, des migrations versionnées et une fenêtre
de bascule. Elle n’est pas nécessaire pour les premiers tests.

## Actions restantes pour Lucas

1. Tester l’APK connecté au serveur avec un deuxième téléphone, idéalement sur
   un autre réseau.
2. Surveiller le crédit de bienvenue de 1 USD et décider si une carte doit être
   ajoutée avant son épuisement pour obtenir les 5 USD d’usage mensuels du
   forfait Free.
3. Décider plus tard si un domaine personnalisé est acheté, après validation du
   nom définitif de l’application.


## AdSense web

Le site `quandonpart.fly.dev` est ajouté à AdSense en « Examen requis »
(identifiant public `ca-pub-8363203084836959`). La vérification repose sur la
balise meta `google-adsense-account` et `/ads.txt`. Le build Docker définit
`VITE_WEB_ADS_ENABLED=0` : aucun script publicitaire n’est chargé et aucune
publicité web n’est diffusée avant approbation du site, publication du
message de consentement Google web, configuration des formats et test du
plafond d’un interstitiel par jour. Ne pas passer cette variable à `1` sans
ces étapes ; voir la section AdSense du README.
