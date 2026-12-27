// Dashboard privé d'administration QuandOnPart.
// Cette page ne contient aucune donnée de groupe : tout est chargé ensuite
// via /admin/api/*, uniquement après authentification côté serveur.
export const ADMIN_HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#ffffff">
<meta name="color-scheme" content="light dark">
<script src="/theme-boot.js"></script>
<title>Administration — QuandOnPart</title>
<style>
  :root { color-scheme:light; --bg:#fff; --surface:#fff; --ink:#111; --muted:#555; --line:#111; --soft:#ddd; --primary:#111; --primary-ink:#fff; --danger:#b00020; --danger-bg:#fff1f3; --danger-text:#7a0016; --notice-border:#146c2e; --notice-bg:#eefaf1; --notice-text:#0d4d20; --shadow:#111; }
  :root[data-theme="dark"] { color-scheme:dark; --bg:#0b0f14; --surface:#151c24; --ink:#f4f7fa; --muted:#b8c2cc; --line:#aeb9c4; --soft:#334155; --primary:#f4f7fa; --primary-ink:#0b0f14; --danger:#dc2626; --danger-bg:#451a1a; --danger-text:#fecaca; --notice-border:#22c55e; --notice-bg:#052e16; --notice-text:#bbf7d0; --shadow:#000; }
  @media (prefers-color-scheme:dark) { :root:not([data-theme]) { color-scheme:dark; --bg:#0b0f14; --surface:#151c24; --ink:#f4f7fa; --muted:#b8c2cc; --line:#aeb9c4; --soft:#334155; --primary:#f4f7fa; --primary-ink:#0b0f14; --danger:#dc2626; --danger-bg:#451a1a; --danger-text:#fecaca; --notice-border:#22c55e; --notice-bg:#052e16; --notice-text:#bbf7d0; --shadow:#000; } }
  * { box-sizing: border-box; }
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--ink); }
  header { border-bottom:3px solid var(--line); padding:21px 21px; display:flex; align-items:center; justify-content:space-between; gap:13px; flex-wrap:wrap; }
  h1 { font-size:1.45rem; margin:0; }
  h2 { font-size:1.1rem; margin:0 0 8px; }
  main { max-width:1180px; margin:0 auto; padding:21px; }
  .card { border:2px solid var(--line); border-radius:14px; padding:21px; background:var(--surface); box-shadow:4px 4px 0 var(--shadow); }
  .auth { max-width:460px; margin:34px auto; }
  label { display:block; font-weight:650; margin:13px 0 5px; }
  input, select { width:100%; padding:13px 13px; border:2px solid var(--line); border-radius:9px; font:inherit; background:var(--bg); color:var(--ink); }
  button { font:inherit; font-weight:700; border:2px solid var(--line); border-radius:9px; padding:8px 13px; background:var(--primary); color:var(--primary-ink); cursor:pointer; }
  button.secondary { background:var(--bg); color:var(--ink); }
  button.danger { background:var(--danger); border-color:var(--danger); color:#fff; }
  button:disabled { opacity:.55; cursor:wait; }
  .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
  .grow { flex:1 1 220px; }
  .error { border:2px solid var(--danger); color:var(--danger-text); background:var(--danger-bg); border-radius:9px; padding:8px 13px; margin-top:13px; }
  .notice { border:2px solid var(--notice-border); color:var(--notice-text); background:var(--notice-bg); border-radius:9px; padding:8px 13px; margin:0 0 13px; }
  .muted { color:var(--muted); }
  .stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:13px; margin-bottom:21px; }
  .stat { border:2px solid var(--line); border-radius:12px; padding:13px; }
  .stat strong { display:block; font-size:1.8rem; line-height:1.1; }
  .toolbar { display:grid; grid-template-columns:1fr 240px; gap:13px; margin-bottom:13px; }
  .groups { display:grid; gap:13px; }
  .group-head { display:flex; justify-content:space-between; gap:13px; align-items:flex-start; flex-wrap:wrap; }
  .code { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-weight:800; letter-spacing:.06em; border:2px solid var(--line); border-radius:8px; padding:5px 8px; }
  .meta { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:8px 21px; margin:13px 0; }
  .meta div span { display:block; color:var(--muted); font-size:.85rem; }
  .participants { display:flex; flex-wrap:wrap; gap:8px; margin:8px 0 13px; }
  .participant { display:inline-flex; align-items:center; gap:8px; border:2px solid var(--line); border-radius:999px; padding:5px 5px 5px 13px; font-weight:650; }
  .participant small { color:var(--muted); font-weight:600; }
  .participant button { padding:3px 8px; border-radius:999px; font-size:.82rem; }
  details { border-top:2px solid var(--soft); padding-top:13px; margin-top:13px; }
  summary { cursor:pointer; font-weight:750; }
  .edit-grid { display:grid; grid-template-columns:2fr 1fr 1fr 1fr 1fr; gap:13px; align-items:end; }
  .actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:13px; }
  dialog { background:var(--surface); color:var(--ink); border:3px solid var(--line); border-radius:14px; padding:21px; max-width:min(480px, calc(100vw - 26px)); box-shadow:6px 6px 0 var(--shadow); }
  dialog::backdrop { background:rgba(0,0,0,.45); }
  .hidden { display:none !important; }
  @media (max-width:760px) {
    main { padding:13px; }
    .toolbar, .edit-grid { grid-template-columns:1fr; }
    header { padding:13px; }
  }
  .theme-picker { display:inline-flex; align-items:center; gap:5px; font-weight:750; }
  .theme-picker select { width:auto; padding:8px 8px; border-radius:999px; }
  a { color:var(--ink); }
</style>
</head>
<body>
<header>
  <div>
    <h1>QuandOnPart — Administration</h1>
    <div class="muted">Dashboard privé, réservé à l’éditeur.</div>
  </div>
  <div class="row">
    <label class="theme-picker" for="theme-preference">◐ <span class="muted">Thème</span>
      <select id="theme-preference" aria-label="Thème d’affichage">
        <option value="auto">Auto</option><option value="light">Clair</option><option value="dark">Sombre</option>
      </select>
    </label>
    <button id="logout" class="secondary hidden" type="button">Se déconnecter</button>
  </div>
</header>
<main>
  <section id="auth" class="card auth hidden" aria-live="polite">
    <h2 id="auth-title">Connexion</h2>
    <p id="auth-help" class="muted"></p>
    <form id="setup-form" class="hidden">
      <label for="setup-code">Code d’installation temporaire</label>
      <input id="setup-code" name="setupCode" autocomplete="one-time-code" required>
      <label for="setup-password">Mot de passe admin (12 caractères minimum)</label>
      <input id="setup-password" name="password" type="password" autocomplete="new-password" minlength="12" required>
      <label for="setup-password-confirm">Confirmer le mot de passe</label>
      <input id="setup-password-confirm" name="passwordConfirm" type="password" autocomplete="new-password" minlength="12" required>
      <div class="actions"><button type="submit">Installer et ouvrir le dashboard</button></div>
    </form>
    <form id="login-form" class="hidden">
      <label for="login-password">Mot de passe admin</label>
      <input id="login-password" name="password" type="password" autocomplete="current-password" required>
      <div class="actions"><button type="submit">Se connecter</button></div>
    </form>
    <div id="auth-error" class="error hidden" role="alert"></div>
  </section>

  <section id="dashboard" class="hidden">
    <div id="notice" class="notice hidden" role="status"></div>
    <div id="stats" class="stats"></div>
    <div class="toolbar">
      <div>
        <label for="search">Rechercher un groupe, un code ou un prénom</label>
        <input id="search" type="search" placeholder="Recherche…">
      </div>
      <div>
        <label for="sort">Trier par</label>
        <select id="sort">
          <option value="activity">Dernière activité</option>
          <option value="created">Date de création</option>
          <option value="name">Nom du groupe</option>
          <option value="participants">Nombre de participants</option>
        </select>
      </div>
    </div>
    <p id="result-count" class="muted"></p>
    <div id="groups" class="groups"></div>
  </section>
</main>

<dialog id="confirm-dialog">
  <h2 id="confirm-title">Confirmer</h2>
  <p id="confirm-text"></p>
  <div id="confirm-code-wrap" class="hidden">
    <label for="confirm-code">Tape le code du groupe pour confirmer</label>
    <input id="confirm-code" autocomplete="off">
  </div>
  <div class="actions">
    <button id="confirm-cancel" class="secondary" type="button">Annuler</button>
    <button id="confirm-ok" class="danger" type="button">Confirmer</button>
  </div>
</dialog>

<script>
'use strict';
let csrfToken = '';
let groups = [];
let confirmResolver = null;
let confirmExpectedCode = '';

const $ = (id) => document.getElementById(id);
const themeSelect = $('theme-preference');
themeSelect.value = document.documentElement.dataset.themePreference || 'auto';
themeSelect.addEventListener('change', () => {
  const preference = ['auto','light','dark'].includes(themeSelect.value) ? themeSelect.value : 'auto';
  try { localStorage.setItem('quandonpart:theme-preference', preference); } catch {}
  const resolved = preference === 'auto'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : preference;
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  document.documentElement.style.backgroundColor = resolved === 'dark' ? '#0b0f14' : '#ffffff';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = resolved === 'dark' ? '#0b0f14' : '#ffffff';
});
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[ch]));
const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('fr-FR', { dateStyle:'medium', timeStyle:'short' });
};
const formatDay = (value) => {
  if (!value) return '—';
  const date = new Date(value + 'T00:00:00');
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('fr-FR', { dateStyle:'medium' });
};

