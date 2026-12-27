import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createQuandOnPartServer } from './index.mjs';

async function withServer(run, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'quandonpart-test-'));
  const server = createQuandOnPartServer({
    dbPath: join(directory, 'test.sqlite'),
    ...options,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`, server);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  }
}

async function api(baseUrl, path, { token, method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Token': token,
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : undefined,
  };
}

function groupInput(title = 'Vacances') {
  return {
    title,
    creatorFirstName: 'Lucas',
    startDate: '2026-08-01',
    endDate: '2026-08-14',
    minDays: 4,
    maxDays: 7,
  };
}

test('un même appareil peut appartenir à plusieurs groupes sans doublon', async () => {
  await withServer(async (baseUrl) => {
    const lucasToken = 'a'.repeat(64);
    const emmaToken = 'b'.repeat(64);

    const first = await api(baseUrl, '/api/groups', {
      token: lucasToken,
      method: 'POST',
      body: {
        title: 'Vacances',
        creatorFirstName: 'Lucas',
        startDate: '2026-08-01',
        endDate: '2026-08-14',
        minDays: 4,
        maxDays: 7,
      },
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.group.participants[0].firstName, 'Lucas');
    assert.equal('ipAddress' in first.body.membership, false);

    const second = await api(baseUrl, '/api/groups', {
      token: lucasToken,
      method: 'POST',
      body: {
        title: 'Week-end volley',
        creatorFirstName: 'Lucas',
        startDate: '2026-09-04',
        endDate: '2026-09-13',
        minDays: 2,
        maxDays: 3,
      },
    });
    assert.equal(second.status, 201);

    const mine = await api(baseUrl, '/api/my-groups', { token: lucasToken });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.length, 2);

    const code = first.body.group.code;
    const joined = await api(baseUrl, `/api/groups/${code}/join`, {
      token: emmaToken,
      method: 'POST',
      body: { firstName: 'Emma' },
    });
    assert.equal(joined.status, 200);
    assert.equal(joined.body.group.participants.length, 2);

    const rejoined = await api(baseUrl, `/api/groups/${code}/join`, {
      token: emmaToken,
      method: 'POST',
      body: {},
    });
    assert.equal(rejoined.status, 200);
    assert.equal(rejoined.body.group.participants.length, 2);
    assert.equal(rejoined.body.participant.firstName, 'Emma');

    const emmaId = joined.body.participant.id;
    const saved = await api(baseUrl, `/api/groups/${code}/participants/${emmaId}/availability`, {
      token: emmaToken,
      method: 'PUT',
      body: {
        availability: {
          '2026-08-04': 'sure',
          '2026-08-05': 'probable',
        },
      },
    });
    assert.equal(saved.status, 200);
    assert.equal(
      saved.body.participants.find((participant) => participant.id === emmaId).availability['2026-08-04'],
      'sure',
    );
  });
});

test('un code inconnu est rejeté clairement', async () => {
  await withServer(async (baseUrl) => {
    const result = await api(baseUrl, '/api/groups/ZZZZZZ', { token: 'c'.repeat(64) });
    assert.equal(result.status, 404);
    assert.match(result.body.error, /Aucun groupe/);
  });
});

test('les cinq niveaux sont acceptés, un niveau inconnu est rejeté', async () => {
  await withServer(async (baseUrl) => {
    const token = 'd'.repeat(64);
    const created = await api(baseUrl, '/api/groups', {
      token,
      method: 'POST',
      body: groupInput('Cinq niveaux'),
    });
    assert.equal(created.status, 201);
    const code = created.body.group.code;
    const participantId = created.body.participant.id;
    const availability = {
      '2026-08-01': 'sure',
      '2026-08-02': 'probable',
      '2026-08-03': 'maybe',
      '2026-08-04': 'unlikely',
      '2026-08-05': 'impossible',
    };
    const saved = await api(
      baseUrl,
      `/api/groups/${code}/participants/${participantId}/availability`,
      { token, method: 'PUT', body: { availability } },
    );
    assert.equal(saved.status, 200);
    assert.deepEqual(
      saved.body.participants.find((participant) => participant.id === participantId).availability,
      availability,
    );

    const invalid = await api(
      baseUrl,
      `/api/groups/${code}/participants/${participantId}/availability`,
      {
        token,
        method: 'PUT',
        body: { availability: { '2026-08-06': 'sometimes' } },
      },
    );
    assert.equal(invalid.status, 400);
    assert.match(invalid.body.error, /Disponibilité invalide/);
  });
});

test('migration : une ancienne base à quatre niveaux conserve ses données et accepte Peu probable', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'quandonpart-migration-'));
  const dbPath = join(directory, 'ancien.sqlite');
  const token = 'm'.repeat(64);
  const timestamp = '2026-01-01T00:00:00.000Z';
  const oldDb = new DatabaseSync(dbPath);
  oldDb.exec(`
    CREATE TABLE groups (
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
      start_date TEXT NOT NULL, end_date TEXT NOT NULL,
      min_days INTEGER NOT NULL, max_days INTEGER NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE participants (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      first_name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE availability (
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      level TEXT NOT NULL CHECK (level IN ('sure', 'probable', 'maybe', 'impossible')),
      updated_at TEXT NOT NULL,
      PRIMARY KEY (participant_id, date)
    );
    CREATE TABLE memberships (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      device_token_hash TEXT NOT NULL, ip_address TEXT,
      first_seen_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, last_action TEXT NOT NULL,
      UNIQUE (group_id, device_token_hash)
    );
  `);
  oldDb.prepare('INSERT INTO groups VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    'group_old', 'OLD123', 'Ancien groupe', '2026-08-01', '2026-08-14', 4, 7, timestamp, timestamp,
  );
  oldDb.prepare('INSERT INTO participants VALUES (?, ?, ?, ?, ?)').run(
    'participant_old', 'group_old', 'Lucas', timestamp, timestamp,
  );
  oldDb.prepare('INSERT INTO availability VALUES (?, ?, ?, ?)').run(
    'participant_old', '2026-08-03', 'maybe', timestamp,
  );
  oldDb.prepare('INSERT INTO memberships VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    'membership_old', 'group_old', 'participant_old',
    createHash('sha256').update(token).digest('hex'), null, timestamp, timestamp, 'create_group',
  );
  oldDb.close();

  const server = createQuandOnPartServer({ dbPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const mine = await api(baseUrl, '/api/my-groups', { token });
    assert.equal(mine.status, 200);
    assert.equal(mine.body[0].group.participants[0].availability['2026-08-03'], 'maybe');

    const saved = await api(
      baseUrl,
      '/api/groups/OLD123/participants/participant_old/availability',
      {
        token,
        method: 'PUT',
        body: {
          availability: {
            '2026-08-03': 'maybe',
            '2026-08-04': 'unlikely',
          },
        },
      },
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.body.participants[0].availability['2026-08-04'], 'unlikely');
    const schema = server.quandonpart.db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'availability'")
      .get();
    assert.match(schema.sql, /'unlikely'/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('en mode Fly, seule Fly-Client-IP est utilisée et elle ne sort pas de l’API', async () => {
  await withServer(
    async (baseUrl, server) => {
      const created = await api(baseUrl, '/api/groups', {
        token: 'd'.repeat(64),
        method: 'POST',
        headers: {
          'Fly-Client-IP': '203.0.113.10',
          'X-Forwarded-For': '198.51.100.99',
        },
        body: groupInput('Test IP Fly'),
      });

      assert.equal(created.status, 201);
      assert.equal(JSON.stringify(created.body).includes('203.0.113.10'), false);
      assert.equal(JSON.stringify(created.body).includes('198.51.100.99'), false);

      const membership = server.quandonpart.db
        .prepare('SELECT ip_address FROM memberships')
        .get();
      assert.equal(membership.ip_address, '203.0.113.10');
    },
    { trustProxy: 'fly' },
  );
});

test('en mode local, les en-têtes IP fournis par le client sont ignorés', async () => {
  await withServer(async (baseUrl, server) => {
    const created = await api(baseUrl, '/api/groups', {
      token: 'e'.repeat(64),
      method: 'POST',
      headers: {
        'Fly-Client-IP': '203.0.113.10',
        'X-Forwarded-For': '198.51.100.99',
      },
      body: groupInput('Test IP locale'),
    });

    assert.equal(created.status, 201);
    const membership = server.quandonpart.db
      .prepare('SELECT ip_address FROM memberships')
      .get();
    assert.equal(membership.ip_address, '127.0.0.1');
  });
});

test('CORS autorise Capacitor et refuse une origine inconnue', async () => {
  await withServer(async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://localhost' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://localhost');

    const preflight = await fetch(`${baseUrl}/api/groups`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'capacitor://localhost',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,x-device-token',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      'capacitor://localhost',
    );

    const refused = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://site-inconnu.example' },
    });
    assert.equal(refused.status, 403);
    assert.equal(refused.headers.get('access-control-allow-origin'), null);
  });
});

test('SQLite active les clés étrangères, WAL et busy_timeout, puis persiste après redémarrage', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'quandonpart-persistence-'));
  const dbPath = join(directory, 'test.sqlite');
  const token = 'f'.repeat(64);
  let code;

  try {
    const firstServer = createQuandOnPartServer({ dbPath });
    await new Promise((resolve) => firstServer.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = firstServer.address();
      const created = await api(`http://127.0.0.1:${port}`, '/api/groups', {
        token,
        method: 'POST',
        body: groupInput('Persistance'),
      });
      assert.equal(created.status, 201);
      code = created.body.group.code;

      const db = firstServer.quandonpart.db;
      assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
      assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
      assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 5000);
    } finally {
      await new Promise((resolve) => firstServer.close(resolve));
    }

    const secondServer = createQuandOnPartServer({ dbPath });
    await new Promise((resolve) => secondServer.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = secondServer.address();
      const mine = await api(`http://127.0.0.1:${port}`, '/api/my-groups', { token });
      assert.equal(mine.status, 200);
      assert.equal(mine.body.length, 1);
      assert.equal(mine.body[0].group.code, code);
    } finally {
      await new Promise((resolve) => secondServer.close(resolve));
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

async function createGroupWithMember(baseUrl) {
  const creatorToken = '1'.repeat(64);
  const memberToken = '2'.repeat(64);
  const thirdToken = '3'.repeat(64);
  const created = await api(baseUrl, '/api/groups', {
    token: creatorToken,
    method: 'POST',
    body: groupInput('Gestion du groupe'),
  });
  assert.equal(created.status, 201);
  const code = created.body.group.code;
  const joined = await api(baseUrl, `/api/groups/${code}/join`, {
    token: memberToken,
    method: 'POST',
    body: { firstName: 'Emma' },
  });
  assert.equal(joined.status, 200);
  const joinedThird = await api(baseUrl, `/api/groups/${code}/join`, {
    token: thirdToken,
    method: 'POST',
    body: { firstName: 'Noah' },
  });
  assert.equal(joinedThird.status, 200);
  return {
    creatorToken,
    memberToken,
    thirdToken,
    code,
    created,
    creatorId: created.body.participant.id,
    memberId: joined.body.participant.id,
    thirdId: joinedThird.body.participant.id,
  };
}

test('création : le créateur est enregistré et exposé sans jeton ni IP', async () => {
  await withServer(async (baseUrl) => {
    const { created, creatorId, memberToken, code } = await createGroupWithMember(baseUrl);
    assert.equal(created.body.group.creatorParticipantId, creatorId);
    assert.equal(created.body.participant.isCreator, true);
    assert.equal(created.body.membership.isCreator, true);
    assert.equal(JSON.stringify(created.body).includes('deviceToken'), false);
    assert.equal(JSON.stringify(created.body).includes('ipAddress'), false);

    const memberView = await api(baseUrl, '/api/my-groups', { token: memberToken });
    assert.equal(memberView.body[0].membership.isCreator, false);
    assert.equal(
      memberView.body[0].group.participants.find((p) => p.id === creatorId).isCreator,
      true,
    );
    assert.equal(memberView.body[0].group.code, code);
  });
});

test('modification : seul le créateur peut modifier, fenêtre réduite nettoie les dispos', async () => {
  await withServer(async (baseUrl) => {
    const { creatorToken, memberToken, code, creatorId, memberId } =
      await createGroupWithMember(baseUrl);

    // Disponibilités sur toute la fenêtre pour le créateur et un membre.
    for (const [token, participantId] of [
      [creatorToken, creatorId],
      [memberToken, memberId],
    ]) {
      const saved = await api(
        baseUrl,
        `/api/groups/${code}/participants/${participantId}/availability`,
        {
          token,
          method: 'PUT',
          body: {
            availability: {
              '2026-08-01': 'sure',
              '2026-08-05': 'probable',
              '2026-08-14': 'maybe',
            },
          },
        },
      );
      assert.equal(saved.status, 200);
    }

    const refused = await api(baseUrl, `/api/groups/${code}`, {
      token: memberToken,
      method: 'PATCH',
      body: {
        title: 'Titre pirate',
        startDate: '2026-08-03',
        endDate: '2026-08-10',
        minDays: 3,
        maxDays: 5,
      },
    });
    assert.equal(refused.status, 403);
    assert.match(refused.body.error, /Seul le créateur/);

    const invalid = await api(baseUrl, `/api/groups/${code}`, {
      token: creatorToken,
      method: 'PATCH',
      body: {
        title: '  ',
        startDate: '2026-08-10',
        endDate: '2026-08-03',
        minDays: 5,
        maxDays: 3,
      },
    });
    assert.equal(invalid.status, 400);

    const updated = await api(baseUrl, `/api/groups/${code}`, {
      token: creatorToken,
      method: 'PATCH',
      body: {
        title: 'Vacances modifiées',
        startDate: '2026-08-03',
        endDate: '2026-08-10',
        minDays: 3,
        maxDays: 5,
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, 'Vacances modifiées');
    assert.equal(updated.body.startDate, '2026-08-03');
    assert.equal(updated.body.endDate, '2026-08-10');
    assert.equal(updated.body.minDays, 3);
    assert.equal(updated.body.maxDays, 5);
    for (const participant of updated.body.participants) {
      for (const date of Object.keys(participant.availability)) {
        assert.ok(date >= '2026-08-03' && date <= '2026-08-10', `dispo hors fenêtre: ${date}`);
      }
    }
    assert.equal(
      updated.body.participants.find((p) => p.id === creatorId).availability['2026-08-05'],
      'probable',
    );

    // Élargir conserve l'existant.
    const widened = await api(baseUrl, `/api/groups/${code}`, {
      token: creatorToken,
      method: 'PATCH',
      body: {
        title: 'Vacances modifiées',
        startDate: '2026-08-01',
        endDate: '2026-08-20',
        minDays: 3,
        maxDays: 7,
      },
    });
    assert.equal(widened.status, 200);
    assert.equal(
      widened.body.participants.find((p) => p.id === creatorId).availability['2026-08-05'],
      'probable',
    );
  });
});

test('quitter : un membre part, ses dispos et son appartenance disparaissent', async () => {
  await withServer(async (baseUrl) => {
    const { memberToken, code, memberId } = await createGroupWithMember(baseUrl);
    await api(baseUrl, `/api/groups/${code}/participants/${memberId}/availability`, {
      token: memberToken,
      method: 'PUT',
      body: { availability: { '2026-08-04': 'sure' } },
    });

    const left = await api(baseUrl, `/api/groups/${code}/leave`, {
      token: memberToken,
      method: 'POST',
      body: {},
    });
    assert.equal(left.status, 200);
    assert.equal(left.body.groupDeleted, false);
    assert.equal(left.body.creatorTransferred, false);
    assert.equal(left.body.group.participants.some((p) => p.id === memberId), false);

    const mine = await api(baseUrl, '/api/my-groups', { token: memberToken });
    assert.equal(mine.body.length, 0);

    const again = await api(baseUrl, `/api/groups/${code}/leave`, {
      token: memberToken,
      method: 'POST',
      body: {},
    });
    assert.equal(again.status, 403);
  });
});

test('quitter : le créateur transfère le rôle au participant restant le plus ancien', async () => {
  await withServer(async (baseUrl) => {
    const { creatorToken, memberToken, code, memberId } = await createGroupWithMember(baseUrl);

    const left = await api(baseUrl, `/api/groups/${code}/leave`, {
      token: creatorToken,
      method: 'POST',
      body: {},
    });
    assert.equal(left.status, 200);
    assert.equal(left.body.groupDeleted, false);
    assert.equal(left.body.creatorTransferred, true);
    assert.equal(left.body.newCreatorFirstName, 'Emma');
    assert.equal(left.body.group.creatorParticipantId, memberId);
    assert.equal(left.body.group.participants.length, 2);

    // Le nouveau créateur peut maintenant modifier.
    const updated = await api(baseUrl, `/api/groups/${code}`, {
      token: memberToken,
      method: 'PATCH',
      body: {
        title: 'Repris par Emma',
        startDate: '2026-08-01',
        endDate: '2026-08-14',
        minDays: 4,
        maxDays: 7,
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, 'Repris par Emma');

    const creatorGroups = await api(baseUrl, '/api/my-groups', { token: creatorToken });
    assert.equal(creatorGroups.body.length, 0);
  });
});

test('quitter seul supprime le groupe', async () => {
  await withServer(async (baseUrl) => {
    const token = '4'.repeat(64);
    const created = await api(baseUrl, '/api/groups', {
      token,
      method: 'POST',
      body: groupInput('Solo'),
    });
    const code = created.body.group.code;
    const left = await api(baseUrl, `/api/groups/${code}/leave`, {
      token,
      method: 'POST',
      body: {},
    });
    assert.equal(left.status, 200);
    assert.equal(left.body.groupDeleted, true);

    const gone = await api(baseUrl, `/api/groups/${code}`, { token });
    assert.equal(gone.status, 404);
    const mine = await api(baseUrl, '/api/my-groups', { token });
    assert.equal(mine.body.length, 0);
  });
});

test('suppression du groupe : créateur uniquement', async () => {
  await withServer(async (baseUrl) => {
    const { creatorToken, memberToken, code } = await createGroupWithMember(baseUrl);

    const refused = await api(baseUrl, `/api/groups/${code}`, {
      token: memberToken,
      method: 'DELETE',
    });
    assert.equal(refused.status, 403);
    assert.match(refused.body.error, /Seul le créateur/);

    const stillThere = await api(baseUrl, `/api/groups/${code}`, { token: memberToken });
    assert.equal(stillThere.status, 200);

    const deleted = await api(baseUrl, `/api/groups/${code}`, {
      token: creatorToken,
      method: 'DELETE',
    });
    assert.equal(deleted.status, 204);
    const gone = await api(baseUrl, `/api/groups/${code}`, { token: creatorToken });
    assert.equal(gone.status, 404);
  });
});

test('retrait de participant : créateur uniquement, pas soi-même', async () => {
  await withServer(async (baseUrl) => {
    const { creatorToken, memberToken, code, creatorId, memberId, thirdId } =
      await createGroupWithMember(baseUrl);

    const refused = await api(baseUrl, `/api/groups/${code}/participants/${thirdId}`, {
      token: memberToken,
      method: 'DELETE',
    });
    assert.equal(refused.status, 403);
    assert.match(refused.body.error, /Seul le créateur/);

    const selfRefused = await api(baseUrl, `/api/groups/${code}/participants/${memberId}`, {
      token: memberToken,
      method: 'DELETE',
    });
    assert.equal(selfRefused.status, 403);
    assert.match(selfRefused.body.error, /Quitter le groupe/);

    const creatorSelfRefused = await api(
      baseUrl,
      `/api/groups/${code}/participants/${creatorId}`,
      { token: creatorToken, method: 'DELETE' },
    );
    assert.equal(creatorSelfRefused.status, 403);

    const removed = await api(baseUrl, `/api/groups/${code}/participants/${thirdId}`, {
      token: creatorToken,
      method: 'DELETE',
    });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.participants.length, 2);
    assert.equal(removed.body.participants.some((p) => p.id === thirdId), false);
  });
});

test('migration : ancienne base sans colonne créateur, plus ancien participant désigné', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const directory = mkdtempSync(join(tmpdir(), 'quandonpart-migration-'));
  const dbPath = join(directory, 'ancien.sqlite');
  const creatorToken = '5'.repeat(64);
  const memberToken = '6'.repeat(64);
  const { createHash } = await import('node:crypto');
  const hash = (token) => createHash('sha256').update(token).digest('hex');

  try {
    // Base au format d'avant le rôle créateur (pas de creator_participant_id).
    const old = new DatabaseSync(dbPath);
    old.exec(`
      CREATE TABLE groups (
        id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
        start_date TEXT NOT NULL, end_date TEXT NOT NULL,
        min_days INTEGER NOT NULL, max_days INTEGER NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE participants (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        first_name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE TABLE availability (
        participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
        date TEXT NOT NULL, level TEXT NOT NULL, updated_at TEXT NOT NULL,
        PRIMARY KEY (participant_id, date)
      );
      CREATE TABLE memberships (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
        device_token_hash TEXT NOT NULL, ip_address TEXT,
        first_seen_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, last_action TEXT NOT NULL,
        UNIQUE (group_id, device_token_hash)
      );
    `);
    const ts = '2026-12-20T10:00:00.000Z';
    old
      .prepare(
        'INSERT INTO groups VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run('group_ancien', 'ANCIEN', 'Groupe ancien', '2026-08-01', '2026-08-14', 4, 7, ts, ts);
    old
      .prepare('INSERT INTO participants VALUES (?, ?, ?, ?, ?)')
      .run('participant_lucas', 'group_ancien', 'Lucas', '2026-12-20T10:00:00.000Z', ts);
    old
      .prepare('INSERT INTO participants VALUES (?, ?, ?, ?, ?)')
      .run('participant_emma', 'group_ancien', 'Emma', '2026-12-20T11:00:00.000Z', ts);
    old
      .prepare('INSERT INTO availability VALUES (?, ?, ?, ?)')
      .run('participant_emma', '2026-08-04', 'sure', ts);
    old
      .prepare('INSERT INTO memberships VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('m1', 'group_ancien', 'participant_lucas', hash(creatorToken), null, ts, ts, 'create_group');
    old
      .prepare('INSERT INTO memberships VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('m2', 'group_ancien', 'participant_emma', hash(memberToken), null, ts, ts, 'join_group');
    old.close();

    const server = createQuandOnPartServer({ dbPath });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address();
      const baseUrl = `http://127.0.0.1:${port}`;
      const mine = await api(baseUrl, '/api/my-groups', { token: creatorToken });
      assert.equal(mine.status, 200);
      assert.equal(mine.body.length, 1);
      assert.equal(mine.body[0].group.creatorParticipantId, 'participant_lucas');
      assert.equal(mine.body[0].membership.isCreator, true);
      // Aucune donnée perdue : Emma et sa disponibilité sont toujours là.
      const emma = mine.body[0].group.participants.find((p) => p.id === 'participant_emma');
      assert.equal(emma.availability['2026-08-04'], 'sure');

      const refused = await api(baseUrl, '/api/groups/ANCIEN', {
        token: memberToken,
        method: 'DELETE',
      });
      assert.equal(refused.status, 403);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('version web : racine, PWA, cache, routes publiques et anti-traversal', async () => {
  const webRoot = mkdtempSync(join(tmpdir(), 'quandonpart-web-'));
  try {
    mkdirSync(join(webRoot, 'assets'), { recursive: true });
    mkdirSync(join(webRoot, 'icons'), { recursive: true });
    writeFileSync(
      join(webRoot, 'index.html'),
      '<!doctype html><html lang="fr"><head><title>QuandOnPart</title></head><body><div id="app"></div><script type="module" src="/assets/app-abc123.js"></script></body></html>',
    );
    writeFileSync(join(webRoot, 'assets', 'app-abc123.js'), 'console.log("QuandOnPart web");');
    writeFileSync(join(webRoot, 'assets', 'app-abc123.css'), 'body { color: #111; }');
    writeFileSync(
      join(webRoot, 'manifest.webmanifest'),
      JSON.stringify({
        name: 'QuandOnPart',
        short_name: 'QuandOnPart',
        start_url: '/',
        display: 'standalone',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      }),
    );
    writeFileSync(join(webRoot, 'sw.js'), "self.addEventListener('fetch', () => {});");
    writeFileSync(join(webRoot, 'icons', 'icon-192.png'), Buffer.from([137, 80, 78, 71]));
    writeFileSync(join(webRoot, 'og-image.png'), Buffer.from([137, 80, 78, 71]));
    writeFileSync(join(webRoot, 'secret.txt'), 'ne doit jamais sortir');

    await withServer(
      async (baseUrl) => {
        const root = await fetch(`${baseUrl}/?code=ABC123`);
        assert.equal(root.status, 200);
        assert.match(root.headers.get('content-type'), /text\/html/);
        assert.equal(root.headers.get('cache-control'), 'no-cache');
        assert.match(root.headers.get('content-security-policy'), /default-src 'self'/);
        assert.match(await root.text(), /QuandOnPart/);

        const head = await fetch(`${baseUrl}/`, { method: 'HEAD' });
        assert.equal(head.status, 200);
        assert.equal(await head.text(), '');

        const asset = await fetch(`${baseUrl}/assets/app-abc123.js`);
        assert.equal(asset.status, 200);
        assert.match(asset.headers.get('content-type'), /text\/javascript/);
        assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
        assert.match(await asset.text(), /QuandOnPart web/);

        const manifest = await fetch(`${baseUrl}/manifest.webmanifest`);
        assert.equal(manifest.status, 200);
        assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
        assert.equal(manifest.headers.get('cache-control'), 'no-cache');
        assert.equal((await manifest.json()).display, 'standalone');

        const serviceWorker = await fetch(`${baseUrl}/sw.js`);
        assert.equal(serviceWorker.status, 200);
        assert.equal(serviceWorker.headers.get('cache-control'), 'no-cache');
        assert.equal(serviceWorker.headers.get('service-worker-allowed'), '/');

        const icon = await fetch(`${baseUrl}/icons/icon-192.png`);
        assert.equal(icon.status, 200);
        assert.equal(icon.headers.get('content-type'), 'image/png');
        assert.equal(icon.headers.get('cache-control'), 'public, max-age=86400');

        const ogImage = await fetch(`${baseUrl}/og-image.png`);
        assert.equal(ogImage.status, 200);
        assert.equal(ogImage.headers.get('content-type'), 'image/png');

        for (const path of [
          '/secret.txt',
          '/assets/%2e%2e/secret.txt',
          '/assets/..%2fsecret.txt',
          '/icons/%2e%2e%2fsecret.txt',
          '/server/index.mjs',
        ]) {
          const traversal = await fetch(`${baseUrl}${path}`);
          assert.notEqual(traversal.status, 200, path);
          assert.equal((await traversal.text()).includes('ne doit jamais sortir'), false, path);
        }

        const health = await fetch(`${baseUrl}/health`);
        assert.equal(health.status, 200);
        assert.deepEqual(await health.json(), { ok: true, service: 'quandonpart-api' });

        for (const path of ['/privacy', '/politique-confidentialite']) {
          const privacy = await fetch(`${baseUrl}${path}`);
          assert.equal(privacy.status, 200, path);
          const html = await privacy.text();
          assert.match(html, /quandonpart\.support@gmail\.com/);
          assert.match(html, /Google AdSense/);
          assert.match(html, /cookies/);
          // SEO : description, canonique, favicon et image de partage.
          assert.match(html, /name="description"/);
          assert.match(html, /rel="canonical" href="https:\/\/quandonpart\.fly\.dev\/privacy"/);
          assert.match(html, /rel="icon"/);
          assert.match(html, /property="og:image" content="https:\/\/quandonpart\.fly\.dev\/og-image\.png"/);
          assert.match(html, /name="twitter:card" content="summary_large_image"/);
          assert.equal(html.includes('lucasgrand070308@gmail.com'), false);
        }

        for (const path of ['/app-ads.txt', '/ads.txt']) {
          const adsTxt = await fetch(`${baseUrl}${path}`);
          assert.equal(adsTxt.status, 200, path);
          assert.equal(
            await adsTxt.text(),
            'google.com, pub-8363203084836959, DIRECT, f08c47fec0942fa0\n',
            path,
          );
        }

        for (const [path, pattern] of [
          ['/comment-ca-marche', /top 3|meilleures périodes/i],
          ['/faq', /Questions fréquentes/],
        ]) {
          const page = await fetch(`${baseUrl}${path}`);
          assert.equal(page.status, 200, path);
          const html = await page.text();
          assert.match(html, pattern, path);
          assert.match(html, /google-adsense-account/, path);
          assert.match(html, /ca-pub-8363203084836959/, path);
          assert.match(html, /quandonpart\.support@gmail\.com/, path);
          // SEO : titre/description uniques, canonique, favicon, OG/Twitter.
          assert.match(html, /name="description"/, path);
          assert.match(
            html,
            new RegExp(`rel="canonical" href="https://quandonpart\\.fly\\.dev${path}"`),
            path,
          );
          assert.match(html, /rel="icon"/, path);
          assert.match(html, /property="og:title"/, path);
          assert.match(
            html,
            /property="og:image" content="https:\/\/quandonpart\.fly\.dev\/og-image\.png"/,
            path,
          );
          assert.match(html, /property="og:image:width" content="1200"/, path);
          assert.match(html, /name="twitter:card" content="summary_large_image"/, path);
        }

        const robots = await fetch(`${baseUrl}/robots.txt`);
        assert.equal(robots.status, 200);
        const robotsText = await robots.text();
        assert.match(robotsText, /Disallow: \/admin/);
        assert.match(robotsText, /Sitemap: https:\/\/quandonpart\.fly\.dev\/sitemap\.xml/);

        const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
        assert.equal(sitemap.status, 200);
        const sitemapText = await sitemap.text();
        assert.match(sitemapText, /comment-ca-marche/);
        assert.match(sitemapText, /\/faq/);
        assert.match(sitemapText, /https:\/\/quandonpart\.fly\.dev\/privacy/);
        assert.equal(sitemapText.includes('/admin'), false);
        assert.equal(robotsText.includes('Disallow: /comment-ca-marche'), false);
        assert.equal(robotsText.includes('Disallow: /faq'), false);
        assert.equal(robotsText.includes('Disallow: /privacy'), false);

        // Guides + à propos : routes 200, contenu substantiel, données
        // structurées, présence au sitemap et liens internes non cassés.
        const contentPaths = [
          '/guides',
          '/guides/organiser-vacances-entre-amis',
          '/guides/week-end-en-groupe',
          '/guides/niveaux-de-certitude',
          '/guides/comprendre-les-resultats',
          '/guides/sortie-ou-anniversaire',
          '/guides/vacances-en-famille',
          '/a-propos',
        ];
        const publicPaths = new Set([
          '/',
          '/comment-ca-marche',
          '/faq',
          '/privacy',
          ...contentPaths,
        ]);
        for (const path of contentPaths) {
          const page = await fetch(`${baseUrl}${path}`);
          assert.equal(page.status, 200, path);
          const html = await page.text();
          assert.match(html, /Dernière mise à jour : 26 décembre 2026/, path);
          assert.match(
            html,
            new RegExp(
              `rel="canonical" href="https://quandonpart\\.fly\\.dev${path}"`,
            ),
            path,
          );
          assert.equal(html.includes('lucasgrand070308@gmail.com'), false, path);
          assert.ok(
            sitemapText.includes(`https://quandonpart.fly.dev${path}`),
            `sitemap ${path}`,
          );
          if (path.startsWith('/guides/')) {
            assert.match(html, /"@type":"Article"/, path);
            const words = html
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .split(' ').length;
            assert.ok(words >= 800, `${path} : ${words} mots`);
          }
          for (const match of html.matchAll(/href="(\/[^"#]*)"/g)) {
            const target = match[1];
            if (target.startsWith('/icons/') || target === '/theme-boot.js') continue;
            assert.ok(publicPaths.has(target), `${path} -> ${target}`);
          }
        }
        const faqPage = await fetch(`${baseUrl}/faq`);
        const faqHtml = await faqPage.text();
        assert.match(faqHtml, /"@type":"FAQPage"/);
        assert.match(faqHtml, /Puis-je modifier mes disponibilités/);
        const howPage = await fetch(`${baseUrl}/comment-ca-marche`);
        const howHtml = await howPage.text();
        assert.match(howHtml, /Exemple déroulé/);
        assert.match(howHtml, /Erreurs fréquentes/);
        assert.match(howHtml, /href="\/guides"/);

        const googleVerification = await fetch(
          `${baseUrl}/googlea75723d6a07f7cce.html`,
        );
        assert.equal(googleVerification.status, 200);
        assert.equal(
          await googleVerification.text(),
          'google-site-verification: googlea75723d6a07f7cce.html',
        );

        // Safari iOS envoie Origin même en même origine : autorisé pour
        // l'hôte exact du serveur, refusé pour un site tiers.
        const sameHostOrigin = baseUrl.replace('http://', 'https://');
        const sameHost = await fetch(`${baseUrl}/api/my-groups`, {
          headers: {
            Origin: sameHostOrigin,
            'X-Device-Token': '7'.repeat(64),
          },
        });
        assert.equal(sameHost.status, 200);
        assert.equal(sameHost.headers.get('access-control-allow-origin'), sameHostOrigin);
        assert.deepEqual(await sameHost.json(), []);

        const thirdParty = await fetch(`${baseUrl}/api/my-groups`, {
          headers: {
            Origin: 'https://site-tiers.example',
            'X-Device-Token': '7'.repeat(64),
          },
        });
        assert.equal(thirdParty.status, 403);
        assert.equal(thirdParty.headers.get('access-control-allow-origin'), null);
      },
      { webRoot },
    );
  } finally {
    rmSync(webRoot, { recursive: true, force: true });
  }
});

test('maintenance de migration : santé OK, écritures gelées sans base', async () => {
  await withServer(
    async (baseUrl, server) => {
      assert.equal(server.quandonpart.db, null);
      const health = await fetch(`${baseUrl}/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), {
        ok: true,
        service: 'quandonpart-api',
        maintenance: true,
      });

      const created = await api(baseUrl, '/api/groups', {
        token: '8'.repeat(64),
        method: 'POST',
        body: groupInput('Migration'),
      });
      assert.equal(created.status, 503);
      assert.match(created.body.error, /migration/);
    },
    { maintenanceMode: true },
  );
});

test('transition ancienne adresse : redirection web et proxy API sans base locale', async () => {
  await withServer(async (targetBaseUrl) => {
    await withServer(
      async (transitionBaseUrl, transitionServer) => {
        assert.equal(transitionServer.quandonpart.db, null);

        const redirect = await fetch(`${transitionBaseUrl}/?code=ABC123`, {
          redirect: 'manual',
        });
        assert.equal(redirect.status, 308);
        assert.equal(redirect.headers.get('location'), `${targetBaseUrl}/?code=ABC123`);

        const privacyRedirect = await fetch(`${transitionBaseUrl}/privacy`, {
          redirect: 'manual',
        });
        assert.equal(privacyRedirect.status, 308);
        assert.equal(privacyRedirect.headers.get('location'), `${targetBaseUrl}/privacy`);

        const health = await fetch(`${transitionBaseUrl}/health`);
        assert.equal(health.status, 200);
        assert.equal((await health.json()).service, 'quandonpart-transition');

        const created = await api(transitionBaseUrl, '/api/groups', {
          token: '9'.repeat(64),
          method: 'POST',
          headers: { Origin: 'https://localhost' },
          body: groupInput('Ancien APK'),
        });
        assert.equal(created.status, 201);
        assert.equal(created.headers.get('access-control-allow-origin'), 'https://localhost');

        const mine = await api(targetBaseUrl, '/api/my-groups', {
          token: '9'.repeat(64),
        });
        assert.equal(mine.status, 200);
        assert.equal(mine.body.length, 1);
        assert.equal(mine.body[0].group.title, 'Ancien APK');
      },
      { transitionTargetOrigin: targetBaseUrl },
    );
  });
});

async function adminFetch(baseUrl, path, { method = 'GET', body, cookie, csrf, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = text;
  }
  return { status: response.status, headers: response.headers, body: parsed, text };
}

function cookieFrom(response) {
  const setCookie = response.headers.get('set-cookie') ?? '';
  return setCookie.split(';')[0];
}

test('dashboard admin : installation unique, session, CSRF, liste, modification, retrait, suppression', async () => {
  const { randomBytes, scryptSync } = await import('node:crypto');
  const { readFileSync } = await import('node:fs');
  const setupCode = 'code-installation-test-1234';
  const salt = randomBytes(16);
  const derived = scryptSync(setupCode, salt, 32, { N: 16384, r: 8, p: 1 });
  const adminSetupCodeHash = `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;

  await withServer(
    async (baseUrl) => {
      // Groupes jetables créés via l'API publique.
      const creatorToken = 'a1'.repeat(32);
      const memberToken = 'b2'.repeat(32);
      const created = await api(baseUrl, '/api/groups', {
        token: creatorToken,
        method: 'POST',
        body: groupInput('Groupe admin jetable'),
      });
      assert.equal(created.status, 201);
      const code = created.body.group.code;
      const creatorId = created.body.participant.id;
      const joined = await api(baseUrl, `/api/groups/${code}/join`, {
        token: memberToken,
        method: 'POST',
        body: { firstName: 'Emma' },
      });
      assert.equal(joined.status, 200);
      const memberId = joined.body.participant.id;
      await api(baseUrl, `/api/groups/${code}/participants/${creatorId}/availability`, {
        token: creatorToken,
        method: 'PUT',
        body: { availability: { '2026-08-01': 'sure', '2026-08-05': 'probable', '2026-08-14': 'maybe' } },
      });

      // Page admin : aucun donnée de groupe, en-têtes de sécurité.
      const page = await adminFetch(baseUrl, '/admin');
      assert.equal(page.status, 200);
      assert.equal(page.headers.get('cache-control'), 'no-store');
      assert.match(page.headers.get('x-robots-tag'), /noindex/);
      assert.equal(page.headers.get('x-frame-options'), 'DENY');
      assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
      assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
      assert.equal(page.text.includes('Groupe admin jetable'), false);
      assert.equal(page.text.includes(code), false);
      // Régression : event.currentTarget vaut null après un await, donc les
      // formulaires d'authentification doivent capturer l'élément avant l'appel API.
      assert.equal(page.text.includes('event.currentTarget.reset()'), false);
      assert.equal(page.text.split('formElement.reset()').length - 1, 2);

      const stateBefore = await adminFetch(baseUrl, '/admin/api/state');
      assert.deepEqual(stateBefore.body, { setupRequired: true, authenticated: false });

      const refusedList = await adminFetch(baseUrl, '/admin/api/groups');
      assert.equal(refusedList.status, 401);
      assert.equal(JSON.stringify(refusedList.body).includes(code), false);

      const wrongSetup = await adminFetch(baseUrl, '/admin/api/setup', {
        method: 'POST',
        body: { setupCode: 'mauvais-code', password: 'mot-de-passe-admin-1', passwordConfirm: 'mot-de-passe-admin-1' },
      });
      assert.equal(wrongSetup.status, 403);
      assert.match(wrongSetup.body.error, /refusée/);

      const shortPassword = await adminFetch(baseUrl, '/admin/api/setup', {
        method: 'POST',
        body: { setupCode, password: 'court', passwordConfirm: 'court' },
      });
      assert.equal(shortPassword.status, 400);

      const setup = await adminFetch(baseUrl, '/admin/api/setup', {
        method: 'POST',
        body: { setupCode, password: 'mot-de-passe-admin-1', passwordConfirm: 'mot-de-passe-admin-1' },
      });
      assert.equal(setup.status, 201);
      const setCookie = setup.headers.get('set-cookie') ?? '';
      assert.match(setCookie, /HttpOnly/);
      assert.match(setCookie, /Secure/);
      assert.match(setCookie, /SameSite=Strict/);
      assert.match(setCookie, /Path=\/admin/);
      let cookie = cookieFrom(setup);
      let csrf = setup.body.csrfToken;
      assert.ok(cookie.startsWith('quandonpart_admin_session='));
      assert.ok(csrf);

      // Le code temporaire est à usage unique.
      const reused = await adminFetch(baseUrl, '/admin/api/setup', {
        method: 'POST',
        body: { setupCode, password: 'autre-mot-de-passe-2', passwordConfirm: 'autre-mot-de-passe-2' },
      });
      assert.equal(reused.status, 403);

      // CSRF obligatoire pour les mutations, y compris la déconnexion.
      const logoutNoCsrf = await adminFetch(baseUrl, '/admin/api/logout', {
        method: 'POST',
        cookie,
        body: {},
      });
      assert.equal(logoutNoCsrf.status, 403);
      const logout = await adminFetch(baseUrl, '/admin/api/logout', {
        method: 'POST',
        cookie,
        csrf,
        body: {},
      });
      assert.equal(logout.status, 200);
      const afterLogout = await adminFetch(baseUrl, '/admin/api/groups', { cookie });
      assert.equal(afterLogout.status, 401);

      const wrongLogin = await adminFetch(baseUrl, '/admin/api/login', {
        method: 'POST',
        body: { password: 'mauvais-mot-de-passe' },
      });
      assert.equal(wrongLogin.status, 403);
      assert.equal(wrongLogin.body.error, wrongSetup.body.error);

      const login = await adminFetch(baseUrl, '/admin/api/login', {
        method: 'POST',
        body: { password: 'mot-de-passe-admin-1' },
      });
      assert.equal(login.status, 200);
      cookie = cookieFrom(login);
      csrf = login.body.csrfToken;

      const list = await adminFetch(baseUrl, '/admin/api/groups', { cookie });
      assert.equal(list.status, 200);
      assert.equal(list.headers.get('cache-control'), 'no-store');
      assert.equal(list.body.overview.groupCount, 1);
      assert.equal(list.body.overview.participantCount, 2);
      assert.equal(list.body.overview.availabilityCount, 3);
      assert.equal(list.body.groups[0].code, code);
      assert.equal(list.body.groups[0].title, 'Groupe admin jetable');
      assert.equal(list.body.groups[0].participantCount, 2);
      assert.deepEqual(
        list.body.groups[0].participants.map((participant) => participant.firstName),
        ['Lucas', 'Emma'],
      );
      const serialized = JSON.stringify(list.body);
      assert.equal(serialized.includes('device_token'), false);
      assert.equal(serialized.includes('ip_address'), false);
      assert.equal(serialized.includes(creatorToken), false);

      const patchNoCsrf = await adminFetch(baseUrl, `/admin/api/groups/${code}`, {
        method: 'PATCH',
        cookie,
        body: { title: 'Pirate', startDate: '2026-08-03', endDate: '2026-08-10', minDays: 3, maxDays: 5 },
      });
      assert.equal(patchNoCsrf.status, 403);

      const patched = await adminFetch(baseUrl, `/admin/api/groups/${code}`, {
        method: 'PATCH',
        cookie,
        csrf,
        body: { title: 'Groupe admin modifié', startDate: '2026-08-03', endDate: '2026-08-10', minDays: 3, maxDays: 5 },
      });
      assert.equal(patched.status, 200);
      const afterPatch = await adminFetch(baseUrl, '/admin/api/groups', { cookie });
      assert.equal(afterPatch.body.groups[0].title, 'Groupe admin modifié');
      // Fenêtre réduite : seule la disponibilité du 2026-08-05 reste.
      assert.equal(afterPatch.body.groups[0].availabilityCount, 1);

      // Origine tierce refusée même avec session.
      const thirdParty = await adminFetch(baseUrl, '/admin/api/groups', {
        cookie,
        headers: { Origin: 'https://site-tiers.example' },
      });
      assert.equal(thirdParty.status, 403);

      // Retrait du créateur : transfert au plus ancien restant.
      const removedCreator = await adminFetch(
        baseUrl,
        `/admin/api/groups/${code}/participants/${creatorId}`,
        { method: 'DELETE', cookie, csrf, body: {} },
      );
      assert.equal(removedCreator.status, 200);
      assert.equal(removedCreator.body.creatorTransferred, true);
      assert.equal(removedCreator.body.groupDeleted, false);
      const afterRemove = await adminFetch(baseUrl, '/admin/api/groups', { cookie });
      assert.equal(afterRemove.body.groups[0].participantCount, 1);
      assert.equal(afterRemove.body.groups[0].creatorFirstName, 'Emma');

      // Suppression renforcée : confirmation par le code obligatoire.
      const deleteWrongConfirm = await adminFetch(baseUrl, `/admin/api/groups/${code}`, {
        method: 'DELETE',
        cookie,
        csrf,
        body: { confirmation: 'ZZZZZZ' },
      });
      assert.equal(deleteWrongConfirm.status, 400);
      const deleted = await adminFetch(baseUrl, `/admin/api/groups/${code}`, {
        method: 'DELETE',
        cookie,
        csrf,
        body: { confirmation: code },
      });
      assert.equal(deleted.status, 200);
      const empty = await adminFetch(baseUrl, '/admin/api/groups', { cookie });
      assert.equal(empty.body.overview.groupCount, 0);
      assert.equal(empty.body.groups.length, 0);
      assert.ok(memberId);

      // Confidentialité : accès d'administration mentionné, contact inchangé.
      const privacy = await fetch(`${baseUrl}/privacy`);
      const privacyHtml = await privacy.text();
      assert.match(privacyHtml, /interface d’administration privée/);
      assert.match(privacyHtml, /quandonpart\.support@gmail\.com/);

      // Service worker : /admin jamais en cache.
      const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
      assert.match(sw, /'\/admin'/);
      assert.match(sw, /'\/ads\.txt'/);
      assert.match(sw, /url\.pathname === '\/'/);
    },
    { adminSetupCodeHash },
  );
});

test('dashboard admin : rate limit sur les essais d’installation', async () => {
  const { randomBytes, scryptSync } = await import('node:crypto');
  const salt = randomBytes(16);
  const derived = scryptSync('bon-code', salt, 32, { N: 16384, r: 8, p: 1 });
  const adminSetupCodeHash = `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
  await withServer(
    async (baseUrl) => {
      let lastStatus;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const result = await adminFetch(baseUrl, '/admin/api/setup', {
          method: 'POST',
          body: {
            setupCode: 'mauvais-code',
            password: 'mot-de-passe-admin-1',
            passwordConfirm: 'mot-de-passe-admin-1',
          },
        });
        lastStatus = result.status;
        if (attempt < 5) assert.equal(result.status, 403);
      }
      assert.equal(lastStatus, 429);
    },
    { adminSetupCodeHash },
  );
});

test('audit: codes de 8 caractères, disponibilités masquées aux non-membres', async () => {
  await withServer(async (baseUrl) => {
    const creatorToken = 'd'.repeat(64);
    const outsiderToken = 'e'.repeat(64);
    const created = await api(baseUrl, '/api/groups', {
      token: creatorToken,
      method: 'POST',
      body: groupInput(),
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.group.code.length, 8);
    const code = created.body.group.code;
    const creatorId = created.body.participant.id;
    await api(baseUrl, `/api/groups/${code}/participants/${creatorId}/availability`, {
      token: creatorToken,
      method: 'PUT',
      body: { availability: { '2026-08-04': 'sure' } },
    });

    const preview = await api(baseUrl, `/api/groups/${code}`, { token: outsiderToken });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.title, 'Vacances');
    assert.equal(preview.body.participants[0].firstName, 'Lucas');
    assert.deepEqual(preview.body.participants[0].availability, {});

    const memberView = await api(baseUrl, `/api/groups/${code}`, { token: creatorToken });
    assert.equal(memberView.body.participants[0].availability['2026-08-04'], 'sure');

    const joined = await api(baseUrl, `/api/groups/${code}/join`, {
      token: outsiderToken,
      method: 'POST',
      body: { participantId: creatorId },
    });
    assert.equal(joined.status, 200);
    assert.equal(
      joined.body.group.participants[0].availability['2026-08-04'],
      'sure',
    );
  });
});

test('audit: ancien code de 6 caractères toujours accepté', async () => {
  await withServer(async (baseUrl, server) => {
    const token = 'f'.repeat(64);
    const created = await api(baseUrl, '/api/groups', {
      token,
      method: 'POST',
      body: groupInput(),
    });
    server.quandonpart.db
      .prepare('UPDATE groups SET code = ? WHERE id = ?')
      .run('ABC234', created.body.group.id);
    const fetched = await api(baseUrl, '/api/groups/abc234', { token });
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.code, 'ABC234');
  });
});

test('audit: limite spécifique sur les codes invalides', async () => {
  await withServer(
    async (baseUrl) => {
      const token = 'g'.repeat(64);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const result = await api(baseUrl, '/api/groups/ZZZZZZZZ', { token });
        assert.equal(result.status, 404);
      }
      const limited = await api(baseUrl, '/api/groups/ZZZZZZZZ', { token });
      assert.equal(limited.status, 429);
    },
    { limits: { invalidGroupCodePerMinute: 3 } },
  );
});

test('audit: plafonds titre, prénom, participants et groupes par appareil', async () => {
  await withServer(
    async (baseUrl) => {
      const token = 'h'.repeat(64);
      const longTitle = await api(baseUrl, '/api/groups', {
        token,
        method: 'POST',
        body: groupInput('x'.repeat(81)),
      });
      assert.equal(longTitle.status, 400);
      assert.match(longTitle.body.error, /80 caractères/);

      const longName = await api(baseUrl, '/api/groups', {
        token,
        method: 'POST',
        body: { ...groupInput(), creatorFirstName: 'x'.repeat(41) },
      });
      assert.equal(longName.status, 400);
      assert.match(longName.body.error, /40 caractères/);

      const created = await api(baseUrl, '/api/groups', {
        token,
        method: 'POST',
        body: groupInput(),
      });
      assert.equal(created.status, 201);
      const code = created.body.group.code;

      const second = await api(baseUrl, '/api/groups', {
        token,
        method: 'POST',
        body: groupInput('Autre'),
      });
      assert.equal(second.status, 409);
      assert.match(second.body.error, /maximum de 1 groupes/);

      const joined = await api(baseUrl, `/api/groups/${code}/join`, {
        token: 'i'.repeat(64),
        method: 'POST',
        body: { firstName: 'Emma' },
      });
      assert.equal(joined.status, 200);
      const full = await api(baseUrl, `/api/groups/${code}/join`, {
        token: 'j'.repeat(64),
        method: 'POST',
        body: { firstName: 'Noah' },
      });
      assert.equal(full.status, 409);
      assert.match(full.body.error, /maximum de 2 participants/);

      const renamed = await api(
        baseUrl,
        `/api/groups/${code}/participants/${created.body.participant.id}`,
        { token, method: 'PATCH', body: { firstName: 'x'.repeat(41) } },
      );
      assert.equal(renamed.status, 400);
    },
    { limits: { maxGroupsPerDevice: 1, maxParticipantsPerGroup: 2 } },
  );
});

test('audit: plafond global de groupes et rate limit statique/health + HSTS', async () => {
  await withServer(
    async (baseUrl, server) => {
      const first = await api(baseUrl, '/api/groups', {
        token: 'k'.repeat(64),
        method: 'POST',
        body: groupInput(),
      });
      assert.equal(first.status, 201);
      const capped = await api(baseUrl, '/api/groups', {
        token: 'l'.repeat(64),
        method: 'POST',
        body: groupInput('Autre'),
      });
      assert.equal(capped.status, 409);

      const health = await fetch(`${baseUrl}/health`, {
        headers: { 'x-forwarded-proto': 'https' },
      });
      assert.equal(health.status, 200);
      assert.match(health.headers.get('strict-transport-security'), /max-age=31536000/);
      assert.equal((await fetch(`${baseUrl}/health`)).status, 200);
      assert.equal((await fetch(`${baseUrl}/health`)).status, 429);

      assert.equal((await fetch(`${baseUrl}/robots.txt`)).status, 200);
      assert.equal((await fetch(`${baseUrl}/robots.txt`)).status, 200);
      assert.equal((await fetch(`${baseUrl}/robots.txt`)).status, 429);

      assert.ok(server.quandonpart.rateBucketCount() > 0);
      server.quandonpart.cleanupRateBuckets(Date.now() + 61000);
      assert.equal(server.quandonpart.rateBucketCount(), 0);
    },
    {
      limits: {
        maxTotalGroups: 1,
        healthPerMinute: 2,
        staticPerMinute: 2,
      },
    },
  );
});
