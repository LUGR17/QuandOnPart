import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptsDirectory = dirname(fileURLToPath(import.meta.url));

function runScript(name, args) {
  return execFileSync(process.execPath, [join(scriptsDirectory, name), ...args], {
    encoding: 'utf8',
  });
}

test('sauvegarde puis restauration SQLite', () => {
  const directory = mkdtempSync(join(tmpdir(), 'quandonpart-backup-'));
  const source = join(directory, 'source.sqlite');
  const backup = join(directory, 'backups', 'sauvegarde.sqlite');
  const restored = join(directory, 'restauree.sqlite');

  try {
    const db = new DatabaseSync(source);
    db.exec(`
      CREATE TABLE groups (id TEXT PRIMARY KEY);
      CREATE TABLE participants (id TEXT PRIMARY KEY);
      CREATE TABLE availability (participant_id TEXT, date TEXT);
      CREATE TABLE memberships (id TEXT PRIMARY KEY);
      INSERT INTO groups (id) VALUES ('groupe-test');
    `);
    db.close();

    const backupOutput = runScript('backup-sqlite.mjs', [
      '--source',
      source,
      '--destination',
      backup,
    ]);
    assert.match(backupOutput, /Sauvegarde SQLite créée/);

    const restoreOutput = runScript('restore-sqlite.mjs', [
      '--source',
      backup,
      '--destination',
      restored,
      '--server-stopped',
      '--force',
    ]);
    assert.match(restoreOutput, /Base restaurée/);

    const restoredDb = new DatabaseSync(restored, { readOnly: true });
    try {
      assert.equal(
        restoredDb.prepare('SELECT id FROM groups').get().id,
        'groupe-test',
      );
      assert.equal(
        restoredDb.prepare('PRAGMA integrity_check').get().integrity_check,
        'ok',
      );
    } finally {
      restoredDb.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
