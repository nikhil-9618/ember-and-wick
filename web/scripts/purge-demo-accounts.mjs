#!/usr/bin/env node
/**
 * Deletes the demo accounts and ends their sessions (EW-01 follow-up).
 *
 *   MONGODB_URI=... MONGODB_DB=... node scripts/purge-demo-accounts.mjs
 *
 * A production database created before this change still holds accounts whose
 * passwords were published in the repository, so removing them needs the
 * database URI. Without `MONGODB_URI` the script refuses to run.
 */
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is required. Nothing was changed.");
  process.exit(1);
}

const ids = ["usr_admin", "usr_manager", "usr_demo"];
const emails = ["admin@emberandwick.in", "manager@emberandwick.in", "customer@example.com"];

const client = new MongoClient(uri);
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || undefined);
  const users = db.collection("users");
  const found = await users
    .find({ $or: [{ _id: { $in: ids } }, { email: { $in: emails } }] })
    .toArray();
  if (found.length === 0) {
    console.log("No demo accounts found.");
    process.exit(0);
  }

  const foundIds = found.map((user) => user._id);
  const sessions = await db
    .collection("sessions")
    .deleteMany({ user_id: { $in: foundIds } });
  const staffGrants = await db
    .collection("staff_grants")
    .deleteMany({ $or: [{ requested_by: { $in: foundIds } }, { target_user_id: { $in: foundIds } }] });
  const deleted = await users.deleteMany({ _id: { $in: foundIds } });

  console.log(
    `Deleted ${deleted.deletedCount} demo account(s), ${sessions.deletedCount} session(s) and ${staffGrants.deletedCount} staff grant request(s).`,
  );
  console.log("Anyone who used one of those passwords must now be given a new account by an owner.");
} finally {
  await client.close();
}
