import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { ADMIN_HTML } from './admin.mjs';
import { ABOUT_PAGE, GUIDE_PAGES, GUIDES_HUB } from './content-pages.mjs';

const scrypt = promisify(scryptCallback);
import { createReadStream, mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { isIP } from 'node:net';
import { dirname, extname, join, posix, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GROUP_CODE_LENGTH = 8;
const TITLE_MAX_LENGTH = 80;
const FIRST_NAME_MAX_LENGTH = 40;
const DEFAULT_LIMITS = {
  maxParticipantsPerGroup: 100,
  maxGroupsPerDevice: 100,
  maxTotalGroups: 50000,
  invalidGroupCodePerMinute: 20,
  staticPerMinute: 600,
  healthPerMinute: 120,
  createGroupGlobalPerMinute: 300,
};
const LEVELS = new Set(['sure', 'probable', 'maybe', 'unlikely', 'impossible']);

function now() {
  return new Date().toISOString();
}

function hashDeviceToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function normalizeCode(code) {
  return String(code ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''));
}

function countDays(startDate, endDate) {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  return Math.round((end - start) / 86400000) + 1;
}

function listDates(startDate, endDate) {
  const dates = [];
  let current = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  while (current <= end) {
    dates.push(new Date(current).toISOString().slice(0, 10));
    current += 86400000;
  }
  return dates;
}

function validateGroupInput(input) {
  const errors = [];
  if (!String(input.title ?? '').trim()) errors.push('Le titre est obligatoire.');
  if (String(input.title ?? '').trim().length > TITLE_MAX_LENGTH) {
    errors.push(`Le titre ne peut pas dépasser ${TITLE_MAX_LENGTH} caractères.`);
  }
  if (!isIsoDate(input.startDate) || !isIsoDate(input.endDate)) {
    errors.push('Choisis une fenêtre de dates valide.');
  } else if (input.endDate < input.startDate) {
    errors.push('La date de fin doit être après la date de début.');
  }
  if (!Number.isInteger(input.minDays) || input.minDays < 1) {
    errors.push('La durée minimale doit être d’au moins 1 jour.');
  }
  if (!Number.isInteger(input.maxDays) || input.maxDays < input.minDays) {
    errors.push('La durée maximale doit être supérieure ou égale à la durée minimale.');
  }
  if (isIsoDate(input.startDate) && isIsoDate(input.endDate) && input.endDate >= input.startDate) {
    const windowDays = countDays(input.startDate, input.endDate);
    if (windowDays > 370) errors.push('La fenêtre ne peut pas dépasser 370 jours.');
    if (input.maxDays > windowDays) errors.push('La durée maximale dépasse la fenêtre de dates.');
  }
  return errors;
}

const DEFAULT_CORS_ORIGINS = [
  'https://localhost',
  'capacitor://localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function normalizeIp(value) {
  if (typeof value !== 'string') return null;
  let candidate = value.trim();
  if (candidate.startsWith('[') && candidate.endsWith(']')) {
    candidate = candidate.slice(1, -1);
  }
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    const mapped = candidate.slice(7);
    if (isIP(mapped) === 4) candidate = mapped;
  }
  return isIP(candidate) ? candidate : null;
}

export function normalizeTrustProxyMode(value) {
  const mode = String(value ?? '').trim().toLowerCase();
  if (mode === 'fly') return 'fly';
  if (mode === '1' || mode === 'true' || mode === 'x-forwarded-for') {
    return 'x-forwarded-for';
  }
  return 'none';
}

export function getClientIp(req, trustProxyMode = process.env.TRUST_PROXY) {
  const mode = normalizeTrustProxyMode(trustProxyMode);

  // Sur Fly.io, Fly Proxy écrase Fly-Client-IP avec l'adresse du client vue
  // par la plateforme. On ignore volontairement X-Forwarded-For dans ce mode,
  // car un client peut tenter d'y injecter une fausse adresse.
  if (mode === 'fly') {
    const flyClientIp = normalizeIp(req.headers['fly-client-ip']);
    if (flyClientIp) return flyClientIp;
  }

  // Compatibilité avec un reverse proxy générique. À n'utiliser que si ce
  // proxy est le seul point d'entrée et contrôle/écrase X-Forwarded-For.
  if (mode === 'x-forwarded-for') {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      for (const part of forwarded.split(',')) {
        const forwardedIp = normalizeIp(part);
        if (forwardedIp) return forwardedIp;
      }
    }
  }

  return normalizeIp(req.socket.remoteAddress);
}

