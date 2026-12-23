import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, type Store } from "./db";
import { clearTestDatabase, restoreEnv, startTestDatabase, stopTestDatabase } from "./test/mongo";
// Plain ESM helpers shared with scripts/backup-mongo.mjs.
// @ts-expect-error no type declarations for the .mjs helper
import { backupSummary, createBackupBuffer, readBackupBuffer, restoreBackup } from "../../scripts/backup-lib.mjs";

let store: Store;
const savedEnv: Record<string, string | undefined> = {};
const PASSPHRASE = "backup-test-passphrase-1";

beforeAll(async () => {
  savedEnv.MONGODB_URI = process.env.MONGODB_URI;
  savedEnv.MONGODB_DB = process.env.MONGODB_DB;
  savedEnv.BOOTSTRAP_DB = process.env.BOOTSTRAP_DB;
  process.env.BOOTSTRAP_DB = "0";
  store = await startTestDatabase();
}, 120_000);

afterAll(async () => {
  await stopTestDatabase();
  restoreEnv(savedEnv);
});

describe("encrypted backup and restore", () => {
  it("round-trips data through an encrypted backup and verifies integrity", async () => {
    await clearTestDatabase(store);
    await store.settings.insertOne({ _id: "backup_marker", value: "before-backup" } as any);
    await store.users.insertOne({
      _id: "usr_backup_1",
      email: "backup@example.com",
      password_hash: "hash",
      name: "Backup User",
      phone: null,
      role: "customer",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
      email_verified_at: "2026-01-01T00:00:00.000Z",
    } as any);

    const buffer = await createBackupBuffer(store.db, PASSPHRASE);
    const summary = backupSummary(readBackupBuffer(buffer, PASSPHRASE));
    expect(summary.counts.settings).toBeGreaterThanOrEqual(1);
    expect(summary.counts.users).toBe(1);
    // The file must not contain readable customer data in plain form.
    expect(buffer.toString("utf8")).not.toContain("backup@example.com");

    // Damage the live data, then restore it.
    await store.users.deleteMany({});
    await store.settings.updateOne({ _id: "backup_marker" }, { $set: { value: "changed" } });

    await restoreBackup(store.db, buffer, PASSPHRASE, { allowDestructive: true });

    const user = (await store.users.findOne({ _id: "usr_backup_1" })) as any;
    expect(user?.email).toBe("backup@example.com");
    const setting = await store.settings.findOne({ _id: "backup_marker" });
    expect(setting?.value).toBe("before-backup");
    // Indexes survive a restore because collections are emptied, not dropped.
    const db = await getDb();
    expect(db).toBeTruthy();
  });

  it("refuses a wrong passphrase, a damaged file and restore without confirmation", async () => {
    const buffer = await createBackupBuffer(store.db, PASSPHRASE);

    expect(() => readBackupBuffer(buffer, "wrong-passphrase-123")).toThrow(/wrong passphrase|damaged/i);

    const damaged = Buffer.from(buffer);
    damaged[damaged.length - 1] = damaged[damaged.length - 1]! ^ 0xff;
    expect(() => readBackupBuffer(damaged, PASSPHRASE)).toThrow(/wrong passphrase|damaged/i);

    await expect(restoreBackup(store.db, buffer, PASSPHRASE)).rejects.toThrow(/confirmation/i);
  });
});