async function api(path, options = {}) {
  const headers = { 'Content-Type':'application/json', ...(options.headers || {}) };
  if (csrfToken && options.method && options.method !== 'GET') headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(path, {
    credentials:'same-origin',
    ...options,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || 'Demande refusée.');
  return data;
}

function showAuthError(message) {
  $('auth-error').textContent = message;
  $('auth-error').classList.toggle('hidden', !message);
}
function showNotice(message) {
  $('notice').textContent = message;
  $('notice').classList.toggle('hidden', !message);
}

async function loadState() {
  const state = await api('/admin/api/state');
  csrfToken = state.csrfToken || '';
  if (state.authenticated) {
    $('auth').classList.add('hidden');
    $('dashboard').classList.remove('hidden');
    $('logout').classList.remove('hidden');
    await loadGroups();
    return;
  }
  $('dashboard').classList.add('hidden');
  $('logout').classList.add('hidden');
  $('auth').classList.remove('hidden');
  if (state.setupRequired) {
    $('auth-title').textContent = 'Premier accès admin';
    $('auth-help').textContent = 'Saisis le code d’installation temporaire, puis choisis ton mot de passe admin. Le code ne servira qu’une seule fois.';
    $('setup-form').classList.remove('hidden');
    $('login-form').classList.add('hidden');
  } else {
    $('auth-title').textContent = 'Connexion admin';
    $('auth-help').textContent = 'Seul l’éditeur de QuandOnPart peut voir ce dashboard.';
    $('setup-form').classList.add('hidden');
    $('login-form').classList.remove('hidden');
  }
}

async function loadGroups() {
  const data = await api('/admin/api/groups');
  csrfToken = data.csrfToken || csrfToken;
  groups = data.groups || [];
  const o = data.overview || {};
  $('stats').innerHTML = [
    ['Groupes', o.groupCount ?? 0],
    ['Participants', o.participantCount ?? 0],
    ['Disponibilités', o.availabilityCount ?? 0],
    ['Groupes créés (30 j)', o.groupsCreatedLast30Days ?? 0],
    ['Groupes actifs (7 j)', o.groupsActiveLast7Days ?? 0],
  ].map(([label, value]) => '<div class="stat"><strong>' + escapeHtml(value) + '</strong>' + escapeHtml(label) + '</div>').join('');
  renderGroups();
}

function visibleGroups() {
  const query = $('search').value.trim().toLowerCase();
  const filtered = groups.filter((group) => {
    if (!query) return true;
    const haystack = [group.title, group.code, group.creatorFirstName,
      ...(group.participants || []).map((p) => p.firstName)].join(' ').toLowerCase();
    return haystack.includes(query);
  });
  const sort = $('sort').value;
  return filtered.sort((a, b) => {
    if (sort === 'name') return a.title.localeCompare(b.title, 'fr');
    if (sort === 'participants') return b.participantCount - a.participantCount || a.title.localeCompare(b.title, 'fr');
    if (sort === 'created') return String(b.createdAt).localeCompare(String(a.createdAt));
    return String(b.lastActivityAt || b.updatedAt).localeCompare(String(a.lastActivityAt || a.updatedAt));
  });
}

function renderGroups() {
  const list = visibleGroups();
  $('result-count').textContent = list.length + ' groupe' + (list.length > 1 ? 's' : '') + ' affiché' + (list.length > 1 ? 's' : '') + ' sur ' + groups.length + '.';
  if (!list.length) {
    $('groups').innerHTML = '<section class="card">Aucun groupe ne correspond.</section>';
    return;
  }
  $('groups').innerHTML = list.map((group) => {
    const participants = (group.participants || []).map((participant) => {
      const role = participant.isCreator ? ' · créateur' : '';
      const warning = participant.isCreator && group.participantCount > 1
        ? 'Le rôle de créateur passera au participant restant le plus ancien.'
        : participant.isCreator
          ? 'C’est le seul participant : retirer ce participant supprimera aussi le groupe.'
          : '';
      return '<span class="participant">' + escapeHtml(participant.firstName) +
        '<small>' + escapeHtml(participant.availabilityCount) + ' dispo' + escapeHtml(role) + '</small>' +
        '<button type="button" class="secondary" data-remove-participant="' + escapeHtml(participant.id) +
        '" data-group-code="' + escapeHtml(group.code) + '" data-participant-name="' + escapeHtml(participant.firstName) +
        '" data-warning="' + escapeHtml(warning) + '">Retirer</button></span>';
    }).join('');
    return '<article class="card">' +
      '<div class="group-head"><div><h2>' + escapeHtml(group.title) + '</h2>' +
      '<div class="muted">' + escapeHtml(group.participantCount) + ' participant' + (group.participantCount > 1 ? 's' : '') + '</div></div>' +
      '<span class="code">' + escapeHtml(group.code) + '</span></div>' +
      '<div class="meta">' +
        '<div><span>Créateur</span>' + escapeHtml(group.creatorFirstName || '—') + '</div>' +
        '<div><span>Fenêtre</span>' + escapeHtml(formatDay(group.startDate)) + ' → ' + escapeHtml(formatDay(group.endDate)) + '</div>' +
        '<div><span>Durée recherchée</span>' + escapeHtml(group.minDays) + ' à ' + escapeHtml(group.maxDays) + ' jours</div>' +
        '<div><span>Disponibilités remplies</span>' + escapeHtml(group.availabilityCount) + '</div>' +
        '<div><span>Créé le</span>' + escapeHtml(formatDate(group.createdAt)) + '</div>' +
        '<div><span>Dernière activité</span>' + escapeHtml(formatDate(group.lastActivityAt || group.updatedAt)) + '</div>' +
      '</div>' +
      '<strong>Participants</strong><div class="participants">' + (participants || '<span class="muted">Aucun participant.</span>') + '</div>' +
      '<details><summary>Modifier ce groupe</summary>' +
        '<form data-edit-group="' + escapeHtml(group.code) + '">' +
          '<div class="edit-grid">' +
            '<div><label>Nom du groupe<input name="title" required value="' + escapeHtml(group.title) + '"></label></div>' +
            '<div><label>Début<input name="startDate" type="date" required value="' + escapeHtml(group.startDate) + '"></label></div>' +
            '<div><label>Fin<input name="endDate" type="date" required value="' + escapeHtml(group.endDate) + '"></label></div>' +
            '<div><label>Durée min (jours)<input name="minDays" type="number" min="1" required value="' + escapeHtml(group.minDays) + '"></label></div>' +
            '<div><label>Durée max (jours)<input name="maxDays" type="number" min="1" required value="' + escapeHtml(group.maxDays) + '"></label></div>' +
          '</div>' +
          '<p class="muted">Réduire la fenêtre supprime les disponibilités hors de la nouvelle fenêtre.</p>' +
          '<div class="actions"><button type="submit">Enregistrer les modifications</button></div>' +
        '</form>' +
      '</details>' +
      '<div class="actions"><button type="button" class="danger" data-delete-group="' + escapeHtml(group.code) +
        '" data-group-title="' + escapeHtml(group.title) + '">Supprimer définitivement le groupe</button></div>' +
    '</article>';
  }).join('');
}

function askConfirmation({ title, text, expectedCode = '' }) {
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = text;
  confirmExpectedCode = expectedCode;
  $('confirm-code-wrap').classList.toggle('hidden', !expectedCode);
  $('confirm-code').value = '';
  $('confirm-ok').disabled = Boolean(expectedCode);
  $('confirm-dialog').showModal();
  if (expectedCode) $('confirm-code').focus();
  return new Promise((resolve) => { confirmResolver = resolve; });
}
$('confirm-code').addEventListener('input', () => {
  $('confirm-ok').disabled = $('confirm-code').value.trim().toUpperCase() !== confirmExpectedCode;
});
$('confirm-cancel').addEventListener('click', () => {
  $('confirm-dialog').close();
  confirmResolver?.(false);
  confirmResolver = null;
});
$('confirm-ok').addEventListener('click', () => {
  $('confirm-dialog').close();
  confirmResolver?.(true);
  confirmResolver = null;
});
$('confirm-dialog').addEventListener('cancel', () => {
  confirmResolver?.(false);
  confirmResolver = null;
});

$('setup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  showAuthError('');
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  try {
    const data = await api('/admin/api/setup', { method:'POST', body:{
      setupCode: form.get('setupCode'),
      password: form.get('password'),
      passwordConfirm: form.get('passwordConfirm'),
    }});
    csrfToken = data.csrfToken || '';
    formElement.reset();
    await loadState();
    showNotice('Dashboard admin installé. Le code temporaire est maintenant inutilisable.');
  } catch (error) { showAuthError(error.message); }
});

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  showAuthError('');
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  try {
    const data = await api('/admin/api/login', { method:'POST', body:{ password: form.get('password') } });
    csrfToken = data.csrfToken || '';
    formElement.reset();
    await loadState();
  } catch (error) { showAuthError(error.message); }
});

