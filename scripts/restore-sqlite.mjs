#!/usr/bin/env node
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';

function parseArgs(argv) {
  const args = { force: false, serverStopped: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--source') args.source = argv[++index];
    else if (arg === '--destination') args.destination = argv[++index];
    else if (arg === '--force') args.force = true;
    else if (arg === '--server-stopped') args.serverStopped = true;
    else throw new Error(`Argument inconnu : ${arg}`);
  }
  return args;
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function validateDatabase(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check').get();
    if (integrity?.integrity_check !== 'ok') {
      throw new Error(`Contrôle d'intégrité en échec : ${JSON.stringify(integrity)}`);
    }
    const foreignKeyErrors = db.prepare('PRAGMA foreign_key_check').all();
    if (foreignKeyErrors.length) {
      throw new Error(`Contrôle des clés étrangères en échec : ${JSON.stringify(foreignKeyErrors)}`);
    }
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => row.name),
    );
    for (const table of ['groups', 'participants', 'availability', 'memberships']) {
      if (!tables.has(table)) throw new Error(`Table obligatoire absente : ${table}`);
    }
  } finally {
    db.close();
  }
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage :
  node scripts/restore-sqlite.mjs --source /data/backups/quandonpart-....sqlite --destination /data/quandonpart.sqlite --server-stopped --force

Le serveur doit être arrêté. Si la destination existe, elle est d'abord déplacée
vers un fichier .avant-restauration-<date> à côté de la base.`);
  process.exit(0);
}

if (!args.source) {
  console.error('Option --source obligatoire.');
  process.exit(1);
}
if (!args.serverStopped) {
  console.error('Restauration refusée : arrête le serveur puis relance avec --server-stopped.');
  process.exit(1);
}

const source = resolve(args.source);
const destination = resolve(args.destination ?? process.env.DATABASE_PATH ?? 'server/quandonpart.sqlite');

if (!existsSync(source)) {
  console.error(`Sauvegarde source introuvable : ${source}`);
  process.exit(1);
}
if (source === destination) {
  console.error('La source et la destination doivent être différentes.');
  process.exit(1);
}
if (existsSync(destination) && !args.force) {
  console.error(`La destination existe déjà. Relance avec --force pour la remplacer : ${destination}`);
  process.exit(1);
}

validateDatabase(source);
mkdirSync(dirname(destination), { recursive: true });

const temporaryDestination = `${destination}.restauration-${process.pid}.tmp`;
rmSync(temporaryDestination, { force: true });
rmSync(`${temporaryDestination}-wal`, { force: true });
rmSync(`${temporaryDestination}-shm`, { force: true });

const sourceDb = new DatabaseSync(source, { readOnly: true });
try {
  await backup(sourceDb, temporaryDestination);
} finally {
  sourceDb.close();
}
validateDatabase(temporaryDestination);

let previousDestination = null;
if (existsSync(destination)) {
  previousDestination = `${destination}.avant-restauration-${timestamp()}`;
  renameSync(destination, previousDestination);
}
rmSync(`${destination}-wal`, { force: true });
rmSync(`${destination}-shm`, { force: true });
renameSync(temporaryDestination, destination);
validateDatabase(destination);

console.log(`Base restaurée : ${destination}`);
if (previousDestination) {
  console.log(`Ancienne base conservée : ${previousDestination}`);
}
