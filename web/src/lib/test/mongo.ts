import { MongoMemoryReplSet } from "mongodb-memory-server";
import type { Store } from "../db";

/**
 * A real MongoDB for the service-level tests.
 *
 * `withTransaction` needs a replica set, so the suite starts a single-node
 * replica set with wiredTiger instead of the standalone driver default. The
 * application code is pointed at it through the same `MONGODB_URI` /
 * `MONGODB_DB` variables production uses, so every test runs through the real
 * `getDb`, `withTransaction` and bootstrap/index paths rather than a mock.
 *
 * Each test file starts its own server (module state is isolated per file), and
 * the URI is set before the first `getDb()` call, so the connection is never
 * shared with a developer's or CI's real cluster.
 */

let replSet: MongoMemoryReplSet | null = null;

export const TEST_DATABASE = "emberandwick_test";

const LOOPBACK = /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

export async function startTestDatabase(): Promise<Store> {
  if (!replSet) {
    const created = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" },
    });
    const uri = created.getUri();
    if (!LOOPBACK.test(uri)) {
      await created.stop();
      throw new Error(`Refusing to run the integration tests against a non-loopback database: ${uri}`);
    }
    replSet = created;
    process.env.MONGODB_URI = uri;
    process.env.MONGODB_DB = TEST_DATABASE;
  }
  const { getDb } = await import("../db");
  const store = await getDb();
  await clearTestDatabase(store);
  return store;
}

/** Removes every document between tests while keeping the bootstrap indexes. */
export async function clearTestDatabase(store: Store): Promise<void> {
  const collections = await store.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

export async function stopTestDatabase(): Promise<void> {
  const running = replSet;
  if (!running) return;
  replSet = null;
  await running.stop();
}

/** Restores the variables a test file changed so nothing leaks between files. */
export function restoreEnv(saved: Record<string, string | undefined>): void {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}
