#!/usr/bin/env node
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--source') args.source = argv[++index];
    else if (arg === '--destination') args.destination = argv[++index];
    else throw new Error(`Argument inconnu : ${arg}`);
  }
  return args;
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage :
  node scripts/backup-sqlite.mjs [--source /data/quandonpart.sqlite] [--destination /data/backups/quandonpart-AAAA-MM-JJ.sqlite]

Sans destination, la sauvegarde est créée dans le dossier backups/ à côté de la base.
La sauvegarde utilise l'API SQLite de copie en ligne : le serveur peut rester démarré.`);
  process.exit(0);
}

const source = resolve(args.source ?? process.env.DATABASE_PATH ?? 'server/quandonpart.sqlite');
const destination = resolve(
  args.destination ?? join(dirname(source), 'backups', `quandonpart-${timestamp()}.sqlite`),
);

if (!existsSync(source)) {
  console.error(`Base source introuvable : ${source}`);
  process.exit(1);
}
if (existsSync(destination)) {
  console.error(`La destination existe déjà, sauvegarde refusée : ${destination}`);
  process.exit(1);
}

mkdirSync(dirname(destination), { recursive: true });

const sourceDb = new DatabaseSync(source, { readOnly: true });
try {
  const integrity = sourceDb.prepare('PRAGMA integrity_check').get();
  if (integrity?.integrity_check !== 'ok') {
    throw new Error(`Contrôle d'intégrité source en échec : ${JSON.stringify(integrity)}`);
  }
  await backup(sourceDb, destination);
} finally {
  sourceDb.close();
}

const backupDb = new DatabaseSync(destination, { readOnly: true });
try {
  const integrity = backupDb.prepare('PRAGMA integrity_check').get();
  if (integrity?.integrity_check !== 'ok') {
    throw new Error(`Contrôle d'intégrité sauvegarde en échec : ${JSON.stringify(integrity)}`);
  }
  const foreignKeyErrors = backupDb.prepare('PRAGMA foreign_key_check').all();
  if (foreignKeyErrors.length) {
    throw new Error(`Contrôle des clés étrangères en échec : ${JSON.stringify(foreignKeyErrors)}`);
  }
} finally {
  backupDb.close();
}

console.log(`Sauvegarde SQLite créée : ${destination}`);
console.log(`Taille : ${statSync(destination).size} octets`);
