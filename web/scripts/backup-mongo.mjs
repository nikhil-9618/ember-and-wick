#!/usr/bin/env node
// Backup and restore CLI for the Ember & Wick MongoDB database.
//
//   node scripts/backup-mongo.mjs backup  backups/ew-2026-12-22.ewbk
//   node scripts/backup-mongo.mjs verify  backups/ew-2026-12-22.ewbk
//   node scripts/backup-mongo.mjs restore backups/ew-2026-12-22.ewbk --yes
//
// Environment: MONGODB_URI, MONGODB_DB (optional, defaults from the URI),
// BACKUP_PASSPHRASE (at least 12 characters). Never commit backups or the
// passphrase. Backup files are written with mode 0600.

import { chmod, readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { MongoClient } from "mongodb";
import { backupSummary, createBackupBuffer, readBackupBuffer, restoreBackup } from "./backup-lib.mjs";

function usage(message) {
  if (message) console.error(message);
  console.error("Usage: node scripts/backup-mongo.mjs <backup|verify|restore> <file> [--yes]");
  process.exit(2);
}

function databaseName(uri) {
  const explicit = (process.env.MONGODB_DB ?? "").trim();
  if (explicit) return explicit;
  try {
    const path = new URL(uri).pathname.replace(/^\//, "").trim();
    if (path) return path;
  } catch {
    // fall through
  }
  return "emberandwick";
}

async function main() {
  const [action, fileArg, ...flags] = process.argv.slice(2);
  if (!action || !fileArg) usage();
  const file = resolve(fileArg);
  const passphrase = process.env.BACKUP_PASSPHRASE ?? "";
  if (passphrase.length < 12) usage("Set BACKUP_PASSPHRASE to at least 12 characters.");

  if (action === "backup") {
    const uri = (process.env.MONGODB_URI ?? "").trim();
    if (!uri) usage("MONGODB_URI is not set.");
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
    await client.connect();
    try {
      const db = client.db(databaseName(uri));
      const buffer = await createBackupBuffer(db, passphrase);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, buffer, { mode: 0o600 });
      await chmod(file, 0o600);
      const summary = backupSummary(readBackupBuffer(buffer, passphrase));
      console.log(JSON.stringify({ ok: true, action, file, bytes: buffer.length, ...summary }));
    } finally {
      await client.close();
    }
    return;
  }

  const buffer = await readFile(file);

  if (action === "verify") {
    const summary = backupSummary(readBackupBuffer(buffer, passphrase));
    console.log(JSON.stringify({ ok: true, action, file, ...summary }));
    return;
  }

  if (action === "restore") {
    if (!flags.includes("--yes")) usage("Restore replaces current data. Add --yes to confirm.");
    const uri = (process.env.MONGODB_URI ?? "").trim();
    if (!uri) usage("MONGODB_URI is not set.");
    // Validate before connecting, so a wrong passphrase never reaches the database.
    readBackupBuffer(buffer, passphrase);
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 });
    await client.connect();
    try {
      const db = client.db(databaseName(uri));
      const result = await restoreBackup(db, buffer, passphrase, { allowDestructive: true });
      console.log(JSON.stringify({ ok: true, action, file, ...result }));
    } finally {
      await client.close();
    }
    return;
  }

  usage(`Unknown action: ${action}`);
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "unknown" }));
  process.exit(1);
});