$('logout').addEventListener('click', async () => {
  try { await api('/admin/api/logout', { method:'POST', body:{} }); } catch {}
  csrfToken = '';
  groups = [];
  showNotice('');
  await loadState();
});

$('search').addEventListener('input', renderGroups);
$('sort').addEventListener('change', renderGroups);

$('groups').addEventListener('submit', async (event) => {
  const formElement = event.target.closest('[data-edit-group]');
  if (!formElement) return;
  event.preventDefault();
  const code = formElement.dataset.editGroup;
  const form = new FormData(formElement);
  try {
    await api('/admin/api/groups/' + encodeURIComponent(code), { method:'PATCH', body:{
      title: form.get('title'),
      startDate: form.get('startDate'),
      endDate: form.get('endDate'),
      minDays: Number(form.get('minDays')),
      maxDays: Number(form.get('maxDays')),
    }});
    await loadGroups();
    showNotice('Groupe modifié.');
  } catch (error) { showNotice(''); alert(error.message); }
});

$('groups').addEventListener('click', async (event) => {
  const removeButton = event.target.closest('[data-remove-participant]');
  if (removeButton) {
    const warning = removeButton.dataset.warning;
    const confirmed = await askConfirmation({
      title:'Retirer ce participant ?',
      text:'Retirer ' + removeButton.dataset.participantName + ' du groupe ' + removeButton.dataset.groupCode +
        ' supprimera aussi ses disponibilités et ses appartenances d’appareil.' + (warning ? ' ' + warning : ''),
    });
    if (!confirmed) return;
    try {
      const result = await api('/admin/api/groups/' + encodeURIComponent(removeButton.dataset.groupCode) +
        '/participants/' + encodeURIComponent(removeButton.dataset.removeParticipant), { method:'DELETE', body:{} });
      await loadGroups();
      showNotice(result.groupDeleted ? 'Participant retiré et groupe supprimé, car il était seul.' :
        result.creatorTransferred ? 'Participant retiré. Le rôle de créateur a été transféré.' : 'Participant retiré.');
    } catch (error) { alert(error.message); }
    return;
  }

  const deleteButton = event.target.closest('[data-delete-group]');
  if (deleteButton) {
    const code = deleteButton.dataset.deleteGroup;
    const confirmed = await askConfirmation({
      title:'Supprimer définitivement ce groupe ?',
      text:'« ' + deleteButton.dataset.groupTitle + ' » (' + code + '), ses participants, leurs disponibilités et leurs appartenances seront supprimés sans retour possible.',
      expectedCode: code,
    });
    if (!confirmed) return;
    try {
      await api('/admin/api/groups/' + encodeURIComponent(code), {
        method:'DELETE', body:{ confirmation: code },
      });
      await loadGroups();
      showNotice('Groupe supprimé.');
    } catch (error) { alert(error.message); }
  }
});

loadState().catch((error) => {
  $('auth').classList.remove('hidden');
  $('setup-form').classList.add('hidden');
  $('login-form').classList.add('hidden');
  showAuthError(error.message || 'Dashboard temporairement indisponible.');
});
</script>
</body>
</html>`;
