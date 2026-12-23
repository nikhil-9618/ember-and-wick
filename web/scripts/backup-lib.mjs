// Encrypted MongoDB backup, verification and restore helpers.
// Runs with plain Node (no build step), so it can be used from a shell or CI.

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { EJSON } from "bson";

const MAGIC = Buffer.from("EWBK1", "ascii");
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
export const BACKUP_FORMAT = "ember-wick-backup-v1";

function deriveKey(passphrase, salt) {
  if (typeof passphrase !== "string" || passphrase.length < 12) {
    throw new Error("BACKUP_PASSPHRASE must be at least 12 characters.");
  }
  return scryptSync(passphrase, salt, KEY_BYTES);
}

/** Serialises every collection in the database and encrypts the result (AES-256-GCM). */
export async function createBackupBuffer(db, passphrase) {
  const listed = await db.listCollections({}, { nameOnly: true }).toArray();
  const names = listed.map((entry) => entry.name).filter((name) => name !== "system.views").sort();
  const collections = {};
  for (const name of names) {
    collections[name] = await db.collection(name).find({}).toArray();
  }
  const payload = {
    format: BACKUP_FORMAT,
    createdAt: new Date().toISOString(),
    database: db.databaseName,
    collections,
  };
  const plain = Buffer.from(EJSON.stringify(payload, { relaxed: false }), "utf8");

  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = deriveKey(passphrase, salt);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(MAGIC);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, salt, iv, tag, ciphertext]);
}

/** Decrypts and validates a backup without touching any database. */
export function readBackupBuffer(buffer, passphrase) {
  if (!Buffer.isBuffer(buffer) || buffer.length < MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES) {
    throw new Error("Not a valid Ember & Wick backup file.");
  }
  if (!buffer.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("Not a valid Ember & Wick backup file.");
  }
  let offset = MAGIC.length;
  const salt = buffer.subarray(offset, (offset += SALT_BYTES));
  const iv = buffer.subarray(offset, (offset += IV_BYTES));
  const tag = buffer.subarray(offset, (offset += TAG_BYTES));
  const ciphertext = buffer.subarray(offset);

  const key = deriveKey(passphrase, salt);
  let plain;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(MAGIC);
    decipher.setAuthTag(tag);
    plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Could not decrypt the backup: wrong passphrase or damaged file.");
  }

  let parsed;
  try {
    parsed = EJSON.parse(plain.toString("utf8"), { relaxed: false });
  } catch {
    throw new Error("The backup payload is damaged.");
  }
  if (!parsed || parsed.format !== BACKUP_FORMAT || typeof parsed.collections !== "object" || parsed.collections === null) {
    throw new Error("The backup has an unsupported format.");
  }
  return {
    format: parsed.format,
    createdAt: parsed.createdAt,
    database: parsed.database,
    collections: parsed.collections,
  };
}

/** A short summary: document counts per collection and the backup time. */
export function backupSummary(backup) {
  const counts = {};
  let total = 0;
  for (const [name, docs] of Object.entries(backup.collections)) {
    const count = Array.isArray(docs) ? docs.length : 0;
    counts[name] = count;
    total += count;
  }
  return { format: backup.format, createdAt: backup.createdAt, database: backup.database, total, counts };
}

/**
 * Replaces the contents of every collection present in the backup.
 * Existing indexes and collections that are not in the backup are left alone.
 * Run it against a maintenance window: this deletes current documents first.
 */
export async function restoreBackup(db, buffer, passphrase, options = {}) {
  const backup = readBackupBuffer(buffer, passphrase);
  if (!options.allowDestructive) {
    throw new Error("Restore needs explicit confirmation: pass allowDestructive: true or --yes.");
  }
  const restored = {};
  for (const [name, docs] of Object.entries(backup.collections)) {
    if (!Array.isArray(docs)) throw new Error(`Collection ${name} in the backup is not a list.`);
    const collection = db.collection(name);
    await collection.deleteMany({});
    if (docs.length > 0) await collection.insertMany(docs, { ordered: true });
    restored[name] = docs.length;
  }
  return { format: backup.format, createdAt: backup.createdAt, restored };
}