export function parseCorsOrigins(value) {
  if (Array.isArray(value)) {
    return value.map((origin) => String(origin).trim()).filter(Boolean);
  }
  if (typeof value !== 'string' || !value.trim()) return [...DEFAULT_CORS_ORIGINS];
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function isCorsOriginAllowed(origin, allowedOrigins) {
  return allowedOrigins.includes('*') || allowedOrigins.includes(origin);
}

function isSameHostOrigin(req, origin) {
  // Version web servie par ce même serveur : Safari envoie l'en-tête Origin
  // même en même origine. On autorise uniquement l'hôte exact de la requête
  // (le schéma peut différer derrière Fly Proxy), jamais un site tiers.
  try {
    const originUrl = new URL(origin);
    const host = req.headers.host;
    return Boolean(host) && originUrl.host.toLowerCase() === String(host).toLowerCase();
  } catch {
    return false;
  }
}

const STATIC_CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function staticCacheControl(pathname) {
  // HTML, manifest et service worker toujours revalidés pour ne jamais
  // rester bloqué sur une vieille version de l'application web.
  if (
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/theme-boot.js' ||
    pathname === '/sw.js'
  ) {
    return 'no-cache';
  }
  // Assets Vite hashés : immuables, cache long.
  if (pathname.startsWith('/assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=86400';
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}


const ADS_TXT_LINE = 'google.com, pub-8363203084836959, DIRECT, f08c47fec0942fa0\n';
const PUBLIC_ORIGIN = 'https://quandonpart.fly.dev';

function publicPageHtml({ title, description, path, body, structuredData }) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${description}">
<meta name="google-adsense-account" content="ca-pub-8363203084836959">
<meta name="theme-color" content="#ffffff">
<meta name="color-scheme" content="light dark">
<script src="/theme-boot.js"></script>
<link rel="canonical" href="${PUBLIC_ORIGIN}${path}">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<meta property="og:title" content="${title} — QuandOnPart">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${PUBLIC_ORIGIN}${path}">
<meta property="og:site_name" content="QuandOnPart">
<meta property="og:locale" content="fr_FR">
<meta property="og:image" content="${PUBLIC_ORIGIN}/og-image.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="QuandOnPart — Trouvez une date qui convient au groupe. Vacances, week-ends et sorties, sans compte, juste un prénom.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title} — QuandOnPart">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${PUBLIC_ORIGIN}/og-image.png">
<meta name="twitter:image:alt" content="QuandOnPart — Trouvez une date qui convient au groupe. Vacances, week-ends et sorties, sans compte, juste un prénom.">
<title>${title} — QuandOnPart</title>
${structuredData ? `<script type="application/ld+json">${JSON.stringify(structuredData)}</script>` : ''}
<style>
  :root{color-scheme:light;--bg:#fff;--surface:#fff;--ink:#111;--muted:#444;--line:#111;--primary:#111;--primary-ink:#fff;--link:#1d4ed8}
  :root[data-theme="dark"]{color-scheme:dark;--bg:#0b0f14;--surface:#151c24;--ink:#f4f7fa;--muted:#b8c2cc;--line:#aeb9c4;--primary:#f4f7fa;--primary-ink:#0b0f14;--link:#93c5fd}
  @media(prefers-color-scheme:dark){:root:not([data-theme]){color-scheme:dark;--bg:#0b0f14;--surface:#151c24;--ink:#f4f7fa;--muted:#b8c2cc;--line:#aeb9c4;--primary:#f4f7fa;--primary-ink:#0b0f14;--link:#93c5fd}}
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;color:var(--ink);background:var(--bg);line-height:1.65}
  header,main,footer{max-width:820px;margin:0 auto;padding:21px}
  header{display:flex;justify-content:space-between;gap:13px;align-items:center;border-bottom:2px solid var(--line)}
  .brand{font-weight:800;color:var(--ink);text-decoration:none;font-size:1.15rem}
  nav{display:flex;flex-wrap:wrap;gap:13px}nav a,footer a{color:var(--ink)}main a{color:var(--link)}
  h1{font-size:clamp(2rem,7vw,3.4rem);line-height:1.08;margin:.4em 0}
  h2{margin-top:1.7em}.lead{font-size:1.15rem}.card{border:2px solid var(--line);border-radius:18px;padding:21px;margin:13px 0;background:var(--surface)}
  .cta{display:inline-block;background:var(--primary);color:var(--primary-ink)!important;text-decoration:none;font-weight:700;border-radius:999px;padding:13px 21px;margin:8px 0}
  footer{border-top:1px solid var(--line);color:var(--muted);font-size:.95rem}
</style>
</head>
<body>
<header><a class="brand" href="/">QuandOnPart</a><nav><a href="/comment-ca-marche">Comment ça marche</a><a href="/guides">Guides</a><a href="/faq">FAQ</a><a href="/a-propos">À propos</a><a href="/privacy">Confidentialité</a><a href="mailto:quandonpart.support@gmail.com">Contact</a></nav></header>
<main>${body}</main>
<footer>QuandOnPart aide les groupes à trouver des dates communes. <a href="/">Ouvrir l’application</a> · <a href="/guides">Guides</a> · <a href="/a-propos">À propos</a> · <a href="/privacy">Politique de confidentialité</a> · <a href="mailto:quandonpart.support@gmail.com">quandonpart.support@gmail.com</a></footer>
</body>
</html>`;
}

const HOW_IT_WORKS_HTML = publicPageHtml({
  title: 'Comment ça marche',
  description: 'Créez un groupe, partagez son code, indiquez vos disponibilités et découvrez les meilleures dates communes avec QuandOnPart.',
  path: '/comment-ca-marche',
  body: `
<p><strong>Vacances, week-ends et sorties entre amis ou en famille</strong></p>
<h1>Trouvez enfin une date qui convient au groupe.</h1>
<p class="lead">QuandOnPart évite les longs fils de messages où chacun propose des dates différentes. L’organisateur crée un groupe, partage un code ou un lien, puis chaque participant indique ses disponibilités jour par jour. L’application calcule ensuite les périodes les plus adaptées à tout le monde.</p>
<a class="cta" href="/">Créer ou rejoindre un groupe</a>
<section class="card"><h2>1. Créez un groupe</h2><p>Choisissez un titre, une fenêtre de dates possible et une durée recherchée, par exemple un séjour de 4 à 7 jours pendant les vacances d’été. QuandOnPart génère un code court à partager.</p></section>
<section class="card"><h2>2. Invitez les participants</h2><p>Envoyez le code ou le lien d’invitation. Les participants peuvent utiliser l’application Android ou la version web sur iPhone : ils rejoignent exactement le même groupe, sans créer de compte. Seul un prénom est demandé.</p></section>
<section class="card"><h2>3. Indiquez vos disponibilités</h2><p>Pour chaque jour, chacun choisit un niveau de certitude : <strong>Sûr</strong>, <strong>Probable</strong>, <strong>Peut-être</strong>, <strong>Peu probable</strong> ou <strong>Impossible</strong>. Cette nuance permet de distinguer une date vraiment bloquée d’une date simplement incertaine.</p></section>
<section class="card"><h2>4. Comparez les meilleures périodes</h2><p>Pour chaque durée possible, QuandOnPart affiche le top 3 des périodes avec un score global et le détail par personne. Vous voyez immédiatement quelles dates conviennent au plus grand nombre et qui doit encore répondre.</p></section>
<h2>Android et iPhone ensemble</h2>
<p>Les groupes sont synchronisés sur le serveur : un groupe créé sur Android peut être rejoint depuis un iPhone, et inversement. Sur iPhone, ouvrez QuandOnPart dans Safari puis ajoutez-le à l’écran d’accueil pour l’utiliser comme une application.</p>
<h2>Un service gratuit</h2>
<p>QuandOnPart est gratuit. Le service est financé par une publicité limitée : une publicité volontaire peut débloquer une analyse détaillée et une publicité plein écran rare peut apparaître, au maximum une fois par jour, après la consultation des résultats. Il n’y a pas de bannière permanente.</p>
<h2>Exemple déroulé</h2>
<p>Six amis veulent partir entre le 20 juillet et le 31 août, pour 4 à 7 jours. L’organisatrice crée le groupe « Vacances été » avec cette fenêtre et cette fourchette, puis envoie le lien d’invitation dans leur conversation. Chacun rejoint le groupe avec son prénom et colorie ses disponibilités : l’une est sûre tout août, un autre attend la validation de ses congés et répond Probable, une troisième n’est libre que la seconde quinzaine d’août. Deux jours plus tard, tout le monde a répondu : pour 6 jours, la meilleure période est du 16 au 21 août, sans aucun Impossible. Le groupe réserve dans la foulée. Le détail complet de cette méthode est dans notre guide <a href="/guides/organiser-vacances-entre-amis">Organiser des vacances entre amis</a>.</p>
<h2>Erreurs fréquentes</h2>
<p><strong>Fenêtre trop étroite.</strong> Si vous ne proposez que deux semaines, vous risquez de conclure qu’aucune date ne convient alors qu’un créneau existe juste après. Élargissez la fenêtre, quitte à la resserrer ensuite.</p>
<p><strong>Durée unique au lieu d’une fourchette.</strong> Exiger exactement 7 jours bloque souvent le groupe ; 4 à 7 jours laisse l’application montrer les compromis entre durée et présence.</p>
<p><strong>Oublis de réponse.</strong> Un jour non rempli compte comme indisponible dans le score. Avant de trancher, vérifiez dans le détail par personne que tout le monde a répondu, et relancez les retardataires avec le lien du groupe.</p>
<p><strong>Tout répondre en Peut-être.</strong> Par prudence, certains ne se prononcent jamais : leurs réponses ne départagent alors rien. Notre guide sur les <a href="/guides/niveaux-de-certitude">niveaux de certitude</a> explique quand utiliser chaque niveau.</p>
<p>Une question ou un problème ? Écrivez à <a href="mailto:quandonpart.support@gmail.com">quandonpart.support@gmail.com</a>.</p>`,
});

const FAQ_ITEMS = [
  ['Faut-il créer un compte ?', 'Non. Vous entrez seulement votre prénom dans le groupe. Votre appareil est reconnu par un identifiant anonyme pour retrouver vos groupes et éviter les doublons.'],
  ['Comment inviter les autres participants ?', 'Partagez le code du groupe ou le lien d’invitation. Le lien ouvre la version web avec le code déjà rempli ; le code peut aussi être saisi dans l’application Android.'],
  ['Les utilisateurs iPhone et Android peuvent-ils être dans le même groupe ?', 'Oui. La version web pour iPhone et l’application Android utilisent le même serveur et la même base de groupes. Un même code fonctionne sur les deux.'],
  ['Que signifient Sûr, Probable, Peut-être, Peu probable et Impossible ?', 'Ce sont cinq niveaux de certitude pour chaque journée. Ils permettent de calculer un score plus juste qu’un simple oui ou non, surtout lorsque certaines dates dépendent encore du travail, des transports ou d’une réservation.'],
  ['Comment les meilleures dates sont-elles choisies ?', 'QuandOnPart évalue chaque période possible pour chaque durée demandée, puis affiche le top 3 avec le détail des réponses. Aucune date n’est bloquée automatiquement : le groupe garde la décision finale.'],
  ['Qui peut modifier ou supprimer un groupe ?', 'Le créateur du groupe peut modifier son titre, ses dates et sa durée, retirer un participant ou supprimer le groupe. Chaque membre peut quitter le groupe ; si le créateur part, le rôle passe au participant restant le plus ancien.'],
  ['Mes données sont-elles publiques ?', 'Non. Les disponibilités sont visibles par les membres qui possèdent le code du groupe. Ne partagez ce code qu’avec les personnes concernées.'],
  ['Pourquoi y a-t-il de la publicité ?', 'QuandOnPart est gratuit et la publicité finance l’hébergement et le développement. Elle reste limitée : pas de bannière permanente, une publicité volontaire pour l’analyse détaillée et, au maximum une fois par jour, une publicité plein écran après les résultats.'],
  ['Comment contacter QuandOnPart ?', 'Écrivez à quandonpart.support@gmail.com pour une question, un bug ou une demande concernant vos données.'],
  ['Puis-je modifier mes disponibilités après les avoir remplies ?', 'Oui, à tout moment : rouvrez le groupe et changez les jours concernés, par exemple quand vos congés sont validés. Les résultats et le classement des périodes se recalculent aussitôt pour tout le groupe.'],
  ['Puis-je participer à plusieurs groupes ?', 'Oui. Vous pouvez créer et rejoindre autant de groupes que nécessaire — vacances, week-end, anniversaire — et les retrouver dans « Mes groupes » sur votre appareil, chacun avec ses propres disponibilités.'],
  ['Comment quitter un groupe ?', 'Depuis l’écran du groupe, choisissez de le quitter : vos disponibilités sont retirées et le groupe disparaît de votre liste. Si vous étiez le créateur et qu’il reste des participants, le rôle passe au participant le plus ancien ; si vous étiez seul, le groupe est supprimé.'],
  ['Quelle fenêtre de dates et quelle durée puis-je choisir ?', 'La fenêtre peut couvrir plusieurs mois, par exemple tout un été, et la durée se donne en fourchette, par exemple de 4 à 7 jours ou de 1 à 2 jours pour un anniversaire. Plus la fenêtre est large et la fourchette souple, plus le groupe a de chances de trouver un créneau commun.'],
  ['Que se passe-t-il si un participant ne répond pas ?', 'Ses jours non remplis comptent comme indisponibles dans le score, sans bloquer les autres. Le détail par personne montre qui n’a pas encore répondu : relancez-le avec le lien du groupe, ou le créateur peut le retirer s’il ne participera finalement pas.'],
  ['Comment faire supprimer mes données ?', 'Quittez le groupe pour retirer vos disponibilités, ou demandez la suppression du groupe à son créateur. Vous pouvez aussi écrire à quandonpart.support@gmail.com : la demande est traitée sous 30 jours, comme indiqué dans la politique de confidentialité.'],
];

const FAQ_HTML = publicPageHtml({
  title: 'Questions fréquentes',
  structuredData: {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map(([question, answer]) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  },
  description: 'Réponses aux questions fréquentes sur QuandOnPart : groupes, codes d’invitation, disponibilités, iPhone, Android, confidentialité et publicité.',
  path: '/faq',
  body: `
<h1>Questions fréquentes</h1>
<p class="lead">Tout ce qu’il faut savoir pour organiser des vacances ou une sortie avec QuandOnPart.</p>
<h2>Faut-il créer un compte ?</h2><p>Non. Vous entrez seulement votre prénom dans le groupe. Votre appareil est reconnu par un identifiant anonyme pour retrouver vos groupes et éviter les doublons.</p>
<h2>Comment inviter les autres participants ?</h2><p>Partagez le code du groupe ou le lien d’invitation. Le lien ouvre la version web avec le code déjà rempli ; le code peut aussi être saisi dans l’application Android.</p>
<h2>Les utilisateurs iPhone et Android peuvent-ils être dans le même groupe ?</h2><p>Oui. La version web pour iPhone et l’application Android utilisent le même serveur et la même base de groupes. Un même code fonctionne sur les deux.</p>
<h2>Que signifient Sûr, Probable, Peut-être, Peu probable et Impossible ?</h2><p>Ce sont cinq niveaux de certitude pour chaque journée. Ils permettent de calculer un score plus juste qu’un simple oui ou non, surtout lorsque certaines dates dépendent encore du travail, des transports ou d’une réservation.</p>
<h2>Comment les meilleures dates sont-elles choisies ?</h2><p>QuandOnPart évalue chaque période possible pour chaque durée demandée, puis affiche le top 3 avec le détail des réponses. Aucune date n’est bloquée automatiquement : le groupe garde la décision finale.</p>
<h2>Qui peut modifier ou supprimer un groupe ?</h2><p>Le créateur du groupe peut modifier son titre, ses dates et sa durée, retirer un participant ou supprimer le groupe. Chaque membre peut quitter le groupe ; si le créateur part, le rôle passe au participant restant le plus ancien.</p>
<h2>Mes données sont-elles publiques ?</h2><p>Non. Les disponibilités sont visibles par les membres qui possèdent le code du groupe. Ne partagez ce code qu’avec les personnes concernées. Le détail des données traitées figure dans notre <a href="/privacy">politique de confidentialité</a>.</p>
<h2>Pourquoi y a-t-il de la publicité ?</h2><p>QuandOnPart est gratuit et la publicité finance l’hébergement et le développement. Elle reste limitée : pas de bannière permanente, une publicité volontaire pour l’analyse détaillée et, au maximum une fois par jour, une publicité plein écran après les résultats.</p>
<h2>Comment contacter QuandOnPart ?</h2><p>Écrivez à <a href="mailto:quandonpart.support@gmail.com">quandonpart.support@gmail.com</a> pour une question, un bug ou une demande concernant vos données.</p>
<h2>Puis-je modifier mes disponibilités après les avoir remplies ?</h2><p>Oui, à tout moment : rouvrez le groupe et changez les jours concernés, par exemple quand vos congés sont validés. Les résultats et le classement des périodes se recalculent aussitôt pour tout le groupe.</p>
<h2>Puis-je participer à plusieurs groupes ?</h2><p>Oui. Vous pouvez créer et rejoindre autant de groupes que nécessaire — vacances, week-end, anniversaire — et les retrouver dans « Mes groupes » sur votre appareil, chacun avec ses propres disponibilités.</p>
<h2>Comment quitter un groupe ?</h2><p>Depuis l’écran du groupe, choisissez de le quitter : vos disponibilités sont retirées et le groupe disparaît de votre liste. Si vous étiez le créateur et qu’il reste des participants, le rôle passe au participant le plus ancien ; si vous étiez seul, le groupe est supprimé.</p>
<h2>Quelle fenêtre de dates et quelle durée puis-je choisir ?</h2><p>La fenêtre peut couvrir plusieurs mois, par exemple tout un été, et la durée se donne en fourchette, par exemple de 4 à 7 jours ou de 1 à 2 jours pour un anniversaire. Plus la fenêtre est large et la fourchette souple, plus le groupe a de chances de trouver un créneau commun. Nos <a href="/guides">guides</a> donnent des exemples par type d’événement.</p>
<h2>Que se passe-t-il si un participant ne répond pas ?</h2><p>Ses jours non remplis comptent comme indisponibles dans le score, sans bloquer les autres. Le détail par personne montre qui n’a pas encore répondu : relancez-le avec le lien du groupe, ou le créateur peut le retirer s’il ne participera finalement pas.</p>
<h2>Comment faire supprimer mes données ?</h2><p>Quittez le groupe pour retirer vos disponibilités, ou demandez la suppression du groupe à son créateur. Vous pouvez aussi écrire à <a href="mailto:quandonpart.support@gmail.com">quandonpart.support@gmail.com</a> : la demande est traitée sous 30 jours, comme indiqué dans la <a href="/privacy">politique de confidentialité</a>.</p>
<a class="cta" href="/">Ouvrir QuandOnPart</a>`,
});

const ROBOTS_TXT = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: ${PUBLIC_ORIGIN}/sitemap.xml
`;

// Validation de propriété Google Search Console : ce fichier doit rester
// servi à la racine pour conserver le statut de propriétaire confirmé.
const GOOGLE_SITE_VERIFICATION =
  'google-site-verification: googlea75723d6a07f7cce.html';

const CONTENT_PAGES = new Map(
  [GUIDES_HUB, ...GUIDE_PAGES, ABOUT_PAGE].map((page) => [page.path, publicPageHtml(page)]),
);

const SITEMAP_PATHS = [
  '/',
  '/comment-ca-marche',
  '/guides',
  ...GUIDE_PAGES.map((page) => page.path),
  '/faq',
  '/a-propos',
  '/privacy',
];

const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITEMAP_PATHS.map((path) => `  <url><loc>${PUBLIC_ORIGIN}${path}</loc></url>`).join('\n')}
</urlset>
`;

export function createQuandOnPartServer(options = {}) {
  const limits = { ...DEFAULT_LIMITS, ...(options.limits ?? {}) };
  const dbPath = options.dbPath ?? process.env.DATABASE_PATH ?? join(__dirname, 'quandonpart.sqlite');
  const trustProxyMode = normalizeTrustProxyMode(options.trustProxy ?? process.env.TRUST_PROXY);
  const corsOrigins = parseCorsOrigins(
    options.corsOrigins ?? process.env.CORS_ORIGINS ?? process.env.CORS_ORIGIN,
  );
  const webRoot = resolve(
    options.webRoot ?? process.env.WEB_ROOT ?? join(__dirname, '..', 'dist'),
  );
  const maintenanceMode =
    options.maintenanceMode ??
    ['1', 'true'].includes(String(process.env.MAINTENANCE_MODE ?? '').trim().toLowerCase());
  const transitionTargetOrigin = (() => {
    const raw = options.transitionTargetOrigin ?? process.env.TRANSITION_TARGET_ORIGIN;
    if (!raw) return null;
    const target = new URL(String(raw));
    if (!['http:', 'https:'].includes(target.protocol)) {
      throw new Error('TRANSITION_TARGET_ORIGIN doit être une origine HTTP ou HTTPS.');
    }
    return target.origin;
  })();
  // En maintenance ou en transition, cette instance ne doit ni lire ni
  // écrire SQLite : la base de la nouvelle adresse reste la seule source de
  // vérité et l’ancienne base ne peut pas diverger.
  const databaseDisabled = maintenanceMode || Boolean(transitionTargetOrigin);
  // Hash scrypt du code d'installation admin temporaire. Le code en clair
  // n'est jamais dans le code source ni dans les logs : en production il est
  // fourni uniquement comme secret Fly.io ADMIN_SETUP_CODE_HASH.
  const adminSetupCodeHash =
    options.adminSetupCodeHash ?? process.env.ADMIN_SETUP_CODE_HASH ?? null;
  const adminSessionTtlMs = options.adminSessionTtlMs ?? 8 * 60 * 60 * 1000;

  if (!databaseDisabled && dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const db = databaseDisabled ? null : new DatabaseSync(dbPath);
  if (db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA wal_autocheckpoint = 1000;
  `);
  db.exec(readFileSync(join(__dirname, 'schema.sql'), 'utf8'));

  // Migration rétrocompatible : les bases créées avant le rôle créateur n'ont
  // pas la colonne creator_participant_id. On l'ajoute sans toucher aux
  // données, puis on désigne le participant le plus ancien de chaque groupe
  // sans créateur enregistré (ou dont le créateur n'existe plus).
  const groupColumns = db.prepare('PRAGMA table_info(groups)').all().map((row) => row.name);
  if (!groupColumns.includes('creator_participant_id')) {
    db.exec('ALTER TABLE groups ADD COLUMN creator_participant_id TEXT');
  }
  // Migration rétrocompatible : les bases créées avant le niveau
  // « Peu probable » ont un CHECK qui refuse 'unlikely'. SQLite ne sait pas
  // modifier un CHECK en place ; on reconstruit donc uniquement la table
  // availability, en conservant toutes les lignes existantes. Les anciens
  // 'maybe' restent tels quels et comptent désormais 50 dans le calcul.
  const availabilitySchema = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'availability'")
    .get();
  if (availabilitySchema?.sql && !availabilitySchema.sql.includes("'unlikely'")) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN;
      CREATE TABLE availability_new (
        participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        level TEXT NOT NULL CHECK (level IN ('sure', 'probable', 'maybe', 'unlikely', 'impossible')),
        updated_at TEXT NOT NULL,
        PRIMARY KEY (participant_id, date)
      );
      INSERT INTO availability_new (participant_id, date, level, updated_at)
        SELECT participant_id, date, level, updated_at FROM availability;
      DROP TABLE availability;
      ALTER TABLE availability_new RENAME TO availability;
      CREATE INDEX IF NOT EXISTS idx_availability_date
        ON availability(date);
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }
  db.exec(`
    UPDATE groups
    SET creator_participant_id = (
      SELECT participants.id FROM participants
      WHERE participants.group_id = groups.id
      ORDER BY participants.created_at, participants.rowid
      LIMIT 1
    )
    WHERE creator_participant_id IS NULL
       OR creator_participant_id NOT IN (
         SELECT participants.id FROM participants WHERE participants.group_id = groups.id
       )
  `);
  }

  let databaseClosed = false;
  function checkpointDatabase() {
    if (!db || databaseClosed || dbPath === ':memory:') return;
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch (error) {
      console.error('Échec du checkpoint SQLite avant fermeture :', error);
    }
  }
  function closeDatabase() {
    if (databaseClosed) return;
    checkpointDatabase();
    db?.close();
    databaseClosed = true;
  }

  const rateBuckets = new Map();
  let lastRateBucketCleanup = 0;

  function cleanupRateBuckets(currentTime = Date.now()) {
    const windowStart = currentTime - 60000;
    for (const [key, hits] of rateBuckets) {
      const fresh = hits.filter((time) => time > windowStart);
      if (fresh.length) rateBuckets.set(key, fresh);
      else rateBuckets.delete(key);
    }
    lastRateBucketCleanup = currentTime;
  }

  function checkRateLimit(req, bucket, limit = 120, scope = 'ip') {
    const ip = getClientIp(req, trustProxyMode) ?? 'unknown';
    const key = scope === 'global' ? `${bucket}:global` : `${bucket}:${ip}`;
    const currentTime = Date.now();
    if (currentTime - lastRateBucketCleanup >= 60000) cleanupRateBuckets(currentTime);
    const windowStart = currentTime - 60000;
    const hits = (rateBuckets.get(key) ?? []).filter((time) => time > windowStart);
    if (hits.length >= limit) {
      rateBuckets.set(key, hits);
      throw new HttpError(429, 'Trop de demandes. Réessaie dans une minute.');
    }
    hits.push(currentTime);
    rateBuckets.set(key, hits);
  }

  // --- Dashboard privé d'administration -----------------------------------
  // Aucune donnée admin sans session authentifiée. Le mot de passe admin et
  // le code d'installation temporaire ne sont jamais stockés ni journalisés
  // en clair : seuls des hash scrypt salés sont conservés/vérifiés.
  const ADMIN_COOKIE_NAME = 'quandonpart_admin_session';

  function parseScryptHash(encoded) {
    if (typeof encoded !== 'string') return null;
    const parts = encoded.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (
      !Number.isInteger(N) || N < 1024 || N > 65536 || (N & (N - 1)) !== 0 ||
      !Number.isInteger(r) || r < 1 || r > 16 ||
      !Number.isInteger(p) || p < 1 || p > 8
    ) {
      return null;
    }
    let salt;
    let hash;
    try {
      salt = Buffer.from(parts[4], 'base64');
      hash = Buffer.from(parts[5], 'base64');
    } catch {
      return null;
    }
    if (salt.length < 8 || salt.length > 64 || hash.length < 16 || hash.length > 64) {
      return null;
    }
    return { N, r, p, salt, hash };
  }

  async function verifyScrypt(value, encoded) {
    const parsed = parseScryptHash(encoded);
    if (!parsed || typeof value !== 'string') return false;
    const derived = await scrypt(value, parsed.salt, parsed.hash.length, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      maxmem: 128 * parsed.N * parsed.r * parsed.p + 1024 * 1024,
    });
    return derived.length === parsed.hash.length && timingSafeEqual(derived, parsed.hash);
  }

  async function hashAdminPassword(password) {
    const salt = randomBytes(16);
    const derived = await scrypt(password, salt, 32, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    });
    return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
  }

  function hashAdminToken(token) {
    return createHash('sha256').update(token).digest('hex');
  }

  function adminAuthRow() {
    return db.prepare('SELECT * FROM admin_auth WHERE id = 1').get() ?? null;
  }

  function adminAudit(action) {
    try {
      db.prepare('INSERT INTO admin_audit (action, created_at) VALUES (?, ?)').run(action, now());
    } catch {
      // Le journal ne doit jamais bloquer une action admin légitime.
    }
  }

  function parseCookies(req) {
    const header = req.headers.cookie;
    const cookies = {};
    if (typeof header !== 'string') return cookies;
    for (const part of header.split(';')) {
      const index = part.indexOf('=');
      if (index <= 0) continue;
      const name = part.slice(0, index).trim();
      const value = part.slice(index + 1).trim();
      try {
        cookies[name] = decodeURIComponent(value);
      } catch {
        cookies[name] = value;
      }
    }
    return cookies;
  }

  function adminCsrfToken(auth, sessionToken) {
    return createHmac('sha256', auth.session_secret).update(sessionToken).digest('base64url');
  }

  function setAdminCookie(res, sessionToken) {
    const maxAge = Math.max(60, Math.floor(adminSessionTtlMs / 1000));
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=${encodeURIComponent(sessionToken)}; Path=/admin; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`,
    );
  }

  function clearAdminCookie(res) {
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
    );
  }

  function createAdminSession(res, auth) {
    const sessionToken = randomBytes(32).toString('base64url');
    const csrfToken = adminCsrfToken(auth, sessionToken);
    const timestamp = now();
    const expiresAt = new Date(Date.now() + adminSessionTtlMs).toISOString();
    db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(timestamp);
    db.prepare(
      `INSERT INTO admin_sessions
       (token_hash, csrf_token_hash, created_at, expires_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(hashAdminToken(sessionToken), hashAdminToken(csrfToken), timestamp, expiresAt, timestamp);
    setAdminCookie(res, sessionToken);
    return csrfToken;
  }

  function currentAdminSession(req) {
    const auth = adminAuthRow();
    if (!auth) return null;
    const sessionToken = parseCookies(req)[ADMIN_COOKIE_NAME];
    if (!sessionToken || sessionToken.length < 32) return null;
    const tokenHash = hashAdminToken(sessionToken);
    const session = db
      .prepare('SELECT * FROM admin_sessions WHERE token_hash = ?')
      .get(tokenHash);
    if (!session) return null;
    if (session.expires_at <= now()) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    db.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE token_hash = ?').run(
      now(),
      tokenHash,
    );
    return {
      auth,
      session,
      sessionToken,
      tokenHash,
      csrfToken: adminCsrfToken(auth, sessionToken),
    };
  }

  function requireAdmin(req, { csrf = false } = {}) {
    const current = currentAdminSession(req);
    if (!current) throw new HttpError(401, 'Connexion admin requise.');
    if (csrf) {
      const submitted = req.headers['x-csrf-token'];
      const expectedHash = Buffer.from(hashAdminToken(current.csrfToken), 'hex');
      const submittedHash =
        typeof submitted === 'string' && submitted
          ? Buffer.from(hashAdminToken(submitted), 'hex')
          : Buffer.alloc(expectedHash.length);
      if (!timingSafeEqual(expectedHash, submittedHash)) {
        throw new HttpError(403, 'Jeton de sécurité invalide. Recharge le dashboard.');
      }
    }
    return current;
  }

  function setAdminHeaders(res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
  }

  function adminOverviewAndGroups() {
    const overviewRow = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM groups) AS group_count,
           (SELECT COUNT(*) FROM participants) AS participant_count,
           (SELECT COUNT(*) FROM availability) AS availability_count,
           (SELECT COUNT(*) FROM groups WHERE created_at >= datetime('now', '-30 days')) AS groups_created_30d,
           (SELECT COUNT(*) FROM groups WHERE updated_at >= datetime('now', '-7 days')) AS groups_active_7d`,
      )
      .get();
    const groupRows = db
      .prepare(
        `SELECT groups.*,
           (SELECT COUNT(*) FROM participants WHERE participants.group_id = groups.id) AS participant_count,
           (SELECT COUNT(*) FROM availability
              JOIN participants ON participants.id = availability.participant_id
              WHERE participants.group_id = groups.id) AS availability_count,
           (SELECT MAX(last_seen_at) FROM memberships WHERE memberships.group_id = groups.id) AS membership_last_seen_at,
           (SELECT MAX(participants.updated_at) FROM participants WHERE participants.group_id = groups.id) AS participant_updated_at,
           (SELECT MAX(availability.updated_at) FROM availability
              JOIN participants ON participants.id = availability.participant_id
              WHERE participants.group_id = groups.id) AS availability_updated_at
         FROM groups
         ORDER BY groups.updated_at DESC, groups.created_at DESC`,
      )
      .all();

    const groups = groupRows.map((group) => {
      const creatorId = ensureCreator(group);
      const participants = db
        .prepare(
          `SELECT participants.*,
             (SELECT COUNT(*) FROM availability WHERE availability.participant_id = participants.id) AS availability_count
           FROM participants
           WHERE participants.group_id = ?
           ORDER BY participants.created_at, participants.rowid`,
        )
        .all(group.id)
        .map((participant) => ({
          id: participant.id,
          firstName: participant.first_name,
          isCreator: participant.id === creatorId,
          availabilityCount: participant.availability_count,
          createdAt: participant.created_at,
          updatedAt: participant.updated_at,
        }));
      const lastActivityAt = [
        group.updated_at,
        group.membership_last_seen_at,
        group.participant_updated_at,
        group.availability_updated_at,
      ]
        .filter(Boolean)
        .sort()
        .at(-1);
      return {
        id: group.id,
        code: group.code,
        title: group.title,
        startDate: group.start_date,
        endDate: group.end_date,
        minDays: group.min_days,
        maxDays: group.max_days,
        participantCount: group.participant_count,
        participants,
        creatorFirstName:
          participants.find((participant) => participant.id === creatorId)?.firstName ?? null,
        availabilityCount: group.availability_count,
        createdAt: group.created_at,
        updatedAt: group.updated_at,
        lastActivityAt,
      };
    });

    return {
      overview: {
        groupCount: overviewRow.group_count,
        participantCount: overviewRow.participant_count,
        availabilityCount: overviewRow.availability_count,
        groupsCreatedLast30Days: overviewRow.groups_created_30d,
        groupsActiveLast7Days: overviewRow.groups_active_7d,
      },
      groups,
    };
  }

  async function handleAdmin(req, res, url) {
    const path = url.pathname;
    if (path !== '/admin' && !path.startsWith('/admin/')) return false;
    setAdminHeaders(res);

    // Le dashboard est strictement même origine : aucun site tiers, aucune
    // origine Capacitor, même avec un cookie, ne peut appeler ces routes.
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : null;
    if (origin && !isSameHostOrigin(req, origin)) {
      sendJson(res, 403, { error: 'Origine non autorisée.' });
      return true;
    }

    if ((path === '/admin' || path === '/admin/') && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(ADMIN_HTML),
      });
      res.end(req.method === 'HEAD' ? undefined : ADMIN_HTML);
      return true;
    }

    if (path === '/admin/api/state' && req.method === 'GET') {
      const auth = adminAuthRow();
      const current = currentAdminSession(req);
      sendJson(res, 200, {
        setupRequired: !auth,
        authenticated: Boolean(current),
        csrfToken: current?.csrfToken,
      });
      return true;
    }

    if (path === '/admin/api/setup' && req.method === 'POST') {
      checkRateLimit(req, 'admin-setup', 5);
      checkRateLimit(req, 'admin-setup', 20, 'global');
      const input = await readJson(req);
      if (adminAuthRow()) {
        throw new HttpError(403, 'Installation ou connexion refusée.');
      }
      const password = String(input.password ?? '');
      const passwordConfirm = String(input.passwordConfirm ?? '');
      if (password.length < 12 || password.length > 128) {
        throw new HttpError(400, 'Choisis un mot de passe admin de 12 à 128 caractères.');
      }
      if (password !== passwordConfirm) {
        throw new HttpError(400, 'La confirmation du mot de passe ne correspond pas.');
      }
      if (!adminSetupCodeHash) {
        throw new HttpError(503, 'Installation admin non configurée.');
      }
      const setupCode = String(input.setupCode ?? '').trim();
      if (!(await verifyScrypt(setupCode, adminSetupCodeHash))) {
        throw new HttpError(403, 'Installation ou connexion refusée.');
      }
      const timestamp = now();
      const auth = {
        id: 1,
        password_hash: await hashAdminPassword(password),
        session_secret: randomBytes(32).toString('base64url'),
        setup_completed_at: timestamp,
        updated_at: timestamp,
      };
      try {
        db.prepare(
          `INSERT INTO admin_auth
           (id, password_hash, session_secret, setup_completed_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(auth.id, auth.password_hash, auth.session_secret, auth.setup_completed_at, auth.updated_at);
      } catch {
        // Installation déjà faite entre-temps : réponse générique, le code
        // temporaire ne peut plus servir une seconde fois.
        throw new HttpError(403, 'Installation ou connexion refusée.');
      }
      adminAudit('admin_setup');
      const csrfToken = createAdminSession(res, auth);
      sendJson(res, 201, { authenticated: true, csrfToken });
      return true;
    }

    if (path === '/admin/api/login' && req.method === 'POST') {
      checkRateLimit(req, 'admin-login', 10);
      checkRateLimit(req, 'admin-login', 30, 'global');
      const input = await readJson(req);
      const auth = adminAuthRow();
      const password = String(input.password ?? '');
      if (!auth || !(await verifyScrypt(password, auth.password_hash))) {
        throw new HttpError(403, 'Installation ou connexion refusée.');
      }
      adminAudit('admin_login');
      const csrfToken = createAdminSession(res, auth);
      sendJson(res, 200, { authenticated: true, csrfToken });
      return true;
    }

    if (path === '/admin/api/logout' && req.method === 'POST') {
      const current = requireAdmin(req, { csrf: true });
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(current.tokenHash);
      adminAudit('admin_logout');
      clearAdminCookie(res);
      sendJson(res, 200, { authenticated: false });
      return true;
    }

    if (path === '/admin/api/groups' && req.method === 'GET') {
      const current = requireAdmin(req);
      sendJson(res, 200, { csrfToken: current.csrfToken, ...adminOverviewAndGroups() });
      return true;
    }

    const adminGroupMatch = path.match(/^\/admin\/api\/groups\/([^/]+)$/);
    if (adminGroupMatch && req.method === 'PATCH') {
      requireAdmin(req, { csrf: true });
      const group = requireGroup(decodeURIComponent(adminGroupMatch[1]));
      const input = await readJson(req);
      const errors = validateGroupInput(input);
      if (errors.length) throw new HttpError(400, errors.join(' '));
      db.exec('BEGIN');
      try {
        db.prepare(
          `UPDATE groups
           SET title = ?, start_date = ?, end_date = ?, min_days = ?, max_days = ?, updated_at = ?
           WHERE id = ?`,
        ).run(
          String(input.title).trim(),
          input.startDate,
          input.endDate,
          input.minDays,
          input.maxDays,
          now(),
          group.id,
        );
        db.prepare(
          `DELETE FROM availability
           WHERE participant_id IN (SELECT id FROM participants WHERE group_id = ?)
             AND (date < ? OR date > ?)`,
        ).run(group.id, input.startDate, input.endDate);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      adminAudit('admin_update_group');
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (adminGroupMatch && req.method === 'DELETE') {
      requireAdmin(req, { csrf: true });
      const group = requireGroup(decodeURIComponent(adminGroupMatch[1]));
      const input = await readJson(req);
      if (normalizeCode(input.confirmation) !== group.code) {
        throw new HttpError(400, 'Confirmation du code du groupe requise.');
      }
      db.prepare('DELETE FROM groups WHERE id = ?').run(group.id);
      adminAudit('admin_delete_group');
      sendJson(res, 200, { ok: true, groupDeleted: true });
      return true;
    }

    const adminParticipantMatch = path.match(
      /^\/admin\/api\/groups\/([^/]+)\/participants\/([^/]+)$/,
    );
    if (adminParticipantMatch && req.method === 'DELETE') {
      requireAdmin(req, { csrf: true });
      const group = requireGroup(decodeURIComponent(adminParticipantMatch[1]));
      const participantId = decodeURIComponent(adminParticipantMatch[2]);
      const participant = db
        .prepare('SELECT * FROM participants WHERE id = ? AND group_id = ?')
        .get(participantId, group.id);
      if (!participant) throw new HttpError(404, 'Participant introuvable.');
      const creatorId = ensureCreator(group);
      const remaining = participantsOldestFirst(group.id).filter(
        (candidate) => candidate.id !== participantId,
      );
      let result;
      db.exec('BEGIN');
      try {
        if (!remaining.length) {
          db.prepare('DELETE FROM groups WHERE id = ?').run(group.id);
          result = { ok: true, groupDeleted: true, creatorTransferred: false };
        } else {
          let creatorTransferred = false;
          if (creatorId === participantId) {
            db.prepare('UPDATE groups SET creator_participant_id = ? WHERE id = ?').run(
              remaining[0].id,
              group.id,
            );
            creatorTransferred = true;
          }
          db.prepare('DELETE FROM participants WHERE id = ?').run(participantId);
          db.prepare('UPDATE groups SET updated_at = ? WHERE id = ?').run(now(), group.id);
          result = { ok: true, groupDeleted: false, creatorTransferred };
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      adminAudit('admin_remove_participant');
      sendJson(res, 200, result);
      return true;
    }

    throw new HttpError(404, 'Route admin introuvable.');
  }

  function groupRowByCode(code) {
    return db.prepare('SELECT * FROM groups WHERE code = ?').get(normalizeCode(code));
  }

  function requireGroup(code) {
    const group = groupRowByCode(code);
    if (!group) throw new HttpError(404, 'Aucun groupe ne correspond à ce code.');
    return group;
  }

  // Les anciens codes de 6 caractères restent acceptés : seule la génération
  // passe à 8 caractères. Les échecs sont comptés à part pour ralentir
  // l'énumération de codes sans gêner les ouvertures légitimes.
  function requireGroupForRequest(req, code) {
    const group = groupRowByCode(code);
    if (!group) {
      checkRateLimit(req, 'invalid-group-code', limits.invalidGroupCodePerMinute);
      throw new HttpError(404, 'Aucun groupe ne correspond à ce code.');
    }
    return group;
  }

  function validateFirstName(value) {
    const firstName = String(value ?? '').trim();
    if (!firstName) throw new HttpError(400, 'Le prénom est obligatoire.');
    if (firstName.length > FIRST_NAME_MAX_LENGTH) {
      throw new HttpError(
        400,
        `Le prénom ne peut pas dépasser ${FIRST_NAME_MAX_LENGTH} caractères.`,
      );
    }
    return firstName;
  }

  function ensureCreator(group) {
    const current = group.creator_participant_id
      ? db
          .prepare('SELECT id FROM participants WHERE id = ? AND group_id = ?')
          .get(group.creator_participant_id, group.id)
      : undefined;
    if (current) return group.creator_participant_id;
    const oldest = db
      .prepare(
        'SELECT id FROM participants WHERE group_id = ? ORDER BY created_at, rowid LIMIT 1',
      )
      .get(group.id);
    const creatorId = oldest?.id ?? null;
    if (creatorId !== (group.creator_participant_id ?? null)) {
      db.prepare('UPDATE groups SET creator_participant_id = ? WHERE id = ?').run(
        creatorId,
        group.id,
      );
      group.creator_participant_id = creatorId;
    }
    return creatorId;
  }

  function serializeGroup(group, { includeAvailability = true } = {}) {
    const creatorParticipantId = ensureCreator(group);
    const participants = db
      .prepare('SELECT * FROM participants WHERE group_id = ? ORDER BY created_at, rowid')
      .all(group.id)
      .map((participant) => {
        // Non-membre : même forme JSON (compatibilité anciennes versions),
        // mais aucune disponibilité détaillée avant d'avoir rejoint.
        const availabilityRows = includeAvailability
          ? db
              .prepare('SELECT date, level FROM availability WHERE participant_id = ? ORDER BY date')
              .all(participant.id)
          : [];
        return {
          id: participant.id,
          firstName: participant.first_name,
          availability: Object.fromEntries(availabilityRows.map((row) => [row.date, row.level])),
          isCreator: participant.id === creatorParticipantId,
          createdAt: participant.created_at,
          updatedAt: participant.updated_at,
        };
      });

    return {
      id: group.id,
      code: group.code,
      title: group.title,
      startDate: group.start_date,
      endDate: group.end_date,
      minDays: group.min_days,
      maxDays: group.max_days,
      participants,
      creatorParticipantId: creatorParticipantId ?? undefined,
      createdAt: group.created_at,
      updatedAt: group.updated_at,
    };
  }

  function membershipFor(groupId, deviceTokenHash) {
    return db
      .prepare('SELECT * FROM memberships WHERE group_id = ? AND device_token_hash = ?')
      .get(groupId, deviceTokenHash);
  }

  function serializeMembership(membership) {
    const group = db
      .prepare('SELECT code, creator_participant_id FROM groups WHERE id = ?')
      .get(membership.group_id);
    return {
      groupId: membership.group_id,
      groupCode: group?.code ?? '',
      participantId: membership.participant_id,
      isCreator: Boolean(group) && group.creator_participant_id === membership.participant_id,
      firstSeenAt: membership.first_seen_at,
      lastSeenAt: membership.last_seen_at,
      lastAction: membership.last_action,
    };
  }

  function summary(group, membership) {
    const serializedGroup = serializeGroup(group);
    return {
      group: serializedGroup,
      membership: serializeMembership(membership),
      participant: serializedGroup.participants.find(
        (participant) => participant.id === membership.participant_id,
      ),
    };
  }

  function touchMembership(req, group, participantId, deviceTokenHash, action) {
    const timestamp = now();
    const ipAddress = getClientIp(req, trustProxyMode);
    const existing = membershipFor(group.id, deviceTokenHash);

    if (existing) {
      db.prepare(
        `UPDATE memberships
         SET participant_id = ?, ip_address = ?, last_seen_at = ?, last_action = ?
         WHERE id = ?`,
      ).run(participantId, ipAddress, timestamp, action, existing.id);
      return membershipFor(group.id, deviceTokenHash);
    }

    const membership = {
      id: `membership_${randomUUID()}`,
      group_id: group.id,
      participant_id: participantId,
      device_token_hash: deviceTokenHash,
      ip_address: ipAddress,
      first_seen_at: timestamp,
      last_seen_at: timestamp,
      last_action: action,
    };
    db.prepare(
      `INSERT INTO memberships
       (id, group_id, participant_id, device_token_hash, ip_address, first_seen_at, last_seen_at, last_action)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      membership.id,
      membership.group_id,
      membership.participant_id,
      membership.device_token_hash,
      membership.ip_address,
      membership.first_seen_at,
      membership.last_seen_at,
      membership.last_action,
    );
    return membership;
  }

  function generateCode() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const bytes = randomBytes(GROUP_CODE_LENGTH);
      const code = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
      if (!groupRowByCode(code)) return code;
    }
    throw new HttpError(500, 'Impossible de générer un code de groupe unique.');
  }

  function insertParticipant(groupId, firstName) {
    const cleanFirstName = validateFirstName(firstName);
    const count = db
      .prepare('SELECT COUNT(*) AS count FROM participants WHERE group_id = ?')
      .get(groupId).count;
    if (count >= limits.maxParticipantsPerGroup) {
      throw new HttpError(
        409,
        `Ce groupe a atteint le maximum de ${limits.maxParticipantsPerGroup} participants.`,
      );
    }
    const timestamp = now();
    const participant = {
      id: `participant_${randomUUID()}`,
      group_id: groupId,
      first_name: cleanFirstName,
      created_at: timestamp,
      updated_at: timestamp,
    };
    db.prepare(
      'INSERT INTO participants (id, group_id, first_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).run(participant.id, participant.group_id, participant.first_name, participant.created_at, participant.updated_at);
    return participant;
  }

  function requireMembership(group, deviceTokenHash) {
    const membership = membershipFor(group.id, deviceTokenHash);
    if (!membership) {
      throw new HttpError(403, 'Rejoins d’abord ce groupe avec ton prénom pour le modifier.');
    }
    return membership;
  }

  function requireCreator(group, deviceTokenHash, action = 'faire cela') {
    const membership = requireMembership(group, deviceTokenHash);
    if (ensureCreator(group) !== membership.participant_id) {
      throw new HttpError(403, `Seul le créateur du groupe peut ${action}.`);
    }
    return membership;
  }

  function participantsOldestFirst(groupId) {
    return db
      .prepare('SELECT * FROM participants WHERE group_id = ? ORDER BY created_at, rowid')
      .all(groupId);
  }

  function seedExampleIfRequested() {
    if (process.env.SEED_EXAMPLE !== '1' || groupRowByCode('EXEMPLE')) return;
    const timestamp = now();
    const group = {
      id: 'group_exemple',
      code: 'EXEMPLE',
      title: 'Vacances entre amis — exemple',
      start_date: '2026-08-01',
      end_date: '2026-08-14',
      min_days: 4,
      max_days: 7,
      created_at: timestamp,
      updated_at: timestamp,
    };
    db.prepare(
      `INSERT INTO groups
       (id, code, title, start_date, end_date, min_days, max_days, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      group.id,
      group.code,
      group.title,
      group.start_date,
      group.end_date,
      group.min_days,
      group.max_days,
      group.created_at,
      group.updated_at,
    );

    const dates = listDates(group.start_date, group.end_date);
    const patterns = [
      ['Lucas', 3, 9],
      ['Emma', 4, 10],
      ['Noah', 3, 8],
      ['Léa', 5, 11],
      ['Hugo', 2, 7],
      ['Chloé', 4, 9],
    ];
    let firstParticipantId;
    for (const [firstName, sureStart, sureEnd] of patterns) {
      const participant = insertParticipant(group.id, firstName);
      firstParticipantId ??= participant.id;
      const insertAvailability = db.prepare(
        'INSERT INTO availability (participant_id, date, level, updated_at) VALUES (?, ?, ?, ?)',
      );
      dates.forEach((date, index) => {
        const level = index >= sureStart && index <= sureEnd ? 'sure' : index === sureStart - 1 || index === sureEnd + 1 ? 'probable' : 'impossible';
        insertAvailability.run(participant.id, date, level, timestamp);
      });
    }
    if (firstParticipantId) {
      db.prepare('UPDATE groups SET creator_participant_id = ? WHERE id = ?').run(
        firstParticipantId,
        group.id,
      );
    }
  }

  if (db) seedExampleIfRequested();

  async function readJson(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 100000) throw new HttpError(413, 'Demande trop volumineuse.');
      chunks.push(chunk);
    }
    if (!chunks.length) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new HttpError(400, 'JSON invalide.');
    }
  }

  function sendJson(res, status, body) {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      'Cache-Control': 'no-store',
    });
    res.end(payload);
  }


  async function readRequestBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 100000) throw new HttpError(413, 'Demande trop volumineuse.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async function handleMaintenanceOrTransition(req, res, url) {
    if (maintenanceMode) {
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, { ok: true, service: 'quandonpart-api', maintenance: true });
        return true;
      }
      res.setHeader('Retry-After', '120');
      sendJson(res, 503, {
        error: 'QuandOnPart est en cours de migration. Réessaie dans quelques minutes.',
      });
      return true;
    }

    if (!transitionTargetOrigin) return false;

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'quandonpart-transition',
        target: transitionTargetOrigin,
      });
      return true;
    }

    const targetUrl = `${transitionTargetOrigin}${url.pathname}${url.search}`;

    // Ancienne adresse web : redirection permanente en préservant le chemin
    // et le code de groupe éventuel (?code=CODE).
    if (!url.pathname.startsWith('/api/') && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(308, { Location: targetUrl, 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }

    // Ancien APK Android : proxy API fixe vers la nouvelle adresse. Aucune
    // base locale n’est utilisée, donc aucune divergence possible.
    if (url.pathname.startsWith('/api/')) {
      const headers = {};
      for (const [name, value] of Object.entries(req.headers)) {
        if (
          value === undefined ||
          ['host', 'connection', 'content-length', 'transfer-encoding'].includes(name)
        ) {
          continue;
        }
        headers[name] = value;
      }
      const body =
        req.method === 'GET' || req.method === 'HEAD' ? undefined : await readRequestBody(req);
      let upstream;
      try {
        upstream = await fetch(targetUrl, {
          method: req.method,
          headers,
          body,
          redirect: 'manual',
        });
      } catch {
        sendJson(res, 502, { error: 'Nouvelle adresse QuandOnPart temporairement injoignable.' });
        return true;
      }
      const payload = Buffer.from(await upstream.arrayBuffer());
      const responseHeaders = {};
      upstream.headers.forEach((value, name) => {
        if (
          !['connection', 'content-encoding', 'content-length', 'transfer-encoding'].includes(name)
        ) {
          responseHeaders[name] = value;
        }
      });
      responseHeaders['Content-Length'] = payload.length;
      responseHeaders['Cache-Control'] = 'no-store';
      res.writeHead(upstream.status, responseHeaders);
      res.end(req.method === 'HEAD' ? undefined : payload);
      return true;
    }

    sendJson(res, 308, { error: 'Adresse déplacée.', location: targetUrl });
    return true;
  }

  function serveStatic(req, res, pathname) {
    let relativePath;
    try {
      relativePath = decodeURIComponent(pathname);
    } catch {
      return false;
    }
    if (relativePath === '/') relativePath = '/index.html';
    relativePath = posix.normalize(relativePath);
    if (
      relativePath.includes('\0') ||
      relativePath.includes('\\') ||
      !(relativePath === '/index.html' ||
        relativePath === '/manifest.webmanifest' ||
        relativePath === '/theme-boot.js' ||
        relativePath === '/sw.js' ||
        relativePath === '/og-image.png' ||
        relativePath.startsWith('/assets/') ||
        relativePath.startsWith('/icons/'))
    ) {
      return false;
    }

    const candidatePath = resolve(webRoot, `.${relativePath}`);
    if (candidatePath !== webRoot && !candidatePath.startsWith(`${webRoot}${sep}`)) {
      return false;
    }

    let filePath;
    let stats;
    try {
      const realWebRoot = realpathSync(webRoot);
      filePath = realpathSync(candidatePath);
      if (filePath !== realWebRoot && !filePath.startsWith(`${realWebRoot}${sep}`)) {
        return false;
      }
      stats = statSync(filePath);
    } catch {
      return false;
    }
    if (!stats.isFile()) return false;

    const etag = `W/"${stats.size}-${Math.trunc(stats.mtimeMs)}"`;
    const headers = {
      'Content-Type': STATIC_CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': staticCacheControl(relativePath),
      ETag: etag,
      'Last-Modified': stats.mtime.toUTCString(),
      'Content-Length': stats.size,
    };
    if (relativePath === '/index.html') {
      headers['Content-Security-Policy'] =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
      headers['X-Frame-Options'] = 'DENY';
    }
    if (relativePath === '/sw.js') {
      headers['Service-Worker-Allowed'] = '/';
    }

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }

    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    createReadStream(filePath).pipe(res);
    return true;
  }

  const server = createHttpServer(async (req, res) => {
    const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (req.socket.encrypted || forwardedProto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');

    const requestPathname = (() => {
      try {
        return new URL(req.url ?? '/', 'http://localhost').pathname;
      } catch {
        return '/';
      }
    })();
    const isAdminPath = requestPathname === '/admin' || requestPathname.startsWith('/admin/');
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : null;
    if (origin && !isAdminPath && !maintenanceMode && !transitionTargetOrigin) {
      res.setHeader('Vary', 'Origin');
      if (!isCorsOriginAllowed(origin, corsOrigins) && !isSameHostOrigin(req, origin)) {
        sendJson(res, 403, { error: 'Origine non autorisée.' });
        return;
      }
      res.setHeader(
        'Access-Control-Allow-Origin',
        corsOrigins.includes('*') ? '*' : origin,
      );
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Device-Token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }

    if (req.method === 'OPTIONS' && !isAdminPath && !maintenanceMode && !transitionTargetOrigin) {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;

      if (req.method === 'GET' || req.method === 'HEAD') {
        if (path === '/health') {
          checkRateLimit(req, 'health', limits.healthPerMinute);
        } else if (!path.startsWith('/api/') && !isAdminPath) {
          checkRateLimit(req, 'static', limits.staticPerMinute);
        }
      }

      if (await handleMaintenanceOrTransition(req, res, url)) {
        return;
      }

      if (await handleAdmin(req, res, url)) {
        return;
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && serveStatic(req, res, path)) {
        return;
      }

      const sendPublic = (contentType, body, cacheControl = 'public, max-age=3600') => {
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': cacheControl,
          'Content-Length': Buffer.byteLength(body),
        });
        res.end(req.method === 'HEAD' ? undefined : body);
      };

      if (req.method === 'GET' || req.method === 'HEAD') {
        if (path === '/ads.txt' || path === '/app-ads.txt') {
          sendPublic('text/plain; charset=utf-8', ADS_TXT_LINE);
          return;
        }
        if (path === '/robots.txt') {
          sendPublic('text/plain; charset=utf-8', ROBOTS_TXT);
          return;
        }
        if (path === '/sitemap.xml') {
          sendPublic('application/xml; charset=utf-8', SITEMAP_XML);
          return;
        }
        if (path === '/googlea75723d6a07f7cce.html') {
          sendPublic('text/html; charset=utf-8', GOOGLE_SITE_VERIFICATION);
          return;
        }
        if (path === '/comment-ca-marche') {
          sendPublic('text/html; charset=utf-8', HOW_IT_WORKS_HTML);
          return;
        }
        if (path === '/faq') {
          sendPublic('text/html; charset=utf-8', FAQ_HTML);
          return;
        }
        if (CONTENT_PAGES.has(path)) {
          sendPublic('text/html; charset=utf-8', CONTENT_PAGES.get(path));
          return;
        }
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && (path === '/privacy' || path === '/politique-confidentialite')) {
        const contactEmail = process.env.PRIVACY_CONTACT_EMAIL || 'quandonpart.support@gmail.com';
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(`<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="Politique de confidentialité de QuandOnPart : données traitées, publicité, conservation et vos droits."><meta name="theme-color" content="#ffffff"><meta name="color-scheme" content="light dark"><script src="/theme-boot.js"></script>
<link rel="canonical" href="${PUBLIC_ORIGIN}/privacy">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<meta property="og:title" content="Politique de confidentialité — QuandOnPart">
<meta property="og:description" content="Politique de confidentialité de QuandOnPart : données traitées, publicité, conservation et vos droits.">
<meta property="og:type" content="website">
<meta property="og:url" content="${PUBLIC_ORIGIN}/privacy">
<meta property="og:site_name" content="QuandOnPart">
<meta property="og:locale" content="fr_FR">
<meta property="og:image" content="${PUBLIC_ORIGIN}/og-image.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="QuandOnPart — Trouvez une date qui convient au groupe. Vacances, week-ends et sorties, sans compte, juste un prénom.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Politique de confidentialité — QuandOnPart">
<meta name="twitter:description" content="Politique de confidentialité de QuandOnPart : données traitées, publicité, conservation et vos droits.">
<meta name="twitter:image" content="${PUBLIC_ORIGIN}/og-image.png">
<meta name="twitter:image:alt" content="QuandOnPart — Trouvez une date qui convient au groupe. Vacances, week-ends et sorties, sans compte, juste un prénom.">
<title>Politique de confidentialité — QuandOnPart</title>
<style>:root{color-scheme:light;--bg:#fff;--ink:#111;--link:#1d4ed8}:root[data-theme="dark"]{color-scheme:dark;--bg:#0b0f14;--ink:#f4f7fa;--link:#93c5fd}@media(prefers-color-scheme:dark){:root:not([data-theme]){color-scheme:dark;--bg:#0b0f14;--ink:#f4f7fa;--link:#93c5fd}}body{font-family:system-ui,sans-serif;max-width:760px;margin:0 auto;padding:21px;line-height:1.6;color:var(--ink);background:var(--bg)}a{color:var(--link)}h1{font-size:1.8rem}h2{margin-top:1.6em}</style></head>
<body>
<nav><a href="/">QuandOnPart</a> · <a href="/comment-ca-marche">Comment ça marche</a> · <a href="/guides">Guides</a> · <a href="/faq">FAQ</a> · <a href="/a-propos">À propos</a></nav>
<h1>Politique de confidentialité de QuandOnPart</h1>
<p>Dernière mise à jour : 25 décembre 2026.</p>
<p>QuandOnPart est une application gratuite qui aide les groupes à trouver des dates communes pour des vacances ou des sorties. Elle est éditée par Lucas Grand, en France. Pour toute question sur vos données, écrivez à <a href="mailto:${contactEmail}">${contactEmail}</a>.</p>
<h2>Données que nous traitons</h2>
<ul>
<li>Le prénom que vous saisissez dans un groupe, le titre du groupe, ses dates et les disponibilités que vous indiquez jour par jour. Ces informations sont visibles par les autres membres du groupe, qui y accèdent avec le code du groupe.</li>
<li>Un identifiant anonyme d’appareil, généré par l’application et stocké sur votre téléphone. Sur notre serveur, seule son empreinte chiffrée (hachage) est conservée ; elle sert à retrouver vos groupes sur votre appareil, sans compte ni mot de passe.</li>
<li>Des données techniques de sécurité, dont l’adresse IP de connexion, conservées de façon interne pour prévenir les abus. Elles ne sont ni affichées dans l’application ni transmises aux autres membres.</li>
<li>Des données publicitaires traitées par Google : Google AdMob dans l’application Android et Google AdSense sur la version web lorsque la diffusion publicitaire web est activée. Il peut s’agir de cookies, d’identifiants publicitaires ou d’appareil et de données d’interaction avec les annonces, selon vos choix de consentement. Les formats prévus sont une publicité volontaire contre une analyse bonus et une publicité plein écran rare, au maximum une fois par jour ; il n’y a pas de bannière permanente.</li>
</ul>
<h2>Pourquoi</h2>
<p>Ces données servent uniquement à faire fonctionner les groupes et le calcul des meilleures périodes, à sécuriser le service et à financer l’application gratuite par la publicité. Nous ne vendons pas vos données.</p>
<h2>Accès d’administration</h2>
<p>L’éditeur de QuandOnPart dispose d’une interface d’administration privée, protégée par mot de passe, qui lui permet de consulter les groupes créés (code, titre, dates, prénoms des participants et disponibilités) afin de gérer et modérer le service, de répondre aux demandes de suppression et de prévenir les abus. Cette interface n’affiche ni les jetons d’appareil ni les adresses IP. L’accès est réservé à l’éditeur et les actions d’administration sont journalisées de façon minimale, sans contenu des groupes.</p>
<h2>Consentement publicitaire</h2>
<p>Dans l’Espace économique européen, votre consentement est demandé avant toute publicité personnalisée, via les messages de consentement de Google : dans l’application Android pour AdMob et, lorsque la diffusion web est activée, sur le site pour AdSense. Vous pouvez modifier votre choix depuis les options de confidentialité proposées dans l’application ou sur le site. Refuser le consentement n’empêche pas d’utiliser les fonctions principales de QuandOnPart.</p>
<h2>Conservation</h2>
<p>Les données d’un groupe sont conservées tant que le groupe existe sur le serveur. Vous pouvez demander la suppression de vos données à tout moment par e-mail à l’adresse ci-dessus ; la suppression est effectuée sous 30 jours, sauvegardes techniques comprises (conservées au maximum 7 jours).</p>
<h2>Hébergement et destinataires</h2>
<p>Le serveur de QuandOnPart est hébergé chez Fly.io, dans l’Union européenne (Francfort, Allemagne). Les données publicitaires sont traitées par Google (AdMob sur Android et AdSense sur le web lorsque la diffusion est activée) selon sa propre politique de confidentialité.</p>
<h2>Vos droits</h2>
<p>Conformément au RGPD, vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation et d’opposition sur vos données. Écrivez-nous à l’adresse ci-dessus pour les exercer. Vous pouvez aussi saisir la CNIL (cnil.fr).</p>
<h2>Enfants</h2>
<p>QuandOnPart ne s’adresse pas spécifiquement aux enfants de moins de 13 ans et ne collecte pas sciemment leurs données.</p>
<h2>Modifications</h2>
<p>Cette politique peut évoluer ; la date de dernière mise à jour figure en haut de cette page.</p>
</body></html>`);
        return;
      }

      if (req.method === 'GET' && path === '/health') {
        db.prepare('SELECT 1 AS ok').get();
        sendJson(res, 200, { ok: true, service: 'quandonpart-api' });
        return;
      }

      const deviceToken = req.headers['x-device-token'];
      if (typeof deviceToken !== 'string' || deviceToken.length < 32) {
        throw new HttpError(401, 'Identifiant anonyme d’appareil manquant.');
      }
      const deviceTokenHash = hashDeviceToken(deviceToken);
      checkRateLimit(req, 'api', 180);

      if (req.method === 'GET' && path === '/api/my-groups') {
        const memberships = db
          .prepare(
            `SELECT memberships.* FROM memberships
             JOIN groups ON groups.id = memberships.group_id
             WHERE memberships.device_token_hash = ?
             ORDER BY memberships.last_seen_at DESC`,
          )
          .all(deviceTokenHash);
        sendJson(
          res,
          200,
          memberships.map((membership) => {
            const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(membership.group_id);
            return summary(group, membership);
          }),
        );
        return;
      }

      if (req.method === 'POST' && path === '/api/groups') {
        checkRateLimit(req, 'create-group', 30);
        checkRateLimit(req, 'create-group', limits.createGroupGlobalPerMinute, 'global');
        const input = await readJson(req);
        const errors = validateGroupInput(input);
        if (errors.length) throw new HttpError(400, errors.join(' '));
        const creatorFirstName = validateFirstName(input.creatorFirstName ?? 'Moi');
        const deviceGroupCount = db
          .prepare(
            'SELECT COUNT(DISTINCT group_id) AS count FROM memberships WHERE device_token_hash = ?',
          )
          .get(deviceTokenHash).count;
        if (deviceGroupCount >= limits.maxGroupsPerDevice) {
          throw new HttpError(
            409,
            `Tu as atteint le maximum de ${limits.maxGroupsPerDevice} groupes sur cet appareil.`,
          );
        }
        const totalGroupCount = db.prepare('SELECT COUNT(*) AS count FROM groups').get().count;
        if (totalGroupCount >= limits.maxTotalGroups) {
          throw new HttpError(409, 'Le service a atteint sa capacité maximale de groupes.');
        }

        const timestamp = now();
        const group = {
          id: `group_${randomUUID()}`,
          code: generateCode(),
          title: String(input.title).trim(),
          start_date: input.startDate,
          end_date: input.endDate,
          min_days: input.minDays,
          max_days: input.maxDays,
          created_at: timestamp,
          updated_at: timestamp,
        };

        db.exec('BEGIN');
        try {
          db.prepare(
            `INSERT INTO groups
             (id, code, title, start_date, end_date, min_days, max_days, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            group.id,
            group.code,
            group.title,
            group.start_date,
            group.end_date,
            group.min_days,
            group.max_days,
            group.created_at,
            group.updated_at,
          );
          const creator = insertParticipant(group.id, creatorFirstName);
          db.prepare('UPDATE groups SET creator_participant_id = ? WHERE id = ?').run(
            creator.id,
            group.id,
          );
          group.creator_participant_id = creator.id;
          const membership = touchMembership(req, group, creator.id, deviceTokenHash, 'create_group');
          db.exec('COMMIT');
          sendJson(res, 201, summary(group, membership));
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        return;
      }

      const groupMatch = path.match(/^\/api\/groups\/([^/]+)$/);
      if (groupMatch && req.method === 'GET') {
        const group = requireGroupForRequest(req, decodeURIComponent(groupMatch[1]));
        const membership = membershipFor(group.id, deviceTokenHash);
        if (membership) touchMembership(req, group, membership.participant_id, deviceTokenHash, 'open_group');
        sendJson(
          res,
          200,
          serializeGroup(group, { includeAvailability: Boolean(membership) }),
        );
        return;
      }

      if (groupMatch && req.method === 'PATCH') {
        const group = requireGroupForRequest(req, decodeURIComponent(groupMatch[1]));
        requireCreator(group, deviceTokenHash, 'modifier le groupe');
        const input = await readJson(req);
        const errors = validateGroupInput(input);
        if (errors.length) throw new HttpError(400, errors.join(' '));

        const timestamp = now();
        db.exec('BEGIN');
        try {
          db.prepare(
            `UPDATE groups
             SET title = ?, start_date = ?, end_date = ?, min_days = ?, max_days = ?, updated_at = ?
             WHERE id = ?`,
          ).run(
            String(input.title).trim(),
            input.startDate,
            input.endDate,
            input.minDays,
            input.maxDays,
            timestamp,
            group.id,
          );
          // Fenêtre réduite : les disponibilités hors nouvelle fenêtre sont
          // supprimées pour rester cohérentes. Fenêtre élargie : rien à faire.
          db.prepare(
            `DELETE FROM availability
             WHERE participant_id IN (SELECT id FROM participants WHERE group_id = ?)
               AND (date < ? OR date > ?)`,
          ).run(group.id, input.startDate, input.endDate);
          touchMembership(
            req,
            group,
            membershipFor(group.id, deviceTokenHash).participant_id,
            deviceTokenHash,
            'update_group',
          );
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        sendJson(res, 200, serializeGroup(requireGroup(group.code)));
        return;
      }

      if (groupMatch && req.method === 'DELETE') {
        const group = requireGroupForRequest(req, decodeURIComponent(groupMatch[1]));
        requireCreator(group, deviceTokenHash, 'supprimer le groupe');
        db.prepare('DELETE FROM groups WHERE id = ?').run(group.id);
        res.writeHead(204);
        res.end();
        return;
      }

      const leaveMatch = path.match(/^\/api\/groups\/([^/]+)\/leave$/);
      if (leaveMatch && req.method === 'POST') {
        const group = requireGroupForRequest(req, decodeURIComponent(leaveMatch[1]));
        const membership = requireMembership(group, deviceTokenHash);
        const creatorId = ensureCreator(group);
        const participants = participantsOldestFirst(group.id);
        const remaining = participants.filter(
          (participant) => participant.id !== membership.participant_id,
        );

        let result;
        db.exec('BEGIN');
        try {
          if (!remaining.length) {
            // Seul dans le groupe : quitter supprime le groupe.
            db.prepare('DELETE FROM groups WHERE id = ?').run(group.id);
            result = { groupDeleted: true, creatorTransferred: false };
          } else {
            let creatorTransferred = false;
            let newCreator;
            if (creatorId === membership.participant_id) {
              newCreator = remaining[0];
              db.prepare('UPDATE groups SET creator_participant_id = ? WHERE id = ?').run(
                newCreator.id,
                group.id,
              );
              creatorTransferred = true;
            }
            // Supprime le participant, ses disponibilités et toutes les
            // appartenances d'appareil liées (cascades SQLite).
            db.prepare('DELETE FROM participants WHERE id = ?').run(membership.participant_id);
            db.prepare('UPDATE groups SET updated_at = ? WHERE id = ?').run(now(), group.id);
            result = {
              groupDeleted: false,
              creatorTransferred,
              newCreatorFirstName: newCreator?.first_name,
            };
          }
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        if (!result.groupDeleted) {
          result.group = serializeGroup(requireGroup(group.code), {
            includeAvailability: false,
          });
        }
        sendJson(res, 200, result);
        return;
      }

      const joinMatch = path.match(/^\/api\/groups\/([^/]+)\/join$/);
      if (joinMatch && req.method === 'POST') {
        checkRateLimit(req, 'join-group', 60);
        const group = requireGroupForRequest(req, decodeURIComponent(joinMatch[1]));
        const input = await readJson(req);
        const existing = membershipFor(group.id, deviceTokenHash);

        if (existing && !input.participantId && !input.firstName) {
          const membership = touchMembership(
            req,
            group,
            existing.participant_id,
            deviceTokenHash,
            'open_group',
          );
          sendJson(res, 200, summary(group, membership));
          return;
        }

        let participant;
        if (input.participantId) {
          participant = db
            .prepare('SELECT * FROM participants WHERE id = ? AND group_id = ?')
            .get(String(input.participantId), group.id);
        }
        if (!participant && String(input.firstName ?? '').trim()) {
          participant = insertParticipant(group.id, String(input.firstName));
          db.prepare('UPDATE groups SET updated_at = ? WHERE id = ?').run(now(), group.id);
        }
        if (!participant) {
          throw new HttpError(400, 'Choisis ton prénom dans la liste ou ajoute-le au groupe.');
        }

        const membership = touchMembership(req, group, participant.id, deviceTokenHash, 'join_group');
        sendJson(res, 200, summary(group, membership));
        return;
      }

      const participantsMatch = path.match(/^\/api\/groups\/([^/]+)\/participants$/);
      if (participantsMatch && req.method === 'POST') {
        const group = requireGroupForRequest(req, decodeURIComponent(participantsMatch[1]));
        const input = await readJson(req);
        const firstName = validateFirstName(input.firstName);
        if (!input.linkDevice) requireMembership(group, deviceTokenHash);

        const participant = insertParticipant(group.id, firstName);
        db.prepare('UPDATE groups SET updated_at = ? WHERE id = ?').run(now(), group.id);
        if (input.linkDevice) {
          touchMembership(req, group, participant.id, deviceTokenHash, 'add_participant');
        }
        sendJson(res, 201, serializeGroup(group));
        return;
      }

      const availabilityMatch = path.match(
        /^\/api\/groups\/([^/]+)\/participants\/([^/]+)\/availability$/,
      );
      if (availabilityMatch && req.method === 'PUT') {
        const group = requireGroupForRequest(req, decodeURIComponent(availabilityMatch[1]));
        requireMembership(group, deviceTokenHash);
        const participantId = decodeURIComponent(availabilityMatch[2]);
        const participant = db
          .prepare('SELECT * FROM participants WHERE id = ? AND group_id = ?')
          .get(participantId, group.id);
        if (!participant) throw new HttpError(404, 'Participant introuvable.');

        const input = await readJson(req);
        const availability = input.availability ?? {};
        const validDates = new Set(listDates(group.start_date, group.end_date));
        const entries = Object.entries(availability);
        for (const [date, level] of entries) {
          if (!validDates.has(date) || !LEVELS.has(level)) {
            throw new HttpError(400, 'Disponibilité invalide.');
          }
        }

        const timestamp = now();
        db.exec('BEGIN');
        try {
          db.prepare('DELETE FROM availability WHERE participant_id = ?').run(participantId);
          const insert = db.prepare(
            'INSERT INTO availability (participant_id, date, level, updated_at) VALUES (?, ?, ?, ?)',
          );
          for (const [date, level] of entries) insert.run(participantId, date, level, timestamp);
          db.prepare('UPDATE participants SET updated_at = ? WHERE id = ?').run(timestamp, participantId);
          db.prepare('UPDATE groups SET updated_at = ? WHERE id = ?').run(timestamp, group.id);
          const membership = membershipFor(group.id, deviceTokenHash);
          if (membership?.participant_id === participantId) {
            touchMembership(req, group, participantId, deviceTokenHash, 'save_availability');
          }
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }

        sendJson(res, 200, serializeGroup(group));
        return;
      }

      const participantMatch = path.match(/^\/api\/groups\/([^/]+)\/participants\/([^/]+)$/);
      if (participantMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
        const group = requireGroupForRequest(req, decodeURIComponent(participantMatch[1]));
        requireMembership(group, deviceTokenHash);
        const participantId = decodeURIComponent(participantMatch[2]);
        const participant = db
          .prepare('SELECT * FROM participants WHERE id = ? AND group_id = ?')
          .get(participantId, group.id);
        if (!participant) throw new HttpError(404, 'Participant introuvable.');

        if (req.method === 'DELETE') {
          const membership = membershipFor(group.id, deviceTokenHash);
          if (membership.participant_id === participantId) {
            throw new HttpError(
              403,
              'Pour te retirer toi-même, utilise « Quitter le groupe ».',
            );
          }
          requireCreator(group, deviceTokenHash, 'retirer un autre participant');
        }

        if (req.method === 'PATCH') {
          const input = await readJson(req);
          const firstName = validateFirstName(input.firstName);
          db.prepare('UPDATE participants SET first_name = ?, updated_at = ? WHERE id = ?').run(
            firstName,
            now(),
            participantId,
          );
        } else {
          db.prepare('DELETE FROM participants WHERE id = ?').run(participantId);
        }
        db.prepare('UPDATE groups SET updated_at = ? WHERE id = ?').run(now(), group.id);
        sendJson(res, 200, serializeGroup(group));
        return;
      }

      throw new HttpError(404, 'Route introuvable.');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status >= 500) console.error(error);
      sendJson(res, status, {
        error: error instanceof Error ? error.message : 'Erreur serveur.',
      });
    }
  });

  server.on('close', closeDatabase);
  // Exposé pour les tests et les scripts d'exploitation locaux. L'API HTTP ne
  // renvoie jamais ces objets, et notamment jamais l'adresse IP stockée.
  server.quandonpart = {
    db,
    dbPath,
    trustProxyMode,
    corsOrigins,
    webRoot,
    maintenanceMode,
    transitionTargetOrigin,
    adminSetupConfigured: Boolean(adminSetupCodeHash),
    limits,
    cleanupRateBuckets,
    rateBucketCount: () => rateBuckets.size,
    checkpointDatabase,
    closeDatabase,
  };
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '0.0.0.0';
  const server = createQuandOnPartServer();
  let shuttingDown = false;

  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Signal ${signal} reçu, arrêt propre du serveur…`);

    const forceTimer = setTimeout(() => {
      console.error('Arrêt forcé après le délai de grâce.');
      server.closeAllConnections?.();
      server.quandonpart.closeDatabase();
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    server.close((error) => {
      clearTimeout(forceTimer);
      server.quandonpart.closeDatabase();
      if (error) {
        console.error(error);
        process.exit(1);
      }
      process.exit(0);
    });
    server.closeIdleConnections?.();
  }

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  server.listen(port, host, () => {
    console.log(`QuandOnPart API listening on http://${host}:${port}`);
  });
}
